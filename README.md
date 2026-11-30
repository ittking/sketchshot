<p align="center">
  <img src="./docs/banner-en.svg" alt="SketchShot Banner" width="1080" />
</p>

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2.x-9b8afb?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/Engine-Excalidraw-a89cff?style=flat-square" alt="Excalidraw" />
  <img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" />
</p>

---

**SketchShot** is a lightweight, hand-drawn style desktop screenshot, annotation, and in-place translation tool built with **Tauri 2**, **React**, and **Excalidraw**.

It combines the instant, frictionless capture flow of WeChat Screenshot with the warm, sketchy visual identity of Excalidraw—so every bug report, product walkthrough, and technical document looks clean and expressive.

<p align="center">
  <img src="./docs/showcase.png" alt="SketchShot Feature Showcase" width="960" />
</p>

---

## Download & Installation

Download the latest installer from [**GitHub Releases**](https://github.com/ittking/sketchshot/releases/latest):

- **macOS (Apple Silicon / M1–M4)**: `SketchShot_*_aarch64.dmg`
- **macOS (Intel)**: `SketchShot_*_x64.dmg`
- **Windows (x64)**: `SketchShot_*_x64-setup.exe` or `SketchShot_*_x64_en-US.msi`

> [!IMPORTANT]
> **macOS First-Launch Authorization (Unsigned Open-Source Build)**
>
> Because SketchShot is a free open-source app and is **not signed or notarized with a paid Apple Developer certificate**, macOS Gatekeeper may report *"SketchShot is damaged and can't be opened"* or block it as an unidentified developer after downloading.
>
> After dragging `SketchShot.app` into `/Applications`, open **Terminal** and run the following command once to authorize it:
>
> ```bash
> xattr -cr /Applications/SketchShot.app
> ```
>
> On your first screenshot, also grant **Screen Recording** permission in *System Settings → Privacy & Security → Screen & System Audio Recording*.

---

## Features

### Instant Multi-Monitor Capture
- **Global Shortcut**: Trigger capture from any app or fullscreen Space (`⌘ + ⇧ + X` on macOS, `Ctrl + Shift + X` on Windows, fully customizable in Preferences).
- **Multi-Monitor Freeze & Seamless Switching**: Freezes all connected displays simultaneously. Move your cursor freely across displays before drawing a selection to switch the active overlay automatically—no extra click required.
- **Flicker-Free Native Performance**: Parallel multi-monitor capture with lossless fast BMP rendering and zero-flicker atomic reveal.
- **Precision Selection**: 8-point resize handles, drag-to-move selection, `1px` / `10px` arrow-key nudging, and auto-cancel when switching to another app.

### Pure Hand-Drawn Annotations (Powered by Excalidraw)
- **Full Sketch Toolset**: Select/Move, Hand-drawn Rectangle, Ellipse, Multi-point Bent Arrow, Multi-point Bent Line, Freehand Pen, Highlighter (with live brush width preview), Borderless Sticky Note (dual text/card color picker, proportional scaling by default, hold `Shift` for free width/height), Hand-drawn Text (bundled offline Excalifont + Xiaolai CJK fonts), Auto-Increment Step Badges (`1, 2, 3...`), 5-Pattern Mosaic (Pixel / Zebra / Yellow Mushroom Dots / Pastel Confetti / Sketch Hatch, Fine / Medium / Coarse, undoable), and Eraser.
- **Per-Tool Style Memory & Live Re-Editing**: Remembers your preferred color, stroke width, and mosaic pattern independently per tool, and lets you re-edit styles of any selected element on the fly.
- **Retina 2x Export**: Composites the cropped screenshot, in-place translations, and vector hand-drawn annotations at native Retina resolution directly to the system clipboard or Desktop PNG via native binary IPC.

### Fullscreen Laser Pointer Presentation Mode
- Press `⌘ + ⇧ + L` on macOS or `Ctrl + Shift + L` on Windows (customizable in Preferences) to freeze all displays **without any dim mask** and immediately draw fading laser trails over your screen for demos and code walkthroughs.
- Press `Esc`, right-click, or press the shortcut again to exit cleanly.

### Pixel Magnifier & Color Picker
- 11×11 zoomed pixel loupe with live physical coordinates and HEX color readout during selection.
- Press **`C`** or **Right-click** at any time while picking to copy the exact HEX color to your clipboard.

### Floating Desktop Pin Windows
- Pin any captured or annotated region as a borderless always-on-top floating window across all desktops and fullscreen Spaces.
- Resize the window freely by dragging its edges, zoom the image inside (`25% – 500%`) with scroll wheel / trackpad pinch without resizing the window, pan when zoomed in, reset to `100%` (`⌘ + 0`), copy (`⌘ + C`), or close via double-click / right-click / `Esc`.

### In-Place OCR & Screenshot Translation
- **100% Local Offline OCR**: Uses native **Apple Vision Framework** on macOS and native WinRT **Windows.Media.Ocr** on Windows to extract text and exact bounding boxes with zero extra bundle bloat.
- **Built-in Zero-Config Translation**: Works out of the box with no API key required, with a one-click toggle in Preferences to show or hide the toolbar translation button.
- **In-Place Overlay**: Samples each text box's perimeter background color, picks high-contrast foreground typography, and replaces original text directly in place—with one-click toggle between translated and original views.

### Native Preferences, Launch at Login & Auto-Update
- macOS System Settings–inspired two-column Preferences window with auto-save.
- Bilingual interface (**English** / **简体中文**, auto-detected from system locale on first launch) synced across the menu bar tray, toolbar tooltips, magnifier, pin windows, and Preferences.
- **Launch at Login** toggle and **GitHub Releases Auto-Updater** with in-app update notifications, progress bar, and one-click install & restart.

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Capture Screenshot | `⌘ + ⇧ + X` / `Ctrl + Shift + X` (customizable in Preferences) |
| Fullscreen Laser Pointer | `⌘ + ⇧ + L` / `Ctrl + Shift + L` (customizable in Preferences) |
| Copy Color HEX (Magnifier) | `C` or Right-click |
| Copy Screenshot to Clipboard | `Enter` or Double-click selection |
| Exit Active Tool / Cancel Capture | `Esc` (press twice to exit from a drawing tool) |
| Delete Selected Annotation | `Backspace` / `Delete` |
| Undo / Redo Annotation | `⌘ + Z` / `⌘ + ⇧ + Z` |
| Nudge Selection (`1px` / `10px`) | Arrow keys / `Shift` + Arrow keys |
| Sticky Note Free Resize | Hold `Shift` while dragging corners |
| Pin Window Copy / Reset Zoom / Close | `⌘ + C` / `⌘ + 0` / `Esc` |

---

## Development

### Prerequisites
- **Node.js** 20+ & **pnpm**
- **Rust** toolchain (`rustup`, `cargo`)
- **macOS**: Xcode Command Line Tools (`clang` for native Vision OCR bridge)

### Run Locally
```bash
pnpm install
pnpm tauri dev
```

### Build Release Bundle
```bash
pnpm tauri build
```

> **macOS Permission Note**: On first capture, grant **Screen Recording** permission in *System Settings → Privacy & Security → Screen & System Audio Recording* so SketchShot can capture application windows.

---

## Tech Stack
- **Shell & Native Core**: Tauri 2, Rust, `xcap`, `arboard`, `image`, `reqwest`, Apple Vision Framework (macOS), WinRT `Windows.Media.Ocr` (Windows)
- **Frontend**: React 19, TypeScript, Vite, `@excalidraw/excalidraw`

## License

MIT License — see [LICENSE](./LICENSE) for details.
