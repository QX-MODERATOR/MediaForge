import { invoke } from "@tauri-apps/api/core";
import type {
  AdminRequirement,
  AppConfig,
  FfmpegStatus,
  HardwareSummary,
  Job,
  LogEntry,
  MediaMetadata,
  MediaOperation,
  Preset,
  Recommendation,
  StartupSnapshot,
  UsagePreference,
} from "./types";

export const api = {
  runStartupChecks: () => invoke<StartupSnapshot>("run_startup_checks"),
  completeStartup: () => invoke<void>("complete_startup"),
  exitApp: () => invoke<void>("exit_app"),
  ffmpegStatus: () => invoke<FfmpegStatus>("get_ffmpeg_status"),
  setFfmpegPath: (payload: Record<string, unknown>) => invoke<AppConfig>("set_ffmpeg_path", payload),
  setFfmpegExecutable: (ffmpegPath: string) => invoke<AppConfig>("set_ffmpeg_executable", { ffmpegPath }),
  downloadAndInstallFfmpeg: () => invoke<AppConfig>("download_and_install_ffmpeg"),
  hardwareSummary: () => invoke<HardwareSummary>("get_hardware_summary"),
  recommendation: (preference: UsagePreference) => invoke<Recommendation>("get_recommendation", { preference }),
  saveFirstRunDefaults: (payload: {
    preference: UsagePreference;
    preferredEncoder: string;
    preferredPreset: string;
    preferredCrf: number;
    preferredOutputFormat: string;
    hardwareAcceleration: string;
  }) => invoke<AppConfig>("save_first_run_defaults", payload),
  resetFirstRunWizard: () => invoke<AppConfig>("reset_first_run_wizard"),
  assessAdminRequirement: (action: string, path?: string | null) => invoke<AdminRequirement>("assess_admin_requirement", { action, path }),
  restartAsAdmin: () => invoke<void>("restart_as_admin"),
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  probeMedia: (path: string) => invoke<MediaMetadata>("probe_media", { path }),
  createTrimPreview: (path: string) => invoke<string>("create_trim_preview", { path }),
  createTrimFrame: (path: string, seconds: number) => invoke<string>("create_trim_frame", { path, seconds }),
  preview: (operation: MediaOperation) => invoke<string>("build_command_preview", { request: { operation } }),
  addToQueue: (operation: MediaOperation) => invoke<Job>("add_to_queue", { request: { operation } }),
  startJob: (jobId: string) => invoke<Job>("start_job", { jobId }),
  cancelJob: (jobId: string) => invoke<void>("cancel_job", { jobId }),
  pauseQueue: () => invoke<void>("pause_queue"),
  resumeQueue: () => invoke<void>("resume_queue"),
  removeFromQueue: (jobId: string) => invoke<void>("remove_from_queue", { jobId }),
  queue: () => invoke<Job[]>("get_queue"),
  logs: (level?: string, jobId?: string) => invoke<LogEntry[]>("get_logs", { level, jobId }),
  clearLogs: () => invoke<void>("clear_logs"),
  saveLogsToFile: () => invoke<void>("save_logs_to_file"),
  presets: () => invoke<Preset[]>("list_presets"),
  savePreset: (preset: Preset) => invoke<Preset>("save_preset", { preset }),
  updatePreset: (id: string, preset: Preset) => invoke<Preset>("update_preset", { id, preset }),
  deletePreset: (id: string) => invoke<void>("delete_preset", { id }),
  exportPresets: () => invoke<string>("export_presets"),
  importPresets: (json: string) => invoke<Preset[]>("import_presets", { json }),
  openOutputFolder: (path: string) => invoke<void>("open_output_folder", { path }),
  openOutputFile: (path: string) => invoke<void>("open_output_file", { path }),
};

export const defaultAdvanced = () => ({
  enabled: false,
  extraArgs: [],
  tune: null,
  profile: null,
  level: null,
  pixelFormat: null,
  audioFilter: null,
  videoFilter: null,
});
