export type ThemeMode = "light" | "dark" | "system";
export type HardwareAcceleration = "none" | "nvidiaNvenc" | "intelQuickSync" | "amdAmf";
export type VideoCodec = "h264" | "h265" | "vp9" | "av1";
export type JobStatus = "pending" | "running" | "paused" | "completed" | "failed" | "cancelled";
export type LogLevel = "info" | "warning" | "error" | "debug";
export type UsagePreference = "bestCompatibility" | "smallestFileSize" | "fastestProcessing" | "bestQuality";
export type GpuVendor = "nvidia" | "amd" | "intel" | "unknown";

export interface AppConfig {
  ffmpegPath?: string | null;
  ffprobePath?: string | null;
  defaultOutputFolder?: string | null;
  overwrite: boolean;
  askBeforeOverwrite: boolean;
  theme: ThemeMode;
  maxParallelJobs: number;
  notifications: boolean;
  saveLogs: boolean;
  autoOpenOutputFolder: boolean;
  hardwareAcceleration: HardwareAcceleration;
  useHardwareAcceleration: boolean;
  preferredEncoder: string;
  preferredPreset: string;
  preferredCrf: number;
  preferredOutputFormat: string;
  firstRunCompleted: boolean;
  usagePreference: UsagePreference;
}

export interface FfmpegStatus {
  ffmpegPath?: string | null;
  ffprobePath?: string | null;
  ffmpegVersion?: string | null;
  ffprobeVersion?: string | null;
  available: boolean;
  source?: string | null;
  hardware: HardwareAcceleration[];
  config: AppConfig;
  warning?: string | null;
}

export interface HardwareSummary {
  cpuName: string;
  physicalCores: number;
  threads: number;
  ramBytes: number;
  gpus: GpuInfo[];
  os: string;
  encoders: EncoderSupport;
  recommended: Recommendation;
}

export interface GpuInfo {
  name: string;
  vendor: GpuVendor;
}

export interface EncoderSupport {
  h264Nvenc: boolean;
  hevcNvenc: boolean;
  av1Nvenc: boolean;
  h264Amf: boolean;
  hevcAmf: boolean;
  av1Amf: boolean;
  h264Qsv: boolean;
  hevcQsv: boolean;
  av1Qsv: boolean;
  libx264: boolean;
  libx265: boolean;
  libaomAv1: boolean;
}

export interface Recommendation {
  encoder: string;
  hardwareAcceleration: HardwareAcceleration;
  codec: VideoCodec;
  preset: string;
  outputFormat: string;
  crf: number;
  summary: string;
  reasons: string[];
}

export interface RecommendedCompressionSettings {
  codec: VideoCodec;
  hardwareAcceleration: HardwareAcceleration;
  preset: string;
  crf: number;
  outputFormat: string;
  audioCodec: string;
  audioBitrate: string;
  keepAudio: boolean;
  mode: "crf" | "bitrate" | "target_size";
}

export interface StartupSnapshot {
  ffmpeg: FfmpegStatus;
  hardware: HardwareSummary;
  firstRun: boolean;
  recommendation: Recommendation;
  config: AppConfig;
}

export interface AdminRequirement {
  required: boolean;
  reason: string;
  recommendedAction: string;
}

export interface MediaMetadata {
  path: string;
  filename: string;
  duration?: number | null;
  size?: number | null;
  format?: string | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  width?: number | null;
  height?: number | null;
  bitrate?: number | null;
  fps?: number | null;
  audioChannels?: number | null;
  sampleRate?: number | null;
  streams: MediaStream[];
}

export interface MediaStream {
  index: number;
  codecType?: string | null;
  codecName?: string | null;
  language?: string | null;
  title?: string | null;
}

export interface AdvancedOptions {
  enabled: boolean;
  extraArgs: string[];
  tune?: string | null;
  profile?: string | null;
  level?: string | null;
  pixelFormat?: string | null;
  audioFilter?: string | null;
  videoFilter?: string | null;
}

export interface CompressionOptions {
  input: string;
  output: string;
  crf: number;
  quality: number;
  preset: string;
  codec: VideoCodec;
  targetSizeMb?: number | null;
  videoBitrateKbps?: number | null;
  keepResolution: boolean;
  width?: number | null;
  height?: number | null;
  keepAudio: boolean;
  audioBitrateKbps?: number | null;
  outputFormat: string;
  overwrite: boolean;
  hardwareAcceleration: HardwareAcceleration;
  advanced: AdvancedOptions;
}

export interface RemoveAudioOptions {
  input: string;
  output: string;
  outputFormat: string;
  audioTrack?: number | null;
  keepSubtitles: boolean;
  overwrite: boolean;
  advanced: AdvancedOptions;
}

export interface AddAudioOptions {
  videoInput: string;
  audioInput: string;
  output: string;
  replaceExistingAudio: boolean;
  keepExistingAudio: boolean;
  audioDelayMs: number;
  trimAudioToVideo: boolean;
  loopAudio: boolean;
  volume: number;
  outputFormat: string;
  overwrite: boolean;
  advanced: AdvancedOptions;
}

export interface TrimSegment {
  startTime: string;
  endTime: string;
}

export type MediaOperation =
  | { kind: "compression"; input: string; output: string; crf: number; quality: number; preset: string; codec: VideoCodec; targetSizeMb?: number | null; videoBitrateKbps?: number | null; keepResolution: boolean; width?: number | null; height?: number | null; keepAudio: boolean; audioBitrateKbps?: number | null; outputFormat: string; overwrite: boolean; hardwareAcceleration: HardwareAcceleration; advanced: AdvancedOptions }
  | { kind: "removeAudio"; input: string; output: string; outputFormat: string; audioTrack?: number | null; keepSubtitles: boolean; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "addAudio"; videoInput: string; audioInput: string; output: string; replaceExistingAudio: boolean; keepExistingAudio: boolean; audioDelayMs: number; trimAudioToVideo: boolean; loopAudio: boolean; volume: number; outputFormat: string; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "extractAudio"; input: string; output: string; outputFormat: string; audioBitrateKbps?: number | null; sampleRate?: number | null; channels?: number | null; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "convert"; input: string; output: string; outputFormat: string; mode: "copyWhenPossible" | "reencode" | "remux"; videoCodec?: VideoCodec | null; audioCodec?: string | null; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "trim"; input: string; output: string; startTime?: string | null; endTime?: string | null; duration?: string | null; fastCopy: boolean; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "multiTrim"; input: string; output: string; segments: TrimSegment[]; keepAudio: boolean; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "merge"; inputs: string[]; output: string; fastConcat: boolean; outputFormat: string; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "resize"; input: string; output: string; width: number; height: number; keepAspectRatio: boolean; algorithm: string; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "fps"; input: string; output: string; fps: number; preserveAudioSync: boolean; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "bitrate"; input: string; output: string; videoBitrateKbps: number; audioBitrateKbps?: number | null; maxBitrateKbps?: number | null; bufferSizeKbps?: number | null; twoPass: boolean; overwrite: boolean; advanced: AdvancedOptions }
  | { kind: "audioConvert"; input: string; output: string; outputFormat: string; bitrateKbps?: number | null; sampleRate?: number | null; channels?: number | null; normalize: boolean; volume: number; overwrite: boolean; advanced: AdvancedOptions };

export interface Job {
  id: string;
  operationType: string;
  inputFiles: string[];
  outputFile: string;
  operation: MediaOperation;
  commandPreview: string;
  metadata?: MediaMetadata | null;
  status: JobStatus;
  progress: JobProgress;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  error?: string | null;
}

export interface JobProgress {
  percentage: number;
  speed?: string | null;
  etaSeconds?: number | null;
  currentFrame?: number | null;
  bitrate?: string | null;
  fps?: number | null;
  currentTime?: number | null;
}

export interface LogEntry {
  id: string;
  jobId?: string | null;
  level: LogLevel;
  message: string;
  createdAt: string;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  operationType: string;
  settings: unknown;
  createdAt: string;
  updatedAt: string;
}
