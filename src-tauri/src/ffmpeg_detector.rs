use tauri::AppHandle;

use crate::{ffmpeg, models::FfmpegStatus};

pub async fn detect(app: &AppHandle) -> FfmpegStatus {
    ffmpeg::detect(app).await
}
