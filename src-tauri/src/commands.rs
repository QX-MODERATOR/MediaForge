use std::{path::PathBuf, sync::Arc};

use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

use crate::{
    command_builder, config, errors, ffmpeg_detector, ffmpeg_installer, hardware_detector, process, settings, startup,
    logs::LogLevelFilter,
    models::{
        AdminRequirement, AppConfig, FfmpegStatus, HardwareAcceleration, HardwareSummary, Job,
        JobRequest, LogEntry, Preset, Recommendation, StartupSnapshot, UsagePreference,
    },
    AppState,
};

#[tauri::command]
pub async fn get_ffmpeg_status(app: AppHandle, state: State<'_, AppState>) -> Result<FfmpegStatus, String> {
    Ok(cached_ffmpeg_status(&app, &state).await)
}

#[tauri::command]
pub async fn run_startup_checks(app: AppHandle, state: State<'_, AppState>) -> Result<StartupSnapshot, String> {
    cached_startup_snapshot(&app, &state).await
}

#[tauri::command]
pub async fn complete_startup(app: AppHandle) -> Result<(), String> {
    if let Some(main) = app.get_webview_window("main") {
        main.show().map_err(|err| format!("Unable to show main window: {err}"))?;
        main.set_focus().ok();
        let _ = main.emit("startup-completed", ());
    }
    if let Some(splash) = app.get_webview_window("splashscreen") {
        splash
            .close()
            .map_err(|err| format!("Unable to close splash window: {err}"))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn exit_app(app: AppHandle) -> Result<(), String> {
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn set_ffmpeg_path(
    app: AppHandle,
    state: State<'_, AppState>,
    ffmpeg_path: Option<String>,
    ffprobe_path: Option<String>,
    ffmpeg_folder: Option<String>,
    default_output_folder: Option<String>,
    overwrite: Option<bool>,
    theme: Option<crate::models::ThemeMode>,
    max_parallel_jobs: Option<usize>,
    notifications: Option<bool>,
    save_logs: Option<bool>,
    auto_open_output_folder: Option<bool>,
    hardware_acceleration: Option<HardwareAcceleration>,
    use_hardware_acceleration: Option<bool>,
    preferred_encoder: Option<String>,
    preferred_preset: Option<String>,
    preferred_crf: Option<u8>,
    preferred_output_format: Option<String>,
    ask_before_overwrite: Option<bool>,
    first_run_completed: Option<bool>,
    usage_preference: Option<UsagePreference>,
) -> Result<AppConfig, String> {
    let mut cfg = config::load_config(&app)?;
    if let Some(folder) = ffmpeg_folder {
        let base = PathBuf::from(folder);
        if let Some((ffmpeg, ffprobe)) = ffmpeg_installer::find_ffmpeg_pair(&base) {
            cfg.ffmpeg_path = Some(ffmpeg.to_string_lossy().to_string());
            cfg.ffprobe_path = Some(ffprobe.to_string_lossy().to_string());
        } else {
            cfg.ffmpeg_path = Some(base.join(exe_name("ffmpeg")).to_string_lossy().to_string());
            cfg.ffprobe_path = Some(base.join(exe_name("ffprobe")).to_string_lossy().to_string());
        }
    }
    if ffmpeg_path.is_some() {
        cfg.ffmpeg_path = ffmpeg_path;
    }
    if ffprobe_path.is_some() {
        cfg.ffprobe_path = ffprobe_path;
    }
    if default_output_folder.is_some() {
        cfg.default_output_folder = default_output_folder;
    }
    if let Some(value) = overwrite {
        cfg.overwrite = value;
    }
    if let Some(value) = ask_before_overwrite {
        cfg.ask_before_overwrite = value;
        cfg.overwrite = !value;
    }
    if let Some(value) = theme {
        cfg.theme = value;
    }
    if let Some(value) = max_parallel_jobs {
        cfg.max_parallel_jobs = value.max(1);
    }
    if let Some(value) = notifications {
        cfg.notifications = value;
    }
    if let Some(value) = save_logs {
        cfg.save_logs = value;
    }
    if let Some(value) = auto_open_output_folder {
        cfg.auto_open_output_folder = value;
    }
    if let Some(value) = hardware_acceleration {
        cfg.hardware_acceleration = value;
    }
    if let Some(value) = use_hardware_acceleration {
        cfg.use_hardware_acceleration = value;
    }
    if let Some(value) = preferred_encoder {
        cfg.preferred_encoder = value;
    }
    if let Some(value) = preferred_preset {
        cfg.preferred_preset = value;
    }
    if let Some(value) = preferred_crf {
        cfg.preferred_crf = value.min(51);
    }
    if let Some(value) = preferred_output_format {
        cfg.preferred_output_format = value;
    }
    if let Some(value) = first_run_completed {
        cfg.first_run_completed = value;
    }
    if let Some(value) = usage_preference {
        cfg.usage_preference = value;
    }
    config::save_config(&app, &cfg)?;
    clear_detection_caches(&state).await;
    Ok(cfg)
}

#[tauri::command]
pub async fn set_ffmpeg_executable(
    app: AppHandle,
    state: State<'_, AppState>,
    ffmpeg_path: String,
) -> Result<AppConfig, String> {
    let cfg = settings::set_ffmpeg_executable(&app, ffmpeg_path)?;
    clear_detection_caches(&state).await;
    Ok(cfg)
}

#[tauri::command]
pub async fn download_and_install_ffmpeg(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<AppConfig, String> {
    state
        .logs
        .push(None, crate::models::LogLevel::Info, "Downloading FFmpeg release essentials for Windows...")
        .await;
    let cfg = ffmpeg_installer::download_and_install_windows(&app).await?;
    let snapshot = refresh_startup_caches(&app, &state).await?;
    if !snapshot.ffmpeg.available {
        return Err(snapshot.ffmpeg.warning.unwrap_or_else(|| {
            "FFmpeg was installed, but MediaForge could not verify ffmpeg.exe and ffprobe.exe yet. Please try Detect again.".to_string()
        }));
    }
    emit_startup_snapshot(&app, &snapshot);
    state
        .logs
        .push(
            None,
            crate::models::LogLevel::Info,
            format!(
                "FFmpeg installed at {}",
                cfg.ffmpeg_path.as_deref().unwrap_or("unknown path")
            ),
        )
        .await;
    Ok(cfg)
}

#[tauri::command]
pub async fn get_hardware_summary(app: AppHandle, state: State<'_, AppState>) -> Result<HardwareSummary, String> {
    Ok(cached_hardware_summary(&app, &state).await)
}

#[tauri::command]
pub async fn get_recommendation(
    app: AppHandle,
    state: State<'_, AppState>,
    preference: UsagePreference,
) -> Result<Recommendation, String> {
    let hardware = cached_hardware_summary(&app, &state).await;
    Ok(crate::recommendation_engine::recommend(&hardware, &preference))
}

#[tauri::command]
pub async fn save_first_run_defaults(
    app: AppHandle,
    state: State<'_, AppState>,
    preference: UsagePreference,
    preferred_encoder: String,
    preferred_preset: String,
    preferred_crf: u8,
    preferred_output_format: String,
    hardware_acceleration: HardwareAcceleration,
) -> Result<AppConfig, String> {
    let cfg = settings::save_first_run_defaults(
        &app,
        preference,
        preferred_encoder,
        preferred_preset,
        preferred_crf,
        preferred_output_format,
        hardware_acceleration,
    )?;
    clear_detection_caches(&state).await;
    Ok(cfg)
}

#[tauri::command]
pub async fn reset_first_run_wizard(app: AppHandle, state: State<'_, AppState>) -> Result<AppConfig, String> {
    let cfg = settings::reset_first_run(&app)?;
    clear_detection_caches(&state).await;
    Ok(cfg)
}

#[tauri::command]
pub async fn assess_admin_requirement(
    action: String,
    path: Option<String>,
) -> Result<AdminRequirement, String> {
    Ok(errors::assess_admin_requirement(&action, path.as_deref()))
}

#[tauri::command]
pub async fn restart_as_admin(app: AppHandle) -> Result<(), String> {
    if !cfg!(windows) {
        return Err("Restart as Administrator is only available on Windows.".to_string());
    }
    let exe = std::env::current_exe()
        .map_err(|err| format!("Unable to locate the current app executable: {err}"))?;
    let script = format!(
        "Start-Process -FilePath '{}' -Verb RunAs",
        exe.to_string_lossy().replace('\'', "''")
    );
    let status = process::run_status(Some(&app), "powershell", ["-NoProfile", "-Command", script.as_str()]).await?;
    if !status.success() {
        return Err(format!("Unable to request administrator restart: {status}"));
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn open_url(url: String) -> Result<(), String> {
    tauri_plugin_opener::open_url(url, None::<&str>)
        .map_err(|err| format!("Unable to open link: {err}"))
}

#[tauri::command]
pub async fn probe_media(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<crate::models::MediaMetadata, String> {
    if let Some(metadata) = state.metadata_cache.lock().await.get(&path).cloned() {
        return Ok(metadata);
    }

    let metadata = crate::ffmpeg::probe_media(&app, path.clone()).await?;
    state.metadata_cache.lock().await.insert(path, metadata.clone());
    Ok(metadata)
}

#[tauri::command]
pub async fn create_trim_preview(app: AppHandle, path: String) -> Result<String, String> {
    crate::ffmpeg::create_trim_preview(&app, path).await
}

#[tauri::command]
pub async fn create_trim_frame(app: AppHandle, path: String, seconds: f64) -> Result<String, String> {
    crate::ffmpeg::create_trim_frame(&app, path, seconds).await
}

#[tauri::command]
pub async fn get_process_stats() -> Result<process::ProcessStats, String> {
    Ok(process::stats())
}

#[tauri::command]
pub async fn build_command_preview(request: JobRequest) -> Result<String, String> {
    command_builder::build(&request.operation).map(|built| built.preview)
}

#[tauri::command]
pub async fn add_to_queue(state: State<'_, AppState>, request: JobRequest) -> Result<Job, String> {
    state.queue.add(request).await
}

#[tauri::command]
pub async fn start_job(state: State<'_, AppState>, job_id: Uuid) -> Result<Job, String> {
    Arc::clone(&state.queue).start(job_id).await
}

#[tauri::command]
pub async fn cancel_job(state: State<'_, AppState>, job_id: Uuid) -> Result<(), String> {
    state.queue.cancel(job_id).await
}

#[tauri::command]
pub async fn pause_queue(state: State<'_, AppState>) -> Result<(), String> {
    state.queue.pause().await;
    Ok(())
}

#[tauri::command]
pub async fn resume_queue(state: State<'_, AppState>) -> Result<(), String> {
    state.queue.resume().await;
    Ok(())
}

#[tauri::command]
pub async fn remove_from_queue(state: State<'_, AppState>, job_id: Uuid) -> Result<(), String> {
    state.queue.remove(job_id).await
}

#[tauri::command]
pub async fn get_queue(state: State<'_, AppState>) -> Result<Vec<Job>, String> {
    Ok(state.queue.list().await)
}

#[tauri::command]
pub async fn get_logs(
    state: State<'_, AppState>,
    job_id: Option<Uuid>,
    level: Option<String>,
) -> Result<Vec<LogEntry>, String> {
    Ok(state
        .logs
        .list(job_id, LogLevelFilter::from_optional(level))
        .await)
}

#[tauri::command]
pub async fn clear_logs(state: State<'_, AppState>) -> Result<(), String> {
    state.logs.clear().await;
    Ok(())
}

#[tauri::command]
pub async fn save_logs_to_file(state: State<'_, AppState>) -> Result<(), String> {
    state.logs.save_to_disk().await
}

#[tauri::command]
pub async fn save_preset(
    app: AppHandle,
    state: State<'_, AppState>,
    preset: Preset,
) -> Result<Preset, String> {
    let mut store = state.presets.lock().await;
    let preset = store.save_preset(preset);
    store.save(&app)?;
    Ok(preset)
}

#[tauri::command]
pub async fn update_preset(
    app: AppHandle,
    state: State<'_, AppState>,
    id: Uuid,
    preset: Preset,
) -> Result<Preset, String> {
    let mut store = state.presets.lock().await;
    let preset = store.update_preset(id, preset)?;
    store.save(&app)?;
    Ok(preset)
}

#[tauri::command]
pub async fn delete_preset(
    app: AppHandle,
    state: State<'_, AppState>,
    id: Uuid,
) -> Result<(), String> {
    let mut store = state.presets.lock().await;
    store.delete_preset(id)?;
    store.save(&app)
}

#[tauri::command]
pub async fn list_presets(state: State<'_, AppState>) -> Result<Vec<Preset>, String> {
    Ok(state.presets.lock().await.list())
}

#[tauri::command]
pub async fn export_presets(state: State<'_, AppState>) -> Result<String, String> {
    state.presets.lock().await.export_json()
}

#[tauri::command]
pub async fn import_presets(
    app: AppHandle,
    state: State<'_, AppState>,
    json: String,
) -> Result<Vec<Preset>, String> {
    let mut store = state.presets.lock().await;
    let imported = store.import_json(json)?;
    store.save(&app)?;
    Ok(imported)
}

#[tauri::command]
pub async fn open_output_folder(path: String) -> Result<(), String> {
    let target = PathBuf::from(path);
    let folder = if target.is_dir() {
        target
    } else {
        target
            .parent()
            .map(PathBuf::from)
            .ok_or_else(|| "Unable to resolve output folder".to_string())?
    };
    tauri_plugin_opener::open_path(folder.to_string_lossy().to_string(), None::<&str>)
        .map_err(|err| format!("Unable to open output folder: {err}"))
}

#[tauri::command]
pub async fn open_output_file(path: String) -> Result<(), String> {
    let target = PathBuf::from(path);
    if !target.exists() {
        return Err(format!("Output file does not exist yet: {}", target.display()));
    }

    tauri_plugin_opener::open_path(target.to_string_lossy().to_string(), None::<&str>)
        .map_err(|err| format!("Unable to open output file: {err}"))
}

async fn cached_startup_snapshot(app: &AppHandle, state: &AppState) -> Result<StartupSnapshot, String> {
    if let Some(snapshot) = state.startup_snapshot.lock().await.clone() {
        if snapshot.ffmpeg.available {
            return Ok(snapshot);
        }
    }

    let snapshot = refresh_startup_caches(app, state).await?;
    emit_startup_snapshot(app, &snapshot);
    Ok(snapshot)
}

async fn cached_ffmpeg_status(app: &AppHandle, state: &AppState) -> FfmpegStatus {
    if let Some(status) = state.ffmpeg_status.lock().await.clone() {
        if status.available {
            return status;
        }
    }

    let status = ffmpeg_detector::detect(app).await;
    *state.ffmpeg_status.lock().await = Some(status.clone());
    status
}

async fn cached_hardware_summary(app: &AppHandle, state: &AppState) -> HardwareSummary {
    if let Some(summary) = state.hardware_summary.lock().await.clone() {
        return summary;
    }

    let summary = hardware_detector::detect(app).await;
    *state.hardware_summary.lock().await = Some(summary.clone());
    summary
}

async fn clear_detection_caches(state: &AppState) {
    *state.ffmpeg_status.lock().await = None;
    *state.hardware_summary.lock().await = None;
    *state.startup_snapshot.lock().await = None;
    state.metadata_cache.lock().await.clear();
}

async fn refresh_startup_caches(app: &AppHandle, state: &AppState) -> Result<StartupSnapshot, String> {
    clear_detection_caches(state).await;
    let snapshot = startup::run_checks(app).await?;
    *state.ffmpeg_status.lock().await = Some(snapshot.ffmpeg.clone());
    *state.hardware_summary.lock().await = Some(snapshot.hardware.clone());
    *state.startup_snapshot.lock().await = Some(snapshot.clone());
    Ok(snapshot)
}

fn emit_startup_snapshot(app: &AppHandle, snapshot: &StartupSnapshot) {
    let _ = app.emit("startup-snapshot-updated", snapshot);
}

fn exe_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}
