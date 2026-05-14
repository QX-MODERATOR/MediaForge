import { Play, Square, RotateCcw, X } from "lucide-react";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { useAppStore } from "../state/app-store";
import { cn } from "../lib/utils";

export function QueuePanel({ compact = false }: { compact?: boolean }) {
  const { queue, startJob, cancelJob, removeJob } = useAppStore();
  const rows = compact ? queue.slice(0, 4) : queue;

  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Queue</CardTitle>
        <Badge>{queue.length} jobs</Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 && <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No jobs queued yet.</div>}
        {rows.map((job) => (
          <div key={job.id} className="rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{job.operationType}</div>
                <div className="truncate text-xs text-muted-foreground">{job.outputFile}</div>
              </div>
              <Badge className={statusClass(job.status)}>{job.status}</Badge>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all" style={{ width: `${Math.max(0, Math.min(100, job.progress.percentage))}%` }} />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
              <span>{job.progress.percentage.toFixed(1)}%</span>
              <span>{job.progress.speed ?? "Waiting"}</span>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Button size="sm" variant="secondary" disabled={job.status === "running" || job.status === "completed"} onClick={() => startJob(job.id)}>
                {job.status === "failed" ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {job.status === "failed" ? "Retry" : "Start"}
              </Button>
              <Button size="sm" variant="outline" disabled={job.status !== "running"} onClick={() => cancelJob(job.id)}>
                <Square className="h-4 w-4" />
                Cancel
              </Button>
              {!compact && (
                <Button size="sm" variant="ghost" disabled={job.status === "running"} onClick={() => removeJob(job.id)}>
                  <X className="h-4 w-4" />
                  Remove
                </Button>
              )}
            </div>
            {job.error && <div className="mt-2 text-xs text-destructive">{job.error}</div>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function statusClass(status: string) {
  return cn(
    status === "completed" && "border-emerald-500/30 text-emerald-600",
    status === "running" && "border-blue-500/30 text-blue-600",
    status === "failed" && "border-destructive/30 text-destructive",
  );
}
