use std::{
    ffi::OsString,
    path::{Path, PathBuf},
};

use crate::models::*;

#[derive(Debug, Clone)]
pub struct BuiltCommand {
    pub args: Vec<OsString>,
    pub preview: String,
    pub inputs: Vec<String>,
    pub output: String,
}

pub fn build(operation: &MediaOperation) -> Result<BuiltCommand, String> {
    let mut builder = ArgsBuilder::default();
    let (inputs, output) = match operation {
        MediaOperation::Compression(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);

            let codec = map_video_codec(&options.codec, &options.hardware_acceleration);
            builder.arg("-c:v").arg(codec);

            if let Some(target) = options.target_size_mb {
                builder.arg("-b:v").arg(format!("{target}M"));
            } else if let Some(bitrate) = options.video_bitrate_kbps {
                builder.arg("-b:v").arg(format!("{bitrate}k"));
            } else {
                builder.arg("-crf").arg(options.crf.to_string());
            }

            if supports_preset(&options.codec) {
                builder.arg("-preset").arg(&options.preset);
            }

            if !options.keep_resolution {
                if let (Some(width), Some(height)) = (options.width, options.height) {
                    builder.arg("-vf").arg(format!("scale={width}:{height}"));
                }
            }

            if options.keep_audio {
                if let Some(audio_bitrate) = options.audio_bitrate_kbps {
                    builder.arg("-b:a").arg(format!("{audio_bitrate}k"));
                } else {
                    builder.arg("-c:a").arg("aac");
                }
            } else {
                builder.flag("-an");
            }

            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::RemoveAudio(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            builder.arg("-c:v").arg("copy");
            if options.keep_subtitles {
                builder.arg("-c:s").arg("copy");
            } else {
                builder.flag("-sn");
            }
            if let Some(track) = options.audio_track {
                builder.arg("-map").arg("0");
                builder.arg("-map").arg(format!("-0:a:{track}"));
            } else {
                builder.flag("-an");
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::AddAudio(options) => {
            validate_output(&options.output, options.overwrite)?;
            ensure_file(&options.video_input)?;
            ensure_file(&options.audio_input)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            if options.loop_audio {
                builder.arg("-stream_loop").arg("-1");
            }
            builder.arg("-i").arg(&options.video_input);
            builder.arg("-itsoffset").arg(format_ms(options.audio_delay_ms));
            builder.arg("-i").arg(&options.audio_input);
            builder.arg("-map").arg("0:v:0");
            if options.keep_existing_audio && !options.replace_existing_audio {
                builder.arg("-map").arg("0:a?");
            }
            builder.arg("-map").arg("1:a:0");
            builder.arg("-c:v").arg("copy");
            builder.arg("-c:a").arg("aac");
            if (options.volume - 1.0).abs() > f32::EPSILON {
                builder.arg("-filter:a").arg(format!("volume={:.2}", options.volume));
            }
            if options.trim_audio_to_video {
                builder.flag("-shortest");
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (
                vec![options.video_input.clone(), options.audio_input.clone()],
                options.output.clone(),
            )
        }
        MediaOperation::ExtractAudio(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            builder.flag("-vn");
            if let Some(bitrate) = options.audio_bitrate_kbps {
                builder.arg("-b:a").arg(format!("{bitrate}k"));
            }
            if let Some(sample_rate) = options.sample_rate {
                builder.arg("-ar").arg(sample_rate.to_string());
            }
            if let Some(channels) = options.channels {
                builder.arg("-ac").arg(channels.to_string());
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::Convert(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            let output_format = normalized_output_format(&options.output_format, &options.output);
            if is_audio_output_format(&output_format) {
                builder.flag("-vn");
                builder.arg("-map").arg("0:a:0");
                let codec = match options.mode {
                    ConvertMode::Remux | ConvertMode::CopyWhenPossible if audio_copy_safe_for_format(&output_format) => "copy",
                    _ => options
                        .audio_codec
                        .as_deref()
                        .unwrap_or_else(|| default_audio_codec_for_format(&output_format)),
                };
                builder.arg("-c:a").arg(codec);
            } else {
                match options.mode {
                    ConvertMode::Remux | ConvertMode::CopyWhenPossible => {
                        builder.arg("-c").arg("copy");
                    }
                    ConvertMode::Reencode => {
                        if let Some(codec) = &options.video_codec {
                            builder.arg("-c:v").arg(map_video_codec(codec, &HardwareAcceleration::None));
                        }
                        if let Some(codec) = &options.audio_codec {
                            builder.arg("-c:a").arg(codec);
                        }
                    }
                }
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::Trim(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            let start = clean_optional(&options.start_time);
            let end = clean_optional(&options.end_time);
            let duration = clean_optional(&options.duration);
            if end.is_none() && duration.is_none() {
                return Err("Set an end time or duration before trimming.".to_string());
            }
            let start_seconds = start.map(parse_time_seconds).transpose()?.unwrap_or(0.0);
            if let Some(end) = end {
                let end_seconds = parse_time_seconds(end)?;
                if end_seconds <= start_seconds {
                    return Err("Trim end time must be after the start time.".to_string());
                }
            }
            if let Some(duration) = duration {
                let duration_seconds = parse_time_seconds(duration)?;
                if duration_seconds <= 0.0 {
                    return Err("Trim duration must be greater than zero.".to_string());
                }
            }

            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            if let Some(start) = clean_optional(&options.start_time) {
                builder.arg("-ss").arg(start);
            }
            builder.arg("-i").arg(&options.input);
            if let Some(end) = clean_optional(&options.end_time) {
                builder.arg("-to").arg(end);
            }
            if let Some(duration) = clean_optional(&options.duration) {
                builder.arg("-t").arg(duration);
            }
            if options.fast_copy {
                builder.arg("-c").arg("copy");
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::MultiTrim(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            if options.segments.is_empty() {
                return Err("Add at least one trim segment.".to_string());
            }
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);

            let filter = build_multi_trim_filter(&options.segments, options.keep_audio)?;
            builder.arg("-filter_complex").arg(filter);
            builder.arg("-map").arg("[outv]");
            if options.keep_audio {
                builder.arg("-map").arg("[outa]");
                builder.arg("-c:a").arg("aac");
            }
            builder.arg("-c:v").arg("libx264");
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::Merge(options) => {
            if options.inputs.len() < 2 {
                return Err("Merge requires at least two input files".to_string());
            }
            validate_output(&options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            for input in &options.inputs {
                ensure_file(input)?;
                builder.arg("-i").arg(input);
            }
            let stream_count = options.inputs.len();
            let filter = (0..stream_count)
                .map(|i| format!("[{i}:v:0][{i}:a:0]"))
                .collect::<Vec<_>>()
                .join("");
            builder
                .arg("-filter_complex")
                .arg(format!("{filter}concat=n={stream_count}:v=1:a=1[outv][outa]"));
            builder.arg("-map").arg("[outv]").arg("-map").arg("[outa]");
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (options.inputs.clone(), options.output.clone())
        }
        MediaOperation::Resize(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            let scale = if options.keep_aspect_ratio {
                format!("scale={}:{}:flags={}:force_original_aspect_ratio=decrease", options.width, options.height, options.algorithm)
            } else {
                format!("scale={}:{}:flags={}", options.width, options.height, options.algorithm)
            };
            builder.arg("-vf").arg(scale);
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::Fps(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            builder.arg("-vf").arg(format!("fps={}", options.fps));
            if options.preserve_audio_sync {
                builder.arg("-vsync").arg("cfr");
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::Bitrate(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            builder.arg("-b:v").arg(format!("{}k", options.video_bitrate_kbps));
            if let Some(value) = options.audio_bitrate_kbps {
                builder.arg("-b:a").arg(format!("{value}k"));
            }
            if let Some(value) = options.max_bitrate_kbps {
                builder.arg("-maxrate").arg(format!("{value}k"));
            }
            if let Some(value) = options.buffer_size_kbps {
                builder.arg("-bufsize").arg(format!("{value}k"));
            }
            if options.two_pass {
                builder.arg("-pass").arg("1");
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
        MediaOperation::AudioConvert(options) => {
            validate_input_output(&options.input, &options.output, options.overwrite)?;
            builder.flag(if options.overwrite { "-y" } else { "-n" });
            builder.progress_flags();
            builder.arg("-i").arg(&options.input);
            if let Some(value) = options.bitrate_kbps {
                builder.arg("-b:a").arg(format!("{value}k"));
            }
            if let Some(value) = options.sample_rate {
                builder.arg("-ar").arg(value.to_string());
            }
            if let Some(value) = options.channels {
                builder.arg("-ac").arg(value.to_string());
            }
            if options.normalize {
                builder.arg("-af").arg("loudnorm");
            } else if (options.volume - 1.0).abs() > f32::EPSILON {
                builder.arg("-af").arg(format!("volume={:.2}", options.volume));
            }
            append_advanced(&mut builder, &options.advanced);
            builder.arg(&options.output);
            (vec![options.input.clone()], options.output.clone())
        }
    };

    let preview = preview_command("ffmpeg", &builder.args);
    Ok(BuiltCommand {
        args: builder.args,
        preview,
        inputs,
        output,
    })
}

fn append_advanced(builder: &mut ArgsBuilder, advanced: &AdvancedOptions) {
    if !advanced.enabled {
        return;
    }
    if let Some(tune) = &advanced.tune {
        builder.arg("-tune").arg(tune);
    }
    if let Some(profile) = &advanced.profile {
        builder.arg("-profile:v").arg(profile);
    }
    if let Some(level) = &advanced.level {
        builder.arg("-level").arg(level);
    }
    if let Some(pixel_format) = &advanced.pixel_format {
        builder.arg("-pix_fmt").arg(pixel_format);
    }
    if let Some(filter) = &advanced.audio_filter {
        builder.arg("-af").arg(filter);
    }
    if let Some(filter) = &advanced.video_filter {
        builder.arg("-vf").arg(filter);
    }
    for arg in &advanced.extra_args {
        if !arg.trim().is_empty() {
            builder.arg(arg);
        }
    }
}

fn clean_optional(value: &Option<String>) -> Option<&str> {
    value.as_deref().map(str::trim).filter(|value| !value.is_empty())
}

fn build_multi_trim_filter(segments: &[TrimSegment], keep_audio: bool) -> Result<String, String> {
    let mut parts = Vec::new();
    let mut concat_inputs = String::new();

    for (index, segment) in segments.iter().enumerate() {
        let start = parse_time_seconds(&segment.start_time)?;
        let end = parse_time_seconds(&segment.end_time)?;
        if end <= start {
            return Err(format!("Trim segment {} must end after it starts.", index + 1));
        }

        parts.push(format!(
            "[0:v]trim=start={start:.3}:end={end:.3},setpts=PTS-STARTPTS[v{index}]"
        ));
        concat_inputs.push_str(&format!("[v{index}]"));

        if keep_audio {
            parts.push(format!(
                "[0:a]atrim=start={start:.3}:end={end:.3},asetpts=PTS-STARTPTS[a{index}]"
            ));
            concat_inputs.push_str(&format!("[a{index}]"));
        }
    }

    parts.push(format!(
        "{concat_inputs}concat=n={}:v=1:a={}[outv]{}",
        segments.len(),
        if keep_audio { 1 } else { 0 },
        if keep_audio { "[outa]" } else { "" },
    ));
    Ok(parts.join(";"))
}

fn parse_time_seconds(value: &str) -> Result<f64, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err("Trim time cannot be empty.".to_string());
    }
    if let Ok(seconds) = value.parse::<f64>() {
        return Ok(seconds);
    }

    let parts = value.split(':').collect::<Vec<_>>();
    let seconds = match parts.as_slice() {
        [hh, mm, ss] => {
            hh.parse::<f64>().map_err(|_| format!("Invalid trim time: {value}"))? * 3600.0
                + mm.parse::<f64>().map_err(|_| format!("Invalid trim time: {value}"))? * 60.0
                + ss.parse::<f64>().map_err(|_| format!("Invalid trim time: {value}"))?
        }
        [mm, ss] => {
            mm.parse::<f64>().map_err(|_| format!("Invalid trim time: {value}"))? * 60.0
                + ss.parse::<f64>().map_err(|_| format!("Invalid trim time: {value}"))?
        }
        _ => return Err(format!("Invalid trim time: {value}")),
    };
    Ok(seconds)
}

fn supports_preset(codec: &VideoCodec) -> bool {
    matches!(codec, VideoCodec::H264 | VideoCodec::H265)
}

fn normalized_output_format(configured_format: &str, output: &str) -> String {
    let configured = configured_format.trim().trim_start_matches('.').to_ascii_lowercase();
    if !configured.is_empty() {
        return configured;
    }

    Path::new(output)
        .extension()
        .map(|extension| extension.to_string_lossy().trim_start_matches('.').to_ascii_lowercase())
        .unwrap_or_default()
}

fn is_audio_output_format(format: &str) -> bool {
    matches!(format, "mp3" | "wav" | "aac" | "flac" | "ogg" | "m4a")
}

fn audio_copy_safe_for_format(format: &str) -> bool {
    matches!(format, "aac" | "m4a")
}

fn default_audio_codec_for_format(format: &str) -> &'static str {
    match format {
        "mp3" => "libmp3lame",
        "wav" => "pcm_s16le",
        "flac" => "flac",
        "ogg" => "libvorbis",
        "aac" | "m4a" => "aac",
        _ => "aac",
    }
}

fn map_video_codec(codec: &VideoCodec, hardware: &HardwareAcceleration) -> &'static str {
    match (codec, hardware) {
        (VideoCodec::H264, HardwareAcceleration::NvidiaNvenc) => "h264_nvenc",
        (VideoCodec::H265, HardwareAcceleration::NvidiaNvenc) => "hevc_nvenc",
        (VideoCodec::H264, HardwareAcceleration::IntelQuickSync) => "h264_qsv",
        (VideoCodec::H265, HardwareAcceleration::IntelQuickSync) => "hevc_qsv",
        (VideoCodec::H264, HardwareAcceleration::AmdAmf) => "h264_amf",
        (VideoCodec::H265, HardwareAcceleration::AmdAmf) => "hevc_amf",
        (VideoCodec::H264, _) => "libx264",
        (VideoCodec::H265, _) => "libx265",
        (VideoCodec::Vp9, _) => "libvpx-vp9",
        (VideoCodec::Av1, _) => "libaom-av1",
    }
}

fn validate_input_output(input: &str, output: &str, overwrite: bool) -> Result<(), String> {
    ensure_file(input)?;
    validate_output(output, overwrite)?;
    if same_path(input, output) {
        return Err("Output file cannot be the same as input file".to_string());
    }
    Ok(())
}

fn validate_output(output: &str, overwrite: bool) -> Result<(), String> {
    if output.trim().is_empty() {
        return Err("Output path is required".to_string());
    }
    let path = Path::new(output);
    if path.extension().is_none() {
        return Err("Output path must include a file extension".to_string());
    }
    let parent = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .ok_or_else(|| "Output folder is required".to_string())?;
    if !parent.exists() {
        return Err(format!(
            "Output folder does not exist: {}. Choose an existing folder or create it first.",
            parent.display()
        ));
    }
    if path.exists() && !overwrite {
        return Err("Output file already exists. Choose a different name or enable overwrite after confirming it is safe.".to_string());
    }
    Ok(())
}

fn ensure_file(path: &str) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("Input path is required".to_string());
    }
    if !Path::new(path).exists() {
        return Err(format!("Input file does not exist: {path}"));
    }
    Ok(())
}

fn same_path(left: &str, right: &str) -> bool {
    let left = std::fs::canonicalize(left).unwrap_or_else(|_| PathBuf::from(left));
    let right = std::fs::canonicalize(right).unwrap_or_else(|_| PathBuf::from(right));
    left == right
}

fn format_ms(value: i32) -> String {
    format!("{:.3}", value as f64 / 1000.0)
}

fn preview_command(program: &str, args: &[OsString]) -> String {
    let mut parts = vec![program.to_string()];
    parts.extend(args.iter().map(|arg| quote_arg(&arg.to_string_lossy())));
    parts.join(" ")
}

fn quote_arg(value: &str) -> String {
    if value.chars().any(|ch| ch.is_whitespace() || ch == '"' || ch == '\'') {
        format!("\"{}\"", value.replace('"', "\\\""))
    } else {
        value.to_string()
    }
}

#[derive(Default)]
struct ArgsBuilder {
    args: Vec<OsString>,
}

impl ArgsBuilder {
    fn progress_flags(&mut self) -> &mut Self {
        self.arg("-progress").arg("pipe:1").flag("-nostats")
    }

    fn flag(&mut self, value: impl Into<OsString>) -> &mut Self {
        self.args.push(value.into());
        self
    }

    fn arg(&mut self, value: impl Into<OsString>) -> &mut Self {
        self.args.push(value.into());
        self
    }
}
