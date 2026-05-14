import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AppLayout } from "./components/AppLayout";
import { FirstRunWizard } from "./components/FirstRunWizard";
import { SplashScreen } from "./components/SplashScreen";
import { Dashboard } from "./pages/Dashboard";
import { LogsPage } from "./pages/LogsPage";
import { PresetsPage } from "./pages/PresetsPage";
import { QueuePage } from "./pages/QueuePage";
import { SettingsPage } from "./pages/SettingsPage";
import {
  AddAudioPage,
  BitratePage,
  CompressVideoPage,
  ConvertAudioPage,
  ConvertFormatPage,
  ExtractAudioPage,
  FpsPage,
  MergeVideosPage,
  RemoveAudioPage,
  ResizePage,
  TrimVideoPage,
} from "./pages/operations";
import { useAppStore } from "./state/app-store";

export default function App() {
  const { currentPage, refresh, initializeEvents, ffmpeg } = useAppStore();
  const windowLabel = getCurrentWindow().label;

  useEffect(() => {
    if (windowLabel === "splashscreen") return;
    let cancelled = false;
    let unlistenStartup: (() => void) | undefined;
    const currentWindow = getCurrentWindow();

    initializeEvents();
    listen("startup-completed", () => {
      refresh();
    }).then((unlisten) => {
      unlistenStartup = unlisten;
    });
    currentWindow.isVisible().then((visible) => {
      if (visible && !cancelled) {
        refresh();
      }
    });

    return () => {
      cancelled = true;
      unlistenStartup?.();
    };
  }, [initializeEvents, refresh, windowLabel]);

  useEffect(() => {
    const root = document.documentElement;
    const theme = ffmpeg?.config.theme ?? "system";
    const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", dark);
  }, [ffmpeg?.config.theme]);

  if (windowLabel === "splashscreen") {
    return <SplashScreen />;
  }

  return (
    <AppLayout>
      {currentPage === "dashboard" && <Dashboard />}
      {currentPage === "compress" && <CompressVideoPage />}
      {currentPage === "remove-audio" && <RemoveAudioPage />}
      {currentPage === "add-audio" && <AddAudioPage />}
      {currentPage === "queue" && <QueuePage />}
      {currentPage === "logs" && <LogsPage />}
      {currentPage === "settings" && <SettingsPage />}
      {currentPage === "presets" && <PresetsPage />}
      {currentPage === "convert" && <ConvertFormatPage />}
      {currentPage === "extract-audio" && <ExtractAudioPage />}
      {currentPage === "trim" && <TrimVideoPage />}
      {currentPage === "merge" && <MergeVideosPage />}
      {currentPage === "resize" && <ResizePage />}
      {currentPage === "fps" && <FpsPage />}
      {currentPage === "bitrate" && <BitratePage />}
      {currentPage === "convert-audio" && <ConvertAudioPage />}
      {ffmpeg?.available && ffmpeg.config.firstRunCompleted === false && <FirstRunWizard />}
    </AppLayout>
  );
}
