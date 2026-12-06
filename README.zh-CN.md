<p align="center">
  <img src="./docs/banner-zh.svg" alt="SketchShot 横幅海报" width="1080" />
</p>

<p align="center">
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2.x-9b8afb?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/Engine-Excalidraw-a89cff?style=flat-square" alt="Excalidraw" />
  <img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" />
</p>

---

**SketchShot** 是一款免费的**截图工具**，支持 **macOS 和 Windows**。你可以截取屏幕的任意区域，用手绘风格的箭头、方框、便利贴和序号来标注，用马赛克遮住隐私信息，然后复制、保存、钉在桌面上，或者直接翻译图片里的文字。

它还自带**激光笔模式**，适合演示、教程讲解和录屏。

适合用在：Bug 反馈、教程配图、文档说明、会议演示。

<p align="center">
  <img src="./docs/showcase-capture.png" alt="截取窗口后，用荧光笔、方框、箭头、便利贴、序号和马赛克进行标注" width="880" />
</p>

<p align="center"><sub>框选区域后即可标注：方框、箭头、荧光笔、便利贴、序号和马赛克。</sub></p>

---

## 下载与安装

请到 [**GitHub Releases**](https://github.com/ittking/sketchshot/releases/latest) 下载最新版安装包：

| 你的电脑 | 下载这个文件 |
| :--- | :--- |
| Apple 芯片的 Mac（M1、M2、M3、M4） | `SketchShot_*_aarch64.dmg` |
| Intel 芯片的 Mac | `SketchShot_*_x64.dmg` |
| Windows 64 位 | `SketchShot_*_x64-setup.exe`（或 `SketchShot_*_x64_en-US.msi`） |

### macOS 首次使用：需要做两件事（只做一次）

**1. 如果提示“SketchShot 已损坏，无法打开”**
SketchShot 是免费开源软件，没有购买苹果的开发者证书做签名，所以 macOS 下载后会拦截它。文件本身没有问题，按下面的步骤解除即可：

1. 把 `SketchShot.app` 拖进“**应用程序**”文件夹。
2. 打开“**终端**”，执行下面这条命令（只需一次）：

   ```bash
   xattr -cr /Applications/SketchShot.app
   ```

3. 正常打开 SketchShot。

**2. 允许录制屏幕**
第一次截图时，请前往 **系统设置 → 隐私与安全性 → 录屏与系统录音**，打开 SketchShot 的开关。没有这个权限，macOS 不允许任何软件截取屏幕。

---

## 快速上手

1. **按下截图快捷键**：Mac 是 `⌘ ⇧ X`，Windows 是 `Ctrl Shift X`。屏幕会瞬间定格。
2. **选择截取范围。** 拖拽鼠标框选区域；在 macOS 上，也可以把鼠标移到某个窗口上，**单击**即可选中整个窗口。
3. **开始标注。** 默认已经选中**箭头**工具，可以直接画。其他工具在选区下方的工具栏里。
4. **完成。** 按 **Enter** 复制图片；也可以用工具栏保存、钉图或翻译。按 **Esc** 取消。

---

## 功能介绍

### 截图

- **随时随地唤起。** 在任何软件里都能用，全屏应用也可以。快捷键可以在偏好设置里修改。
- **多显示器。** 所有屏幕会同时定格。在开始拖拽之前，把鼠标移到另一块屏幕上就能直接切换过去，不用额外点击。
- **单击选中窗口（仅 macOS）。** 鼠标移到某个窗口上会高亮它，单击即可选中。如果是拖拽，则仍然是自由框选。Windows 目前只支持自由框选。
- **调整选区。** 拖动 8 个控制点可缩放，在选区内拖动可移动，用方向键可微调 1 像素（按住 `Shift` 为 10 像素）。
- **自动取消。** 如果你切换到了别的应用，截图会自动取消。

### 标注

所有标注都是手绘风格，由 [Excalidraw](https://excalidraw.com) 驱动。

| 工具 | 用途 |
| :--- | :--- |
| 选择 / 移动 | 拿起、移动和修改已经画好的内容 |
| 矩形、椭圆 | 圈出重点 |
| 箭头、折线 | 指向某处。连续点击多个位置，可以画出带拐弯的箭头或折线 |
| 画笔 | 自由涂画 |
| 荧光笔 | 标出文字重点。画之前会有一个圆圈预览笔刷粗细 |
| 便利贴 | 在彩色卡片上写批注。文字颜色和卡片颜色可分别设置；缩放时文字跟着一起变，按住 `Shift` 可以自由调整宽高 |
| 文字 | 输入文字说明。内置中英文手写字体，离线可用 |
| 序号 | 手绘序号徽章，自动递增：1、2、3…… |
| 马赛克 | 遮住隐私信息。5 种花纹（像素格、斑马纹、黄色蘑菇点、糖果纸屑、手绘斜线），3 种颗粒（细、中、粗） |
| 橡皮擦 | 擦除画错的内容 |

每一步都可以撤销和重做。

#### 颜色

每个工具都有**自己的一套配色**，而且 SketchShot 会**记住每个工具上次用的颜色、粗细和马赛克花纹**。比如你的红色箭头，在用过绿色画笔之后依然是红色。

<p align="center">
  <img src="./docs/showcase-colors.png" alt="线条、荧光笔、文字和便利贴的调色板" width="880" />
</p>

- **线条与形状**：11 种颜色（矩形、椭圆、箭头、折线、画笔）。
- **荧光笔**：8 种柔和的半透明颜色，不会盖住下面的文字。
- **文字**：7 种颜色。
- **便利贴**：7 种卡片颜色，文字颜色另外单独选择。

已经画好的内容想改颜色？选中它，工具栏下方的样式栏会立刻修改这个元素的颜色和粗细。

### 激光笔

不需要截图，直接在屏幕上用激光笔指点重点。

<p align="center">
  <img src="./docs/showcase-laser.png" alt="激光笔模式：在定格的屏幕上，红色轨迹圈出一行代码" width="880" />
</p>

1. 按下 `⌘ ⇧ L`（Mac）或 `Ctrl Shift L`（Windows）。
2. 屏幕定格，但**不会变暗**，看起来和一秒前完全一样。
3. 按住鼠标左键划动，红色的轨迹过一会儿会自动淡去。
4. 按 **Esc**、点击**鼠标右键**，或再按一次快捷键即可退出。

适合录屏、线上会议和代码讲解。快捷键可以在偏好设置里修改。

### 屏幕取色

框选区域时，鼠标旁会出现放大镜，显示 11×11 像素的放大画面、精确的像素坐标和 HEX 色值。按 **`C`** 键或点击**鼠标右键**，即可复制当前颜色的色值。

### 钉在桌面上（钉图）

把截图钉在桌面上，它会悬浮在所有窗口和所有桌面之上，全屏应用上方也一样。适合边工作边对照参考。

- 拖动窗口边缘可调整窗口大小。
- 用滚轮或触摸板双指捏合，可以缩放图片本身（25% – 500%），窗口大小不会变；放大后可以拖动图片查看细节。
- `⌘ 0` 恢复 100%，`⌘ C` 复制，`⌘ S` 保存。
- 双击、右键或按 `Esc` 即可关闭。

### 翻译截图里的文字

- **文字识别在本机完成。** 使用系统自带的识别能力（macOS 用 Apple Vision，Windows 用系统 OCR），不用额外下载，截图本身也不会被上传。
- **翻译需要联网。** 只有识别出来的**文字**（不是图片）会发送到在线翻译服务（Google 翻译）进行翻译。
- **无需配置。** 开箱即用，不用填写 API Key。
- **原位替换。** 译文会直接盖在原文的位置上，背景自动匹配，字体颜色保证清晰易读。一键即可在译文和原文之间切换，还可以在译文上继续标注。如果不需要，可以在偏好设置里隐藏翻译按钮。

### 导出

可以复制到剪贴板，也可以保存为 PNG 文件。导出的是屏幕的完整分辨率，在 Retina 高分屏上依然清晰。

### 偏好设置

- 修改截图和激光笔的快捷键。
- 在**简体中文**和 **English** 之间切换语言。首次打开时会自动跟随系统语言。
- 开关**开机自动启动**。
- 有新版本时会提醒你，并支持一键更新并重启。
- 显示或隐藏翻译按钮。

---

## 快捷键

Mac 和 Windows 的按键相同，在 Windows 上把 `⌘` 换成 `Ctrl` 即可。

### 在电脑上任何地方都能用

| 功能 | Mac | Windows |
| :--- | :--- | :--- |
| 开始截图 | `⌘ ⇧ X` | `Ctrl Shift X` |
| 激光笔 | `⌘ ⇧ L` | `Ctrl Shift L` |

这两个快捷键都可以在偏好设置里修改。

### 截图过程中

| 功能 | 按键 |
| :--- | :--- |
| 复制截图 | `Enter`。双击选区也可以，但只有在没有选中任何绘图工具时才有效（先按一次 `Esc`） |
| 退出当前绘图工具 | 按一次 `Esc` |
| 取消截图 | 再按一次 `Esc`（没有选中工具时） |
| 复制鼠标所在位置的颜色 | `C` 或鼠标右键（在框选区域阶段） |
| 微调选区位置 | 方向键（1 像素），`Shift` + 方向键（10 像素） |
| 撤销 / 重做 | `⌘ Z` / `⌘ ⇧ Z` |
| 删除选中的标注 | `Backspace` 或 `Delete` |
| 自由调整便利贴宽高 | 拖动四角时按住 `Shift` |

### 钉图窗口

| 功能 | 按键 |
| :--- | :--- |
| 复制 / 保存 | `⌘ C` / `⌘ S` |
| 恢复 100% 大小 | `⌘ 0` |
| 关闭 | `Esc`、双击或右键 |

---

## 常见问题

**macOS 提示 SketchShot“已损坏”。** 请看上面的 [macOS 首次使用](#macos-首次使用需要做两件事只做一次)。

**截出来是空白，或者无法开始截图（macOS）。** 请确认在 *系统设置 → 隐私与安全性 → 录屏与系统录音* 里已经打开了 SketchShot 的开关。如果还是不行，请从菜单栏图标里退出 SketchShot，再重新打开。

**双击选区没有复制。** 选好区域后默认选中的是箭头工具，而双击复制只在没有选中任何工具时才有效。请先按一次 `Esc` 再双击，或者直接按 `Enter`。

**鼠标移到窗口上没有高亮。** 单击选窗口目前只支持 macOS。在 Windows 上请拖拽框选区域。

**想换一个快捷键。** 点击 SketchShot 的图标（Mac 在菜单栏，Windows 在系统托盘），打开**偏好设置**，点击想修改的快捷键即可。

---

## 开发者专区

<details>
<summary>从源码构建 SketchShot</summary>

### 环境要求

- **Node.js** 20+ 与 **pnpm**
- **Rust** 工具链（`rustup`、`cargo`）
- **仅 macOS：** Xcode Command Line Tools（用于编译原生文字识别桥接）

### 启动开发环境

```bash
pnpm install
pnpm tauri dev
```

### 打包安装包

```bash
pnpm tauri build
```

在 macOS 上首次截图时，请给应用授予“屏幕录制”权限（如果是用 `pnpm tauri dev` 运行，则需要给终端授权）。

### 技术栈

- **桌面外壳与原生层：** Tauri 2、Rust、`xcap`、`arboard`、`image`、`reqwest`、Apple Vision 框架（macOS）、WinRT `Windows.Media.Ocr`（Windows）
- **界面：** React 19、TypeScript、Vite、`@excalidraw/excalidraw`

### 更新 README 里的示例图

`docs/` 里的图片由 `docs/showcase-src/` 中的 SVG 文件生成。修改 SVG 后，运行 `bash docs/render-showcase.sh`（需要 macOS 和 Google Chrome）即可重新导出 PNG。

</details>

---

## 开源协议

本项目基于 **MIT License** 开源，详见 [LICENSE](./LICENSE)。
