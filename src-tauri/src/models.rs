use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(default)]
pub struct AppConfig {
    pub ffmpeg_path: Option<String>,
    pub ffprobe_path: Option<String>,
    pub default_output_folder: Option<String>,
    pub overwrite: bool,
    pub ask_before_overwrite: bool,
    pub theme: ThemeMode,
    pub max_parallel_jobs: usize,
    pub notifications: bool,
    pub save_logs: bool,
    pub auto_open_output_folder: bool,
    pub hardware_acceleration: HardwareAcceleration,
    pub use_hardware_acceleration: bool,
    pub preferred_encoder: String,
    pub preferred_preset: String,
    pub preferred_crf: u8,
    pub preferred_output_format: String,
    pub first_run_completed: bool,
    pub usage_preference: UsagePreference,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            ffmpeg_path: None,
            ffprobe_path: None,
            default_output_folder: None,
            overwrite: false,
            ask_before_overwrite: true,
            theme: ThemeMode::System,
            max_parallel_jobs: 1,
            notifications: true,
            save_logs: true,
            auto_open_output_folder: false,
            hardware_acceleration: HardwareAcceleration::None,
            use_hardware_acceleration: true,
            preferred_encoder: "libx264".to_string(),
            preferred_preset: "medium".to_string(),
            preferred_crf: 23,
            preferred_output_format: "mp4".to_string(),
            first_run_completed: false,
            usage_preference: UsagePreference::BestCompatibility,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ThemeMode {
    Light,
    Dark,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum UsagePreference {
    BestCompatibility,
    SmallestFileSize,
    FastestProcessing,
    BestQuality,
}

impl Default for UsagePreference {
    fn default() -> Self {
        Self::BestCompatibility
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum HardwareAcceleration {
    None,
    NvidiaNvenc,
    IntelQuickSync,
    AmdAmf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareSummary {
    pub cpu_name: String,
    pub physical_cores: usize,
    pub threads: usize,
    pub ram_bytes: u64,
    pub gpus: Vec<GpuInfo>,
    pub os: String,
    pub encoders: EncoderSupport,
    pub recommended: Recommendation,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub name: String,
    pub vendor: GpuVendor,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GpuVendor {
    Nvidia,
    Amd,
    Intel,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct EncoderSupport {
    pub h264_nvenc: bool,
    pub hevc_nvenc: bool,
    pub av1_nvenc: bool,
    pub h264_amf: bool,
    pub hevc_amf: bool,
    pub av1_amf: bool,
    pub h264_qsv: bool,
    pub hevc_qsv: bool,
    pub av1_qsv: bool,
    pub libx264: bool,
    pub libx265: bool,
    pub libaom_av1: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recommendation {
    pub encoder: String,
    pub hardware_acceleration: HardwareAcceleration,
    pub codec: VideoCodec,
    pub preset: String,
    pub output_format: String,
    pub crf: u8,
    pub summary: String,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupSnapshot {
    pub ffmpeg: FfmpegStatus,
    pub hardware: HardwareSummary,
    pub first_run: bool,
    pub recommendation: Recommendation,
    pub config: AppConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminRequirement {
    pub required: bool,
    pub reason: String,
    pub recommended_action: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegStatus {
    pub ffmpeg_path: Option<String>,
    pub ffprobe_path: Option<String>,
    pub ffmpeg_version: Option<String>,
    pub ffprobe_version: Option<String>,
    pub available: bool,
    pub source: Option<String>,
    pub hardware: Vec<HardwareAcceleration>,
    pub config: AppConfig,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaMetadata {
    pub path: String,
    pub filename: String,
    pub duration: Option<f64>,
    pub size: Option<u64>,
    pub format: Option<String>,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub bitrate: Option<u64>,
    pub fps: Option<f64>,
    pub audio_channels: Option<u32>,
    pub sample_rate: Option<u32>,
    pub streams: Vec<MediaStream>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStream {
    pub index: u32,
    pub codec_type: Option<String>,
    pub codec_name: Option<String>,
    pub language: Option<String>,
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum MediaOperation {
    Compression(CompressionOptions),
    Convert(ConvertOptions),
    RemoveAudio(RemoveAudioOptions),
    AddAudio(AddAudioOptions),
    ExtractAudio(ExtractAudioOptions),
    Trim(TrimOptions),
    MultiTrim(MultiTrimOptions),
    Merge(MergeOptions),
    Resize(ResizeOptions),
    Fps(FpsOptions),
    Bitrate(BitrateOptions),
    AudioConvert(AudioConvertOptions),
}

impl MediaOperation {
    pub fn label(&self) -> &'static str {
        match self {
            Self::Compression(_) => "Compress Video",
            Self::Convert(_) => "Convert Format",
            Self::RemoveAudio(_) => "Remove Audio",
            Self::AddAudio(_) => "Add Audio",
            Self::ExtractAudio(_) => "Extract Audio",
            Self::Trim(_) => "Trim Video",
            Self::MultiTrim(_) => "Trim Video",
            Self::Merge(_) => "Merge Videos",
            Self::Resize(_) => "Resize / Scale",
            Self::Fps(_) => "Change FPS",
            Self::Bitrate(_) => "Change Bitrate",
            Self::AudioConvert(_) => "Convert Audio",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvancedOptions {
    pub enabled: bool,
    pub extra_args: Vec<String>,
    pub tune: Option<String>,
    pub profile: Option<String>,
    pub level: Option<String>,
    pub pixel_format: Option<String>,
    pub audio_filter: Option<String>,
    pub video_filter: Option<String>,
}

impl Default for AdvancedOptions {
    fn default() -> Self {
        Self {
            enabled: false,
            extra_args: Vec::new(),
            tune: None,
            profile: None,
            level: None,
            pixel_format: None,
            audio_filter: None,
            video_filter: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionOptions {
    pub input: String,
    pub output: String,
    pub crf: u8,
    pub quality: u8,
    pub preset: String,
    pub codec: VideoCodec,
    pub target_size_mb: Option<u32>,
    pub video_bitrate_kbps: Option<u32>,
    pub keep_resolution: bool,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub keep_audio: bool,
    pub audio_bitrate_kbps: Option<u32>,
    pub output_format: String,
    pub overwrite: bool,
    pub hardware_acceleration: HardwareAcceleration,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VideoCodec {
    H264,
    H265,
    Vp9,
    Av1,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertOptions {
    pub input: String,
    pub output: String,
    pub output_format: String,
    pub mode: ConvertMode,
    pub video_codec: Option<VideoCodec>,
    pub audio_codec: Option<String>,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ConvertMode {
    CopyWhenPossible,
    Reencode,
    Remux,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveAudioOptions {
    pub input: String,
    pub output: String,
    pub output_format: String,
    pub audio_track: Option<u32>,
    pub keep_subtitles: bool,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddAudioOptions {
    pub video_input: String,
    pub audio_input: String,
    pub output: String,
    pub replace_existing_audio: bool,
    pub keep_existing_audio: bool,
    pub audio_delay_ms: i32,
    pub trim_audio_to_video: bool,
    pub loop_audio: bool,
    pub volume: f32,
    pub output_format: String,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractAudioOptions {
    pub input: String,
    pub output: String,
    pub output_format: String,
    pub audio_bitrate_kbps: Option<u32>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimOptions {
    pub input: String,
    pub output: String,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub duration: Option<String>,
    pub fast_copy: bool,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimSegment {
    pub start_time: String,
    pub end_time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiTrimOptions {
    pub input: String,
    pub output: String,
    pub segments: Vec<TrimSegment>,
    pub keep_audio: bool,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeOptions {
    pub inputs: Vec<String>,
    pub output: String,
    pub fast_concat: bool,
    pub output_format: String,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResizeOptions {
    pub input: String,
    pub output: String,
    pub width: u32,
    pub height: u32,
    pub keep_aspect_ratio: bool,
    pub algorithm: String,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FpsOptions {
    pub input: String,
    pub output: String,
    pub fps: f64,
    pub preserve_audio_sync: bool,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BitrateOptions {
    pub input: String,
    pub output: String,
    pub video_bitrate_kbps: u32,
    pub audio_bitrate_kbps: Option<u32>,
    pub max_bitrate_kbps: Option<u32>,
    pub buffer_size_kbps: Option<u32>,
    pub two_pass: bool,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioConvertOptions {
    pub input: String,
    pub output: String,
    pub output_format: String,
    pub bitrate_kbps: Option<u32>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
    pub normalize: bool,
    pub volume: f32,
    pub overwrite: bool,
    pub advanced: AdvancedOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobRequest {
    pub operation: MediaOperation,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: Uuid,
    pub operation_type: String,
    pub input_files: Vec<String>,
    pub output_file: String,
    pub operation: MediaOperation,
    pub command_preview: String,
    pub metadata: Option<MediaMetadata>,
    pub status: JobStatus,
    pub progress: JobProgress,
    pub created_at: DateTime<Utc>,
    pub started_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum JobStatus {
    Pending,
    Running,
    Paused,
    Completed,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgress {
    pub percentage: f64,
    pub speed: Option<String>,
    pub eta_seconds: Option<u64>,
    pub current_frame: Option<u64>,
    pub bitrate: Option<String>,
    pub fps: Option<f64>,
    pub current_time: Option<f64>,
}

impl Default for JobProgress {
    fn default() -> Self {
        Self {
            percentage: 0.0,
            speed: None,
            eta_seconds: None,
            current_frame: None,
            bitrate: None,
            fps: None,
            current_time: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: Uuid,
    pub job_id: Option<Uuid>,
    pub level: LogLevel,
    pub message: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LogLevel {
    Info,
    Warning,
    Error,
    Debug,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: Uuid,
    pub name: String,
    pub description: String,
    pub operation_type: String,
    pub settings: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
