# 截图增强：选区后默认箭头 + 悬停吸附窗口

> 状态：开发中（代码已完成并通过编译/类型检查，**交互行为尚待人工验证**，改动未提交）
> 最近更新：2026-12-06

## 1. 需求

1. **选区后默认选中箭头**：触发截图快捷键并圈选区域后，底部工具栏默认选中「箭头」，无需再点工具栏即可直接画箭头。
2. **悬停吸附窗口**：鼠标划过某个窗口时，自动高亮整个窗口，单击即选中（类似微信截图）。拖拽仍是自由框选。

## 2. 当前进度

| 项 | 状态 |
| --- | --- |
| 功能一：选区后默认箭头 | 已实现；初始化时序 bug 已修复，待验证 |
| 功能二：窗口吸附（macOS，顶层窗口） | 已实现，用户确认窗口选取正常 |
| 功能二：窗口吸附（Windows / Linux） | 未做（返回空列表，自动退化为原有行为） |
| 功能二：子窗口 / 窗口内控件识别 | 未做（见第 6 节） |

已执行的验证：

- `cargo check`（`RUSTFLAGS="-D warnings"`）通过，`cargo test --lib` 10 个测试全过（含新增 3 个）
- `pnpm build`、`npx tsc --noEmit` 通过
- `pnpm tauri dev` 本地启动成功

未验证：双屏场景、窗口重叠时的命中顺序、箭头 bug 修复后的实际绘制效果。

## 3. 改动清单

### Rust（`src-tauri/`）

- `Cargo.toml`：macOS 下新增直接依赖 `objc2-core-foundation`、`objc2-core-graphics`（版本与 xcap 一致，未引入新 crate；`Cargo.lock` 随之变化，需一并提交）。
- `src/window_snap.rs`（新增）：
  - `list_visible_windows()`：macOS 通过一次 `CGWindowListCopyWindowInfo` 列出窗口（前→后顺序）；其他平台返回空。
  - 过滤规则：仅 layer 0 的普通窗口（排除菜单栏、Dock、状态栏项、弹出菜单）、排除本进程窗口、排除全透明窗口。
  - `windows_for_monitor()`：把全局坐标转换为相对某块屏幕的逻辑像素，并裁剪到屏幕范围，丢弃小于 16px 的窗口，保持 z-order。
  - 3 个单元测试（相对坐标与顺序、屏外/过小窗口丢弃、物理像素按缩放因子换算）。
- `src/capture.rs`：`ScreenCapture` 新增 `windows` 字段；截图时（仅 `capture` 模式，激光笔模式跳过）一次性记录窗口并分配到各屏。
- `src/lib.rs`：注册 `mod window_snap` 和新命令 `get_window_rects(screen_index, seq)`（`seq` 不匹配时返回空）。

> 不使用 xcap 的 `Window::all()`：它在 macOS 上每个属性访问都会重新枚举全部窗口（O(n²)），且拿不到窗口层级。
> `src-tauri/src/platform/` 目录当前未被 `lib.rs` 引入，属于未生效的重构残留，本次未改动。

### 前端（`src/`）

- `types/capture.ts`：新增 `WindowRect`。
- `lib/tauri-api.ts`：新增 `getWindowRects()`。
- `components/SelectionOverlay.tsx`：
  - 常量 `DEFAULT_TOOL_AFTER_SELECT = "arrow"`：框选完成或点击选窗后自动设为该工具。
  - 常量 `CLICK_DRAG_THRESHOLD = 6`：按下到松开位移小于该值视为「点击」，吸附到按下时光标下的窗口；否则按自由框选处理。
  - 截图就绪后拉取窗口列表，本地命中测试（无 IPC，无卡顿）；悬停时渲染高亮框并隐藏全屏遮罩。
  - 用 `creatingRectRef` / `snapCandidateRef` 记录拖拽矩形与候选窗口，避免在 setState updater 里产生副作用。
- `components/SketchCanvas.tsx`：新增 `sceneReady` 状态，等 Excalidraw 初始化完成后再应用工具（见第 5 节）。
- `styles/overlay.css`：新增 `.selection-box--hover`（实线边框、`pointer-events: none`，鼠标事件穿透到根节点）。
- `i18n/index.ts`：中英文 `captureHint` 更新为「拖拽框选区域或单击选中窗口 …」。

## 4. 行为变化（需知晓）

默认选中箭头后，画布处于工具激活状态，因此：

- 选区后需先按一次 **Esc** 取消工具，才能拖动整个选框；
- **双击复制**仅在无工具时生效（Enter 复制、四周缩放手柄不受影响）。

## 5. 已修复的问题

**现象**：选区后工具栏显示箭头已选中，但在窗口上无法画箭头。

**根因**：`SketchCanvas` 在选区出现时才挂载。Excalidraw 在通过 `excalidrawAPI` 把 API 交出**之后**，才异步执行 `initializeScene`，并以默认 `appState`（工具＝选择）整体覆盖，导致刚设置的箭头被重置；而工具栏高亮来自 React 状态，所以看起来是选中的。此前用户总是在画布初始化完后才点工具栏，所以未暴露。

**修复**：监听 `appState.isLoading`，变为 false 后再应用工具（`sceneReady`）。

## 6. 已知限制与后续计划

1. **子窗口/控件识别**：目前只能选中整个顶层窗口。方案是 macOS 辅助功能接口（`AXUIElementCopyElementAtPosition`，需按 pid 对目标应用查询，因为系统级查询会命中我们自己的全屏覆盖层），需要「辅助功能」授权，且要在悬停时实时查询并处理粒度（避免选到过小的叶子元素）。
2. **Windows 支持**：思路是 `EnumWindows`（本身是 z-order 顺序）+ `IsWindowVisible` / 非最小化 / 非 cloaked，边界取 `DWMWA_EXTENDED_FRAME_BOUNDS`，排除本进程；需在 Windows 上编译验证（CI 使用 `-D warnings`）。Linux 同理。
3. **菜单栏、Dock** 暂不可选（它们不在 layer 0）。如需要，可放宽层级过滤。
4. 可考虑把「默认工具」做成设置项（含「无默认工具」），以兼顾原有的拖动/双击习惯。

## 7. 验证清单（人工）

- [ ] 点击选窗口后，直接拖拽能画箭头
- [ ] 拖拽框选后，直接拖拽能画箭头
- [ ] 悬停高亮的窗口位置、尺寸与实际一致（含 Retina）
- [ ] 多窗口重叠时命中最上层窗口
- [ ] 双屏下各屏的高亮位置正确、切屏正常
- [ ] 悬停到无窗口区域时恢复整屏遮罩
- [ ] 激光笔模式不受影响
- [ ] Esc 的两步行为：先取消工具，再退出截图

## 8. 本地运行

```bash
pnpm install
pnpm tauri dev      # 常驻菜单栏（Accessory），无 Dock 图标；首次需授予「屏幕录制」权限
pnpm build          # tsc + vite build
cd src-tauri && RUSTFLAGS="-D warnings" cargo check && cargo test --lib
```
