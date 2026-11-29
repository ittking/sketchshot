import React, { useLayoutEffect, useRef, useState } from "react";
import {
  Square,
  Circle,
  ArrowUpRight,
  Pencil,
  Type,
  Hash,
  Grid2x2,
  Download,
  Copy,
  X,
  Check,
} from "lucide-react";
import type { Rect } from "../types/capture";

interface FloatingToolbarProps {
  rect: Rect;
  viewportWidth: number;
  viewportHeight: number;
  busy: boolean;
  onCopy: () => void;
  onSave: () => void;
  onCancel: () => void;
}

const TOOLBAR_HEIGHT = 44;
const TOOLBAR_GAP = 10;

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  rect,
  viewportWidth,
  viewportHeight,
  busy,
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
  let top = rect.y + rect.height + TOOLBAR_GAP;
  if (top + TOOLBAR_HEIGHT > viewportHeight - 12) {
    const aboveTop = rect.y - TOOLBAR_HEIGHT - TOOLBAR_GAP;
    if (aboveTop >= 12) {
      top = aboveTop;
    } else {
      top = Math.max(12, rect.y + rect.height - TOOLBAR_HEIGHT - 12);
    }
  }

  // Strictly align toolbar right edge with selection right edge
  const effectiveWidth = toolbarWidth || 400;
  let left = rect.x + rect.width - effectiveWidth;
  if (left < 12) {
    left = 12;
  }
  if (left + effectiveWidth > viewportWidth - 12) {
    left = Math.max(12, viewportWidth - effectiveWidth - 12);
  }

  const p1Tools = [
    { icon: Square, label: "手绘矩形 (P1)" },
    { icon: Circle, label: "手绘椭圆 (P1)" },
    { icon: ArrowUpRight, label: "手绘箭头 (P1)" },
    { icon: Pencil, label: "自由画笔 (P1)" },
    { icon: Type, label: "手绘文字 (P1)" },
    { icon: Hash, label: "手绘序号 (P2)" },
    { icon: Grid2x2, label: "马赛克 (P2)" },
  ];

  return (
    <div
      ref={toolbarRef}
      className="floating-toolbar"
      style={{ left, top, visibility: toolbarWidth ? "visible" : "hidden" }}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="toolbar-group">
        {p1Tools.map(({ icon: Icon, label }) => (
          <button
            key={label}
            type="button"
            className="toolbar-btn toolbar-btn--disabled"
            title={label}
            disabled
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
          className="toolbar-btn toolbar-btn--primary"
          title="完成并复制 (Enter)"
          disabled={busy}
          onClick={onCopy}
        >
          <Check size={18} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
};
