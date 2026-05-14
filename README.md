# MediaForge

MediaForge is a Rust/Tauri desktop application that gives normal users a graphical interface for FFmpeg. The first target is Windows, with the code organized so Linux and macOS support can be added later.

![MediaForge app screenshot](Screenshot.png)

## What Is Implemented

- Tauri v2 Rust backend
- React + TypeScript frontend
- TailwindCSS with shadcn-style local UI primitives
- Responsive desktop/tablet/mobile layout with collapsible mobile navigation
- FFmpeg and FFprobe detection from configured paths, bundled folders, or `PATH`
- FFprobe media metadata extraction
- Structured FFmpeg command builder using argument arrays, not shell string concatenation
- Background queue runner
- `ffmpeg -progress pipe:1 -nostats` progress parsing
- Job cancellation
- Logs store with copy/save/filter controls
- Preset persistence and import/export JSON plumbing
- Settings persistence
- Functional pages for Dashboard, Compress Video, Convert Format, Remove Audio, Add Audio, Extract Audio, Trim Video, Merge Videos, Resize / Scale, Change FPS, Change Bitrate, Convert Audio, Batch Queue, Presets, Logs, and Settings
- Default output filenames generated beside the input file, such as `nature compressed_video.mp4`

## Requirements

- Rust stable
- Node.js 20+
- npm
- FFmpeg and FFprobe installed or placed beside the app later
- Windows WebView2 runtime for Tauri on Windows

## Development

```powershell
npm install
npm run tauri:dev
```

Frontend-only build:

```powershell
npm run build
```

Rust backend check:

```powershell
cd src-tauri
cargo check
```

Desktop production build:

```powershell
npm run tauri:build
```

## Folder Tree

```text
.
|-- index.html
|-- package.json
|-- postcss.config.js
|-- tailwind.config.js
|-- tsconfig.json
|-- vite.config.ts
|-- src
|   |-- App.tsx
|   |-- main.tsx
|   |-- styles.css
|   |-- components
|   |   |-- AdvancedPanel.tsx
|   |   |-- AppLayout.tsx
|   |   |-- CommandPreview.tsx
|   |   |-- FileDropzone.tsx
|   |   |-- FilePicker.tsx
|   |   |-- FormField.tsx
|   |   |-- MediaMetadataCard.tsx
|   |   |-- QueuePanel.tsx
|   |   `-- ui
|   |-- lib
|   |   |-- tauri.ts
|   |   |-- types.ts
|   |   `-- utils.ts
|   |-- pages
|   |   |-- Dashboard.tsx
|   |   |-- LogsPage.tsx
|   |   |-- PresetsPage.tsx
|   |   |-- QueuePage.tsx
|   |   |-- SettingsPage.tsx
|   |   `-- operations.tsx
|   `-- state
|       `-- app-store.ts
`-- src-tauri
    |-- Cargo.toml
    |-- build.rs
    |-- tauri.conf.json
    |-- capabilities
    |   `-- default.json
    |-- icons
    |   `-- icon.ico
    `-- src
        |-- command_builder.rs
        |-- commands.rs
        |-- config.rs
        |-- ffmpeg.rs
        |-- lib.rs
        |-- logs.rs
        |-- main.rs
        |-- models.rs
        |-- presets.rs
        `-- queue.rs
```

## FFmpeg Bundling Later

MediaForge currently detects FFmpeg in this order:

1. User-configured executable paths saved in the app config
2. A user-configured folder containing `ffmpeg.exe` and `ffprobe.exe`
3. Bundled folders beside the app executable, such as `ffmpeg/` or `bin/`
4. `PATH`

To bundle FFmpeg for Windows later:

1. Download a redistributable FFmpeg build whose license matches your distribution plan.
2. Place `ffmpeg.exe` and `ffprobe.exe` in `src-tauri/bin/ffmpeg/` or another resource folder.
3. Add that folder to `bundle.resources` in `src-tauri/tauri.conf.json`.
4. Keep the files in a predictable folder name like `ffmpeg` or `bin`; the current detector already checks those resource locations.
5. Include FFmpeg license notices in your installer or app about page.

## Architecture Notes

The Rust command builder accepts typed operation structs and returns `Vec<OsString>` arguments. Jobs run through `std::process`/Tokio process APIs without shell interpolation, which keeps paths with spaces safe and avoids command injection risks.

Queue state is held in a Tauri-managed `QueueManager`, and progress updates are emitted to the frontend through Tauri events. The frontend also exposes polling refresh methods through Zustand for simple recovery if an event is missed.

## Known TODOs

- Replace the generated placeholder icon with final branding.
- Persist queue history across app restarts.
- Add a true pause/resume implementation for running FFmpeg processes. The current queue pause prevents new starts.
- Add integration tests around command-builder output.
