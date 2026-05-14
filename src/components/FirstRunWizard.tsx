import { useEffect, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { api } from "../lib/tauri";
import type { HardwareSummary, Recommendation, UsagePreference } from "../lib/types";
import { useAppStore } from "../state/app-store";
import { HardwareSummary as HardwareSummaryCard } from "./HardwareSummary";
import { RecommendedBadge } from "./RecommendedBadge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Badge } from "./ui/badge";

const preferences: { value: UsagePreference; label: string; description: string }[] = [
  { value: "bestCompatibility", label: "Best compatibility", description: "H.264 MP4 for the safest playback." },
  { value: "smallestFileSize", label: "Smallest file size", description: "Prefer H.265/HEVC when available." },
  { value: "fastestProcessing", label: "Fastest processing", description: "Use hardware acceleration when possible." },
  { value: "bestQuality", label: "Best quality", description: "Prefer CPU encoding with slower presets." },
];

export function FirstRunWizard() {
  const { ffmpeg, hardware: storedHardware, refresh } = useAppStore();
  const [step, setStep] = useState(1);
  const [hardware, setHardware] = useState<HardwareSummary | undefined>(storedHardware);
  const [preference, setPreference] = useState<UsagePreference>("bestCompatibility");
  const [recommendation, setRecommendation] = useState<Recommendation | undefined>(storedHardware?.recommended);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!hardware) {
      api.hardwareSummary().then((value) => {
        setHardware(value);
        setRecommendation(value.recommended);
      });
    }
  }, [hardware]);

  useEffect(() => {
    api.recommendation(preference).then(setRecommendation).catch(() => undefined);
  }, [preference]);

  async function save() {
    if (!recommendation) return;
    setSaving(true);
    setError("");
    try {
      await api.saveFirstRunDefaults({
        preference,
        preferredEncoder: recommendation.encoder,
        preferredPreset: recommendation.preset,
        preferredCrf: recommendation.crf,
        preferredOutputFormat: recommendation.outputFormat,
        hardwareAcceleration: recommendation.hardwareAcceleration,
      });
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur">
      <Card className="max-h-[92vh] w-full max-w-3xl overflow-y-auto">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle>MediaForge setup</CardTitle>
              <CardDescription>Choose simple defaults once. You can change them later in Settings.</CardDescription>
            </div>
            <Badge>Step {step} / 4</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {step === 1 && (
            <div className="rounded-md border border-border p-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Check className="h-4 w-4 text-emerald-500" />
                FFmpeg {ffmpeg?.available ? "found" : "missing"}
              </div>
              <div className="mt-2 break-words text-sm text-muted-foreground">{ffmpeg?.ffmpegPath ?? "No FFmpeg path configured."}</div>
              <div className="mt-2 text-sm text-muted-foreground">{ffmpeg?.ffmpegVersion}</div>
            </div>
          )}

          {step === 2 && <HardwareSummaryCard hardware={hardware} />}

          {step === 3 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {preferences.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setPreference(item.value)}
                  className={`rounded-md border p-4 text-left transition-colors ${preference === item.value ? "border-primary bg-primary/10" : "border-border hover:bg-accent"}`}
                >
                  <div className="font-medium">{item.label}</div>
                  <div className="mt-1 text-sm text-muted-foreground">{item.description}</div>
                </button>
              ))}
            </div>
          )}

          {step === 4 && (
            <div className="rounded-md border border-border p-4">
              <div className="flex items-center gap-2 font-medium">
                Save defaults <RecommendedBadge />
              </div>
              <div className="mt-3 text-sm text-muted-foreground">{recommendation?.summary}</div>
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <Info label="Encoder" value={recommendation?.encoder ?? "libx264"} />
                <Info label="Format" value={(recommendation?.outputFormat ?? "mp4").toUpperCase()} />
                <Info label="Preset" value={recommendation?.preset ?? "medium"} />
                <Info label="CRF" value={`${recommendation?.crf ?? 23}`} />
              </div>
            </div>
          )}

          {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

          <div className="flex flex-col justify-end gap-2 border-t border-border pt-4 sm:flex-row">
            {step > 1 && <Button variant="outline" onClick={() => setStep((value) => value - 1)}>Back</Button>}
            {step < 4 && <Button onClick={() => setStep((value) => value + 1)}>Next <ChevronRight className="h-4 w-4" /></Button>}
            {step === 4 && <Button disabled={saving || !recommendation} onClick={save}>{saving ? "Saving..." : "Save defaults"}</Button>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 font-medium">{value}</div>
    </div>
  );
}
