use std::path::{Path, PathBuf};

use sysinfo::System;
use tauri::AppHandle;

use crate::{
    ffmpeg,
    models::{EncoderSupport, GpuInfo, GpuVendor, HardwareSummary},
    process,
    recommendation_engine,
};

pub async fn detect(app: &AppHandle) -> HardwareSummary {
    detect_inner(app, None).await
}

pub async fn detect_with_ffmpeg_path(app: &AppHandle, ffmpeg_path: Option<String>) -> HardwareSummary {
    detect_inner(app, ffmpeg_path.map(PathBuf::from)).await
}

async fn detect_inner(app: &AppHandle, ffmpeg_path: Option<PathBuf>) -> HardwareSummary {
    let mut system = System::new_all();
    system.refresh_all();

    let cpu_name = system
        .cpus()
        .first()
        .map(|cpu| cpu.brand().trim().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());

    let physical_cores = system.physical_core_count().unwrap_or_else(|| system.cpus().len());
    let threads = system.cpus().len();
    let ram_bytes = installed_ram_bytes(app)
        .await
        .unwrap_or_else(|| system.total_memory());
    let os = System::long_os_version()
        .or_else(System::name)
        .unwrap_or_else(|| std::env::consts::OS.to_string());

    let gpus = detect_gpus(app).await;
    let encoders = if let Some(ffmpeg_path) = ffmpeg_path {
        detect_encoders(app, &ffmpeg_path).await
    } else {
        match ffmpeg::resolve_current_tools(app).await {
            Ok(paths) => detect_encoders(app, &paths.ffmpeg).await,
            Err(_) => EncoderSupport::default(),
        }
    };

    let placeholder = HardwareSummary {
        cpu_name,
        physical_cores,
        threads,
        ram_bytes,
        gpus,
        os,
        encoders,
        recommended: crate::models::Recommendation {
            encoder: "libx264".to_string(),
            hardware_acceleration: crate::models::HardwareAcceleration::None,
            codec: crate::models::VideoCodec::H264,
            preset: "medium".to_string(),
            output_format: "mp4".to_string(),
            crf: 23,
            summary: "Recommended: H.264 MP4 for maximum compatibility.".to_string(),
            reasons: Vec::new(),
        },
    };

    let recommended = recommendation_engine::default_recommendation(&placeholder.encoders);
    HardwareSummary {
        recommended,
        ..placeholder
    }
}

async fn installed_ram_bytes(app: &AppHandle) -> Option<u64> {
    if !cfg!(windows) {
        return None;
    }

    let wmic_output = process::run_output(
        Some(app),
        "wmic",
        ["memorychip", "get", "capacity"],
    )
    .await
    .ok()
    .and_then(|output| {
        if output.status.success() {
            sum_memory_capacity_lines(&String::from_utf8_lossy(&output.stdout))
        } else {
            None
        }
    });

    if wmic_output.is_some() {
        return wmic_output;
    }

    process::run_output(
        Some(app),
        "powershell",
        [
            "-NoProfile",
            "-Command",
            "(Get-CimInstance Win32_PhysicalMemory | Measure-Object -Property Capacity -Sum).Sum",
        ],
    )
    .await
    .ok()
    .and_then(|output| {
        if output.status.success() {
            sum_memory_capacity_lines(&String::from_utf8_lossy(&output.stdout))
        } else {
            None
        }
    })
}

fn sum_memory_capacity_lines(text: &str) -> Option<u64> {
    let total = text
        .lines()
        .filter_map(|line| line.trim().parse::<u64>().ok())
        .sum::<u64>();

    if total > 0 {
        Some(total)
    } else {
        None
    }
}

async fn detect_gpus(app: &AppHandle) -> Vec<GpuInfo> {
    let mut names = if cfg!(windows) {
        gpu_names_windows(app).await
    } else {
        Vec::new()
    };

    names.sort();
    names.dedup();

    if names.is_empty() {
        vec![GpuInfo {
            name: "Unknown GPU".to_string(),
            vendor: GpuVendor::Unknown,
        }]
    } else {
        names
            .into_iter()
            .map(|name| GpuInfo {
                vendor: classify_vendor(&name),
                name,
            })
            .collect()
    }
}

async fn gpu_names_windows(app: &AppHandle) -> Vec<String> {
    let mut names = Vec::new();

    if let Ok(output) = process::run_output(
        Some(app),
        "wmic",
        ["path", "win32_VideoController", "get", "name"],
    )
    .await
    {
        let text = String::from_utf8_lossy(&output.stdout);
        names.extend(parse_gpu_name_lines(&text));
    }

    if names.is_empty() {
        if let Ok(output) = process::run_output(
            Some(app),
            "powershell",
            [
                "-NoProfile",
                "-Command",
                "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name",
            ],
        )
        .await
        {
            let text = String::from_utf8_lossy(&output.stdout);
            names.extend(parse_gpu_name_lines(&text));
        }
    }

    names
}

fn parse_gpu_name_lines(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.eq_ignore_ascii_case("name"))
        .map(ToString::to_string)
        .collect()
}

fn classify_vendor(name: &str) -> GpuVendor {
    let lower = name.to_ascii_lowercase();
    if lower.contains("nvidia") || lower.contains("geforce") || lower.contains("rtx") || lower.contains("gtx") {
        GpuVendor::Nvidia
    } else if lower.contains("amd") || lower.contains("radeon") {
        GpuVendor::Amd
    } else if lower.contains("intel") || lower.contains("iris") || lower.contains("uhd") {
        GpuVendor::Intel
    } else {
        GpuVendor::Unknown
    }
}

async fn detect_encoders(app: &AppHandle, ffmpeg_path: &Path) -> EncoderSupport {
    let output = process::run_output(Some(app), ffmpeg_path, ["-hide_banner", "-encoders"]).await;

    let text = output
        .ok()
        .map(|output| String::from_utf8_lossy(&output.stdout).to_string())
        .unwrap_or_default();

    EncoderSupport {
        h264_nvenc: text.contains("h264_nvenc"),
        hevc_nvenc: text.contains("hevc_nvenc"),
        av1_nvenc: text.contains("av1_nvenc"),
        h264_amf: text.contains("h264_amf"),
        hevc_amf: text.contains("hevc_amf"),
        av1_amf: text.contains("av1_amf"),
        h264_qsv: text.contains("h264_qsv"),
        hevc_qsv: text.contains("hevc_qsv"),
        av1_qsv: text.contains("av1_qsv"),
        libx264: text.contains("libx264"),
        libx265: text.contains("libx265"),
        libaom_av1: text.contains("libaom-av1"),
    }
}
