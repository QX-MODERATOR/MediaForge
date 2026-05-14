import { useEffect, useState } from "react";
import { Copy, Save, Trash2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Select } from "../components/ui/select";
import { api } from "../lib/tauri";
import type { LogEntry } from "../lib/types";
import { useAppStore } from "../state/app-store";

export function LogsPage() {
  const { logs, refreshLogs } = useAppStore();
  const [level, setLevel] = useState("");
  const [filtered, setFiltered] = useState<LogEntry[]>(logs);

  useEffect(() => {
    if (!level) setFiltered(logs);
    else setFiltered(logs.filter((entry) => entry.level === level));
  }, [logs, level]);

  async function clear() {
    await api.clearLogs();
    await refreshLogs();
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Logs</h1>
          <p className="mt-1 text-sm text-muted-foreground">Raw FFmpeg command output, progress messages, warnings, and errors.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={level} onChange={(event) => setLevel(event.target.value)} className="sm:w-40">
            <option value="">All levels</option>
            <option value="error">Errors</option>
            <option value="warning">Warnings</option>
            <option value="info">Info</option>
            <option value="debug">Debug</option>
          </Select>
          <Button variant="outline" onClick={() => navigator.clipboard.writeText(filtered.map((entry) => `[${entry.level}] ${entry.message}`).join("\n"))}><Copy className="h-4 w-4" />Copy</Button>
          <Button variant="outline" onClick={() => api.saveLogsToFile()}><Save className="h-4 w-4" />Save</Button>
          <Button variant="destructive" onClick={clear}><Trash2 className="h-4 w-4" />Clear</Button>
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle>{filtered.length} entries</CardTitle></CardHeader>
        <CardContent>
          <div className="max-h-[620px] overflow-auto rounded-md bg-zinc-950 p-4 font-mono text-xs text-zinc-100">
            {filtered.map((entry) => (
              <div key={entry.id} className="mb-2">
                <span className="text-zinc-500">{new Date(entry.createdAt).toLocaleTimeString()} </span>
                <span className={entry.level === "error" ? "text-red-300" : entry.level === "warning" ? "text-amber-300" : "text-zinc-300"}>[{entry.level}] </span>
                {entry.message}
              </div>
            ))}
            {filtered.length === 0 && <div className="text-zinc-500">No logs yet.</div>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
