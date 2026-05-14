import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api } from "../lib/tauri";
import type { StartupSnapshot } from "../lib/types";
import { FFmpegMissingDialog } from "./FFmpegMissingDialog";

interface StartupProgress {
  message: string;
  progress: number;
}

const LOGO_CANVAS_SIZE = 1254;
const LOADING_RECT = {
  left: 330,
  top: 1000,
  width: 950 - 330,
  height: 1130 - 1000,
};

function logoCoord(value: number) {
  return `${(value / LOGO_CANVAS_SIZE) * 100}%`;
}

export function SplashScreen() {
  const [progress, setProgress] = useState<StartupProgress>({ message: "Checking FFmpeg...", progress: 8 });
  const [snapshot, setSnapshot] = useState<StartupSnapshot | null>(null);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);

  async function runChecks() {
    setError("");
    setMissing(false);
    setProgress({ message: "Checking FFmpeg...", progress: 8 });
    try {
      const result = await api.runStartupChecks();
      setSnapshot(result);
      if (!result.ffmpeg.available) {
        setMissing(true);
        setProgress({ message: "FFmpeg is required", progress: 100 });
        return;
      }
      setProgress({ message: "Starting app...", progress: 100 });
      window.setTimeout(() => api.completeStartup(), 350);
    } catch (err) {
      setError(String(err));
    }
  }

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    let unlisten: (() => void) | undefined;
    listen<StartupProgress>("startup-progress", (event) => setProgress(event.payload)).then((fn) => {
      unlisten = fn;
    });
    runChecks();
    return () => unlisten?.();
  }, []);

  return (
    <div className="flex h-screen w-screen items-center justify-center overflow-hidden bg-transparent text-white">
      <div
        className="relative overflow-hidden rounded-[22px]"
        style={{
          width: "min(100vw, 100vh)",
          height: "min(100vw, 100vh)",
        }}
      >
        <img
          src="/logo.png"
          alt="MediaForge"
          width={LOGO_CANVAS_SIZE}
          height={LOGO_CANVAS_SIZE}
          className="absolute inset-0 block h-full w-full object-contain"
          draggable={false}
        />

        <div
          className="absolute overflow-hidden rounded-full bg-black/45"
          style={{
            left: logoCoord(LOADING_RECT.left),
            top: logoCoord(LOADING_RECT.top),
            width: logoCoord(LOADING_RECT.width),
            height: logoCoord(LOADING_RECT.height),
          }}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-300 to-emerald-400 transition-[width] duration-500 ease-out"
            style={{ width: `${Math.max(4, Math.min(100, progress.progress))}%` }}
          />
          <div className="absolute inset-0 flex items-center justify-center px-3 text-center text-[clamp(9px,2.4vw,14px)] font-medium leading-none text-white drop-shadow">
            {progress.message}
          </div>
        </div>

        {snapshot?.hardware && !missing && (
          <div className="absolute left-[8%] right-[8%] top-[8%] rounded-md border border-white/10 bg-black/35 p-3 text-xs text-zinc-200 backdrop-blur">
            <div className="truncate">{snapshot.hardware.cpuName}</div>
            <div className="mt-1 truncate">{snapshot.hardware.gpus.map((gpu) => gpu.name).join(", ")}</div>
          </div>
        )}
        {missing && (
          <div className="absolute inset-x-4 bottom-4 rounded-xl border border-white/10 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur">
            <FFmpegMissingDialog onSelected={runChecks} onError={setError} />
          </div>
        )}
        {error && (
          <div className="absolute inset-x-4 bottom-4 rounded-md border border-red-500/30 bg-red-500/20 p-3 text-sm text-red-100 backdrop-blur">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
