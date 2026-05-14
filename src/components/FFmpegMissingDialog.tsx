import { open } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { Download, FolderOpen, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/tauri";
import { Button } from "./ui/button";

interface FFmpegMissingDialogProps {
  onSelected: () => void;
  onError: (message: string) => void;
}

interface InstallProgress {
  message: string;
  progress: number;
}

export function FFmpegMissingDialog({ onSelected, onError }: FFmpegMissingDialogProps) {
  const [busy, setBusy] = useState<"download" | "manual" | null>(null);
  const [status, setStatus] = useState("");
  const [installProgress, setInstallProgress] = useState<InstallProgress | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<InstallProgress>("ffmpeg-install-progress", (event) => {
      setInstallProgress(event.payload);
      setStatus(event.payload.message);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  async function selectManually() {
    setBusy("manual");
    setStatus("");
    try {
      const selected = await open({
        multiple: false,
        directory: true,
        title: "Select the folder that contains ffmpeg.exe and ffprobe.exe",
      });
      if (typeof selected !== "string") return;
      await api.setFfmpegPath({ ffmpegFolder: selected });
      onSelected();
    } catch (err) {
      onError(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function downloadFfmpeg() {
    setBusy("download");
    setStatus("Downloading and installing FFmpeg to C:\\MediaForge\\FFmpeg...");
    setInstallProgress({ message: "Preparing FFmpeg install...", progress: 2 });
    try {
      await api.downloadAndInstallFfmpeg();
      setStatus("FFmpeg installed. Checking it now...");
      onSelected();
    } catch (err) {
      onError(String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-4 text-left">
      <div className="text-base font-semibold text-amber-100">FFmpeg is required</div>
      <p className="mt-2 text-sm leading-6 text-amber-50/85">
        This app needs FFmpeg to process video and audio files. FFmpeg was not found on your system.
      </p>
      <p className="mt-2 text-xs leading-5 text-amber-50/70">
        The download option installs portable FFmpeg to C:\MediaForge\FFmpeg and saves the paths automatically.
      </p>
      {(status || installProgress) && (
        <div className="mt-3 rounded-md bg-black/25 p-2 text-xs text-amber-50/80">
          <div className="flex items-center justify-between gap-3">
            <span>{status || installProgress?.message}</span>
            {installProgress && <span>{Math.round(installProgress.progress)}%</span>}
          </div>
          {installProgress && (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/40">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-300 to-emerald-400 transition-[width] duration-300"
                style={{ width: `${Math.max(2, Math.min(100, installProgress.progress))}%` }}
              />
            </div>
          )}
        </div>
      )}
      <div className="mt-4 grid gap-2">
        <Button type="button" disabled={busy !== null} onClick={downloadFfmpeg}>
          <Download className="h-4 w-4" />
          {busy === "download" ? "Downloading FFmpeg..." : "Download and install FFmpeg"}
        </Button>
        <Button type="button" variant="secondary" disabled={busy !== null} onClick={selectManually}>
          <FolderOpen className="h-4 w-4" />
          {busy === "manual" ? "Opening folder picker..." : "Select FFmpeg folder manually"}
        </Button>
        <Button type="button" variant="outline" disabled={busy !== null} onClick={() => api.exitApp()}>
          <LogOut className="h-4 w-4" />
          Exit
        </Button>
      </div>
    </div>
  );
}
