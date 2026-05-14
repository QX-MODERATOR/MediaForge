import type { AdvancedOptions } from "../lib/types";
import { FormField } from "./FormField";
import { Input } from "./ui/input";
import { Switch } from "./ui/switch";

interface AdvancedPanelProps {
  value: AdvancedOptions;
  onChange: (value: AdvancedOptions) => void;
}

export function AdvancedPanel({ value, onChange }: AdvancedPanelProps) {
  function set<K extends keyof AdvancedOptions>(key: K, next: AdvancedOptions[K]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <div className="space-y-4 rounded-md border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">Advanced mode</div>
          <div className="text-xs text-muted-foreground">Expose codec filters and extra FFmpeg arguments.</div>
        </div>
        <Switch checked={value.enabled} onCheckedChange={(checked) => set("enabled", checked)} />
      </div>
      {value.enabled && (
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label="Tune">
            <Input value={value.tune ?? ""} onChange={(event) => set("tune", event.target.value || null)} />
          </FormField>
          <FormField label="Profile">
            <Input value={value.profile ?? ""} onChange={(event) => set("profile", event.target.value || null)} />
          </FormField>
          <FormField label="Level">
            <Input value={value.level ?? ""} onChange={(event) => set("level", event.target.value || null)} />
          </FormField>
          <FormField label="Pixel format">
            <Input value={value.pixelFormat ?? ""} onChange={(event) => set("pixelFormat", event.target.value || null)} />
          </FormField>
          <FormField label="Video filter">
            <Input value={value.videoFilter ?? ""} onChange={(event) => set("videoFilter", event.target.value || null)} />
          </FormField>
          <FormField label="Audio filter">
            <Input value={value.audioFilter ?? ""} onChange={(event) => set("audioFilter", event.target.value || null)} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Extra arguments" hint="Separate arguments with spaces. Quoted values are not parsed yet, so prefer simple flags here.">
              <Input
                value={value.extraArgs.join(" ")}
                onChange={(event) => set("extraArgs", event.target.value.split(" ").filter(Boolean))}
                placeholder="-movflags +faststart"
              />
            </FormField>
          </div>
        </div>
      )}
    </div>
  );
}
