use std::fs;

use chrono::Utc;
use tauri::AppHandle;
use uuid::Uuid;

use crate::{config, models::Preset};

#[derive(Default)]
pub struct PresetStore {
    presets: Vec<Preset>,
}

impl PresetStore {
    pub fn load(app: &AppHandle) -> Result<Self, String> {
        let path = config::data_file(app, "presets.json")?;
        if !path.exists() {
            return Ok(Self::default());
        }
        let text = fs::read_to_string(&path)
            .map_err(|err| format!("Unable to read presets file: {err}"))?;
        let presets = serde_json::from_str(&text)
            .map_err(|err| format!("Unable to parse presets file: {err}"))?;
        Ok(Self { presets })
    }

    pub fn save(&self, app: &AppHandle) -> Result<(), String> {
        let path = config::data_file(app, "presets.json")?;
        let text = serde_json::to_string_pretty(&self.presets)
            .map_err(|err| format!("Unable to serialize presets: {err}"))?;
        fs::write(&path, text).map_err(|err| format!("Unable to save presets: {err}"))
    }

    pub fn list(&self) -> Vec<Preset> {
        self.presets.clone()
    }

    pub fn save_preset(&mut self, mut preset: Preset) -> Preset {
        let now = Utc::now();
        preset.id = Uuid::new_v4();
        preset.created_at = now;
        preset.updated_at = now;
        self.presets.push(preset.clone());
        preset
    }

    pub fn update_preset(&mut self, id: Uuid, mut preset: Preset) -> Result<Preset, String> {
        let existing = self
            .presets
            .iter_mut()
            .find(|item| item.id == id)
            .ok_or_else(|| "Preset not found".to_string())?;
        preset.id = id;
        preset.created_at = existing.created_at;
        preset.updated_at = Utc::now();
        *existing = preset.clone();
        Ok(preset)
    }

    pub fn delete_preset(&mut self, id: Uuid) -> Result<(), String> {
        let old_len = self.presets.len();
        self.presets.retain(|preset| preset.id != id);
        if self.presets.len() == old_len {
            Err("Preset not found".to_string())
        } else {
            Ok(())
        }
    }

    pub fn import_json(&mut self, json: String) -> Result<Vec<Preset>, String> {
        let mut imported: Vec<Preset> =
            serde_json::from_str(&json).map_err(|err| format!("Invalid preset JSON: {err}"))?;
        let now = Utc::now();
        for preset in &mut imported {
            preset.id = Uuid::new_v4();
            preset.created_at = now;
            preset.updated_at = now;
        }
        self.presets.extend(imported.clone());
        Ok(imported)
    }

    pub fn export_json(&self) -> Result<String, String> {
        serde_json::to_string_pretty(&self.presets)
            .map_err(|err| format!("Unable to serialize presets: {err}"))
    }
}
