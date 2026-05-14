import { FileVideo, Gauge, Music, WandSparkles, VolumeX } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { QueuePanel } from "../components/QueuePanel";
import { useAppStore } from "../state/app-store";
import type { FfmpegStatus, GpuInfo, HardwareAcceleration, HardwareSummary } from "../lib/types";

const actions = [
  ["compress", "Compress Video", Gauge],
  ["remove-audio", "Remove Audio", VolumeX],
  ["add-audio", "Add Audio", Music],
  ["convert", "Convert Format", WandSparkles],
  ["extract-audio", "Extract Audio", FileVideo],
] as const;

export function Dashboard() {
  const { ffmpeg, hardware, queue, setPage } = useAppStore();
  const completed = queue.filter((job) => job.status === "completed").length;
  const failed = queue.filter((job) => job.status === "failed").length;
  const hardwareMetric = buildHardwareMetric(hardware, ffmpeg);

  return (
    <div className="p-4 sm:p-6">
      <div className="space-y-5">
        {ffmpeg?.warning && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{ffmpeg.warning}</div>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Metric title="FFmpeg" value={ffmpeg?.available ? "Ready" : "Missing"} detail={ffmpeg?.ffmpegVersion ?? "Not detected"} />
          <Metric title="Queue" value={`${queue.length}`} detail={`${completed} completed, ${failed} failed`} />
          <Metric title="Hardware" value={hardwareMetric.value} detail={hardwareMetric.detail} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {actions.map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPage(id)}
                className="flex min-h-28 flex-col items-start justify-between rounded-md border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <Icon className="h-5 w-5 text-primary" />
                <span className="text-sm font-medium">{label}</span>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
            <CardTitle>Recent Output Files</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setPage("queue")}>View all</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {queue.filter((job) => job.status === "completed").slice(0, 5).map((job) => (
              <div key={job.id} className="flex flex-col gap-1 rounded-md border border-border p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="truncate">{job.outputFile}</span>
                <span className="text-muted-foreground">{job.operationType}</span>
              </div>
            ))}
            {completed === 0 && <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Finished files will appear here.</div>}
          </CardContent>
        </Card>
        <QueuePanel compact />
      </div>
    </div>
  );
}

function buildHardwareMetric(hardware?: HardwareSummary, ffmpeg?: FfmpegStatus) {
  if (hardware) {
    return {
      value: summarizeGpus(hardware.gpus),
      detail: `Recommended encoder: ${hardware.recommended.encoder}`,
    };
  }

  if (ffmpeg?.available) {
    const available = summarizeAcceleration(ffmpeg.hardware);
    return {
      value: available || "Detecting",
      detail: available ? "Available FFmpeg hardware encoders" : "Hardware details are loading",
    };
  }

  return {
    value: "Unavailable",
    detail: "FFmpeg is required for encoder detection",
  };
}

function summarizeGpus(gpus: GpuInfo[]) {
  const names = gpus
    .map((gpu) => gpu.name)
    .filter((name) => name && name !== "Unknown GPU");
  return names.length > 0 ? names.join(", ") : "Unknown GPU";
}

function summarizeAcceleration(items: HardwareAcceleration[]) {
  const labels = items
    .filter((item) => item !== "none")
    .map(labelHardwareAcceleration);
  return labels.join(", ");
}

function labelHardwareAcceleration(value: HardwareAcceleration) {
  if (value === "nvidiaNvenc") return "NVIDIA NVENC";
  if (value === "intelQuickSync") return "Intel Quick Sync";
  if (value === "amdAmf") return "AMD AMF";
  return "CPU";
}

function Metric({ title, value, detail }: { title: string; value: string; detail?: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="text-xs uppercase text-muted-foreground">{title}</div>
        <div className="mt-2 break-words text-2xl font-semibold leading-tight">{value}</div>
        <div className="mt-2 break-words text-xs leading-5 text-muted-foreground">{detail}</div>
      </CardContent>
    </Card>
  );
}
