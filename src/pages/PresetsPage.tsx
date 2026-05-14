import { useState } from "react";
import { Download, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { api } from "../lib/tauri";
import type { Preset } from "../lib/types";
import { useAppStore } from "../state/app-store";

export function PresetsPage() {
  const { presets, refresh } = useAppStore();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  async function create() {
    const now = new Date().toISOString();
    await api.savePreset({
      id: crypto.randomUUID(),
      name,
      description,
      operationType: "compression",
      settings: { crf: 23, preset: "medium", codec: "h264" },
      createdAt: now,
      updatedAt: now,
    });
    setName("");
    setDescription("");
    await refresh();
  }

  async function remove(preset: Preset) {
    await api.deletePreset(preset.id);
    await refresh();
  }

  async function exportJson() {
    const text = await api.exportPresets();
    await navigator.clipboard.writeText(text);
  }

  async function importJson() {
    const json = prompt("Paste preset JSON");
    if (json) {
      await api.importPresets(json);
      await refresh();
    }
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Presets</h1>
          <p className="mt-1 text-sm text-muted-foreground">Save, duplicate, import, and export reusable operation settings.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={importJson}><Upload className="h-4 w-4" />Import</Button>
          <Button variant="outline" onClick={exportJson}><Download className="h-4 w-4" />Export</Button>
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Card>
          <CardHeader><CardTitle>Create preset</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
            <Textarea placeholder="Description" value={description} onChange={(event) => setDescription(event.target.value)} />
            <Button disabled={!name} onClick={create}><Plus className="h-4 w-4" />Create</Button>
          </CardContent>
        </Card>
        <div className="grid gap-3">
          {presets.map((preset) => (
            <Card key={preset.id}>
              <CardContent className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="font-medium">{preset.name}</div>
                  <div className="break-words text-sm text-muted-foreground">{preset.description}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{preset.operationType}</div>
                </div>
                <Button variant="ghost" size="icon" onClick={() => remove(preset)}><Trash2 className="h-4 w-4" /></Button>
              </CardContent>
            </Card>
          ))}
          {presets.length === 0 && <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No presets yet.</div>}
        </div>
      </div>
    </div>
  );
}
