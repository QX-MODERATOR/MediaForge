import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { ArrowDown, ArrowUp, Plus, Rocket, Scissors, Trash2 } from "lucide-react";
import { AdvancedPanel } from "../components/AdvancedPanel";
import { CommandPreview } from "../components/CommandPreview";
import { FileDropzone } from "../components/FileDropzone";
import { FilePicker } from "../components/FilePicker";
import { FormField } from "../components/FormField";
import { MediaMetadataCard } from "../components/MediaMetadataCard";
import { ProcessProgressDialog } from "../components/ProcessProgressDialog";
import { RecommendedBadge } from "../components/RecommendedBadge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Slider } from "../components/ui/slider";
import { Switch } from "../components/ui/switch";
import { Tabs } from "../components/ui/tabs";
import { api, defaultAdvanced } from "../lib/tauri";
import type { AddAudioOptions, CompressionOptions, MediaMetadata, MediaOperation, Recommendation, RecommendedCompressionSettings, RemoveAudioOptions, TrimSegment } from "../lib/types";
import { formatBytes, outputBeside } from "../lib/utils";
import { useAppStore } from "../state/app-store";

type ConvertOperation = Extract<MediaOperation, { kind: "convert" }>;
type ExtractAudioOperation = Extract<MediaOperation, { kind: "extractAudio" }>;
type TrimOperation = Extract<MediaOperation, { kind: "trim" }>;
type MergeOperation = Extract<MediaOperation, { kind: "merge" }>;
type ResizeOperation = Extract<MediaOperation, { kind: "resize" }>;
type FpsOperation = Extract<MediaOperation, { kind: "fps" }>;
type BitrateOperation = Extract<MediaOperation, { kind: "bitrate" }>;
type AudioConvertOperation = Extract<MediaOperation, { kind: "audioConvert" }>;

const encodePresets = ["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"];
const videoFormats = ["mp4", "mkv", "mov", "webm", "avi", "flv", "m4v"];
const audioFormats = ["mp3", "wav", "aac", "flac", "ogg", "m4a"];
const sampleRates = [22050, 32000, 44100, 48000, 96000];
const audioBitrates = [96, 128, 160, 192, 256, 320];
const probeRequests = new Map<string, Promise<MediaMetadata>>();
const probeDelayMs = 160;

export function CompressVideoPage() {
  const { ffmpeg, recommendation, refreshQueue } = useAppStore();
  const [mode, setMode] = useState("simple");
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [hasAppliedRecommendation, setHasAppliedRecommendation] = useState(false);
  const [userHasModifiedSettings, setUserHasModifiedSettings] = useState(false);
  const [recommendationMessage, setRecommendationMessage] = useState("");
  const [form, setForm] = useState<CompressionOptions>({
    input: "",
    output: "",
    crf: 23,
    quality: 70,
    preset: "medium",
    codec: "h264",
    targetSizeMb: null,
    videoBitrateKbps: null,
    keepResolution: true,
    width: 1920,
    height: 1080,
    keepAudio: true,
    audioBitrateKbps: 160,
    outputFormat: "mp4",
    overwrite: ffmpeg?.config.overwrite ?? false,
    hardwareAcceleration: ffmpeg?.config.hardwareAcceleration ?? "none",
    advanced: defaultAdvanced(),
  });

  const recommendedSettings = useMemo(
    () => buildRecommendedCompressionSettings(recommendation, ffmpeg),
    [recommendation, ffmpeg],
  );

  useEffect(() => {
    if (!recommendedSettings || hasAppliedRecommendation || userHasModifiedSettings) return;
    applyRecommendedSettings(recommendedSettings);
    setHasAppliedRecommendation(true);
  }, [recommendedSettings, hasAppliedRecommendation, userHasModifiedSettings]);
  useCommandPreview({ kind: "compression", ...form }, setCommand, setError);

  function updateCompressionForm(update: (current: CompressionOptions) => CompressionOptions) {
    setUserHasModifiedSettings(true);
    setRecommendationMessage("");
    setForm(update);
  }

  function applyRecommendedSettings(settings: RecommendedCompressionSettings) {
    setForm((current) => {
      const audioBitrateKbps = Number.parseInt(settings.audioBitrate, 10) || current.audioBitrateKbps || 160;
      const outputFormat = settings.outputFormat || current.outputFormat;
      return {
        ...current,
        codec: settings.codec,
        hardwareAcceleration: settings.hardwareAcceleration,
        preset: settings.preset,
        crf: settings.crf,
        quality: qualityFromCrf(settings.crf),
        outputFormat,
        audioBitrateKbps,
        keepAudio: settings.keepAudio,
        targetSizeMb: settings.mode === "target_size" ? current.targetSizeMb : null,
        videoBitrateKbps: settings.mode === "bitrate" ? current.videoBitrateKbps ?? 2500 : null,
        overwrite: ffmpeg?.config.overwrite ?? current.overwrite,
        output: current.input ? outputBeside(current.input, "compressed_video", outputFormat) : current.output,
      };
    });
    setRecommendationMessage(describeRecommendedCompression(settings));
  }

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "compressed_video", current.outputFormat) }));
    await probe(path, setMetadata, setError);
  }

  const estimate = useMemo(() => {
    if (!metadata?.size) return "Select a file to estimate output size.";
    const ratio = Math.max(0.12, Math.min(0.95, (52 - form.crf) / 52));
    return `Estimated output: ${formatBytes(metadata.size * ratio)}`;
  }, [metadata, form.crf]);

  return (
    <OperationFrame title="Compress Video" description="Tune CRF, codec, bitrate, dimensions, and audio settings for smaller video files." command={command} error={error} showRecommendation={false}>
      <FileDropzone onFiles={(files) => files[0] && setInput(files[0])} />
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader>
            <CardTitle>Compression Settings</CardTitle>
            <CardDescription>{estimate}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Tabs value={mode} onValueChange={setMode} items={[{ value: "simple", label: "Simple" }, { value: "advanced", label: "Advanced" }]} />
            {recommendedSettings && (
              <div className="flex flex-col gap-3 rounded-md border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <RecommendedBadge />
                  <span className="text-emerald-900 dark:text-emerald-100">
                    {recommendationMessage || describeRecommendedCompression(recommendedSettings, false)}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full shrink-0 sm:w-auto"
                  onClick={() => {
                    applyRecommendedSettings(recommendedSettings);
                    setHasAppliedRecommendation(true);
                    setUserHasModifiedSettings(false);
                  }}
                >
                  Apply Recommended Settings
                </Button>
              </div>
            )}
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => updateCompressionForm((current) => ({ ...current, output }))} label="Output" saveFile /></FormField>
            <ResponsiveGrid>
              <FormField label={`Target quality ${form.quality}%`}>
                <Slider min={1} max={100} value={form.quality} onChange={(event) => updateCompressionForm((current) => ({ ...current, quality: Number(event.target.value), crf: Math.round(35 - Number(event.target.value) / 5) }))} />
              </FormField>
              <FormField label={`CRF ${form.crf}`}>
                <Slider min={0} max={51} value={form.crf} onChange={(event) => updateCompressionForm((current) => ({ ...current, crf: Number(event.target.value), quality: qualityFromCrf(Number(event.target.value)) }))} />
              </FormField>
              <FormField label="Preset">
                <Select value={form.preset} onChange={(event) => updateCompressionForm((current) => ({ ...current, preset: event.target.value }))}>
                  {encodePresets.map((preset) => <option key={preset}>{preset}</option>)}
                </Select>
              </FormField>
              <FormField label="Codec">
                <Select value={form.codec} onChange={(event) => updateCompressionForm((current) => ({ ...current, codec: event.target.value as CompressionOptions["codec"] }))}>
                  <option value="h264">H.264 libx264</option>
                  <option value="h265">H.265 libx265</option>
                  <option value="vp9">VP9</option>
                  <option value="av1">AV1</option>
                </Select>
              </FormField>
              <FormField label="Target file size MB">
                <Input type="number" value={form.targetSizeMb ?? ""} onChange={(event) => updateCompressionForm((current) => ({ ...current, targetSizeMb: optionalNumber(event.target.value), videoBitrateKbps: null }))} />
              </FormField>
              <FormField label="Video bitrate kbps">
                <Input type="number" value={form.videoBitrateKbps ?? ""} onChange={(event) => updateCompressionForm((current) => ({ ...current, videoBitrateKbps: optionalNumber(event.target.value), targetSizeMb: null }))} />
              </FormField>
            </ResponsiveGrid>
            <ToggleRow label="Keep original resolution" checked={form.keepResolution} onChange={(keepResolution) => updateCompressionForm((current) => ({ ...current, keepResolution }))} />
            {!form.keepResolution && (
              <ResponsiveGrid>
                <FormField label="Width"><Input type="number" value={form.width ?? ""} onChange={(event) => updateCompressionForm((current) => ({ ...current, width: Number(event.target.value) }))} /></FormField>
                <FormField label="Height"><Input type="number" value={form.height ?? ""} onChange={(event) => updateCompressionForm((current) => ({ ...current, height: Number(event.target.value) }))} /></FormField>
              </ResponsiveGrid>
            )}
            <ToggleRow label="Keep audio" checked={form.keepAudio} onChange={(keepAudio) => updateCompressionForm((current) => ({ ...current, keepAudio }))} />
            <ResponsiveGrid>
              <FormField label="Audio bitrate"><BitrateSelect value={form.audioBitrateKbps ?? 160} onChange={(audioBitrateKbps) => updateCompressionForm((current) => ({ ...current, audioBitrateKbps }))} /></FormField>
              <FormField label="Format">
                <Select value={form.outputFormat} onChange={(event) => updateCompressionForm((current) => ({ ...current, outputFormat: event.target.value, output: outputBeside(current.input, "compressed_video", event.target.value) }))}>
                  {["mp4", "mkv", "mov", "webm"].map((value) => <option key={value}>{value}</option>)}
                </Select>
              </FormField>
              <FormField label="Hardware">
                <Select value={form.hardwareAcceleration} onChange={(event) => updateCompressionForm((current) => ({ ...current, hardwareAcceleration: event.target.value as CompressionOptions["hardwareAcceleration"] }))}>
                  <option value="none">None</option>
                  <option value="nvidiaNvenc">NVIDIA NVENC</option>
                  <option value="intelQuickSync">Intel Quick Sync</option>
                  <option value="amdAmf">AMD AMF</option>
                </Select>
              </FormField>
            </ResponsiveGrid>
            {mode === "advanced" && <AdvancedPanel value={form.advanced} onChange={(advanced) => updateCompressionForm((current) => ({ ...current, advanced }))} />}
            <ActionBar operation={{ kind: "compression", ...form }} disabled={!form.input || !form.output} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function ConvertFormatPage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [mode, setMode] = useState("simple");
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<ConvertOperation>({
    kind: "convert",
    input: "",
    output: "",
    outputFormat: "mp4",
    mode: "copyWhenPossible",
    videoCodec: "h264",
    audioCodec: "aac",
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "converted_format", current.outputFormat) }));
    await probe(path, setMetadata, setError);
  }

  const audioOnlyOutput = audioFormats.includes(form.outputFormat);

  function setOutputFormat(outputFormat: string) {
    const audioOnly = audioFormats.includes(outputFormat);
    setForm({
      ...form,
      outputFormat,
      output: outputBeside(form.input, "converted_format", outputFormat),
      mode: audioOnly ? "reencode" : form.mode,
      videoCodec: audioOnly ? null : form.videoCodec ?? "h264",
      audioCodec: audioOnly ? defaultAudioCodecForFormat(outputFormat) : form.audioCodec,
    });
  }

  return (
    <OperationFrame title="Convert Format" description="Remux, copy codecs when possible, or re-encode into common video and audio containers." command={command} error={error}>
      <FileDropzone onFiles={(files) => files[0] && setInput(files[0])} />
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Format Conversion</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <Tabs value={mode} onValueChange={setMode} items={[{ value: "simple", label: "Simple" }, { value: "advanced", label: "Advanced" }]} />
            <FormField label="Input media"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <ResponsiveGrid>
              <FormField label="Output format">
                <Select value={form.outputFormat} onChange={(event) => setOutputFormat(event.target.value)}>
                  {[...videoFormats, ...audioFormats].map((value) => <option key={value}>{value}</option>)}
                </Select>
              </FormField>
              <FormField label="Mode">
                <Select value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value as ConvertOperation["mode"] })}>
                  <option value="copyWhenPossible">Copy codec when possible</option>
                  <option value="reencode">Re-encode codec</option>
                  <option value="remux">Container-only remux</option>
                </Select>
              </FormField>
              <FormField label="Video codec">
                <Select value={form.videoCodec ?? "h264"} disabled={audioOnlyOutput || form.mode !== "reencode"} onChange={(event) => setForm({ ...form, videoCodec: event.target.value as ConvertOperation["videoCodec"] })}>
                  <option value="h264">H.264</option>
                  <option value="h265">H.265</option>
                  <option value="vp9">VP9</option>
                  <option value="av1">AV1</option>
                </Select>
              </FormField>
              <FormField label="Audio codec">
                <Select value={form.audioCodec ?? "aac"} disabled={form.mode !== "reencode"} onChange={(event) => setForm({ ...form, audioCodec: event.target.value })}>
                  <option value="aac">AAC</option>
                  <option value="libmp3lame">MP3</option>
                  <option value="pcm_s16le">WAV PCM</option>
                  <option value="flac">FLAC</option>
                  <option value="libvorbis">Vorbis</option>
                  <option value="libopus">Opus</option>
                </Select>
              </FormField>
            </ResponsiveGrid>
            {audioOnlyOutput && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-200">
                Audio output formats drop video automatically and convert only the first audio track.
              </div>
            )}
            {mode === "advanced" && <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />}
            <ActionBar operation={form} disabled={!form.input || !form.output} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function RemoveAudioPage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<RemoveAudioOptions>({
    input: "",
    output: "",
    outputFormat: "mp4",
    audioTrack: null,
    keepSubtitles: true,
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview({ kind: "removeAudio", ...form }, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "audio_removed", current.outputFormat) }));
    await probe(path, setMetadata, setError);
  }

  return (
    <OperationFrame title="Remove Audio" description="Strip all audio tracks or remove one selected track while preserving video streams." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Audio Removal</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <ResponsiveGrid>
              <FormField label="Output format">
                <Select value={form.outputFormat} onChange={(event) => setForm({ ...form, outputFormat: event.target.value, output: outputBeside(form.input, "audio_removed", event.target.value) })}>
                  {videoFormats.map((value) => <option key={value}>{value}</option>)}
                </Select>
              </FormField>
              <FormField label="Remove selected track">
                <Input type="number" min={0} placeholder="All tracks" value={form.audioTrack ?? ""} onChange={(event) => setForm({ ...form, audioTrack: optionalNumber(event.target.value) })} />
              </FormField>
            </ResponsiveGrid>
            <ToggleRow label="Keep subtitles" checked={form.keepSubtitles} onChange={(keepSubtitles) => setForm({ ...form, keepSubtitles })} />
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={{ kind: "removeAudio", ...form }} disabled={!form.input || !form.output} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function AddAudioPage() {
  const { refreshQueue } = useAppStore();
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<AddAudioOptions>({
    videoInput: "",
    audioInput: "",
    output: "",
    replaceExistingAudio: true,
    keepExistingAudio: false,
    audioDelayMs: 0,
    trimAudioToVideo: true,
    loopAudio: false,
    volume: 1,
    outputFormat: "mp4",
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview({ kind: "addAudio", ...form }, setCommand, setError);

  return (
    <OperationFrame title="Add Audio" description="Replace, layer, delay, trim, loop, and level audio against a video file." command={command} error={error}>
      <FileDropzone
        onFiles={(files) => setForm({
          ...form,
          videoInput: files[0] ?? form.videoInput,
          audioInput: files[1] ?? form.audioInput,
          output: files[0] ? outputBeside(files[0], "audio_added", form.outputFormat) : form.output,
        })}
      />
      <Card>
        <CardHeader><CardTitle>Audio Mapping</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          <ResponsiveGrid>
            <FormField label="Video file"><FilePicker value={form.videoInput} onChange={(videoInput) => setForm({ ...form, videoInput, output: outputBeside(videoInput, "audio_added", form.outputFormat) })} /></FormField>
            <FormField label="Audio file"><FilePicker value={form.audioInput} onChange={(audioInput) => setForm({ ...form, audioInput })} /></FormField>
          </ResponsiveGrid>
          <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
          <ResponsiveGrid>
            <ToggleRow label="Replace existing audio" checked={form.replaceExistingAudio} onChange={(replaceExistingAudio) => setForm({ ...form, replaceExistingAudio, keepExistingAudio: replaceExistingAudio ? false : form.keepExistingAudio })} />
            <ToggleRow label="Keep existing audio" checked={form.keepExistingAudio} onChange={(keepExistingAudio) => setForm({ ...form, keepExistingAudio, replaceExistingAudio: keepExistingAudio ? false : form.replaceExistingAudio })} />
            <ToggleRow label="Trim audio to video" checked={form.trimAudioToVideo} onChange={(trimAudioToVideo) => setForm({ ...form, trimAudioToVideo })} />
            <ToggleRow label="Loop audio" checked={form.loopAudio} onChange={(loopAudio) => setForm({ ...form, loopAudio })} />
            <FormField label="Delay ms"><Input type="number" value={form.audioDelayMs} onChange={(event) => setForm({ ...form, audioDelayMs: Number(event.target.value) })} /></FormField>
            <FormField label={`Volume ${form.volume.toFixed(2)}x`}><Slider min={0} max={3} step={0.05} value={form.volume} onChange={(event) => setForm({ ...form, volume: Number(event.target.value) })} /></FormField>
          </ResponsiveGrid>
          <FormField label="Output format">
            <Select value={form.outputFormat} onChange={(event) => setForm({ ...form, outputFormat: event.target.value, output: outputBeside(form.videoInput, "audio_added", event.target.value) })}>
              {["mp4", "mkv", "mov", "webm"].map((value) => <option key={value}>{value}</option>)}
            </Select>
          </FormField>
          <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
          <ActionBar operation={{ kind: "addAudio", ...form }} disabled={!form.videoInput || !form.audioInput || !form.output} setError={setError} refreshQueue={refreshQueue} />
        </CardContent>
      </Card>
    </OperationFrame>
  );
}

export function ExtractAudioPage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<ExtractAudioOperation>({
    kind: "extractAudio",
    input: "",
    output: "",
    outputFormat: "mp3",
    audioBitrateKbps: 192,
    sampleRate: 44100,
    channels: 2,
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "extracted_audio", current.outputFormat) }));
    await probe(path, setMetadata, setError);
  }

  return (
    <OperationFrame title="Extract Audio" description="Create MP3, WAV, AAC, FLAC, OGG, or M4A audio files from video." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Audio Export</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output audio"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <AudioSettingsGrid
              format={form.outputFormat}
              bitrate={form.audioBitrateKbps}
              sampleRate={form.sampleRate}
              channels={form.channels}
              onFormat={(outputFormat) => setForm({ ...form, outputFormat, output: outputBeside(form.input, "extracted_audio", outputFormat) })}
              onBitrate={(audioBitrateKbps) => setForm({ ...form, audioBitrateKbps })}
              onSampleRate={(sampleRate) => setForm({ ...form, sampleRate })}
              onChannels={(channels) => setForm({ ...form, channels })}
            />
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={form} disabled={!form.input || !form.output} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function TrimVideoPage() {
  const { refreshQueue } = useAppStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const selectedInputRef = useRef("");
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [previewPath, setPreviewPath] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewFramePath, setPreviewFramePath] = useState("");
  const [previewFrameLoading, setPreviewFrameLoading] = useState(false);
  const [previewFrameError, setPreviewFrameError] = useState("");
  const [videoPlaybackFailed, setVideoPlaybackFailed] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [markStart, setMarkStart] = useState(0);
  const [markEnd, setMarkEnd] = useState(0);
  const [segments, setSegments] = useState<TrimSegment[]>([]);
  const [keepAudio, setKeepAudio] = useState(true);
  const [form, setForm] = useState<TrimOperation>({
    kind: "trim",
    input: "",
    output: "",
    startTime: "00:00:00",
    endTime: null,
    duration: null,
    fastCopy: true,
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  const videoSrc = previewPath ? convertFileSrc(previewPath) : "";
  const frameSrc = previewFramePath ? convertFileSrc(previewFramePath) : "";
  const timelineDisabled = !form.input || videoDuration <= 0;
  const operation = useMemo<MediaOperation>(() => {
    if (segments.length > 1) {
      return {
        kind: "multiTrim",
        input: form.input,
        output: form.output,
        segments,
        keepAudio,
        overwrite: form.overwrite,
        advanced: form.advanced,
      };
    }
    return form;
  }, [form, segments, keepAudio]);
  useCommandPreview(operation, setCommand, setError);

  useEffect(() => {
    if (!form.input || !videoPlaybackFailed || videoDuration <= 0) return;
    let cancelled = false;
    const path = form.input;
    const seconds = currentTime;
    const timer = window.setTimeout(async () => {
      setPreviewFrameLoading(true);
      try {
        const frame = await api.createTrimFrame(path, seconds);
        if (!cancelled && selectedInputRef.current === path) {
          setPreviewFramePath(frame);
          setPreviewFrameError("");
        }
      } catch (err) {
        if (!cancelled && selectedInputRef.current === path) {
          setPreviewFrameError(String(err));
        }
      } finally {
        if (!cancelled && selectedInputRef.current === path) {
          setPreviewFrameLoading(false);
        }
      }
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.input, currentTime, videoPlaybackFailed, videoDuration]);

  async function setInput(path: string) {
    selectedInputRef.current = path;
    setSegments([]);
    setPreviewPath("");
    setPreviewError("");
    setPreviewFramePath("");
    setPreviewFrameError("");
    setPreviewFrameLoading(Boolean(path));
    setVideoPlaybackFailed(false);
    setPreviewLoading(Boolean(path));
    setMetadata(null);
    setMarkStart(0);
    setMarkEnd(0);
    setCurrentTime(0);
    setVideoDuration(0);
    setForm((current) => ({
      ...current,
      input: path,
      output: path ? outputBeside(path, "trimmed_video") : "",
      startTime: "00:00:00",
      endTime: null,
      duration: null,
    }));

    if (!path) {
      setPreviewLoading(false);
      setPreviewFrameLoading(false);
      return;
    }

    loadPreviewFrame(path, 0);

    try {
      const media = await cachedProbe(path);
      if (selectedInputRef.current !== path) return;
      setMetadata(media);
      setError("");
      const duration = media.duration ?? 0;
      if (duration > 0) {
        setVideoDuration(duration);
        setMarkEnd(duration);
        setForm((current) => (
          current.input === path
            ? { ...current, endTime: current.endTime || secondsToTime(duration) }
            : current
        ));
      }
    } catch (err) {
      if (selectedInputRef.current !== path) return;
      setMetadata(null);
      setError(String(err));
    }

    try {
      const preview = await api.createTrimPreview(path);
      if (selectedInputRef.current !== path) return;
      setPreviewPath(preview);
      setPreviewError("");
    } catch (err) {
      if (selectedInputRef.current !== path) return;
      setPreviewError("Preview could not be prepared for playback. You can still trim by typing start and end times.");
      setError(String(err));
    } finally {
      if (selectedInputRef.current === path) setPreviewLoading(false);
    }
  }

  async function loadPreviewFrame(path: string, seconds: number) {
    setPreviewFrameLoading(true);
    try {
      const frame = await api.createTrimFrame(path, seconds);
      if (selectedInputRef.current !== path) return;
      setPreviewFramePath(frame);
      setPreviewFrameError("");
    } catch (err) {
      if (selectedInputRef.current !== path) return;
      setPreviewFrameError(String(err));
    } finally {
      if (selectedInputRef.current === path) setPreviewFrameLoading(false);
    }
  }

  function seek(value: number) {
    const next = Math.max(0, Math.min(value, videoDuration || value));
    setCurrentTime(next);
    if (videoRef.current && !videoPlaybackFailed) videoRef.current.currentTime = next;
  }

  function setStartFromPlayhead() {
    setMarkStart(currentTime);
    setForm((current) => ({ ...current, startTime: secondsToTime(currentTime), duration: null }));
  }

  function setEndFromPlayhead() {
    setMarkEnd(currentTime);
    setForm((current) => ({ ...current, endTime: secondsToTime(currentTime), duration: null }));
  }

  function updateStartTime(value: string) {
    setForm((current) => ({ ...current, startTime: value || null, duration: null }));
    if (value) setMarkStart(timeToSeconds(value));
  }

  function updateEndTime(value: string) {
    setForm((current) => ({ ...current, endTime: value || null, duration: null }));
    if (value) setMarkEnd(timeToSeconds(value));
  }

  function addSegment() {
    const start = Math.min(markStart, markEnd);
    const end = Math.max(markStart, markEnd);
    if (end <= start) {
      setError("Choose a valid start and end point before adding a trim segment.");
      return;
    }
    setError("");
    setSegments((current) => [...current, { startTime: secondsToTime(start), endTime: secondsToTime(end) }]);
  }

  function removeSegment(index: number) {
    setSegments((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  return (
    <OperationFrame title="Trim Video" description="Preview video, mark ranges from the playhead, and export one trim or multiple joined segments." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Trim Studio</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <div className="overflow-hidden rounded-md border border-border bg-black">
              {previewLoading ? (
                <div className="flex aspect-video flex-col items-center justify-center gap-2 text-sm text-zinc-300">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-600 border-t-primary" />
                  Preparing a playable trim preview...
                </div>
              ) : videoSrc && !videoPlaybackFailed ? (
                <video
                  key={previewPath}
                  ref={videoRef}
                  src={videoSrc}
                  controls
                  preload="metadata"
                  playsInline
                  className="block aspect-video w-full bg-black"
                  onLoadedMetadata={(event) => {
                    const duration = event.currentTarget.duration;
                    if (Number.isFinite(duration)) {
                      setVideoDuration(duration);
                      setMarkEnd((current) => current || duration);
                      setForm((current) => ({
                        ...current,
                        endTime: current.endTime || secondsToTime(duration),
                      }));
                    }
                  }}
                  onCanPlay={() => {
                    setPreviewError("");
                    setVideoPlaybackFailed(false);
                  }}
                  onError={() => {
                    setVideoPlaybackFailed(true);
                    setPreviewError("Video playback is not available in this renderer, so MediaForge switched to FFmpeg frame preview mode.");
                  }}
                  onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                />
              ) : frameSrc ? (
                <div className="relative aspect-video bg-black">
                  <img src={frameSrc} alt="Trim preview frame" draggable={false} className="h-full w-full object-contain" />
                  {previewFrameLoading && (
                    <div className="absolute right-3 top-3 rounded-md bg-black/70 px-2 py-1 text-xs text-zinc-200">Updating frame...</div>
                  )}
                </div>
              ) : previewError ? (
                <div className="flex aspect-video items-center justify-center px-6 text-center text-sm text-zinc-400">{previewError}</div>
              ) : (
                <div className="flex aspect-video items-center justify-center text-sm text-zinc-400">Select a video to preview it here.</div>
              )}
            </div>
            {(previewError || previewFrameError) && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                {previewError || "Frame preview mode is active."}
                {previewFrameError && <span className="block text-amber-200/80">{previewFrameError}</span>}
              </div>
            )}
            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-medium">{secondsToTime(currentTime)}</span>
                <span className="text-muted-foreground">{secondsToTime(videoDuration)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(videoDuration, 0.01)}
                step={0.01}
                value={Math.min(currentTime, Math.max(videoDuration, 0.01))}
                onChange={(event) => seek(Number(event.target.value))}
                className="w-full accent-primary"
                disabled={timelineDisabled}
              />
              <div className="grid gap-2 sm:grid-cols-3">
                <Button type="button" variant="secondary" disabled={timelineDisabled} onClick={setStartFromPlayhead}>Mark start</Button>
                <Button type="button" variant="secondary" disabled={timelineDisabled} onClick={setEndFromPlayhead}>Mark end</Button>
                <Button type="button" disabled={timelineDisabled} onClick={addSegment}><Scissors className="h-4 w-4" />Add segment</Button>
              </div>
            </div>
            <ResponsiveGrid>
              <FormField label="Start time"><Input placeholder="00:00:05" value={form.startTime ?? ""} onChange={(event) => updateStartTime(event.target.value)} /></FormField>
              <FormField label="End time"><Input placeholder="00:01:15" value={form.endTime ?? ""} onChange={(event) => updateEndTime(event.target.value)} /></FormField>
              <FormField label="Duration"><Input placeholder="00:00:30" value={form.duration ?? ""} onChange={(event) => {
                const duration = event.target.value || null;
                setForm({ ...form, duration, endTime: duration ? null : form.endTime });
              }} /></FormField>
            </ResponsiveGrid>
            <ToggleRow label="Fast trim using stream copy" checked={form.fastCopy} onChange={(fastCopy) => setForm({ ...form, fastCopy })} />
            <ToggleRow label="Keep audio in multi-segment export" checked={keepAudio} onChange={setKeepAudio} />
            <div className="space-y-2">
              <div className="text-sm font-medium">Segments</div>
              {segments.length === 0 && <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">Marked ranges appear here. Add two or more segments to export a joined highlight reel.</div>}
              {segments.map((segment, index) => (
                <div key={`${segment.startTime}-${segment.endTime}-${index}`} className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <span className="font-medium">Segment {index + 1}</span>
                    <span className="ml-2 text-muted-foreground">{segment.startTime} {"->"} {segment.endTime}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                      setForm({ ...form, startTime: segment.startTime, endTime: segment.endTime, duration: null });
                      seek(timeToSeconds(segment.startTime));
                    }}>Use range</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => removeSegment(index)}><Trash2 className="h-4 w-4" />Remove</Button>
                  </div>
                </div>
              ))}
            </div>
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={operation} disabled={!form.input || !form.output || (segments.length < 2 && !form.endTime && !form.duration)} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function MergeVideosPage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata[]>([]);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<MergeOperation>({
    kind: "merge",
    inputs: [],
    output: "",
    fastConcat: false,
    outputFormat: "mp4",
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function addFiles(paths: string[]) {
    if (paths.length === 0) return;
    const inputs = [...form.inputs, ...paths];
    setForm({ ...form, inputs, output: form.output || outputBeside(paths[0], "merged_videos", form.outputFormat) });
    const rows = await Promise.all(paths.map(async (path) => cachedProbe(path).catch(() => null)));
    setMetadata((current) => [...current, ...rows.filter(Boolean) as MediaMetadata[]]);
  }

  async function pickFiles() {
    const selected = await open({ multiple: true, directory: false });
    if (Array.isArray(selected)) await addFiles(selected);
    else if (typeof selected === "string") await addFiles([selected]);
  }

  const validation = useMemo(() => {
    if (metadata.length < 2) return "Add at least two videos.";
    const first = metadata[0];
    const mismatch = metadata.some((item) => item.width !== first.width || item.height !== first.height || item.videoCodec !== first.videoCodec);
    return mismatch ? "Some files differ in codec or resolution. Re-encode concat mode is recommended." : "Files look compatible for a faster merge.";
  }, [metadata]);

  return (
    <OperationFrame title="Merge Videos" description="Add multiple videos, reorder them, validate compatibility, and merge into one output." command={command} error={error}>
      <Card>
        <CardHeader>
          <CardTitle>Merge List</CardTitle>
          <CardDescription>{validation}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <FileDropzone compact onFiles={addFiles} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button variant="outline" onClick={pickFiles}>
              <Plus className="h-4 w-4" />
              Add videos
            </Button>

            <label className="flex flex-col gap-2 text-sm font-medium sm:w-48">
              Output format
              <Select
                value={form.outputFormat}
                onChange={(event) =>
                  setForm({
                    ...form,
                    outputFormat: event.target.value,
                    output: form.inputs[0]
                      ? outputBeside(form.inputs[0], "merged_videos", event.target.value)
                      : form.output,
                  })
                }
              >
                {videoFormats.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </Select>
            </label>
          </div>
          <div className="space-y-2">
            {form.inputs.map((input, index) => (
              <div key={`${input}-${index}`} className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">#{index + 1}</div>
                  <div className="truncate text-xs text-muted-foreground">{input}</div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="icon" disabled={index === 0} onClick={() => setForm({ ...form, inputs: move(form.inputs, index, index - 1) })}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="outline" size="icon" disabled={index === form.inputs.length - 1} onClick={() => setForm({ ...form, inputs: move(form.inputs, index, index + 1) })}><ArrowDown className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => setForm({ ...form, inputs: form.inputs.filter((_, itemIndex) => itemIndex !== index) })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
            {form.inputs.length === 0 && <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No videos added yet.</div>}
          </div>
          <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
          <ResponsiveGrid>
            <ToggleRow label="Fast concat mode" checked={form.fastConcat} onChange={(fastConcat) => setForm({ ...form, fastConcat })} />
            <ToggleRow label="Re-encode concat mode" checked={!form.fastConcat} onChange={(checked) => setForm({ ...form, fastConcat: !checked })} />
          </ResponsiveGrid>
          <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
          <ActionBar operation={form} disabled={form.inputs.length < 2 || !form.output} setError={setError} refreshQueue={refreshQueue} />
        </CardContent>
      </Card>
    </OperationFrame>
  );
}

export function ResizePage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<ResizeOperation>({
    kind: "resize",
    input: "",
    output: "",
    width: 1920,
    height: 1080,
    keepAspectRatio: true,
    algorithm: "lanczos",
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "resized_video") }));
    await probe(path, setMetadata, setError);
  }

  function applyPreset(width: number, height: number) {
    setForm({ ...form, width, height });
  }

  return (
    <OperationFrame title="Resize / Scale" description="Scale videos to common resolutions with aspect-ratio preservation and selectable algorithms." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Scale Settings</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <ResponsiveGrid>
              <FormField label="Width"><Input type="number" value={form.width} onChange={(event) => setForm({ ...form, width: Number(event.target.value) })} /></FormField>
              <FormField label="Height"><Input type="number" value={form.height} onChange={(event) => setForm({ ...form, height: Number(event.target.value) })} /></FormField>
              <FormField label="Scale algorithm">
                <Select value={form.algorithm} onChange={(event) => setForm({ ...form, algorithm: event.target.value })}>
                  <option value="bilinear">bilinear</option>
                  <option value="bicubic">bicubic</option>
                  <option value="lanczos">lanczos</option>
                </Select>
              </FormField>
            </ResponsiveGrid>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {[[3840, 2160, "2160p"], [2560, 1440, "1440p"], [1920, 1080, "1080p"], [1280, 720, "720p"], [854, 480, "480p"], [640, 360, "360p"]].map(([width, height, label]) => (
                <Button key={label} variant="outline" onClick={() => applyPreset(Number(width), Number(height))}>{label}</Button>
              ))}
            </div>
            <ToggleRow label="Keep aspect ratio" checked={form.keepAspectRatio} onChange={(keepAspectRatio) => setForm({ ...form, keepAspectRatio })} />
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={form} disabled={!form.input || !form.output || !form.width || !form.height} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function FpsPage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<FpsOperation>({
    kind: "fps",
    input: "",
    output: "",
    fps: 30,
    preserveAudioSync: true,
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "changed_fps") }));
    await probe(path, setMetadata, setError);
  }

  return (
    <OperationFrame title="Change FPS" description="Convert frame rate using presets or a custom FPS value while preserving audio sync." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Frame Rate</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {[24, 25, 30, 50, 60, 120].map((fps) => <Button key={fps} variant={form.fps === fps ? "secondary" : "outline"} onClick={() => setForm({ ...form, fps })}>{fps}</Button>)}
            </div>
            <FormField label="Custom FPS"><Input type="number" min={1} step={0.001} value={form.fps} onChange={(event) => setForm({ ...form, fps: Number(event.target.value) })} /></FormField>
            <ToggleRow label="Preserve audio sync" checked={form.preserveAudioSync} onChange={(preserveAudioSync) => setForm({ ...form, preserveAudioSync })} />
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={form} disabled={!form.input || !form.output || form.fps <= 0} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function BitratePage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<BitrateOperation>({
    kind: "bitrate",
    input: "",
    output: "",
    videoBitrateKbps: 2500,
    audioBitrateKbps: 160,
    maxBitrateKbps: 3500,
    bufferSizeKbps: 5000,
    twoPass: false,
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "changed_bitrate") }));
    await probe(path, setMetadata, setError);
  }

  return (
    <OperationFrame title="Change Bitrate" description="Set video bitrate, audio bitrate, maxrate, buffer size, and optional two-pass flag." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Bitrate Settings</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input video"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output file"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <ResponsiveGrid>
              <FormField label="Video bitrate kbps"><Input type="number" value={form.videoBitrateKbps} onChange={(event) => setForm({ ...form, videoBitrateKbps: Number(event.target.value) })} /></FormField>
              <FormField label="Audio bitrate kbps"><Input type="number" value={form.audioBitrateKbps ?? ""} onChange={(event) => setForm({ ...form, audioBitrateKbps: optionalNumber(event.target.value) })} /></FormField>
              <FormField label="Max bitrate kbps"><Input type="number" value={form.maxBitrateKbps ?? ""} onChange={(event) => setForm({ ...form, maxBitrateKbps: optionalNumber(event.target.value) })} /></FormField>
              <FormField label="Buffer size kbps"><Input type="number" value={form.bufferSizeKbps ?? ""} onChange={(event) => setForm({ ...form, bufferSizeKbps: optionalNumber(event.target.value) })} /></FormField>
            </ResponsiveGrid>
            <ToggleRow label="Two-pass encoding" checked={form.twoPass} onChange={(twoPass) => setForm({ ...form, twoPass })} />
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={form} disabled={!form.input || !form.output || form.videoBitrateKbps <= 0} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

export function ConvertAudioPage() {
  const { refreshQueue } = useAppStore();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [command, setCommand] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<AudioConvertOperation>({
    kind: "audioConvert",
    input: "",
    output: "",
    outputFormat: "mp3",
    bitrateKbps: 192,
    sampleRate: 44100,
    channels: 2,
    normalize: false,
    volume: 1,
    overwrite: false,
    advanced: defaultAdvanced(),
  });
  useCommandPreview(form, setCommand, setError);

  async function setInput(path: string) {
    setForm((current) => ({ ...current, input: path, output: outputBeside(path, "converted_audio", current.outputFormat) }));
    await probe(path, setMetadata, setError);
  }

  return (
    <OperationFrame title="Convert Audio" description="Convert audio files with bitrate, sample rate, channels, normalization, and volume controls." command={command} error={error}>
      <OperationGrid metadata={metadata}>
        <Card>
          <CardHeader><CardTitle>Audio Conversion</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <FileDropzone compact onFiles={(files) => files[0] && setInput(files[0])} />
            <FormField label="Input audio"><FilePicker value={form.input} onChange={setInput} /></FormField>
            <FormField label="Output audio"><FilePicker value={form.output} onChange={(output) => setForm({ ...form, output })} label="Output" saveFile /></FormField>
            <AudioSettingsGrid
              format={form.outputFormat}
              bitrate={form.bitrateKbps}
              sampleRate={form.sampleRate}
              channels={form.channels}
              onFormat={(outputFormat) => setForm({ ...form, outputFormat, output: outputBeside(form.input, "converted_audio", outputFormat) })}
              onBitrate={(bitrateKbps) => setForm({ ...form, bitrateKbps })}
              onSampleRate={(sampleRate) => setForm({ ...form, sampleRate })}
              onChannels={(channels) => setForm({ ...form, channels })}
            />
            <ResponsiveGrid>
              <ToggleRow label="Normalize audio" checked={form.normalize} onChange={(normalize) => setForm({ ...form, normalize })} />
              <FormField label={`Volume ${form.volume.toFixed(2)}x`}><Slider min={0} max={3} step={0.05} value={form.volume} onChange={(event) => setForm({ ...form, volume: Number(event.target.value) })} /></FormField>
            </ResponsiveGrid>
            <AdvancedPanel value={form.advanced} onChange={(advanced) => setForm({ ...form, advanced })} />
            <ActionBar operation={form} disabled={!form.input || !form.output} setError={setError} refreshQueue={refreshQueue} />
          </CardContent>
        </Card>
      </OperationGrid>
    </OperationFrame>
  );
}

function OperationFrame({ title, description, command, error, showRecommendation = true, children }: { title: string; description: string; command?: string; error?: string; showRecommendation?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>
      </div>
      {error && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
      {showRecommendation && <ToolRecommendation title={title} />}
      {children}
      <CommandPreview command={command} />
    </div>
  );
}

function ToolRecommendation({ title }: { title: string }) {
  const { recommendation } = useAppStore();
  const encoder = recommendation?.encoder ?? "libx264";
  const preset = recommendation?.preset ?? "medium";
  const crf = recommendation?.crf ?? 23;

  const copyHint = "This operation can copy the video stream without re-encoding, so it is usually fast and keeps the original quality.";
  const addAudioHint = "Recommended: trim or loop the audio so it matches the video duration, then keep the video stream copied.";
  const batchHint = "Large batches can take a long time. Start with one file to confirm settings, then run the full queue.";

  let text = recommendation?.summary ?? "Recommended: H.264 MP4 is the safest default for most users.";
  if (title === "Compress Video") text = `Recommended: ${encoder}, ${preset} preset, CRF ${crf}. H.264 MP4 is safest; H.265 is smaller when compatibility allows.`;
  if (title === "Convert Format") text = "Recommended: MP4/H.264 for compatibility, or MKV/H.265 for smaller files. Some containers do not support every codec.";
  if (title === "Remove Audio") text = copyHint;
  if (title === "Add Audio") text = addAudioHint;
  if (title === "Merge Videos") text = "Recommended: use re-encode mode if files have different codecs, resolution, frame rate, or audio layouts.";
  if (title === "Batch Queue") text = batchHint;

  return (
    <div className="flex flex-col gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm sm:flex-row sm:items-center">
      <RecommendedBadge />
      <span className="text-emerald-900 dark:text-emerald-100">{text}</span>
    </div>
  );
}

function OperationGrid({ metadata, children }: { metadata?: MediaMetadata | null; children: React.ReactNode }) {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      {children}
      <MediaMetadataCard metadata={metadata} />
    </div>
  );
}

function ResponsiveGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-border p-3">
      <span className="text-sm font-medium">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function ActionBar({ operation, disabled, setError, refreshQueue }: { operation: MediaOperation; disabled: boolean; setError: (value: string) => void; refreshQueue: () => Promise<void> }) {
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  async function queue(start: boolean) {
    setError("");
    try {
      const job = await api.addToQueue(operation);
      if (start) {
        setActiveJobId(job.id);
        await api.startJob(job.id);
      }
      await refreshQueue();
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <>
      <div className="sticky bottom-0 z-20 -mx-5 flex flex-col justify-end gap-3 border-t border-border bg-card/95 px-5 py-4 shadow-[0_-12px_24px_rgba(0,0,0,0.08)] backdrop-blur sm:flex-row">
        <Button type="button" variant="secondary" disabled={disabled} onClick={() => queue(false)} className="w-full sm:w-auto"><Plus className="h-4 w-4" />Add to Queue</Button>
        <Button type="button" disabled={disabled} onClick={() => queue(true)} className="w-full sm:w-auto"><Rocket className="h-4 w-4" />Start</Button>
      </div>
      <ProcessProgressDialog jobId={activeJobId} onClose={() => setActiveJobId(null)} />
    </>
  );
}

function BitrateSelect({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <Select value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {audioBitrates.map((item) => <option key={item} value={item}>{item} kbps</option>)}
    </Select>
  );
}

function AudioSettingsGrid({ format, bitrate, sampleRate, channels, onFormat, onBitrate, onSampleRate, onChannels }: {
  format: string;
  bitrate?: number | null;
  sampleRate?: number | null;
  channels?: number | null;
  onFormat: (value: string) => void;
  onBitrate: (value: number) => void;
  onSampleRate: (value: number) => void;
  onChannels: (value: number) => void;
}) {
  return (
    <ResponsiveGrid>
      <FormField label="Output format">
        <Select value={format} onChange={(event) => onFormat(event.target.value)}>
          {audioFormats.map((value) => <option key={value}>{value}</option>)}
        </Select>
      </FormField>
      <FormField label="Audio bitrate">
        <BitrateSelect value={bitrate ?? 192} onChange={onBitrate} />
      </FormField>
      <FormField label="Sample rate">
        <Select value={sampleRate ?? 44100} onChange={(event) => onSampleRate(Number(event.target.value))}>
          {sampleRates.map((value) => <option key={value} value={value}>{value} Hz</option>)}
        </Select>
      </FormField>
      <FormField label="Channels">
        <Select value={channels ?? 2} onChange={(event) => onChannels(Number(event.target.value))}>
          <option value={1}>Mono</option>
          <option value={2}>Stereo</option>
        </Select>
      </FormField>
    </ResponsiveGrid>
  );
}

function useCommandPreview(operation: MediaOperation, setCommand: (value: string) => void, setError: (value: string) => void) {
  useEffect(() => {
    let cancelled = false;
    if (!readyForPreview(operation)) {
      setCommand("");
      return;
    }
    api.preview(operation)
      .then((command) => {
        if (!cancelled) {
          setCommand(command);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    return () => { cancelled = true; };
  }, [JSON.stringify(operation)]);
}

function readyForPreview(operation: MediaOperation) {
  switch (operation.kind) {
    case "addAudio":
      return Boolean(operation.videoInput && operation.audioInput && operation.output);
    case "merge":
      return operation.inputs.length >= 2 && Boolean(operation.output);
    default:
      return "input" in operation && Boolean(operation.input && operation.output);
  }
}

async function probe(path: string, setMetadata: (metadata: MediaMetadata | null) => void, setError: (error: string) => void) {
  await sleep(probeDelayMs);
  try {
    setMetadata(await cachedProbe(path));
    setError("");
  } catch (err) {
    setMetadata(null);
    setError(String(err));
  }
}

function cachedProbe(path: string) {
  const cached = probeRequests.get(path);
  if (cached) return cached;

  const request = api.probeMedia(path).catch((err) => {
    probeRequests.delete(path);
    throw err;
  });
  probeRequests.set(path, request);
  return request;
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function optionalNumber(value: string) {
  return value === "" ? null : Number(value);
}

function move<T>(items: T[], from: number, to: number) {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function codecFromEncoder(encoder: string): CompressionOptions["codec"] {
  if (encoder.includes("265") || encoder.includes("hevc")) return "h265";
  if (encoder.includes("vp9")) return "vp9";
  if (encoder.includes("av1")) return "av1";
  return "h264";
}

function buildRecommendedCompressionSettings(
  recommendation?: Recommendation,
  ffmpeg?: ReturnType<typeof useAppStore.getState>["ffmpeg"],
): RecommendedCompressionSettings | null {
  const config = ffmpeg?.config;
  if (!recommendation && !config) return null;

  const codec = recommendation?.codec ?? codecFromEncoder(config?.preferredEncoder ?? "libx264");
  const hardwareAcceleration = recommendation?.hardwareAcceleration ?? (config?.useHardwareAcceleration ? config.hardwareAcceleration : "none");

  return {
    codec,
    hardwareAcceleration,
    preset: recommendation?.preset ?? config?.preferredPreset ?? "medium",
    crf: recommendation?.crf ?? config?.preferredCrf ?? 23,
    outputFormat: recommendation?.outputFormat ?? config?.preferredOutputFormat ?? "mp4",
    audioCodec: "aac",
    audioBitrate: "160",
    keepAudio: true,
    mode: "crf",
  };
}

function describeRecommendedCompression(settings: RecommendedCompressionSettings, applied = true) {
  return `${applied ? "Applied" : "Recommended"}: ${labelCodec(settings.codec)}, ${labelHardware(settings.hardwareAcceleration)}, ${settings.preset} preset, CRF ${settings.crf}, ${settings.outputFormat.toUpperCase()}, ${settings.audioBitrate} kbps audio.`;
}

function labelCodec(codec: CompressionOptions["codec"]) {
  if (codec === "h265") return "H.265";
  if (codec === "vp9") return "VP9";
  if (codec === "av1") return "AV1";
  return "H.264";
}

function labelHardware(hardware: CompressionOptions["hardwareAcceleration"]) {
  if (hardware === "nvidiaNvenc") return "NVIDIA NVENC";
  if (hardware === "intelQuickSync") return "Intel Quick Sync";
  if (hardware === "amdAmf") return "AMD AMF";
  return "CPU encoding";
}

function qualityFromCrf(crf: number) {
  return Math.max(1, Math.min(100, Math.round((35 - crf) * 5)));
}

function defaultAudioCodecForFormat(format: string) {
  if (format === "mp3") return "libmp3lame";
  if (format === "wav") return "pcm_s16le";
  if (format === "flac") return "flac";
  if (format === "ogg") return "libvorbis";
  return "aac";
}

function secondsToTime(value: number) {
  const safe = Math.max(0, Number.isFinite(value) ? value : 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${seconds.toFixed(3).padStart(6, "0")}`;
}

function timeToSeconds(value: string) {
  const parts = value.split(":").map(Number);
  if (parts.some((part) => Number.isNaN(part))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? 0;
}
