import React, { useLayoutEffect, useRef, useState } from "react";
import {
  MousePointer2,
  Square,
  Diamond,
  Circle,
  ArrowUpRight,
  Minus,
  Pencil,
  Highlighter,
  StickyNote,
  Type,
  Eraser,
  Undo2,
  Redo2,
  Download,
  Copy,
  X,
  Check,
} from "lucide-react";
import type { AnnotationStyle, AnnotationTool, Rect } from "../types/capture";

interface FloatingToolbarProps {
  rect: Rect;
  viewportWidth: number;
  viewportHeight: number;
  busy: boolean;
  activeTool: AnnotationTool | null;
  style: AnnotationStyle;
  onSelectTool: (tool: AnnotationTool) => void;
  onChangeStyle: (next: Partial<AnnotationStyle>) => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onSave: () => void;
  onCancel: () => void;
}

const TOOLBAR_HEIGHT = 44;
const POPOVER_HEIGHT = 38;
const TOOLBAR_GAP = 10;

const STANDARD_COLORS = [
  { value: "#e03131", label: "手绘红" },
  { value: "#1971c2", label: "手绘蓝" },
  { value: "#f08c00", label: "手绘橙" },
  { value: "#2f9e44", label: "手绘绿" },
  { value: "#1e1e1e", label: "炭黑" },
  { value: "#ffffff", label: "纯白" },
];

const HIGHLIGHTER_COLORS = [
  { value: "#ffe066", label: "荧光黄" },
  { value: "#8ce99a", label: "荧光绿" },
  { value: "#faa2c1", label: "荧光粉" },
  { value: "#74c0fc", label: "荧光蓝" },
];

export const STICKY_THEMES = [
  { bg: "#fff3bf", stroke: "#f08c00", label: "暖黄便利贴" },
  { bg: "#ffdeeb", stroke: "#e64980", label: "樱粉便利贴" },
  { bg: "#d0ebff", stroke: "#1971c2", label: "晴蓝便利贴" },
  { bg: "#d3f9d8", stroke: "#2f9e44", label: "薄荷便利贴" },
];

const STROKE_WIDTHS: Array<{ value: 1 | 2 | 4; dotSize: number; label: string }> = [
  { value: 1, dotSize: 5, label: "细" },
  { value: 2, dotSize: 8, label: "中" },
  { value: 4, dotSize: 12, label: "粗" },
];

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  rect,
  viewportWidth,
  viewportHeight,
  busy,
  activeTool,
  style,
  onSelectTool,
  onChangeStyle,
  onUndo,
  onRedo,
  onCopy,
  onSave,
  onCancel,
}) => {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarWidth, setToolbarWidth] = useState<number>(0);

  useLayoutEffect(() => {
    if (toolbarRef.current) {
      setToolbarWidth(toolbarRef.current.offsetWidth);
    }
  }, []);

  // Position toolbar below selection (right-aligned), flip to top or inside if near bottom edge
  let placedAbove = false;
  let top = rect.y + rect.height + TOOLBAR_GAP;
  if (top + TOOLBAR_HEIGHT > viewportHeight - 12) {
    const aboveTop = rect.y - TOOLBAR_HEIGHT - TOOLBAR_GAP;
    if (aboveTop >= 12) {
      top = aboveTop;
      placedAbove = true;
    } else {
      top = Math.max(12, rect.y + rect.height - TOOLBAR_HEIGHT - 12);
    }
  }

  // Strictly align toolbar right edge with selection right edge
  const effectiveWidth = toolbarWidth || 600;
  let left = rect.x + rect.width - effectiveWidth;
  if (left < 12) {
    left = 12;
  }
  if (left + effectiveWidth > viewportWidth - 12) {
    left = Math.max(12, viewportWidth - effectiveWidth - 12);
  }

  const showStylePopover =
    activeTool !== null && activeTool !== "selection" && activeTool !== "eraser";
  const isHighlighter = activeTool === "highlighter";
  const isText = activeTool === "text";
  const isSticky = activeTool === "sticky";
  const colorPalette = isHighlighter ? HIGHLIGHTER_COLORS : STANDARD_COLORS;

  let popoverTop = placedAbove
    ? top - POPOVER_HEIGHT - 8
    : top + TOOLBAR_HEIGHT + 8;
  if (popoverTop + POPOVER_HEIGHT > viewportHeight - 8) {
    popoverTop = top - POPOVER_HEIGHT - 8;
  }
  if (popoverTop < 8) {
    popoverTop = top + TOOLBAR_HEIGHT + 8;
  }

  const drawTools: Array<{
    id: AnnotationTool;
    icon: React.FC<{ size?: number; strokeWidth?: number }>;
    label: string;
  }> = [
    { id: "selection", icon: MousePointer2, label: "选择/移动元素" },
    { id: "rectangle", icon: Square, label: "手绘矩形" },
    { id: "diamond", icon: Diamond, label: "手绘菱形" },
    { id: "ellipse", icon: Circle, label: "手绘椭圆" },
    { id: "arrow", icon: ArrowUpRight, label: "手绘箭头（单击可拐弯，双击结束）" },
    { id: "line", icon: Minus, label: "手绘连线/折线（单击可拐弯，双击结束）" },
    { id: "freedraw", icon: Pencil, label: "自由画笔" },
    { id: "highlighter", icon: Highlighter, label: "手绘荧光笔" },
    { id: "sticky", icon: StickyNote, label: "手绘便利贴（拉框后双击可写字）" },
    { id: "text", icon: Type, label: "手绘文字" },
    { id: "eraser", icon: Eraser, label: "橡皮擦" },
  ];

  return (
    <>
      {showStylePopover && (
        <div
          className="style-popover"
          style={{ left, top: popoverTop }}
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {isSticky ? (
            <div className="style-group">
              {STICKY_THEMES.map((t) => (
                <button
                  key={t.bg}
                  type="button"
                  className={`color-swatch ${
                    style.backgroundColor.toLowerCase() === t.bg.toLowerCase()
                      ? "color-swatch--active"
                      : ""
                  }`}
                  style={{ backgroundColor: t.bg, borderColor: t.stroke }}
                  title={t.label}
                  onClick={() =>
                    onChangeStyle({ backgroundColor: t.bg, strokeColor: t.stroke })
                  }
                />
              ))}
            </div>
          ) : (
            <div className="style-group">
              {colorPalette.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`color-swatch ${
                    style.strokeColor.toLowerCase() === c.value.toLowerCase()
                      ? "color-swatch--active"
                      : ""
                  }`}
                  style={{ backgroundColor: c.value }}
                  title={c.label}
                  onClick={() => onChangeStyle({ strokeColor: c.value })}
                />
              ))}
            </div>
          )}

          {!isHighlighter && !isText && !isSticky && (
            <>
              <div className="toolbar-divider" />
              <div className="style-group">
                {STROKE_WIDTHS.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    className={`stroke-btn ${
                      style.strokeWidth === w.value ? "stroke-btn--active" : ""
                    }`}
                    title={`线宽：${w.label}`}
                    onClick={() => onChangeStyle({ strokeWidth: w.value })}
                  >
                    <span
                      className="stroke-dot"
                      style={{ width: w.dotSize, height: w.dotSize }}
                    />
                  </button>
                ))}
              </div>

              <div className="toolbar-divider" />
              <button
                type="button"
                className={`roughness-btn ${
                  style.roughness === 2 ? "roughness-btn--active" : ""
                }`}
                title={
                  style.roughness === 1
                    ? "当前：自然手绘（点击切换粗犷涂鸦）"
                    : "当前：粗犷涂鸦（点击切换自然手绘）"
                }
                onClick={() =>
                  onChangeStyle({ roughness: style.roughness === 1 ? 2 : 1 })
                }
              >
                {style.roughness === 1 ? "自然手绘" : "粗犷涂鸦"}
              </button>
            </>
          )}
        </div>
      )}

      <div
        ref={toolbarRef}
        className="floating-toolbar"
        style={{ left, top, visibility: toolbarWidth ? "visible" : "hidden" }}
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="toolbar-group">
          {drawTools.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              className={`toolbar-btn ${
                activeTool === id ? "toolbar-btn--active" : ""
              }`}
              title={label}
              disabled={busy}
              onClick={() => onSelectTool(id)}
            >
              <Icon size={17} strokeWidth={1.9} />
            </button>
          ))}
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <button
            type="button"
            className="toolbar-btn"
            title="撤销 (⌘Z)"
            disabled={busy}
            onClick={onUndo}
          >
            <Undo2 size={17} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title="重做 (⌘⇧Z)"
            disabled={busy}
            onClick={onRedo}
          >
            <Redo2 size={17} strokeWidth={1.9} />
          </button>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <button
            type="button"
            className="toolbar-btn"
            title="保存到桌面"
            disabled={busy}
            onClick={onSave}
          >
            <Download size={17} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title="复制到剪贴板 (Enter)"
            disabled={busy}
            onClick={onCopy}
          >
            <Copy size={17} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title="取消 (Esc)"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={17} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title="完成并复制 (Enter)"
            disabled={busy}
            onClick={onCopy}
          >
            <Check size={17} strokeWidth={2.1} />
          </button>
        </div>
      </div>
    </>
  );
};
