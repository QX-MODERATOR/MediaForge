mod command_builder;
mod commands;
mod config;
mod errors;
mod ffmpeg;
mod ffmpeg_detector;
mod ffmpeg_installer;
mod hardware_detector;
mod logs;
mod models;
mod presets;
mod process;
mod queue;
mod recommendation_engine;
mod settings;
mod startup;

use std::sync::Arc;

use logs::LogStore;
use models::{FfmpegStatus, HardwareSummary, MediaMetadata, StartupSnapshot};
use queue::QueueManager;
use std::collections::HashMap;
use tauri::Manager;
use tokio::sync::Mutex;

pub struct AppState {
    queue: Arc<QueueManager>,
    logs: Arc<LogStore>,
    presets: Arc<Mutex<presets::PresetStore>>,
    ffmpeg_status: Arc<Mutex<Option<FfmpegStatus>>>,
    hardware_summary: Arc<Mutex<Option<HardwareSummary>>>,
    startup_snapshot: Arc<Mutex<Option<StartupSnapshot>>>,
    metadata_cache: Arc<Mutex<HashMap<String, MediaMetadata>>>,
}

pub fn run() {
    set_windows_app_user_model_id();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_handle = app.handle().clone();
            let logs = Arc::new(LogStore::new(app_handle.clone()));
            let queue = Arc::new(QueueManager::new(app_handle.clone(), logs.clone()));
            let preset_store = presets::PresetStore::load(&app_handle)
                .unwrap_or_else(|_| presets::PresetStore::default());

            app.manage(AppState {
                queue,
                logs,
                presets: Arc::new(Mutex::new(preset_store)),
                ffmpeg_status: Arc::new(Mutex::new(None)),
                hardware_summary: Arc::new(Mutex::new(None)),
                startup_snapshot: Arc::new(Mutex::new(None)),
                metadata_cache: Arc::new(Mutex::new(HashMap::new())),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_ffmpeg_status,
            commands::run_startup_checks,
            commands::complete_startup,
            commands::exit_app,
            commands::set_ffmpeg_path,
            commands::set_ffmpeg_executable,
            commands::download_and_install_ffmpeg,
            commands::get_hardware_summary,
            commands::get_recommendation,
            commands::get_process_stats,
            commands::save_first_run_defaults,
            commands::reset_first_run_wizard,
            commands::assess_admin_requirement,
            commands::restart_as_admin,
            commands::open_url,
            commands::probe_media,
            commands::create_trim_preview,
            commands::create_trim_frame,
            commands::build_command_preview,
            commands::add_to_queue,
            commands::start_job,
            commands::cancel_job,
            commands::pause_queue,
            commands::resume_queue,
            commands::remove_from_queue,
            commands::get_queue,
            commands::get_logs,
            commands::clear_logs,
            commands::save_logs_to_file,
            commands::save_preset,
            commands::update_preset,
            commands::delete_preset,
            commands::list_presets,
            commands::export_presets,
            commands::import_presets,
            commands::open_output_folder,
            commands::open_output_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running MediaForge");
}

#[cfg(target_os = "windows")]
fn set_windows_app_user_model_id() {
    use windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;

    let app_id = "com.mediaforge.desktop"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect::<Vec<u16>>();
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(app_id.as_ptr());
    }
}

#[cfg(not(target_os = "windows"))]
fn set_windows_app_user_model_id() {}
