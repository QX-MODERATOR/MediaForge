import type { HardwareSummary as HardwareSummaryType } from "../lib/types";
import { formatBytes } from "../lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { RecommendedBadge } from "./RecommendedBadge";

export function HardwareSummary({ hardware }: { hardware?: HardwareSummaryType }) {
  if (!hardware) {
    return <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">Hardware details are loading.</div>;
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Hardware Summary</CardTitle>
        <RecommendedBadge />
      </CardHeader>
      <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
        <Info label="CPU" value={`${hardware.cpuName} (${hardware.physicalCores} cores / ${hardware.threads} threads)`} />
        <Info label="RAM" value={formatBytes(hardware.ramBytes)} />
        <Info label="GPU" value={hardware.gpus.map((gpu) => gpu.name).join(", ")} />
        <Info label="OS" value={hardware.os} />
        <Info label="Recommended encoder" value={hardware.recommended.encoder} />
        <Info label="Default format" value={hardware.recommended.outputFormat.toUpperCase()} />
      </CardContent>
    </Card>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 break-words font-medium">{value}</div>
    </div>
  );
}
