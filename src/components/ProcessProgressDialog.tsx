import { CheckCircle2, ExternalLink, FolderOpen, Loader2, Square, XCircle } from "lucide-react";
import { api } from "../lib/tauri";
import type { Job } from "../lib/types";
import { useAppStore } from "../state/app-store";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

interface ProcessProgressDialogProps {
  jobId: string | null;
  onClose: () => void;
}

export function ProcessProgressDialog({ jobId, onClose }: ProcessProgressDialogProps) {
  const { queue, cancelJob } = useAppStore();
  if (!jobId) return null;

  const job = queue.find((item) => item.id === jobId);
  const progress = job ? normalizedProgress(job) : 0;
  const isFinished = job?.status === "completed";
  const isRunning = job?.status === "running";
  const isFailed = job?.status === "failed";
  const title = isFinished ? "Finished" : isFailed ? "Processing failed" : isRunning ? "Processing" : "Starting";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-[560px] rounded-lg border border-border bg-card text-card-foreground shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-border p-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isFinished ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              ) : isFailed ? (
                <XCircle className="h-5 w-5 text-destructive" />
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              )}
              <h2 className="text-lg font-semibold">{title}</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {job?.operationType ?? "Preparing the job..."}
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>

        <div className="space-y-5 p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <Badge className={statusClass(job)}>{job?.status ?? "starting"}</Badge>
              <span className="font-mono text-lg font-semibold">{progress.toFixed(1)}%</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <Info label="Output" value={job?.outputFile ?? "Waiting for output path..."} />
            <Info label="Speed" value={job?.progress.speed ?? "Waiting"} />
            <Info label="ETA" value={formatEta(job?.progress.etaSeconds)} />
            <Info label="Frame / FPS" value={formatFrame(job)} />
          </div>

          {isFinished && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
              Finished. You can open the output file or reveal it in its folder.
            </div>
          )}

          {job?.error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {job.error}
            </div>
          )}

          <div className="flex flex-col justify-end gap-2 border-t border-border pt-4 sm:flex-row">
            {isRunning && job && (
              <Button type="button" variant="outline" onClick={() => cancelJob(job.id)}>
                <Square className="h-4 w-4" />
                Cancel
              </Button>
            )}
            {isFinished && job && (
              <>
                <Button type="button" variant="secondary" onClick={() => api.openOutputFolder(job.outputFile)}>
                  <FolderOpen className="h-4 w-4" />
                  Open folder
                </Button>
                <Button type="button" onClick={() => api.openOutputFile(job.outputFile)}>
                  <ExternalLink className="h-4 w-4" />
                  Open file
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md bg-muted/50 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 break-words font-medium">{value}</div>
    </div>
  );
}

function normalizedProgress(job: Job) {
  if (job.status === "completed") return 100;
  return Math.max(0, Math.min(100, job.progress.percentage));
}

function formatEta(seconds?: number | null) {
  if (seconds == null) return "Calculating";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes}m ${rest}s` : `${rest}s`;
}

function formatFrame(job?: Job) {
  if (!job) return "Waiting";
  const frame = job.progress.currentFrame ?? "-";
  const fps = job.progress.fps ? `${job.progress.fps.toFixed(1)} fps` : "fps pending";
  return `${frame} / ${fps}`;
}

function statusClass(job?: Job) {
  if (job?.status === "completed") return "border-emerald-500/30 text-emerald-600";
  if (job?.status === "failed") return "border-destructive/30 text-destructive";
  if (job?.status === "running") return "border-blue-500/30 text-blue-600";
  return "border-muted-foreground/30 text-muted-foreground";
}
