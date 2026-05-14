use std::{fs, path::PathBuf};

use tauri::{AppHandle, Manager};

use crate::models::AppConfig;

pub fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|err| format!("Unable to resolve app config directory: {err}"))?;
    fs::create_dir_all(&dir).map_err(|err| format!("Unable to create config directory: {err}"))?;
    Ok(dir)
}

pub fn data_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join(name))
}

pub fn load_config(app: &AppHandle) -> Result<AppConfig, String> {
    let path = data_file(app, "config.json")?;
    if !path.exists() {
        return Ok(AppConfig::default());
    }

    let text = fs::read_to_string(&path)
        .map_err(|err| format!("Unable to read {}: {err}", path.display()))?;
    serde_json::from_str(&text).map_err(|err| format!("Invalid config JSON: {err}"))
}

pub fn save_config(app: &AppHandle, config: &AppConfig) -> Result<(), String> {
    let path = data_file(app, "config.json")?;
    let text = serde_json::to_string_pretty(config)
        .map_err(|err| format!("Unable to serialize config: {err}"))?;
    fs::write(&path, text).map_err(|err| format!("Unable to write {}: {err}", path.display()))
}
