import { useEffect, useState } from "react";
import { RefreshCcw, RotateCcw, Save, ShieldAlert } from "lucide-react";
import { FilePicker } from "../components/FilePicker";
import { FormField } from "../components/FormField";
import { HardwareSummary } from "../components/HardwareSummary";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Switch } from "../components/ui/switch";
import { api } from "../lib/tauri";
import type { AdminRequirement, AppConfig, HardwareAcceleration, ThemeMode } from "../lib/types";
import { useAppStore } from "../state/app-store";

export function SettingsPage() {
  const { ffmpeg, refresh } = useAppStore();
  const [form, setForm] = useState<AppConfig | null>(null);
  const [message, setMessage] = useState("");
  const [admin, setAdmin] = useState<AdminRequirement | null>(null);
  const { hardware } = useAppStore();

  useEffect(() => {
    if (ffmpeg?.config) setForm(ffmpeg.config);
  }, [ffmpeg]);

  useEffect(() => {
    if (!form?.defaultOutputFolder) {
      setAdmin(null);
      return;
    }
    api.assessAdminRequirement("writeOutput", form.defaultOutputFolder).then(setAdmin).catch(() => setAdmin(null));
  }, [form?.defaultOutputFolder]);

  if (!form) return <div className="p-4 text-sm text-muted-foreground sm:p-6">Loading settings...</div>;

  async function save() {
    await api.setFfmpegPath({
      ffmpegPath: form?.ffmpegPath,
      ffprobePath: form?.ffprobePath,
      defaultOutputFolder: form?.defaultOutputFolder,
      overwrite: form?.overwrite,
      askBeforeOverwrite: form?.askBeforeOverwrite,
      theme: form?.theme,
      maxParallelJobs: form?.maxParallelJobs,
      notifications: form?.notifications,
      saveLogs: form?.saveLogs,
      autoOpenOutputFolder: form?.autoOpenOutputFolder,
      hardwareAcceleration: form?.hardwareAcceleration,
      useHardwareAcceleration: form?.useHardwareAcceleration,
      preferredEncoder: form?.preferredEncoder,
      preferredPreset: form?.preferredPreset,
      preferredCrf: form?.preferredCrf,
      preferredOutputFormat: form?.preferredOutputFormat,
      usagePreference: form?.usagePreference,
    });
    setMessage("Settings saved.");
    await refresh();
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">Configure FFmpeg, output behavior, theme, queue limits, and acceleration.</p>
        </div>
        <Button onClick={save}><Save className="h-4 w-4" />Save</Button>
      </div>
      {message && <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{message}</div>}
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>FFmpeg</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <FormField label="FFmpeg executable"><FilePicker value={form.ffmpegPath ?? ""} onChange={(ffmpegPath) => setForm({ ...form, ffmpegPath })} /></FormField>
            <FormField label="FFprobe executable"><FilePicker value={form.ffprobePath ?? ""} onChange={(ffprobePath) => setForm({ ...form, ffprobePath })} /></FormField>
            <FormField label="Default output folder"><FilePicker directory value={form.defaultOutputFolder ?? ""} onChange={(defaultOutputFolder) => setForm({ ...form, defaultOutputFolder })} /></FormField>
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <div>{ffmpeg?.ffmpegVersion ?? "FFmpeg not detected"}</div>
              <div className="mt-1 text-muted-foreground">{ffmpeg?.ffprobeVersion ?? "FFprobe not detected"}</div>
            </div>
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
              Recommended: use portable FFmpeg inside the app folder. This avoids administrator permission and system PATH changes.
            </div>
            <Button variant="outline" onClick={refresh}><RefreshCcw className="h-4 w-4" />Detect again</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Behavior</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="Preferred encoder">
                <Select value={form.preferredEncoder} onChange={(event) => setForm({ ...form, preferredEncoder: event.target.value })}>
                  <option value="libx264">CPU H.264 libx264</option>
                  <option value="libx265">CPU H.265 libx265</option>
                  <option value="h264_nvenc">NVIDIA H.264 NVENC</option>
                  <option value="hevc_nvenc">NVIDIA H.265 NVENC</option>
                  <option value="h264_qsv">Intel H.264 Quick Sync</option>
                  <option value="hevc_qsv">Intel H.265 Quick Sync</option>
                  <option value="h264_amf">AMD H.264 AMF</option>
                  <option value="hevc_amf">AMD H.265 AMF</option>
                </Select>
              </FormField>
              <FormField label="Preferred output format">
                <Select value={form.preferredOutputFormat} onChange={(event) => setForm({ ...form, preferredOutputFormat: event.target.value })}>
                  <option value="mp4">MP4</option>
                  <option value="mkv">MKV</option>
                  <option value="webm">WebM</option>
                  <option value="mov">MOV</option>
                </Select>
              </FormField>
              <FormField label="Preferred preset">
                <Select value={form.preferredPreset} onChange={(event) => setForm({ ...form, preferredPreset: event.target.value })}>
                  <option value="ultrafast">ultrafast</option>
                  <option value="veryfast">veryfast</option>
                  <option value="fast">fast</option>
                  <option value="medium">medium</option>
                  <option value="slow">slow</option>
                  <option value="slower">slower</option>
                </Select>
              </FormField>
              <FormField label="Preferred CRF">
                <Input type="number" min={0} max={51} value={form.preferredCrf} onChange={(event) => setForm({ ...form, preferredCrf: Number(event.target.value) })} />
              </FormField>
              <FormField label="Theme">
                <Select value={form.theme} onChange={(event) => setForm({ ...form, theme: event.target.value as ThemeMode })}>
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </Select>
              </FormField>
              <FormField label="Max parallel jobs">
                <Input type="number" min={1} max={8} value={form.maxParallelJobs} onChange={(event) => setForm({ ...form, maxParallelJobs: Number(event.target.value) })} />
              </FormField>
              <FormField label="Hardware acceleration">
                <Select value={form.hardwareAcceleration} onChange={(event) => setForm({ ...form, hardwareAcceleration: event.target.value as HardwareAcceleration })}>
                  <option value="none">None</option>
                  <option value="nvidiaNvenc">NVIDIA NVENC</option>
                  <option value="intelQuickSync">Intel Quick Sync</option>
                  <option value="amdAmf">AMD AMF</option>
                </Select>
              </FormField>
            </div>
            <SettingSwitch label="Use hardware acceleration when available" checked={form.useHardwareAcceleration} onChange={(useHardwareAcceleration) => setForm({ ...form, useHardwareAcceleration })} />
            <SettingSwitch label="Ask before overwrite" checked={form.askBeforeOverwrite} onChange={(askBeforeOverwrite) => setForm({ ...form, askBeforeOverwrite, overwrite: !askBeforeOverwrite })} />
            <SettingSwitch label="Notifications" checked={form.notifications} onChange={(notifications) => setForm({ ...form, notifications })} />
            <SettingSwitch label="Save logs" checked={form.saveLogs} onChange={(saveLogs) => setForm({ ...form, saveLogs })} />
            <SettingSwitch label="Auto-open output folder" checked={form.autoOpenOutputFolder} onChange={(autoOpenOutputFolder) => setForm({ ...form, autoOpenOutputFolder })} />
            <Button variant="outline" onClick={async () => { await api.resetFirstRunWizard(); await refresh(); }}>
              <RotateCcw className="h-4 w-4" />
              Reset first-run wizard
            </Button>
          </CardContent>
        </Card>
      </div>
      {admin?.required && (
        <Card className="border-amber-500/30">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2 font-medium text-amber-600">
              <ShieldAlert className="h-4 w-4" />
              Administrator permission is required for this action.
            </div>
            <p className="text-sm text-muted-foreground">{admin.reason}</p>
            <p className="text-sm text-muted-foreground">{admin.recommendedAction}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => api.restartAsAdmin()}>Restart as Administrator</Button>
              <Button variant="secondary" onClick={() => setForm({ ...form, defaultOutputFolder: null })}>Choose another folder</Button>
              <Button variant="ghost" onClick={() => setAdmin(null)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}
      <HardwareSummary hardware={hardware} />
    </div>
  );
}

function SettingSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border border-border p-3">
      <span className="text-sm font-medium">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
