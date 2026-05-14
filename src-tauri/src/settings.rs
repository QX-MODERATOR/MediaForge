use std::path::{Path, PathBuf};

use tauri::AppHandle;

use crate::{
    config,
    models::{AppConfig, HardwareAcceleration, UsagePreference},
};

pub fn set_ffmpeg_executable(app: &AppHandle, ffmpeg_path: String) -> Result<AppConfig, String> {
    let path = PathBuf::from(&ffmpeg_path);
    if !path.exists() {
        return Err("The selected FFmpeg executable does not exist.".to_string());
    }

    let mut config = config::load_config(app)?;
    config.ffmpeg_path = Some(path.to_string_lossy().to_string());
    let ffprobe = ffprobe_next_to(&path).ok_or_else(|| {
        "FFprobe was not found beside the selected FFmpeg executable. Please choose a folder that contains both ffmpeg.exe and ffprobe.exe.".to_string()
    })?;
    config.ffprobe_path = Some(ffprobe.to_string_lossy().to_string());
    config::save_config(app, &config)?;
    Ok(config)
}

pub fn save_first_run_defaults(
    app: &AppHandle,
    preference: UsagePreference,
    preferred_encoder: String,
    preferred_preset: String,
    preferred_crf: u8,
    preferred_output_format: String,
    hardware_acceleration: HardwareAcceleration,
) -> Result<AppConfig, String> {
    let mut config = config::load_config(app)?;
    config.usage_preference = preference;
    config.preferred_encoder = preferred_encoder;
    config.preferred_preset = preferred_preset;
    config.preferred_crf = preferred_crf;
    config.preferred_output_format = preferred_output_format;
    config.hardware_acceleration = hardware_acceleration.clone();
    config.use_hardware_acceleration = hardware_acceleration != HardwareAcceleration::None;
    config.ask_before_overwrite = true;
    config.overwrite = false;
    config.first_run_completed = true;
    config::save_config(app, &config)?;
    Ok(config)
}

pub fn reset_first_run(app: &AppHandle) -> Result<AppConfig, String> {
    let mut config = config::load_config(app)?;
    config.first_run_completed = false;
    config::save_config(app, &config)?;
    Ok(config)
}

fn ffprobe_next_to(ffmpeg_path: &Path) -> Option<PathBuf> {
    let dir = ffmpeg_path.parent()?;
    let filename = if cfg!(windows) { "ffprobe.exe" } else { "ffprobe" };
    let ffprobe = dir.join(filename);
    ffprobe.exists().then_some(ffprobe)
}
