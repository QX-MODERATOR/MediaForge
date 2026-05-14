import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import type { FfmpegStatus, HardwareSummary, Job, LogEntry, Preset, Recommendation, StartupSnapshot } from "../lib/types";
import { api } from "../lib/tauri";

interface AppStore {
  currentPage: string;
  ffmpeg?: FfmpegStatus;
  hardware?: HardwareSummary;
  recommendation?: Recommendation;
  queue: Job[];
  logs: LogEntry[];
  presets: Preset[];
  busy: boolean;
  error?: string;
  setPage: (page: string) => void;
  refresh: () => Promise<void>;
  refreshQueue: () => Promise<void>;
  refreshLogs: () => Promise<void>;
  startJob: (id: string) => Promise<void>;
  cancelJob: (id: string) => Promise<void>;
  removeJob: (id: string) => Promise<void>;
  initializeEvents: () => Promise<void>;
}

let eventsInitialized = false;

export const useAppStore = create<AppStore>((set, get) => ({
  currentPage: "dashboard",
  queue: [],
  logs: [],
  presets: [],
  busy: false,
  setPage: (page) => set({ currentPage: page }),
  refresh: async () => {
    set({ busy: true, error: undefined });
    try {
      const [ffmpeg, queue, logs, presets] = await Promise.all([
        api.ffmpegStatus(),
        api.queue(),
        api.logs(),
        api.presets(),
      ]);
      const hardware = await api.hardwareSummary().catch(() => undefined);
      set({ ffmpeg, hardware, recommendation: hardware?.recommended, queue, logs, presets, busy: false });
    } catch (err) {
      set({ error: String(err), busy: false });
    }
  },
  refreshQueue: async () => {
    const queue = await api.queue();
    set({ queue });
  },
  refreshLogs: async () => {
    const logs = await api.logs();
    set({ logs });
  },
  startJob: async (id) => {
    await api.startJob(id);
    await get().refreshQueue();
  },
  cancelJob: async (id) => {
    await api.cancelJob(id);
    await get().refreshQueue();
  },
  removeJob: async (id) => {
    await api.removeFromQueue(id);
    await get().refreshQueue();
  },
  initializeEvents: async () => {
    if (eventsInitialized) return;
    eventsInitialized = true;
    await listen<Job[]>("queue-updated", (event) => set({ queue: event.payload }));
    await listen<LogEntry>("log-appended", (event) => set((state) => ({ logs: [...state.logs, event.payload] })));
    await listen("logs-cleared", () => set({ logs: [] }));
    await listen<StartupSnapshot>("startup-snapshot-updated", (event) => {
      set({
        ffmpeg: event.payload.ffmpeg,
        hardware: event.payload.hardware,
        recommendation: event.payload.recommendation,
      });
    });
  },
}));
