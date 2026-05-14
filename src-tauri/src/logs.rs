use std::{fs, sync::Arc};

use chrono::Utc;
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::{
    config,
    models::{LogEntry, LogLevel},
};

#[derive(Clone)]
pub struct LogStore {
    app: AppHandle,
    entries: Arc<Mutex<Vec<LogEntry>>>,
}

impl LogStore {
    pub fn new(app: AppHandle) -> Self {
        Self {
            app,
            entries: Arc::new(Mutex::new(Vec::new())),
        }
    }

    pub async fn push(&self, job_id: Option<Uuid>, level: LogLevel, message: impl Into<String>) {
        let entry = LogEntry {
            id: Uuid::new_v4(),
            job_id,
            level,
            message: message.into(),
            created_at: Utc::now(),
        };

        self.entries.lock().await.push(entry.clone());
        let _ = self.app.emit("log-appended", &entry);
    }

    pub async fn list(&self, job_id: Option<Uuid>, level: Option<LogLevelFilter>) -> Vec<LogEntry> {
        self.entries
            .lock()
            .await
            .iter()
            .filter(|entry| job_id.map(|id| entry.job_id == Some(id)).unwrap_or(true))
            .filter(|entry| level.as_ref().map(|level| level.matches(&entry.level)).unwrap_or(true))
            .cloned()
            .collect()
    }

    pub async fn clear(&self) {
        self.entries.lock().await.clear();
        let _ = self.app.emit("logs-cleared", ());
    }

    pub async fn save_to_disk(&self) -> Result<(), String> {
        let path = config::data_file(&self.app, "logs.json")?;
        let text = serde_json::to_string_pretty(&*self.entries.lock().await)
            .map_err(|err| format!("Unable to serialize logs: {err}"))?;
        fs::write(&path, text).map_err(|err| format!("Unable to save logs: {err}"))
    }
}

#[derive(Debug, Clone)]
pub enum LogLevelFilter {
    Info,
    Warning,
    Error,
    Debug,
}

impl LogLevelFilter {
    pub fn from_optional(value: Option<String>) -> Option<Self> {
        match value?.as_str() {
            "info" => Some(Self::Info),
            "warning" => Some(Self::Warning),
            "error" => Some(Self::Error),
            "debug" => Some(Self::Debug),
            _ => None,
        }
    }

    fn matches(&self, level: &LogLevel) -> bool {
        matches!(
            (self, level),
            (Self::Info, LogLevel::Info)
                | (Self::Warning, LogLevel::Warning)
                | (Self::Error, LogLevel::Error)
                | (Self::Debug, LogLevel::Debug)
        )
    }
}
