use std::{
    fs,
    io::copy,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU8, Ordering},
        Arc,
    },
};

use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWriteExt},
    task,
};
use zip::ZipArchive;

use crate::{
    config,
    models::AppConfig,
    process,
};

const FFMPEG_WINDOWS_URL: &str = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";

pub async fn download_and_install_windows(app: &AppHandle) -> Result<AppConfig, String> {
    if !cfg!(windows) {
        return Err("Automatic FFmpeg download is currently available for Windows only.".to_string());
    }

    emit_install_progress(app, "Preparing FFmpeg install...", 2);
    let install_dir = default_windows_install_dir();
    let archive_path = install_dir.join("ffmpeg-release-essentials.zip");

    fs::create_dir_all(&install_dir).map_err(|err| {
        format!(
            "Unable to create {}. Choose a manual FFmpeg folder or restart MediaForge as Administrator. Details: {err}",
            install_dir.display()
        )
    })?;

    if archive_path.exists() {
        let _ = fs::remove_file(&archive_path);
    }

    let aria2c = find_aria2c(app)?;
    download_with_aria2c(app, &aria2c, &install_dir, &archive_path).await?;

    let archive_size = fs::metadata(&archive_path)
        .map_err(|err| format!("FFmpeg archive was not created at {}: {err}", archive_path.display()))?
        .len();
    if archive_size == 0 {
        return Err(format!(
            "FFmpeg download finished but the archive is empty: {}",
            archive_path.display()
        ));
    }

    let extracted_dir = install_dir.clone();
    let archive_for_extract = archive_path.clone();
    let app_for_extract = app.clone();
    emit_install_progress(app, "Extracting FFmpeg...", 80);
    let (ffmpeg, ffprobe) = task::spawn_blocking(move || {
        extract_zip(&app_for_extract, &archive_for_extract, &extracted_dir)?;
        find_ffmpeg_pair(&extracted_dir).ok_or_else(|| {
            format!(
                "FFmpeg was downloaded and extracted, but ffmpeg.exe and ffprobe.exe were not found in {}.",
                extracted_dir.display()
            )
        })
    })
    .await
    .map_err(|err| format!("FFmpeg extraction task failed: {err}"))??;

    let _ = tokio::fs::remove_file(&archive_path).await;

    emit_install_progress(app, "Saving FFmpeg settings...", 97);
    let mut cfg = config::load_config(app)?;
    cfg.ffmpeg_path = Some(ffmpeg.to_string_lossy().to_string());
    cfg.ffprobe_path = Some(ffprobe.to_string_lossy().to_string());
    config::save_config(app, &cfg)?;
    emit_install_progress(app, "FFmpeg installed successfully.", 100);
    Ok(cfg)
}

#[allow(dead_code)]
async fn download_with_reqwest(app: &AppHandle, archive_path: &Path) -> Result<(), String> {
    emit_install_progress(app, "Connecting to FFmpeg download...", 6);
    let mut response = reqwest::get(FFMPEG_WINDOWS_URL)
        .await
        .map_err(|err| format!("Unable to download FFmpeg: {err}"))?
        .error_for_status()
        .map_err(|err| format!("FFmpeg download failed: {err}"))?;

    let total_bytes = response.content_length().unwrap_or_default();
    let mut downloaded_bytes = 0_u64;
    let mut last_progress = 6_u8;
    let mut archive = tokio::fs::File::create(&archive_path)
        .await
        .map_err(|err| format!("Unable to save FFmpeg archive to {}: {err}", archive_path.display()))?;

    emit_install_progress(app, "Downloading FFmpeg...", 8);
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|err| format!("Unable to read FFmpeg download: {err}"))?
    {
        archive
            .write_all(&chunk)
            .await
            .map_err(|err| format!("Unable to write FFmpeg archive to {}: {err}", archive_path.display()))?;
        downloaded_bytes += chunk.len() as u64;

        let progress = if total_bytes > 0 {
            8 + ((downloaded_bytes as f64 / total_bytes as f64) * 70.0).round() as u8
        } else {
            (last_progress.saturating_add(1)).min(72)
        }
        .min(78);

        if progress > last_progress {
            last_progress = progress;
            emit_install_progress(app, "Downloading FFmpeg...", progress);
        }
    }
    archive
        .flush()
        .await
        .map_err(|err| format!("Unable to finish writing FFmpeg archive: {err}"))?;
    Ok(())
}

async fn download_with_aria2c(
    app: &AppHandle,
    aria2c: &Path,
    install_dir: &Path,
    archive_path: &Path,
) -> Result<(), String> {
    let output_name = archive_path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "Unable to resolve FFmpeg archive filename.".to_string())?;

    emit_install_progress(app, "Downloading FFmpeg with aria2c at maximum speed...", 8);
    let args = vec![
        "--allow-overwrite=true".to_string(),
        "--auto-file-renaming=false".to_string(),
        "--continue=true".to_string(),
        "--split=16".to_string(),
        "--max-connection-per-server=16".to_string(),
        "--min-split-size=1M".to_string(),
        "--piece-length=1M".to_string(),
        "--disk-cache=64M".to_string(),
        "--file-allocation=none".to_string(),
        "--max-tries=8".to_string(),
        "--retry-wait=2".to_string(),
        "--connect-timeout=10".to_string(),
        "--timeout=30".to_string(),
        "--summary-interval=1".to_string(),
        "--console-log-level=notice".to_string(),
        "--download-result=default".to_string(),
        "--dir".to_string(),
        install_dir.to_string_lossy().to_string(),
        "--out".to_string(),
        output_name.to_string(),
        FFMPEG_WINDOWS_URL.to_string(),
    ];

    let mut child = process::spawn_streaming(Some(app), aria2c, args)
        .map_err(|err| format!("Unable to start aria2c downloader: {err}"))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let progress = Arc::new(AtomicU8::new(8));
    let mut readers = Vec::new();

    if let Some(stdout) = stdout {
        readers.push(tokio::spawn(read_aria2_progress(
            app.clone(),
            stdout,
            Arc::clone(&progress),
        )));
    }
    if let Some(stderr) = stderr {
        readers.push(tokio::spawn(read_aria2_progress(
            app.clone(),
            stderr,
            Arc::clone(&progress),
        )));
    }

    let status = process::wait_child(Some(app), aria2c, &mut child).await?;
    for reader in readers {
        let _ = reader.await;
    }

    if !status.success() {
        return Err(format!("aria2c failed to download FFmpeg: {status}"));
    }

    emit_install_progress(app, "FFmpeg download complete.", 78);
    Ok(())
}

fn default_windows_install_dir() -> PathBuf {
    let system_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    PathBuf::from(format!(r"{system_drive}\MediaForge\FFmpeg"))
}

fn extract_zip(app: &AppHandle, archive_path: &Path, destination: &Path) -> Result<(), String> {
    let archive = fs::File::open(archive_path)
        .map_err(|err| format!("Unable to open FFmpeg archive {}: {err}", archive_path.display()))?;
    let mut zip = ZipArchive::new(archive)
        .map_err(|err| format!("Unable to read FFmpeg archive {}: {err}", archive_path.display()))?;

    let total_entries = zip.len().max(1);
    let mut last_progress = 80_u8;
    for index in 0..zip.len() {
        let mut file = zip
            .by_index(index)
            .map_err(|err| format!("Unable to read FFmpeg archive entry #{index}: {err}"))?;
        let Some(enclosed_name) = file.enclosed_name().map(PathBuf::from) else {
            continue;
        };
        let output_path = destination.join(enclosed_name);

        if file.is_dir() {
            fs::create_dir_all(&output_path)
                .map_err(|err| format!("Unable to create {}: {err}", output_path.display()))?;
            continue;
        }

        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("Unable to create {}: {err}", parent.display()))?;
        }

        let mut output = fs::File::create(&output_path)
            .map_err(|err| format!("Unable to write {}: {err}", output_path.display()))?;
        copy(&mut file, &mut output)
            .map_err(|err| format!("Unable to extract {}: {err}", output_path.display()))?;

        let progress = 80 + (((index + 1) as f64 / total_entries as f64) * 16.0).round() as u8;
        let progress = progress.min(96);
        if progress > last_progress {
            last_progress = progress;
            emit_install_progress(app, "Extracting FFmpeg...", progress);
        }
    }

    Ok(())
}

pub(crate) fn find_ffmpeg_pair(root: &Path) -> Option<(PathBuf, PathBuf)> {
    let mut stack = vec![root.to_path_buf()];
    let ffmpeg_name = exe_name("ffmpeg");
    let ffprobe_name = exe_name("ffprobe");

    while let Some(dir) = stack.pop() {
        let ffmpeg = dir.join(&ffmpeg_name);
        let ffprobe = dir.join(&ffprobe_name);
        if ffmpeg.exists() && ffprobe.exists() {
            return Some((ffmpeg, ffprobe));
        }

        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                }
            }
        }
    }

    None
}

fn find_aria2c(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();

    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("aria2c.exe"));
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("aria2c.exe"));
        }
    }

    if cfg!(debug_assertions) {
        candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("aria2c.exe"));
    }

    candidates
        .into_iter()
        .find(|path| path.is_file())
        .ok_or_else(|| {
            "aria2c.exe was not found in the bundled app resources. Rebuild MediaForge with aria2c.exe included as a Tauri resource, or reinstall the latest MediaForge installer.".to_string()
        })
}

fn exe_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn emit_install_progress(app: &AppHandle, message: &str, progress: u8) {
    let payload = serde_json::json!({
        "message": message,
        "progress": progress.min(100),
    });
    let _ = app.emit_to("splashscreen", "ffmpeg-install-progress", payload.clone());
    let _ = app.emit_to("splashscreen", "startup-progress", payload);
}

async fn read_aria2_progress<R>(app: AppHandle, mut stream: R, last_progress: Arc<AtomicU8>)
where
    R: AsyncRead + Unpin,
{
    let mut buffer = [0_u8; 2048];
    loop {
        let Ok(count) = stream.read(&mut buffer).await else {
            break;
        };
        if count == 0 {
            break;
        }
        let text = String::from_utf8_lossy(&buffer[..count]);
        if let Some(percent) = parse_aria2_percent(&text) {
            let mapped = (8.0 + (percent * 70.0 / 100.0)).round().clamp(8.0, 78.0) as u8;
            let previous = last_progress.load(Ordering::Relaxed);
            if mapped > previous {
                last_progress.store(mapped, Ordering::Relaxed);
                emit_install_progress(&app, "Downloading FFmpeg with aria2c at maximum speed...", mapped);
            }
        }
    }
}

fn parse_aria2_percent(text: &str) -> Option<f32> {
    let percent_index = text.find('%')?;
    let before = &text[..percent_index];
    let value = before
        .chars()
        .rev()
        .take_while(|ch| ch.is_ascii_digit() || *ch == '.')
        .collect::<String>()
        .chars()
        .rev()
        .collect::<String>();
    value.parse::<f32>().ok().map(|value| value.clamp(0.0, 100.0))
}
