use std::{
    ffi::{OsStr, OsString},
    process::{Command as StdCommand, ExitStatus, Output, Stdio},
    sync::atomic::{AtomicUsize, Ordering},
};

use chrono::Utc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::process::{Child, Command};
use uuid::Uuid;

use crate::models::{LogEntry, LogLevel};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static FFMPEG_STARTED: AtomicUsize = AtomicUsize::new(0);
static FFPROBE_STARTED: AtomicUsize = AtomicUsize::new(0);
static HELPER_STARTED: AtomicUsize = AtomicUsize::new(0);

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessStats {
    pub ffmpeg_started: usize,
    pub ffprobe_started: usize,
    pub helper_started: usize,
}

pub fn hidden_command(program: impl AsRef<OsStr>) -> Command {
    let mut cmd = StdCommand::new(program);

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    Command::from(cmd)
}

pub async fn run_output<I, S>(
    app: Option<&AppHandle>,
    program: impl AsRef<OsStr>,
    args: I,
) -> Result<Output, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    let program = program.as_ref().to_os_string();
    let args = collect_args(args);
    log_start(app, &program, &args);

    let output = hidden_command(&program)
        .args(&args)
        .output()
        .await
        .map_err(|err| format!("Failed to run {}: {err}", display_os(&program)))?;

    log_exit(app, &program, output.status);
    Ok(output)
}

pub async fn run_status<I, S>(
    app: Option<&AppHandle>,
    program: impl AsRef<OsStr>,
    args: I,
) -> Result<ExitStatus, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    let program = program.as_ref().to_os_string();
    let args = collect_args(args);
    log_start(app, &program, &args);

    let status = hidden_command(&program)
        .args(&args)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await
        .map_err(|err| format!("Failed to run {}: {err}", display_os(&program)))?;

    log_exit(app, &program, status);
    Ok(status)
}

pub fn spawn_streaming<I, S>(
    app: Option<&AppHandle>,
    program: impl AsRef<OsStr>,
    args: I,
) -> Result<Child, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    let program = program.as_ref().to_os_string();
    let args = collect_args(args);
    log_start(app, &program, &args);

    hidden_command(&program)
        .args(&args)
        .spawn()
        .map_err(|err| format!("Failed to start {}: {err}", display_os(&program)))
}

pub async fn wait_child(
    app: Option<&AppHandle>,
    program: impl AsRef<OsStr>,
    child: &mut Child,
) -> Result<ExitStatus, String> {
    let program = program.as_ref().to_os_string();
    let status = child
        .wait()
        .await
        .map_err(|err| format!("Failed to wait for {}: {err}", display_os(&program)))?;
    log_exit(app, &program, status);
    Ok(status)
}

pub async fn kill_process(child: &mut Child) -> Result<(), String> {
    child
        .kill()
        .await
        .map_err(|err| format!("Unable to stop process: {err}"))
}

pub fn stats() -> ProcessStats {
    ProcessStats {
        ffmpeg_started: FFMPEG_STARTED.load(Ordering::Relaxed),
        ffprobe_started: FFPROBE_STARTED.load(Ordering::Relaxed),
        helper_started: HELPER_STARTED.load(Ordering::Relaxed),
    }
}

fn collect_args<I, S>(args: I) -> Vec<OsString>
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    args.into_iter()
        .map(|arg| arg.as_ref().to_os_string())
        .collect()
}

fn log_start(app: Option<&AppHandle>, program: &OsStr, args: &[OsString]) {
    increment_counter(program);
    emit_process_log(
        app,
        LogLevel::Debug,
        format!(
            "Process started: {} {} | counters: ffmpeg={}, ffprobe={}, helper={}",
            display_os(program),
            args.iter()
                .map(|arg| quote_arg(&arg.to_string_lossy()))
                .collect::<Vec<_>>()
                .join(" "),
            FFMPEG_STARTED.load(Ordering::Relaxed),
            FFPROBE_STARTED.load(Ordering::Relaxed),
            HELPER_STARTED.load(Ordering::Relaxed),
        ),
    );
}

fn log_exit(app: Option<&AppHandle>, program: &OsStr, status: ExitStatus) {
    emit_process_log(
        app,
        if status.success() { LogLevel::Debug } else { LogLevel::Warning },
        format!("Process exited: {} -> {}", display_os(program), status),
    );
}

fn increment_counter(program: &OsStr) {
    let name = display_os(program).to_ascii_lowercase();
    if name.contains("ffprobe") {
        FFPROBE_STARTED.fetch_add(1, Ordering::Relaxed);
    } else if name.contains("ffmpeg") {
        FFMPEG_STARTED.fetch_add(1, Ordering::Relaxed);
    } else {
        HELPER_STARTED.fetch_add(1, Ordering::Relaxed);
    }
}

fn emit_process_log(app: Option<&AppHandle>, level: LogLevel, message: String) {
    let Some(app) = app else {
        return;
    };

    if let Some(state) = app.try_state::<crate::AppState>() {
        let logs = state.logs.clone();
        tauri::async_runtime::spawn(async move {
            logs.push(None, level, message).await;
        });
        return;
    }

    let entry = LogEntry {
        id: Uuid::new_v4(),
        job_id: None,
        level,
        message,
        created_at: Utc::now(),
    };
    let _ = app.emit("log-appended", &entry);
}

fn display_os(value: &OsStr) -> String {
    value.to_string_lossy().to_string()
}

fn quote_arg(value: &str) -> String {
    if value.chars().any(|ch| ch.is_whitespace() || ch == '"' || ch == '\'') {
        format!("\"{}\"", value.replace('"', "\\\""))
    } else {
        value.to_string()
    }
}
