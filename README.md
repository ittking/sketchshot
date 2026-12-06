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

**SketchShot** is a free screenshot tool for **macOS and Windows**. Capture any part of your screen, mark it up with hand-drawn arrows, boxes, notes and numbered steps, hide private details with a mosaic, then copy it, save it, pin it on your desktop, or translate the text inside it.

It also includes a **laser pointer mode** for presentations, tutorials and screen recordings.

Good for bug reports, tutorials, documentation and meetings.

<p align="center">
  <img src="./docs/showcase-capture.png" alt="Capturing a window and marking it up with a highlighter, box, arrow, sticky note, numbered steps and mosaic" width="880" />
</p>

<p align="center"><sub>Select an area, then mark it up: box, arrow, highlighter, sticky note, numbered steps and mosaic.</sub></p>

---

## Download

Get the latest installer from [**GitHub Releases**](https://github.com/ittking/sketchshot/releases/latest):

| Your computer | File to download |
| :--- | :--- |
| Mac with Apple Silicon (M1, M2, M3, M4) | `SketchShot_*_aarch64.dmg` |
| Mac with an Intel chip | `SketchShot_*_x64.dmg` |
| Windows 64-bit | `SketchShot_*_x64-setup.exe` (or `SketchShot_*_x64_en-US.msi`) |

### macOS: two one-time steps

**1. If macOS says "SketchShot is damaged and can't be opened".**
SketchShot is free and open source, so it is not signed with a paid Apple Developer certificate. macOS therefore blocks it after download, even though the file is fine. To fix it:

1. Drag `SketchShot.app` into your **Applications** folder.
2. Open **Terminal** and run this command once:

   ```bash
   xattr -cr /Applications/SketchShot.app
   ```

3. Open SketchShot normally.

**2. Allow screen recording.**
The first time you take a screenshot, go to **System Settings → Privacy & Security → Screen & System Audio Recording** and switch SketchShot on. Without this permission, macOS does not let any app capture the screen.

---

## Quick start

1. **Press the capture shortcut**: `⌘ ⇧ X` on Mac, `Ctrl Shift X` on Windows. The screen freezes.
2. **Choose what to capture.** Drag to draw an area. On macOS you can also hover over a window and click it to select the whole window.
3. **Mark it up.** The **Arrow** tool is already selected, so you can start drawing straight away. Other tools are in the toolbar below your selection.
4. **Finish.** Press **Enter** to copy the image. You can also use the toolbar to save, pin or translate it. Press **Esc** to cancel.

---

## What you can do

### Capture

- **Start from anywhere.** The shortcut works in any app, including fullscreen ones. You can change it in Preferences.
- **Multiple monitors.** All screens freeze at once. Before you start dragging, move the mouse to another screen to switch to it. No extra click needed.
- **Select a window with one click (macOS).** Hover over a window to highlight it, then click to select it. Dragging still gives you a free selection. On Windows, only free selection is available for now.
- **Adjust your selection.** Drag the 8 handles to resize, drag inside to move, or use the arrow keys to nudge by 1 px (hold `Shift` for 10 px).
- **Cancels itself.** If you switch to another app, the capture is cancelled.

### Mark it up

Everything you draw has a hand-sketched look, powered by [Excalidraw](https://excalidraw.com).

| Tool | What it's for |
| :--- | :--- |
| Select / Move | Pick up, move and edit what you've drawn |
| Rectangle, Ellipse | Circle something important |
| Arrow, Line | Point at things. Click several times to make a bent arrow or line |
| Pen | Draw freely |
| Highlighter | Highlight text. A circle shows the brush size before you draw |
| Sticky note | Add a comment on a coloured card. Text and card colours are chosen separately. It scales together with its text. Hold `Shift` to stretch width and height freely |
| Text | Type a label. Hand-writing fonts for English and Chinese are built in and work offline |
| Step number | Numbered badges that count up by themselves: 1, 2, 3… |
| Mosaic | Hide private information. 5 patterns (Pixel, Zebra, Mushroom dots, Confetti, Hatch) in 3 sizes (Fine, Medium, Coarse) |
| Eraser | Remove a drawn item |

You can undo and redo any step.

#### Colors

Every tool has its **own palette**, and SketchShot **remembers the last color, thickness and mosaic pattern you used for each tool**. Your red arrow stays red even after you've used a green pen.

<p align="center">
  <img src="./docs/showcase-colors.png" alt="The color palettes for lines, highlighter, text and sticky notes" width="880" />
</p>

- **Lines and shapes**: 11 colors (rectangle, ellipse, arrow, line and pen).
- **Highlighter**: 8 soft, see-through colors that don't hide the text underneath.
- **Text**: 7 colors.
- **Sticky notes**: 7 card colors, plus a separate text color.

Already drew something and want to change it? Select it, and the style bar under the toolbar changes that item's color and thickness right away.

### Laser pointer

Point at things on your screen without drawing on a screenshot.

<p align="center">
  <img src="./docs/showcase-laser.png" alt="Laser pointer mode: a red trail circles a line of code on a frozen screen" width="880" />
</p>

1. Press `⌘ ⇧ L` (Mac) or `Ctrl Shift L` (Windows).
2. The screen freezes **without being darkened**, so it looks exactly like it did a second ago.
3. Hold the mouse button and draw. Your red trail fades away after a moment.
4. Press **Esc**, **right-click**, or press the shortcut again to leave.

Handy for screen recordings, online meetings and code walkthroughs. You can change the shortcut in Preferences.

### Pick a color from the screen

While you are selecting an area, a magnifier follows your mouse. It shows an 11×11 pixel close-up, the exact pixel position and the HEX color code. Press **`C`** or **right-click** to copy that color code.

### Pin to the desktop

Pin a screenshot so it floats on top of every other window and every desktop, even over fullscreen apps. It's handy as a reference while you work.

- Drag the edges to resize the pinned window.
- Scroll or pinch to zoom the picture inside (25% – 500%). The window itself stays the same size. When zoomed in, drag to move around.
- `⌘ 0` resets to 100%, `⌘ C` copies, `⌘ S` saves.
- Double-click, right-click or press `Esc` to close it.

### Translate text in a screenshot

- **Text recognition stays on your computer.** It uses your system's own tools (Apple Vision on macOS, Windows OCR on Windows), so there is nothing extra to download and the screenshot itself is never uploaded.
- **Translation needs the internet.** Only the recognized text (not the image) is sent to an online translation service (Google Translate) to be translated.
- **No setup.** It works out of the box. You don't need an API key.
- **Translated in place.** The new text replaces the original right where it was, with a matching background and a readable text color. One click switches between the translation and the original, and you can keep drawing on top. If you don't need it, hide the translate button in Preferences.

### Export

Copy the image to the clipboard or save it as a PNG file. It is exported at your screen's full resolution, so it stays sharp on Retina displays.

### Preferences

- Change the capture and laser pointer shortcuts.
- Switch the language between **English** and **简体中文**. SketchShot follows your system language the first time you open it.
- Turn **launch at login** on or off.
- Get notified about new versions, with one-click update and restart.
- Show or hide the translate button.

---

## Keyboard shortcuts

Mac and Windows use the same keys. Replace `⌘` with `Ctrl` on Windows.

### Anywhere on your computer

| What it does | Mac | Windows |
| :--- | :--- | :--- |
| Take a screenshot | `⌘ ⇧ X` | `Ctrl Shift X` |
| Laser pointer | `⌘ ⇧ L` | `Ctrl Shift L` |

You can change both in Preferences.

### While taking a screenshot

| What it does | Key |
| :--- | :--- |
| Copy the screenshot | `Enter`. Double-clicking the selection also works, but only when no drawing tool is active (press `Esc` once first) |
| Leave the current drawing tool | `Esc` once |
| Cancel the screenshot | `Esc` again (when no tool is active) |
| Copy the color under the mouse | `C` or right-click (while choosing the area) |
| Nudge the selection | Arrow keys (1 px), `Shift` + arrow keys (10 px) |
| Undo / Redo | `⌘ Z` / `⌘ ⇧ Z` |
| Delete the selected drawing | `Backspace` or `Delete` |
| Stretch a sticky note freely | Hold `Shift` while dragging a corner |

### Pinned windows

| What it does | Key |
| :--- | :--- |
| Copy / Save | `⌘ C` / `⌘ S` |
| Reset zoom to 100% | `⌘ 0` |
| Close | `Esc`, double-click or right-click |

---

## Troubleshooting

**macOS says SketchShot is "damaged".** See [macOS: two one-time steps](#macos-two-one-time-steps) above.

**The screenshot is blank, or the capture does not start (macOS).** Check that SketchShot is switched on under *System Settings → Privacy & Security → Screen & System Audio Recording*. If it still doesn't work, quit SketchShot from its menu bar icon and open it again.

**Double-clicking the selection doesn't copy.** After you select an area, the Arrow tool is active, and double-click only works when no tool is active. Press `Esc` once and then double-click, or just press `Enter`.

**Windows don't highlight when I hover.** Window selection is only available on macOS for now. On Windows, drag to select an area.

**I want a different shortcut.** Click the SketchShot icon (in the menu bar on Mac, in the system tray on Windows), open **Preferences**, and click the shortcut you want to change.

---

## For developers

<details>
<summary>Build SketchShot from source</summary>

### Requirements

- **Node.js** 20+ and **pnpm**
- **Rust** toolchain (`rustup`, `cargo`)
- **macOS only:** Xcode Command Line Tools (needed to build the native text recognition bridge)

### Run in development

```bash
pnpm install
pnpm tauri dev
```

### Build an installer

```bash
pnpm tauri build
```

On macOS, the first time you capture, grant Screen Recording permission to the app (or to your terminal when running `pnpm tauri dev`).

### Tech stack

- **Desktop shell and native core:** Tauri 2, Rust, `xcap`, `arboard`, `image`, `reqwest`, Apple Vision framework (macOS), WinRT `Windows.Media.Ocr` (Windows)
- **Interface:** React 19, TypeScript, Vite, `@excalidraw/excalidraw`

### Updating the screenshots in this README

The images in `docs/` are generated from the SVG files in `docs/showcase-src/`. After editing one, run `bash docs/render-showcase.sh` (macOS with Google Chrome) to export the PNGs again.

</details>

---

## License

MIT License. See [LICENSE](./LICENSE) for details.
