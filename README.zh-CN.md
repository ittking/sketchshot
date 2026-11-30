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

**SketchShot** 是一款基于 **Tauri 2 + React + Excalidraw** 构建的轻量级**纯手绘风格**桌面截图标注与原位翻译工具。

它将微信截图般顺手的极速圈选体验，与 Excalidraw 温暖松弛的手绘美学结合在一起——无论是 Bug 反馈、产品演示还是文档配图，都能一气呵成。

<p align="center">
  <img src="./docs/showcase.png" alt="SketchShot 全功能效果演示" width="960" />
</p>

---

## 下载与安装

请前往 [**GitHub Releases**](https://github.com/ittking/sketchshot/releases/latest) 下载对应系统的最新版本安装包：

- **macOS（Apple 芯片 / M1–M4）**：`SketchShot_*_aarch64.dmg`
- **macOS（Intel 芯片）**：`SketchShot_*_x64.dmg`
- **Windows（x64）**：`SketchShot_*_x64-setup.exe` 或 `SketchShot_*_x64_en-US.msi`

> [!IMPORTANT]
> **macOS 首次安装授权说明（未签名开源版本）**
>
> 由于 SketchShot 是免费开源项目，**暂未接入付费的 Apple 开发者证书签名与公证**，从浏览器下载后 macOS Gatekeeper 可能会提示「“SketchShot”已损坏，无法打开」或「无法验证开发者」。
>
> 将 `SketchShot.app` 拖入 `/Applications`（应用程序）文件夹后，在**终端（Terminal）**中执行一次以下命令解除隔离授权即可正常打开：
>
> ```bash
> xattr -cr /Applications/SketchShot.app
> ```
>
> 首次截屏时，还需在 **系统设置 → 隐私与安全性 → 录屏与系统录音** 中为 SketchShot 开启屏幕录制权限。

---

## 核心功能

### 极速多屏截图与圈选
- **全局快捷键唤起**：任意桌面或全屏应用中按下快捷键即刻冻结屏幕（macOS 默认 `⌘ + ⇧ + X`，Windows 默认 `Ctrl + Shift + X`，支持在偏好设置中自由录制修改）。
- **多显示器同步定格与无感切换**：一次快捷键同时定格所有已连接显示器；在未开始框选前，鼠标直接跨屏滑动即可瞬间切换活跃遮罩，无需点击激活。
- **零闪烁原生响应**：多线程并行抓屏 + 32-bit 无损极速 BMP 通道 + 原生原子显影，杜绝二次闪动。
- **精细微调**：8 控制点缩放、选区内整体拖拽、方向键 `1px` / `10px` 微调，切换其他应用窗口时自动取消截图。

### 纯手绘风格标注（Excalidraw 驱动）
- **全套手绘工具**：选择/移动、手绘矩形、手绘椭圆、可拐弯手绘箭头、可拐弯折线/连线、自由画笔、手绘荧光笔（自带实时笔刷宽度预览圈）、无边框直角纸质便利贴（支持文字/卡片双色独立配色，默认等比缩放含文字，按住 `Shift` 自由调宽高）、手绘文字（离线内置 Excalifont + 小赖中文手写体）、自增手绘序号（①②③）、5 种花纹马赛克（像素格 / 斑马纹 / 黄色蘑菇波点 / 糖果纸屑 / 手绘斜线，细/中/粗三档颗粒，支持撤销）以及橡皮擦。
- **按工具独立记忆样式与选中二次编辑**：每种工具自动记住上次使用的颜色、粗细与花纹；选中已绘制元素时，二级工具栏支持实时调整样式。
- **Retina 2x 高清导出**：将裁剪底图、原位译文与矢量手绘标注按原生高分屏物理分辨率无损合成，通过原生二进制 IPC 极速写入系统剪贴板或保存到桌面。

### 全屏无遮罩激光笔演示模式
- 按下全局快捷键（macOS 默认 `⌘ + ⇧ + L`，Windows 默认 `Ctrl + Shift + L`，支持在偏好设置中自定义）即可**无遮罩冻结全屏**，直接在当前画面上使用渐隐激光笔划重点，适合录屏讲解、会议演示与代码走查。
- 按 `Esc`、右键或再次按下激光笔快捷键即可秒退。

### 像素放大镜与取色器
- 圈选阶段跟随鼠标显示 11×11 像素级放大镜、实时物理坐标与 HEX 色值。
- 按 **`C`** 键或直接**点击鼠标右键**即可复制当前像素的 HEX 色值到剪贴板。

### 桌面置顶钉图（Pin）
- 将任意截图或标注成品一键钉在桌面上，跨所有桌面与全屏应用置顶悬浮。
- 拖拽窗口边缘自由调整窗口大小；在图钉内使用滚轮或触摸板双指捏合**仅缩放内部图片（25% – 500%，窗口不变大）**；放大后可拖拽平移查看细节，支持一键重置 `100%`（`⌘ + 0`）、复制（`⌘ + C`）以及双击 / 右键 / `Esc` 快速关闭。

### 本地 OCR 与截图原位翻译
- **100% 本地离线 OCR**：macOS 端调用系统原生 **Apple Vision Framework**，Windows 端调用系统原生 WinRT **Windows.Media.Ocr**，免下载模型、零体积膨胀，精准提取文字与位置坐标。
- **内置免配置翻译**：开箱即用，无需配置 API Key；支持在偏好设置中一键开关工具栏的「原位翻译」按钮。
- **原位背景融合覆盖**：自动采样原文周边底色遮盖原文，按亮度自动匹配高对比字体颜色并自适应字号填入原位；支持一键切换 **译文 / 原文** 对比，且可在译文图上继续叠加手绘标注。

### 原生偏好设置、开机自启与自动更新
- 参考 macOS System Settings 设计的双栏偏好设置窗口，修改即刻生效（Auto-save）。
- 内置 **English** 与 **简体中文** 双语界面（首次启动自动跟随系统语言），菜单栏、工具栏提示、放大镜、图钉与设置页实时同步切换。
- 支持用户自由开关 **开机自动启动**，以及 **GitHub Releases 自动检查更新**（发现新版本主动提醒，支持应用内一键下载安装并自动重启）。

---

## 快捷键一览

| 功能 | 快捷键 |
| :--- | :--- |
| 开始截图 | `⌘ + ⇧ + X` / `Ctrl + Shift + X`（可在偏好设置中自定义） |
| 全屏激光笔演示模式 | `⌘ + ⇧ + L` / `Ctrl + Shift + L`（可在偏好设置中自定义） |
| 复制取色 HEX（放大镜） | `C` 或鼠标右键 |
| 复制截图到剪贴板 | `Enter` 或双击选区 |
| 退出当前工具 / 取消截图 | `Esc`（绘图状态下连续按两次退出） |
| 删除选中的标注元素 | `Backspace` / `Delete` |
| 撤销 / 重做标注 | `⌘ + Z` / `⌘ + ⇧ + Z` |
| 选区位置微调（`1px` / `10px`） | 方向键 / `Shift` + 方向键 |
| 便利贴自由调整宽高 | 按住 `Shift` 拖拽四角 |
| 钉图复制 / 重置 100% / 关闭 | `⌘ + C` / `⌘ + 0` / `Esc` |

---

## 本地开发与构建

### 环境要求
- **Node.js** 20+ 与 **pnpm**
- **Rust** 工具链（`rustup`, `cargo`）
- **macOS**：Xcode Command Line Tools（用于编译原生 Vision OCR 桥接）

### 启动开发环境
```bash
pnpm install
pnpm tauri dev
```

### 打包正式安装包
```bash
pnpm tauri build
```

> **macOS 权限提示**：首次截屏时请在 **系统设置 → 隐私与安全性 → 录屏与系统录音** 中为应用/终端开启屏幕录制权限。

---

## 技术栈
- **桌面壳与底层**：Tauri 2、Rust、`xcap`、`arboard`、`image`、`reqwest`、Apple Vision Framework（macOS）、WinRT `Windows.Media.Ocr`（Windows）
- **前端界面**：React 19、TypeScript、Vite、`@excalidraw/excalidraw`

## 开源协议

本项目基于 **MIT License** 开源，详见 [LICENSE](./LICENSE)。
