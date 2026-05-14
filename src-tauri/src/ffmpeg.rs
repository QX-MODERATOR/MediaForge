use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
};

use serde::Deserialize;
use tauri::{AppHandle, Manager};

use crate::{
    config,
    ffmpeg_installer,
    models::{FfmpegStatus, HardwareAcceleration, MediaMetadata, MediaStream},
    process,
};

#[derive(Debug, Clone)]
pub struct ToolPaths {
    pub ffmpeg: PathBuf,
    pub ffprobe: PathBuf,
    pub source: String,
}

pub async fn detect(app: &AppHandle) -> FfmpegStatus {
    let mut config = config::load_config(app).unwrap_or_default();
    let paths = resolve_tools(app, &config).await;

    match paths {
        Some(paths) => {
            let resolved_ffmpeg = paths.ffmpeg.to_string_lossy().to_string();
            let resolved_ffprobe = paths.ffprobe.to_string_lossy().to_string();
            if config.ffmpeg_path.as_deref() != Some(resolved_ffmpeg.as_str())
                || config.ffprobe_path.as_deref() != Some(resolved_ffprobe.as_str())
            {
                config.ffmpeg_path = Some(resolved_ffmpeg.clone());
                config.ffprobe_path = Some(resolved_ffprobe.clone());
                let _ = config::save_config(app, &config);
            }

            let ffmpeg_version = first_version_line(app, &paths.ffmpeg).await;
            let ffprobe_version = first_version_line(app, &paths.ffprobe).await;
            let hardware = detect_hardware(app, &paths.ffmpeg).await;
            FfmpegStatus {
                ffmpeg_path: Some(resolved_ffmpeg),
                ffprobe_path: Some(resolved_ffprobe),
                ffmpeg_version,
                ffprobe_version,
                available: true,
                source: Some(paths.source),
                hardware,
                config,
                warning: None,
            }
        }
        None => FfmpegStatus {
            ffmpeg_path: config.ffmpeg_path.clone(),
            ffprobe_path: config.ffprobe_path.clone(),
            ffmpeg_version: None,
            ffprobe_version: None,
            available: false,
            source: None,
            hardware: vec![HardwareAcceleration::None],
            config,
            warning: Some("FFmpeg and FFprobe were not found. Install FFmpeg, add it to PATH, or choose a folder in Settings.".to_string()),
        },
    }
}

pub async fn resolve_current_tools(app: &AppHandle) -> Result<ToolPaths, String> {
    let config = config::load_config(app)?;
    resolve_tools(app, &config)
        .await
        .ok_or_else(|| "FFmpeg is not configured or available on PATH".to_string())
}

async fn resolve_tools(app: &AppHandle, config: &crate::models::AppConfig) -> Option<ToolPaths> {
    if let (Some(ffmpeg), Some(ffprobe)) = (&config.ffmpeg_path, &config.ffprobe_path) {
        let ffmpeg = PathBuf::from(ffmpeg);
        let ffprobe = PathBuf::from(ffprobe);
        if executable_works(app, &ffmpeg).await && executable_works(app, &ffprobe).await {
            return Some(ToolPaths {
                ffmpeg,
                ffprobe,
                source: "Configured path".to_string(),
            });
        }
    }

    if let Some(paths) = known_windows_portable_tools(app).await {
        return Some(paths);
    }

    for folder in configured_search_roots(config) {
        if let Some(paths) = recursive_folder_tools(app, &folder, "Configured folder").await {
            return Some(paths);
        }
    }

    if let Some(paths) = portable_install_tools(app).await {
        return Some(paths);
    }

    if let Some(paths) = bundled_tools(app).await {
        return Some(paths);
    }

    let ffmpeg_name = exe_name("ffmpeg");
    let ffprobe_name = exe_name("ffprobe");
    if executable_works(app, Path::new(&ffmpeg_name)).await && executable_works(app, Path::new(&ffprobe_name)).await {
        return Some(ToolPaths {
            ffmpeg: PathBuf::from(ffmpeg_name),
            ffprobe: PathBuf::from(ffprobe_name),
            source: "PATH".to_string(),
        });
    }

    None
}

async fn known_windows_portable_tools(app: &AppHandle) -> Option<ToolPaths> {
    if !cfg!(windows) {
        return None;
    }

    let mut roots = Vec::new();
    if let Ok(system_drive) = std::env::var("SystemDrive") {
        roots.push(PathBuf::from(format!(r"{system_drive}\MediaForge\FFmpeg")));
    }
    roots.push(PathBuf::from(r"C:\MediaForge\FFmpeg"));

    for root in roots {
        if let Some(paths) = exact_windows_portable_tools(app, &root).await {
            return Some(paths);
        }
        if let Some(paths) = recursive_folder_tools(app, &root, "Portable install").await {
            return Some(paths);
        }
    }

    None
}

async fn exact_windows_portable_tools(app: &AppHandle, root: &Path) -> Option<ToolPaths> {
    let entries = fs::read_dir(root).ok()?;
    for entry in entries.flatten() {
        let bin = entry.path().join("bin");
        if let Some(paths) = folder_tools(app, &bin, "Portable install").await {
            return Some(paths);
        }
    }
    None
}

async fn bundled_tools(app: &AppHandle) -> Option<ToolPaths> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("ffmpeg"));
            candidates.push(dir.join("bin"));
        }
    }
    if let Ok(resource) = app.path().resource_dir() {
        candidates.push(resource.join("ffmpeg"));
        candidates.push(resource.join("bin"));
    }

    for candidate in candidates {
        if let Some(paths) = folder_tools(app, &candidate, "Bundled binaries").await {
            return Some(paths);
        }
    }

    None
}

async fn portable_install_tools(app: &AppHandle) -> Option<ToolPaths> {
    let system_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    let candidates = [
        PathBuf::from(format!(r"{system_drive}\MediaForge\FFmpeg")),
        PathBuf::from(format!(r"{system_drive}\MediaForge")),
    ];

    for candidate in candidates {
        if let Some(paths) = recursive_folder_tools(app, &candidate, "Portable install").await {
            return Some(paths);
        }
    }

    None
}

async fn recursive_folder_tools(app: &AppHandle, folder: &Path, source: &str) -> Option<ToolPaths> {
    let (ffmpeg, ffprobe) = ffmpeg_installer::find_ffmpeg_pair(folder)?;
    if executable_works(app, &ffmpeg).await && executable_works(app, &ffprobe).await {
        Some(ToolPaths {
            ffmpeg,
            ffprobe,
            source: source.to_string(),
        })
    } else {
        None
    }
}

async fn folder_tools(app: &AppHandle, folder: &Path, source: &str) -> Option<ToolPaths> {
    let ffmpeg = folder.join(exe_name("ffmpeg"));
    let ffprobe = folder.join(exe_name("ffprobe"));
    if executable_works(app, &ffmpeg).await && executable_works(app, &ffprobe).await {
        Some(ToolPaths {
            ffmpeg,
            ffprobe,
            source: source.to_string(),
        })
    } else {
        None
    }
}

fn configured_search_roots(config: &crate::models::AppConfig) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    for value in [&config.ffmpeg_path, &config.ffprobe_path].into_iter().flatten() {
        let path = PathBuf::from(value);
        roots.push(path.clone());
        if let Some(parent) = path.parent() {
            roots.push(parent.to_path_buf());
            if let Some(grandparent) = parent.parent() {
                roots.push(grandparent.to_path_buf());
            }
        }
    }
    roots
}

fn exe_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

async fn executable_works(app: &AppHandle, path: &Path) -> bool {
    process::run_status(Some(app), path, ["-version"])
        .await
        .map(|status| status.success())
        .unwrap_or(false)
}

async fn first_version_line(app: &AppHandle, path: &Path) -> Option<String> {
    let output = process::run_output(Some(app), path, ["-version"]).await.ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines().next().map(|line| line.trim().to_string())
}

async fn detect_hardware(app: &AppHandle, ffmpeg: &Path) -> Vec<HardwareAcceleration> {
    let mut hardware = vec![HardwareAcceleration::None];
    let output = process::run_output(Some(app), ffmpeg, ["-hide_banner", "-encoders"]).await;
    if let Ok(output) = output {
        let text = String::from_utf8_lossy(&output.stdout);
        if text.contains("h264_nvenc") || text.contains("hevc_nvenc") {
            hardware.push(HardwareAcceleration::NvidiaNvenc);
        }
        if text.contains("h264_qsv") || text.contains("hevc_qsv") {
            hardware.push(HardwareAcceleration::IntelQuickSync);
        }
        if text.contains("h264_amf") || text.contains("hevc_amf") {
            hardware.push(HardwareAcceleration::AmdAmf);
        }
    }
    hardware
}

pub async fn probe_media(app: &AppHandle, path: String) -> Result<MediaMetadata, String> {
    let tools = resolve_current_tools(app).await?;
    let output = process::run_output(
        Some(app),
        &tools.ffprobe,
        [
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &path,
        ],
    )
    .await
    .map_err(|err| format!("Failed to run ffprobe: {err}"))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }

    let parsed: FfprobeOutput = serde_json::from_slice(&output.stdout)
        .map_err(|err| format!("Failed to parse ffprobe JSON: {err}"))?;
    Ok(parsed.into_metadata(path))
}

pub async fn create_trim_preview(app: &AppHandle, path: String) -> Result<String, String> {
    let input = PathBuf::from(&path);
    if !input.exists() {
        return Err(format!("Input file does not exist: {path}"));
    }

    let tools = resolve_current_tools(app).await?;
    let preview_dir = config::config_dir(app)?.join("trim-previews");
    fs::create_dir_all(&preview_dir)
        .map_err(|err| format!("Unable to create trim preview folder {}: {err}", preview_dir.display()))?;

    let preview_path = preview_dir.join(format!("{}.mp4", preview_cache_key(&input)));
    if preview_path.exists() && preview_path.metadata().map(|metadata| metadata.len() > 0).unwrap_or(false) {
        return Ok(preview_path.to_string_lossy().to_string());
    }

    let tmp_path = preview_path.with_extension("tmp.mp4");
    let tmp_output = tmp_path.to_string_lossy().to_string();
    let _ = fs::remove_file(&tmp_path);

    let output = process::run_output(
        Some(app),
        &tools.ffmpeg,
        [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            &path,
            "-map",
            "0:v:0",
            "-an",
            "-vf",
            "scale=-2:720:force_original_aspect_ratio=decrease,format=yuv420p",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "28",
            "-movflags",
            "+faststart",
            tmp_output.as_str(),
        ],
    )
    .await?;

    if !output.status.success() {
        let message = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let _ = fs::remove_file(&tmp_path);
        return Err(if message.is_empty() {
            format!("FFmpeg could not create a preview for {path}.")
        } else {
            message
        });
    }

    let _ = fs::remove_file(&preview_path);
    fs::rename(&tmp_path, &preview_path)
        .map_err(|err| format!("Unable to save trim preview {}: {err}", preview_path.display()))?;
    Ok(preview_path.to_string_lossy().to_string())
}

pub async fn create_trim_frame(app: &AppHandle, path: String, seconds: f64) -> Result<String, String> {
    let input = PathBuf::from(&path);
    if !input.exists() {
        return Err(format!("Input file does not exist: {path}"));
    }

    let safe_seconds = if seconds.is_finite() {
        seconds.max(0.0)
    } else {
        0.0
    };
    let frame_ms = ((safe_seconds * 4.0).round() / 4.0 * 1000.0).round() as u64;
    let tools = resolve_current_tools(app).await?;
    let frame_dir = config::config_dir(app)?
        .join("trim-previews")
        .join("frames")
        .join(preview_cache_key(&input));
    fs::create_dir_all(&frame_dir)
        .map_err(|err| format!("Unable to create trim frame folder {}: {err}", frame_dir.display()))?;

    let frame_path = frame_dir.join(format!("{frame_ms:012}.jpg"));
    if frame_path.exists() && frame_path.metadata().map(|metadata| metadata.len() > 0).unwrap_or(false) {
        return Ok(frame_path.to_string_lossy().to_string());
    }

    let tmp_path = frame_path.with_extension("tmp.jpg");
    let tmp_output = tmp_path.to_string_lossy().to_string();
    let seek_time = format!("{:.3}", frame_ms as f64 / 1000.0);
    let _ = fs::remove_file(&tmp_path);

    let output = process::run_output(
        Some(app),
        &tools.ffmpeg,
        [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            seek_time.as_str(),
            "-i",
            &path,
            "-map",
            "0:v:0",
            "-frames:v",
            "1",
            "-vf",
            "scale=-2:720:force_original_aspect_ratio=decrease",
            "-q:v",
            "3",
            tmp_output.as_str(),
        ],
    )
    .await?;

    if !output.status.success() {
        let message = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let _ = fs::remove_file(&tmp_path);
        return Err(if message.is_empty() {
            format!("FFmpeg could not create a preview frame for {path}.")
        } else {
            message
        });
    }

    let _ = fs::remove_file(&frame_path);
    fs::rename(&tmp_path, &frame_path)
        .map_err(|err| format!("Unable to save trim frame {}: {err}", frame_path.display()))?;
    Ok(frame_path.to_string_lossy().to_string())
}

fn preview_cache_key(input: &Path) -> String {
    let mut hasher = DefaultHasher::new();
    input.to_string_lossy().hash(&mut hasher);
    if let Ok(metadata) = input.metadata() {
        metadata.len().hash(&mut hasher);
        if let Ok(modified) = metadata.modified() {
            modified.hash(&mut hasher);
        }
    }
    format!("{:016x}", hasher.finish())
}

#[derive(Debug, Deserialize)]
struct FfprobeOutput {
    streams: Option<Vec<FfprobeStream>>,
    format: Option<FfprobeFormat>,
}

#[derive(Debug, Deserialize)]
struct FfprobeFormat {
    format_name: Option<String>,
    duration: Option<String>,
    size: Option<String>,
    bit_rate: Option<String>,
}

#[derive(Debug, Deserialize)]
struct FfprobeStream {
    index: Option<u32>,
    codec_name: Option<String>,
    codec_type: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    bit_rate: Option<String>,
    r_frame_rate: Option<String>,
    avg_frame_rate: Option<String>,
    channels: Option<u32>,
    sample_rate: Option<String>,
    tags: Option<std::collections::HashMap<String, String>>,
}

impl FfprobeOutput {
    fn into_metadata(self, path: String) -> MediaMetadata {
        let streams = self.streams.unwrap_or_default();
        let video = streams.iter().find(|stream| stream.codec_type.as_deref() == Some("video"));
        let audio = streams.iter().find(|stream| stream.codec_type.as_deref() == Some("audio"));
        let format = self.format;
        let stream_rows = streams
            .iter()
            .map(|stream| MediaStream {
                index: stream.index.unwrap_or_default(),
                codec_type: stream.codec_type.clone(),
                codec_name: stream.codec_name.clone(),
                language: stream.tags.as_ref().and_then(|tags| tags.get("language").cloned()),
                title: stream.tags.as_ref().and_then(|tags| tags.get("title").cloned()),
            })
            .collect();

        MediaMetadata {
            filename: Path::new(&path)
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_else(|| path.clone()),
            path,
            duration: format.as_ref().and_then(|f| parse_f64(f.duration.as_deref())),
            size: format.as_ref().and_then(|f| parse_u64(f.size.as_deref())),
            format: format.as_ref().and_then(|f| f.format_name.clone()),
            video_codec: video.and_then(|v| v.codec_name.clone()),
            audio_codec: audio.and_then(|a| a.codec_name.clone()),
            width: video.and_then(|v| v.width),
            height: video.and_then(|v| v.height),
            bitrate: video
                .and_then(|v| parse_u64(v.bit_rate.as_deref()))
                .or_else(|| format.as_ref().and_then(|f| parse_u64(f.bit_rate.as_deref()))),
            fps: video.and_then(|v| {
                parse_ratio(v.avg_frame_rate.as_deref()).or_else(|| parse_ratio(v.r_frame_rate.as_deref()))
            }),
            audio_channels: audio.and_then(|a| a.channels),
            sample_rate: audio.and_then(|a| parse_u32(a.sample_rate.as_deref())),
            streams: stream_rows,
        }
    }
}

fn parse_u64(value: Option<&str>) -> Option<u64> {
    value?.parse().ok()
}

fn parse_u32(value: Option<&str>) -> Option<u32> {
    value?.parse().ok()
}

fn parse_f64(value: Option<&str>) -> Option<f64> {
    value?.parse().ok()
}

fn parse_ratio(value: Option<&str>) -> Option<f64> {
    let value = value?;
    if value == "0/0" {
        return None;
    }
    let (num, den) = value.split_once('/')?;
    let num: f64 = num.parse().ok()?;
    let den: f64 = den.parse().ok()?;
    if den == 0.0 {
        None
    } else {
        Some(num / den)
    }
}
