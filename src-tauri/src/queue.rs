use std::{collections::HashMap, sync::Arc};

use chrono::Utc;
use tauri::{AppHandle, Emitter};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Child,
    sync::Mutex,
};
use uuid::Uuid;

use crate::{
    command_builder,
    ffmpeg,
    logs::LogStore,
    models::{Job, JobProgress, JobRequest, JobStatus, LogLevel, MediaOperation},
    process,
};

#[derive(Clone)]
pub struct QueueManager {
    app: AppHandle,
    logs: Arc<LogStore>,
    jobs: Arc<Mutex<Vec<Job>>>,
    running: Arc<Mutex<HashMap<Uuid, Arc<Mutex<Child>>>>>,
    paused: Arc<Mutex<bool>>,
}

impl QueueManager {
    pub fn new(app: AppHandle, logs: Arc<LogStore>) -> Self {
        Self {
            app,
            logs,
            jobs: Arc::new(Mutex::new(Vec::new())),
            running: Arc::new(Mutex::new(HashMap::new())),
            paused: Arc::new(Mutex::new(false)),
        }
    }

    pub async fn add(&self, request: JobRequest) -> Result<Job, String> {
        let built = command_builder::build(&request.operation)?;
        let metadata = match first_probeable_input(&request.operation) {
            Some(path) => ffmpeg::probe_media(&self.app, path).await.ok(),
            None => None,
        };

        let job = Job {
            id: Uuid::new_v4(),
            operation_type: request.operation.label().to_string(),
            input_files: built.inputs,
            output_file: built.output,
            command_preview: built.preview,
            operation: request.operation,
            metadata,
            status: JobStatus::Pending,
            progress: JobProgress::default(),
            created_at: Utc::now(),
            started_at: None,
            finished_at: None,
            error: None,
        };
        self.jobs.lock().await.push(job.clone());
        self.emit_queue().await;
        self.logs
            .push(Some(job.id), LogLevel::Info, format!("Queued {}", job.operation_type))
            .await;
        Ok(job)
    }

    pub async fn list(&self) -> Vec<Job> {
        self.jobs.lock().await.clone()
    }

    pub async fn remove(&self, id: Uuid) -> Result<(), String> {
        self.cancel(id).await.ok();
        let mut jobs = self.jobs.lock().await;
        let old_len = jobs.len();
        jobs.retain(|job| job.id != id);
        if jobs.len() == old_len {
            Err("Job not found".to_string())
        } else {
            drop(jobs);
            self.emit_queue().await;
            Ok(())
        }
    }

    pub async fn pause(&self) {
        *self.paused.lock().await = true;
        self.logs.push(None, LogLevel::Info, "Queue paused").await;
    }

    pub async fn resume(&self) {
        *self.paused.lock().await = false;
        self.logs.push(None, LogLevel::Info, "Queue resumed").await;
    }

    pub async fn cancel(&self, id: Uuid) -> Result<(), String> {
        if let Some(child) = self.running.lock().await.remove(&id) {
            let mut child = child.lock().await;
            let _ = process::kill_process(&mut child).await;
        }
        self.update_job(id, |job| {
            job.status = JobStatus::Cancelled;
            job.finished_at = Some(Utc::now());
        })
        .await?;
        self.logs.push(Some(id), LogLevel::Warning, "Job cancelled").await;
        self.emit_queue().await;
        Ok(())
    }

    pub async fn start(self: Arc<Self>, id: Uuid) -> Result<Job, String> {
        if *self.paused.lock().await {
            return Err("Queue is paused".to_string());
        }

        let job = {
            let mut jobs = self.jobs.lock().await;
            let job = jobs
                .iter_mut()
                .find(|job| job.id == id)
                .ok_or_else(|| "Job not found".to_string())?;
            if matches!(job.status, JobStatus::Running) {
                return Ok(job.clone());
            }
            job.status = JobStatus::Running;
            job.started_at = Some(Utc::now());
            job.finished_at = None;
            job.error = None;
            job.progress = JobProgress::default();
            job.clone()
        };
        self.emit_queue().await;

        let runner = self.clone();
        tokio::spawn(async move {
            if let Err(err) = runner.clone().run_job(job.clone()).await {
                let _ = runner
                    .update_job(job.id, |stored| {
                        if stored.status != JobStatus::Cancelled {
                            stored.status = JobStatus::Failed;
                            stored.error = Some(err.clone());
                            stored.finished_at = Some(Utc::now());
                        }
                    })
                    .await;
                runner.logs.push(Some(job.id), LogLevel::Error, err).await;
                runner.emit_queue().await;
            }
        });

        self.jobs
            .lock()
            .await
            .iter()
            .find(|job| job.id == id)
            .cloned()
            .ok_or_else(|| "Job not found after start".to_string())
    }

    async fn run_job(self: Arc<Self>, job: Job) -> Result<(), String> {
        let tools = ffmpeg::resolve_current_tools(&self.app).await?;
        let built = command_builder::build(&job.operation)?;
        self.logs
            .push(Some(job.id), LogLevel::Info, format!("Running: {}", built.preview))
            .await;

        let mut child = process::spawn_streaming(Some(&self.app), &tools.ffmpeg, &built.args)
            .map_err(|err| format!("Failed to start FFmpeg: {err}"))?;

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let child = Arc::new(Mutex::new(child));
        self.running.lock().await.insert(job.id, child.clone());

        if let Some(stdout) = stdout {
            let progress_self = self.clone();
            let progress_job = job.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    progress_self.handle_progress(&progress_job, line).await;
                }
            });
        }

        if let Some(stderr) = stderr {
            let log_self = self.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    if !line.trim().is_empty() {
                        let level = if line.to_ascii_lowercase().contains("error") {
                            LogLevel::Error
                        } else if line.to_ascii_lowercase().contains("warning") {
                            LogLevel::Warning
                        } else {
                            LogLevel::Debug
                        };
                        log_self.logs.push(Some(job.id), level, line).await;
                    }
                }
            });
        }

        let status = {
            let mut child = child.lock().await;
            process::wait_child(Some(&self.app), &tools.ffmpeg, &mut child).await?
        };
        self.running.lock().await.remove(&job.id);

        if !status.success() {
            return Err(format!("FFmpeg exited with status {status}"));
        }

        self.update_job(job.id, |stored| {
            stored.status = JobStatus::Completed;
            stored.progress.percentage = 100.0;
            stored.finished_at = Some(Utc::now());
        })
        .await?;
        self.logs.push(Some(job.id), LogLevel::Info, "Job completed").await;
        self.emit_queue().await;
        Ok(())
    }

    async fn handle_progress(&self, job: &Job, line: String) {
        let Some((key, value)) = line.split_once('=') else {
            return;
        };

        let mut should_emit = false;
        let _ = self
            .update_job(job.id, |stored| {
                match key {
                    "out_time_ms" => {
                        if let Ok(ms) = value.parse::<f64>() {
                            let current = ms / 1_000_000.0;
                            stored.progress.current_time = Some(current);
                            if let Some(duration) = stored.metadata.as_ref().and_then(|m| m.duration) {
                                if duration > 0.0 {
                                    stored.progress.percentage = ((current / duration) * 100.0).clamp(0.0, 99.9);
                                    let remaining = (duration - current).max(0.0);
                                    stored.progress.eta_seconds = Some(remaining.round() as u64);
                                }
                            }
                            should_emit = true;
                        }
                    }
                    "speed" => {
                        stored.progress.speed = Some(value.to_string());
                        should_emit = true;
                    }
                    "frame" => {
                        stored.progress.current_frame = value.parse().ok();
                        should_emit = true;
                    }
                    "bitrate" => {
                        stored.progress.bitrate = Some(value.to_string());
                        should_emit = true;
                    }
                    "fps" => {
                        stored.progress.fps = value.parse().ok();
                        should_emit = true;
                    }
                    _ => {}
                }
            })
            .await;

        if should_emit {
            self.emit_queue().await;
        }
    }

    async fn update_job<F>(&self, id: Uuid, update: F) -> Result<(), String>
    where
        F: FnOnce(&mut Job),
    {
        let mut jobs = self.jobs.lock().await;
        let job = jobs
            .iter_mut()
            .find(|job| job.id == id)
            .ok_or_else(|| "Job not found".to_string())?;
        update(job);
        Ok(())
    }

    async fn emit_queue(&self) {
        let _ = self.app.emit("queue-updated", self.list().await);
    }
}

fn first_probeable_input(operation: &MediaOperation) -> Option<String> {
    match operation {
        MediaOperation::Compression(options) => Some(options.input.clone()),
        MediaOperation::Convert(options) => Some(options.input.clone()),
        MediaOperation::RemoveAudio(options) => Some(options.input.clone()),
        MediaOperation::AddAudio(options) => Some(options.video_input.clone()),
        MediaOperation::ExtractAudio(options) => Some(options.input.clone()),
        MediaOperation::Trim(options) => Some(options.input.clone()),
        MediaOperation::MultiTrim(options) => Some(options.input.clone()),
        MediaOperation::Merge(options) => options.inputs.first().cloned(),
        MediaOperation::Resize(options) => Some(options.input.clone()),
        MediaOperation::Fps(options) => Some(options.input.clone()),
        MediaOperation::Bitrate(options) => Some(options.input.clone()),
        MediaOperation::AudioConvert(options) => Some(options.input.clone()),
    }
}
