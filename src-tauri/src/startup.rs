use std::time::Duration;

use tauri::{AppHandle, Emitter};

use crate::{config, ffmpeg, hardware_detector, models::StartupSnapshot, recommendation_engine};

pub async fn run_checks(app: &AppHandle) -> Result<StartupSnapshot, String> {
    emit_progress(app, "Checking FFmpeg...", 18);
    let ffmpeg = ffmpeg::detect(app).await;

    emit_progress(app, "Checking hardware...", 48);
    let hardware = hardware_detector::detect_with_ffmpeg_path(app, ffmpeg.ffmpeg_path.clone()).await;

    emit_progress(app, "Loading presets...", 72);
    tokio::time::sleep(Duration::from_millis(120)).await;

    let config = config::load_config(app)?;
    let recommendation = recommendation_engine::recommend(&hardware, &config.usage_preference);

    emit_progress(app, "Starting app...", 100);
    Ok(StartupSnapshot {
        first_run: !config.first_run_completed,
        ffmpeg,
        hardware,
        recommendation,
        config,
    })
}

pub fn emit_progress(app: &AppHandle, message: &str, progress: u8) {
    let _ = app.emit_to(
        "splashscreen",
        "startup-progress",
        serde_json::json!({
            "message": message,
            "progress": progress
        }),
    );
}
