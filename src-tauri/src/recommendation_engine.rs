use crate::models::{
    EncoderSupport, HardwareAcceleration, HardwareSummary, Recommendation, UsagePreference,
    VideoCodec,
};

pub fn recommend(hardware: &HardwareSummary, preference: &UsagePreference) -> Recommendation {
    let encoders = &hardware.encoders;
    match preference {
        UsagePreference::FastestProcessing => fastest_recommendation(encoders),
        UsagePreference::SmallestFileSize => smallest_file_recommendation(encoders),
        UsagePreference::BestQuality => best_quality_recommendation(encoders),
        UsagePreference::BestCompatibility => compatibility_recommendation(encoders),
    }
}

pub fn default_recommendation(encoders: &EncoderSupport) -> Recommendation {
    fastest_recommendation(encoders)
}

fn fastest_recommendation(encoders: &EncoderSupport) -> Recommendation {
    if encoders.h264_nvenc || encoders.hevc_nvenc || encoders.av1_nvenc {
        Recommendation {
            encoder: if encoders.hevc_nvenc { "hevc_nvenc" } else { "h264_nvenc" }.to_string(),
            hardware_acceleration: HardwareAcceleration::NvidiaNvenc,
            codec: if encoders.hevc_nvenc { VideoCodec::H265 } else { VideoCodec::H264 },
            preset: "fast".to_string(),
            output_format: "mp4".to_string(),
            crf: 24,
            summary: "Recommended: NVIDIA NVENC for fast video processing.".to_string(),
            reasons: vec![
                "Your NVIDIA GPU exposes FFmpeg hardware encoders.".to_string(),
                "Hardware encoding is usually much faster for normal compression tasks.".to_string(),
            ],
        }
    } else if encoders.h264_amf || encoders.hevc_amf || encoders.av1_amf {
        Recommendation {
            encoder: if encoders.hevc_amf { "hevc_amf" } else { "h264_amf" }.to_string(),
            hardware_acceleration: HardwareAcceleration::AmdAmf,
            codec: if encoders.hevc_amf { VideoCodec::H265 } else { VideoCodec::H264 },
            preset: "fast".to_string(),
            output_format: "mp4".to_string(),
            crf: 24,
            summary: "Recommended: AMD AMF for fast video processing.".to_string(),
            reasons: vec![
                "Your AMD GPU exposes FFmpeg hardware encoders.".to_string(),
                "Hardware encoding avoids putting all work on the CPU.".to_string(),
            ],
        }
    } else if encoders.h264_qsv || encoders.hevc_qsv || encoders.av1_qsv {
        Recommendation {
            encoder: if encoders.hevc_qsv { "hevc_qsv" } else { "h264_qsv" }.to_string(),
            hardware_acceleration: HardwareAcceleration::IntelQuickSync,
            codec: if encoders.hevc_qsv { VideoCodec::H265 } else { VideoCodec::H264 },
            preset: "fast".to_string(),
            output_format: "mp4".to_string(),
            crf: 24,
            summary: "Recommended: Intel Quick Sync for fast video processing.".to_string(),
            reasons: vec![
                "Your Intel GPU exposes FFmpeg Quick Sync encoders.".to_string(),
                "Quick Sync is a good default for faster everyday exports.".to_string(),
            ],
        }
    } else {
        compatibility_recommendation(encoders)
    }
}

fn compatibility_recommendation(encoders: &EncoderSupport) -> Recommendation {
    Recommendation {
        encoder: if encoders.libx264 { "libx264" } else { "h264" }.to_string(),
        hardware_acceleration: HardwareAcceleration::None,
        codec: VideoCodec::H264,
        preset: "medium".to_string(),
        output_format: "mp4".to_string(),
        crf: 23,
        summary: "Recommended: H.264 MP4 for maximum compatibility.".to_string(),
        reasons: vec![
            "H.264 MP4 plays on the widest range of devices and apps.".to_string(),
            "This is the safest default when you are unsure what the viewer will use.".to_string(),
        ],
    }
}

fn smallest_file_recommendation(encoders: &EncoderSupport) -> Recommendation {
    if encoders.hevc_nvenc {
        let mut rec = fastest_recommendation(encoders);
        rec.summary = "Recommended: H.265 with NVIDIA NVENC for smaller files quickly.".to_string();
        rec.crf = 26;
        rec
    } else if encoders.hevc_amf {
        let mut rec = fastest_recommendation(encoders);
        rec.summary = "Recommended: H.265 with AMD AMF for smaller files quickly.".to_string();
        rec.crf = 26;
        rec
    } else if encoders.hevc_qsv {
        let mut rec = fastest_recommendation(encoders);
        rec.summary = "Recommended: H.265 with Intel Quick Sync for smaller files quickly.".to_string();
        rec.crf = 26;
        rec
    } else {
        Recommendation {
            encoder: if encoders.libx265 { "libx265" } else { "libx264" }.to_string(),
            hardware_acceleration: HardwareAcceleration::None,
            codec: if encoders.libx265 { VideoCodec::H265 } else { VideoCodec::H264 },
            preset: "slow".to_string(),
            output_format: "mp4".to_string(),
            crf: 26,
            summary: "Recommended: H.265/HEVC for smaller files.".to_string(),
            reasons: vec![
                "H.265 usually creates smaller files than H.264 at similar quality.".to_string(),
                "CPU encoding can be slower, but it is dependable when hardware encoders are unavailable.".to_string(),
            ],
        }
    }
}

fn best_quality_recommendation(encoders: &EncoderSupport) -> Recommendation {
    Recommendation {
        encoder: if encoders.libx265 { "libx265" } else { "libx264" }.to_string(),
        hardware_acceleration: HardwareAcceleration::None,
        codec: if encoders.libx265 { VideoCodec::H265 } else { VideoCodec::H264 },
        preset: "slow".to_string(),
        output_format: "mp4".to_string(),
        crf: 18,
        summary: "Recommended: CPU encoding with a slower preset for best quality.".to_string(),
        reasons: vec![
            "CPU encoders usually give the most predictable quality per file size.".to_string(),
            "A slower preset spends more time optimizing the output.".to_string(),
        ],
    }
}
