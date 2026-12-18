import { Fragment } from 'react';
import {
  ArrowLeftRight,
  Brush,
  Eraser,
  Hand,
  MousePointer2,
  PaintBucket,
  Pipette,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CanvasTool } from '../core/types';

interface CanvasToolDef {
  id: CanvasTool;
  label: string;
  tip: string;
  description: string;
  icon: LucideIcon;
  dividerBefore?: boolean;
}

const CANVAS_TOOLS: CanvasToolDef[] = [
  {
    id: 'select',
    label: '选择区域',
    tip: '点选区域',
    description: '选择分区但不修改材质。',
    icon: MousePointer2,
  },
  {
    id: 'brush',
    label: '画笔',
    tip: '点按或拖动填色',
    description: '点按或拖动填入当前材质。',
    icon: Brush,
    dividerBefore: true,
  },
  {
    id: 'fill',
    label: '区域填充',
    tip: '替换连通同材质区域',
    description: '替换相连且材质相同的区域。',
    icon: PaintBucket,
  },
  {
    id: 'replace',
    label: '相同材质替换',
    tip: '按材质全局替换',
    description: '替换全屋材质和纹理方向均相同的区域。',
    icon: ArrowLeftRight,
  },
  {
    id: 'eyedropper',
    label: '吸管',
    tip: '吸取材质',
    description: '读取所选区域的材质、纹理与方向。',
    icon: Pipette,
  },
  {
    id: 'eraser',
    label: '橡皮擦',
    tip: '移除材质',
    description: '移除材质并支持拖动擦除。',
    icon: Eraser,
  },
  {
    id: 'pan',
    label: '平移画布',
    tip: '拖动画布',
    description: '拖动视图时不修改设计。',
    icon: Hand,
    dividerBefore: true,
  },
];

/**
 * Icon-only tool strip floating at the top of the 2D stage. Active state mirrors the
 * view switch; hover/focus tooltips are rendered below so they never leave the stage.
 */
export function CanvasToolbar({
  tool,
  onChange,
}: {
  tool: CanvasTool;
  onChange: (tool: CanvasTool) => void;
}) {
  return (
    <div className="canvas-draw-toolbar" role="toolbar" aria-label="绘制工具" aria-orientation="horizontal">
      {CANVAS_TOOLS.map((item) => {
        const Icon = item.icon;
        const active = tool === item.id;
        return (
          <Fragment key={item.id}>
            {item.dividerBefore ? <span className="canvas-draw-toolbar__divider" aria-hidden="true" /> : null}
            <button
              type="button"
              className={`canvas-tool ${active ? 'is-active' : ''}`}
              data-tool={item.id}
              onClick={() => onChange(item.id)}
              aria-label={`${item.label}。${item.description}`}
              aria-pressed={active}
            >
              <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              <span className="canvas-tool__tooltip" aria-hidden="true">
                <strong>{item.label}</strong>
                <span>{item.tip}</span>
              </span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
