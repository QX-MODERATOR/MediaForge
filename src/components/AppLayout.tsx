import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AudioLines,
  Gauge,
  Home,
  Layers,
  ListVideo,
  Logs,
  Merge,
  Music,
  PanelLeft,
  Scissors,
  Settings,
  SlidersHorizontal,
  VolumeX,
  WandSparkles,
  Menu,
  X,
} from "lucide-react";
import { useAppStore } from "../state/app-store";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

const nav = [
  { id: "dashboard", label: "Dashboard", icon: Home },
  { id: "compress", label: "Compress Video", icon: Gauge },
  { id: "convert", label: "Convert Format", icon: WandSparkles },
  { id: "remove-audio", label: "Remove Audio", icon: VolumeX },
  { id: "add-audio", label: "Add Audio", icon: Music },
  { id: "extract-audio", label: "Extract Audio", icon: AudioLines },
  { id: "trim", label: "Trim Video", icon: Scissors },
  { id: "merge", label: "Merge Videos", icon: Merge },
  { id: "resize", label: "Resize / Scale", icon: PanelLeft },
  { id: "fps", label: "Change FPS", icon: Activity },
  { id: "bitrate", label: "Change Bitrate", icon: SlidersHorizontal },
  { id: "convert-audio", label: "Convert Audio", icon: AudioLines },
  { id: "queue", label: "Batch Queue", icon: ListVideo },
  { id: "presets", label: "Presets", icon: Layers },
  { id: "logs", label: "Logs", icon: Logs },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { currentPage, setPage, ffmpeg, queue } = useAppStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const contentRef = useRef<HTMLElement>(null);
  const running = queue.filter((job) => job.status === "running").length;

  useEffect(() => {
    contentRef.current?.focus({ preventScroll: true });
  }, [currentPage]);

  return (
    <div className="grid h-dvh max-h-dvh min-h-0 overflow-hidden bg-background text-foreground lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="hidden h-dvh min-h-0 flex-col overflow-hidden border-r border-border bg-card lg:flex">
        <div className="shrink-0 border-b border-border p-5">
          <div className="text-xl font-semibold tracking-tight">MediaForge</div>
          <div className="mt-1 text-xs text-muted-foreground">FFmpeg without the command line</div>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto p-3">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={cn(
                  "mb-1 flex h-9 w-full items-center gap-3 rounded-md px-3 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
                  currentPage === item.id && "bg-primary/10 text-primary",
                )}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden">
        <header className="shrink-0 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-3 py-2 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen((open) => !open)}>
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
            <div className="mr-1 min-w-0 lg:hidden">
              <div className="truncate text-sm font-semibold">MediaForge</div>
            </div>
            <Badge className={ffmpeg?.available ? "border-emerald-500/30 text-emerald-600" : "border-destructive/30 text-destructive"}>
              {ffmpeg?.available ? "FFmpeg ready" : "FFmpeg missing"}
            </Badge>
            {ffmpeg?.source && <span className="hidden truncate text-xs text-muted-foreground sm:inline">{ffmpeg.source}</span>}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{running} running</span>
            <Button variant="outline" size="sm" onClick={() => setPage("queue")}>
              Queue {queue.length}
            </Button>
          </div>
          {mobileOpen && (
            <nav className="flex w-full gap-2 overflow-x-auto pb-1 lg:hidden">
              {nav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setMobileOpen(false);
                    }}
                    className={cn(
                      "flex h-9 shrink-0 items-center gap-2 rounded-md border border-border px-3 text-sm text-muted-foreground",
                      currentPage === item.id && "border-primary/40 bg-primary/10 text-primary",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          )}
        </header>
        <main
          ref={contentRef}
          tabIndex={0}
          role="region"
          aria-label="MediaForge content"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth focus-visible:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
