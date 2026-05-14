import { Pause, Play } from "lucide-react";
import { QueuePanel } from "../components/QueuePanel";
import { RecommendedBadge } from "../components/RecommendedBadge";
import { Button } from "../components/ui/button";
import { api } from "../lib/tauri";

export function QueuePage() {
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Batch Queue</h1>
          <p className="mt-1 text-sm text-muted-foreground">Run, cancel, retry, and inspect media processing jobs.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => api.pauseQueue()}><Pause className="h-4 w-4" />Pause</Button>
          <Button onClick={() => api.resumeQueue()}><Play className="h-4 w-4" />Resume</Button>
        </div>
      </div>
      <div className="flex flex-col gap-2 rounded-md border border-amber-500/20 bg-amber-500/10 p-3 text-sm sm:flex-row sm:items-center">
        <RecommendedBadge label="Batch tip" />
        <span>For large batches, test one file first. Estimated time improves after the first job reports progress and speed.</span>
      </div>
      <QueuePanel />
    </div>
  );
}
