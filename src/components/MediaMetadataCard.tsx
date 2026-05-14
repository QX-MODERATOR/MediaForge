import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import type { MediaMetadata } from "../lib/types";
import { formatBytes, formatDuration } from "../lib/utils";

export function MediaMetadataCard({ metadata }: { metadata?: MediaMetadata | null }) {
  if (!metadata) {
    return null;
  }

  const rows = [
    ["Duration", formatDuration(metadata.duration)],
    ["Size", formatBytes(metadata.size)],
    ["Format", metadata.format ?? "Unknown"],
    ["Video", metadata.videoCodec ?? "None"],
    ["Audio", metadata.audioCodec ?? "None"],
    ["Resolution", metadata.width && metadata.height ? `${metadata.width} x ${metadata.height}` : "Unknown"],
    ["Bitrate", metadata.bitrate ? `${Math.round(metadata.bitrate / 1000)} kbps` : "Unknown"],
    ["FPS", metadata.fps ? metadata.fps.toFixed(2) : "Unknown"],
    ["Channels", metadata.audioChannels?.toString() ?? "Unknown"],
    ["Sample rate", metadata.sampleRate ? `${metadata.sampleRate} Hz` : "Unknown"],
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="break-words">{metadata.filename}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="rounded-md bg-muted/50 p-3">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="mt-1 break-words font-medium">{value}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
