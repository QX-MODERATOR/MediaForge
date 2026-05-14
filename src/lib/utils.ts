import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes?: number | null) {
  if (!bytes) return "Unknown";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatDuration(seconds?: number | null) {
  if (!seconds) return "Unknown";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function extensionFor(path: string, fallback = "mp4") {
  const name = path.split(/[\\/]/).pop() ?? "";
  return name.includes(".") ? name.split(".").pop() || fallback : fallback;
}

export function outputBeside(input: string, suffix: string, extension?: string) {
  if (!input) return "";
  const parts = input.split(/[\\/]/);
  const filename = parts.pop() ?? "output.mp4";
  const separator = input.includes("/") && !input.includes("\\") ? "/" : "\\";
  const folder = parts.join(separator);
  const stem = filename.replace(/\.[^.]+$/, "");
  const ext = extension ?? extensionFor(filename);
  return `${folder ? `${folder}${separator}` : ""}${stem} ${suffix}.${ext}`;
}
