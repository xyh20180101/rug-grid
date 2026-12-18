import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import {
  applyRegionEdits,
  contiguousFillEdits,
  findTargetAtRoomPoint,
  paintPiece,
  pieceShapeInRoom,
  replaceAllEdits,
} from '../core/design';
import {
  formatNumber,
  shapeToSvgPath,
} from '../core/geometry';
import {
  materialLabel,
  normalizeMaterial,
} from '../core/materials';
import { gridBounds } from '../core/room';
import type { ProjectEditor } from '../hooks/useProjectEditor';
import type {
  CanvasTool,
  DesignPiece,
  EffectiveDesign,
  MaterialSpec,
  Project,
} from '../core/types';
import { CanvasToolbar } from './CanvasToolbar';
import { useToast } from './Toast';
import {
  EmptySlotPattern,
  RugPatternDefs,
  RugPiecePaths,
  sanitizeDomId,
  uniqueMaterials,
} from './RugArtwork';

interface CanvasStageProps {
  project: Project;
  design: EffectiveDesign;
  editor: ProjectEditor;
  tool: CanvasTool;
  activeMaterial: MaterialSpec;
  selectedPiece: DesignPiece | null;
  allSelected: boolean;
  onSelect: (pieceId: string | null) => void;
  onPickMaterial: (material: MaterialSpec) => void;
  onToolChange: (tool: CanvasTool) => void;
  showGrid: boolean;
  showDims: boolean;
  isDesktopLayout: boolean;
}

interface ViewState {
  scale: number;
  tx: number;
  ty: number;
}

interface Point {
  x: number;
  y: number;
}

interface PinchState {
  distance: number;
  mid: Point;
  view: ViewState;
}

type GestureMode = 'none' | 'draw' | 'pan' | 'pinch' | 'acted';

interface GestureState {
  mode: GestureMode;
  pointerId: number | null;
  start: Point;
  startView: ViewState;
  strokeActive: boolean;
  lastTargetId: string | null;
  pinch: PinchState | null;
  blockedUntilClear: boolean;
}

const SURFACE_BG = '#ECEDE7';

interface ArtworkLayerProps {
  project: Project;
  design: EffectiveDesign;
  prefix: string;
  selectedPiece: DesignPiece | null;
  allSelected: boolean;
  showGrid: boolean;
  showDims: boolean;
  scale: number;
}

const ArtworkLayer = memo(function ArtworkLayer({
  project,
  design,
  prefix,
  selectedPiece,
  allSelected,
  showGrid,
  showDims,
  scale,
}: ArtworkLayerProps) {
  const { room } = project;
  const materials = useMemo(() => uniqueMaterials(design.pieces), [design.pieces]);
  const g = gridBounds(room);
  const emptyId = `${prefix}-empty`;
  const keepoutId = `${prefix}-keepout`;
  const inv = 1 / Math.max(scale, 1e-6);
  const width = room.widthCm;
  const height = room.heightCm;
  const tile = room.tileSizeCm;

  // Empty or identically painted regions still need a visible cut line in grid mode.
  const cutOutlines = useMemo(() => design.pieces
    .filter((piece) => piece.kind === 'cut')
    .map((piece) => shapeToSvgPath(pieceShapeInRoom(piece, room), 4))
    .join(' '), [design, room]);

  const gridLines = useMemo(() => {
    const vx: number[] = [];
    const hy: number[] = [];
    for (let c = g.minCol; c <= g.maxCol + 1; c += 1) {
      const x = room.offsetX + c * tile;
      if (x > 0.01 && x < width - 0.01) vx.push(x);
    }
    for (let r = g.minRow; r <= g.maxRow + 1; r += 1) {
      const y = room.offsetY + r * tile;
      if (y > 0.01 && y < height - 0.01) hy.push(y);
    }
    return { vx, hy };
  }, [g.minCol, g.maxCol, g.minRow, g.maxRow, room.offsetX, room.offsetY, tile, width, height]);

  const clippedKeepouts = useMemo(() => {
    const rects: Array<{ id: string; x: number; y: number; width: number; height: number }> = [];
    for (const k of room.keepouts) {
      const x0 = Math.max(0, k.x);
      const y0 = Math.max(0, k.y);
      const x1 = Math.min(width, k.x + k.width);
      const y1 = Math.min(height, k.y + k.height);
      if (x1 - x0 > 0.01 && y1 - y0 > 0.01) {
        rects.push({ id: k.id, x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
      }
    }
    return rects;
  }, [room.keepouts, width, height]);

  const dimGap = 19 * inv;
  const tick = 4.5 * inv;
  const labelSize = 11.5 * inv;

  return (
    <>
      <defs>
        <RugPatternDefs project={project} materials={materials} prefix={prefix} />
        <EmptySlotPattern id={emptyId} />
        <pattern
          id={keepoutId}
          width="4.2"
          height="4.2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-45)"
        >
          <rect width="4.2" height="4.2" fill="rgba(239,235,225,0.92)" />
          <rect width="1.15" height="4.2" fill="rgba(112,116,104,0.2)" />
        </pattern>
        <clipPath id={`${prefix}-room-clip`}>
          <rect x="0" y="0" width={width} height={height} />
        </clipPath>
      </defs>

      {/* A physical, soft offset shadow without expensive SVG filters. */}
      <rect x={2.2} y={3.2} width={width} height={height} rx={1.1} fill="rgba(21,36,31,0.12)" />
      <rect x={0.8} y={1.25} width={width} height={height} rx={0.8} fill="rgba(21,36,31,0.1)" />
      <rect x={0} y={0} width={width} height={height} fill="#D6D4CC" />

      <g clipPath={`url(#${prefix}-room-clip)`}>
        <RugPiecePaths
          pieces={design.pieces}
          room={room}
          prefix={prefix}
          includeEmpty
          emptyPatternId={emptyId}
        />
      </g>

      {clippedKeepouts.map((rect) => (
        <g key={rect.id}>
          <rect
            x={rect.x}
            y={rect.y}
            width={rect.width}
            height={rect.height}
            fill={`url(#${keepoutId})`}
            stroke="#7E8377"
            strokeWidth={1}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          {rect.width * scale > 54 && rect.height * scale > 24 ? (
            <text
              x={rect.x + rect.width / 2}
              y={rect.y + rect.height / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={10.5 * inv}
              fontWeight={650}
              fill="#59625A"
              stroke="rgba(245,242,233,0.88)"
              strokeWidth={3.2 * inv}
              paintOrder="stroke"
              pointerEvents="none"
            >
              禁铺区
            </text>
          ) : null}
        </g>
      ))}

      {showGrid ? (
        <g
          stroke="#1B4037"
          strokeOpacity={0.34}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        >
          {gridLines.vx.map((x) => (
            <line key={`v${x}`} x1={x} y1={0} x2={x} y2={height} vectorEffect="non-scaling-stroke" />
          ))}
          {gridLines.hy.map((y) => (
            <line key={`h${y}`} x1={0} y1={y} x2={width} y2={y} vectorEffect="non-scaling-stroke" />
          ))}
          {cutOutlines && <path d={cutOutlines} fill="none" vectorEffect="non-scaling-stroke" />}
        </g>
      ) : null}

      {allSelected && (
        <g pointerEvents="none" fill="none">
          <rect width={width} height={height} stroke="#17231F" strokeOpacity={0.55}
            strokeWidth={5.5} vectorEffect="non-scaling-stroke" />
          <rect width={width} height={height} stroke="#F5B63F" strokeDasharray="8 4"
            strokeWidth={3} vectorEffect="non-scaling-stroke" />
        </g>
      )}

      {selectedPiece ? (
        <g pointerEvents="none">
          <path
            d={shapeToSvgPath(pieceShapeInRoom(selectedPiece, room), 4)}
            fill="none"
            stroke="#17231F"
            strokeOpacity={0.55}
            strokeWidth={5.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={shapeToSvgPath(pieceShapeInRoom(selectedPiece, room), 4)}
            fill="none"
            stroke="#F5B63F"
            strokeWidth={3}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ) : null}

      {showDims ? (
        <g pointerEvents="none" stroke="#516158" fill="#516158" fontFamily="Manrope, sans-serif">
          {/* top: room width */}
          <line
            x1={0}
            y1={-dimGap}
            x2={width}
            y2={-dimGap}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <line x1={0} y1={-dimGap - tick} x2={0} y2={-dimGap + tick} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={width} y1={-dimGap - tick} x2={width} y2={-dimGap + tick} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={0} y1={-dimGap} x2={0} y2={0} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={width} y1={-dimGap} x2={width} y2={0} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <text
            x={width / 2}
            y={-dimGap - 6 * inv}
            textAnchor="middle"
            fontSize={labelSize}
            fontWeight={650}
            letterSpacing="0.02em"
            stroke={SURFACE_BG}
            strokeWidth={3.5 * inv}
            paintOrder="stroke"
          >
            {formatNumber(width, 1)} cm
          </text>
          {/* left: room height */}
          <line
            x1={-dimGap}
            y1={0}
            x2={-dimGap}
            y2={height}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <line x1={-dimGap - tick} y1={0} x2={-dimGap + tick} y2={0} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={-dimGap - tick} y1={height} x2={-dimGap + tick} y2={height} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={-dimGap} y1={0} x2={0} y2={0} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={-dimGap} y1={height} x2={0} y2={height} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <text
            x={-dimGap - 6 * inv}
            y={height / 2}
            textAnchor="middle"
            fontSize={labelSize}
            fontWeight={650}
            transform={`rotate(-90 ${-dimGap - 6 * inv} ${height / 2})`}
            stroke={SURFACE_BG}
            strokeWidth={3.5 * inv}
            paintOrder="stroke"
          >
            {formatNumber(height, 1)} cm
          </text>
        </g>
      ) : null}
    </>
  );
});

/**
 * 2D editor surface. Touch policy:
 *  • one finger = active tool (brush/eraser can drag),
 *  • two fingers = always pan + pinch zoom, and any in-progress stroke is rolled back,
 *  • after a pinch, no pointer can draw again until every finger has lifted.
 */
export function CanvasStage({
  project,
  design,
  editor,
  tool,
  activeMaterial,
  selectedPiece,
  allSelected,
  onSelect,
  onPickMaterial,
  onToolChange,
  showGrid,
  showDims,
  isDesktopLayout,
}: CanvasStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<ViewState>({ scale: 1, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  const fitScaleRef = useRef(1);
  const [interaction, setInteraction] = useState<'panning' | 'pinching' | null>(null);
  const toast = useToast();
  const rawId = useId();
  const prefix = useMemo(() => `cv${sanitizeDomId(rawId)}`, [rawId]);

  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<GestureState>({
    mode: 'none',
    pointerId: null,
    start: { x: 0, y: 0 },
    startView: view,
    strokeActive: false,
    lastTargetId: null,
    pinch: null,
    blockedUntilClear: false,
  });

  const applyView = useCallback((next: ViewState) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (cw < 20 || ch < 20) return;
    const isCompact = cw < 640;
    const side = isCompact ? 30 : 58;
    // Reserve room for the floating controls plus the dimension annotation above the room.
    // Touch layouts also have the floating view switch above the tool strip.
    const top = isDesktopLayout ? 92 : 136;
    const bottom = isCompact ? 34 : 42;
    const availW = Math.max(60, cw - side * 2);
    const availH = Math.max(60, ch - top - bottom);
    const { widthCm, heightCm } = project.room;
    const rawScale = Math.min(availW / widthCm, availH / heightCm);
    const scale = Math.max(0.08, rawScale * 0.955);
    fitScaleRef.current = scale;
    applyView({
      scale,
      tx: side + (availW - widthCm * scale) / 2,
      ty: top + (availH - heightCm * scale) / 2,
    });
  }, [applyView, project.room.widthCm, project.room.heightCm, isDesktopLayout]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (!box) return;
      setSize({ width: Math.round(box.width), height: Math.round(box.height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fit on first layout, and again whenever room bounds or grid module changes.
  useEffect(() => {
    if (size.width < 20 || size.height < 20) return;
    fitView();
  }, [size.width, size.height, project.room.widthCm, project.room.heightCm, project.room.tileSizeCm, fitView]);

  const minScale = () => Math.max(0.04, fitScaleRef.current * 0.3);
  const maxScale = () => Math.max(24, fitScaleRef.current * 18);

  const zoomAt = useCallback(
    (anchor: Point, factor: number) => {
      const current = viewRef.current;
      const nextScale = Math.min(maxScale(), Math.max(minScale(), current.scale * factor));
      const worldX = (anchor.x - current.tx) / current.scale;
      const worldY = (anchor.y - current.ty) / current.scale;
      applyView({
        scale: nextScale,
        tx: anchor.x - worldX * nextScale,
        ty: anchor.y - worldY * nextScale,
      });
    },
    [applyView],
  );

  const zoomByButton = (factor: number) => {
    zoomAt({ x: size.width / 2, y: size.height / 2 }, factor);
  };

  // Native wheel listener so preventDefault works in every browser (and ctrl+wheel trackpad pinch).
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const delta = event.deltaMode === 1 ? event.deltaY * 18 : event.deltaY;
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.008 : 0.0016));
      zoomAt({ x: event.clientX - rect.left, y: event.clientY - rect.top }, factor);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const localPoint = (clientX: number, clientY: number): Point => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  };

  const roomPointToLocal = (p: Point): Point => ({
    x: (p.x - viewRef.current.tx) / viewRef.current.scale,
    y: (p.y - viewRef.current.ty) / viewRef.current.scale,
  });

  const targetAtLocal = (p: Point): DesignPiece | null => {
    const roomPoint = roomPointToLocal(p);
    return findTargetAtRoomPoint(design, project.room, roomPoint.x, roomPoint.y);
  };

  const viewForPinch = (start: PinchState, p1: Point, p2: Point): ViewState => {
    const distance = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const nextScale = Math.min(maxScale(), Math.max(minScale(), start.view.scale * (distance / Math.max(1, start.distance))));
    const worldX = (start.mid.x - start.view.tx) / start.view.scale;
    const worldY = (start.mid.y - start.view.ty) / start.view.scale;
    return {
      scale: nextScale,
      tx: mid.x - worldX * nextScale,
      ty: mid.y - worldY * nextScale,
    };
  };

  const startPinch = () => {
    const pts = [...pointersRef.current.values()];
    if (pts.length < 2) return;
    const g = gestureRef.current;
    g.mode = 'pinch';
    g.pointerId = null;
    g.strokeActive = false;
    g.lastTargetId = null;
    g.pinch = {
      distance: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
      mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
      view: { ...viewRef.current },
    };
    setInteraction('pinching');
  };

  const finishGesture = () => {
    const g = gestureRef.current;
    if (g.mode === 'draw' && g.strokeActive) {
      editor.endStroke();
    } else if (g.mode === 'draw' && !g.strokeActive) {
      // Nothing changed; endStroke is a no-op when no snapshot was opened.
      editor.endStroke();
    }
    g.mode = 'none';
    g.pointerId = null;
    g.strokeActive = false;
    g.lastTargetId = null;
    g.pinch = null;
    setInteraction(null);
  };

  const paintTarget = (target: DesignPiece, material: MaterialSpec | null) => {
    editor.previewStroke((p) => paintPiece(p, target, material));
  };

  const actOnTarget = (target: DesignPiece | null, at: Point): void => {
    const g = gestureRef.current;
    g.lastTargetId = target?.id ?? null;
    if (tool === 'pan') {
      g.mode = 'pan';
      g.pointerId = g.pointerId ?? null;
      g.start = at;
      g.startView = { ...viewRef.current };
      setInteraction('panning');
      return;
    }
    if (!target) {
      onSelect(null);
      g.mode = 'acted';
      return;
    }
    onSelect(target.id);
    if (tool === 'select') {
      g.mode = 'acted';
      return;
    }
    if (tool === 'brush' || tool === 'eraser') {
      editor.beginStroke();
      g.mode = 'draw';
      g.strokeActive = true;
      paintTarget(target, tool === 'eraser' ? null : activeMaterial);
      return;
    }
    g.mode = 'acted';
    if (tool === 'eyedropper') {
      if (target.material) {
        const picked = normalizeMaterial(target.material);
        onPickMaterial(picked);
        onToolChange('brush');
        toast.notify(`已取色：${materialLabel(project, picked)}`, 'success');
      } else {
        toast.notify('该区域没有材质。', 'info');
      }
      return;
    }
    if (tool === 'fill') {
      const result = contiguousFillEdits(design, target, activeMaterial);
      if (result.edits.length === 0) return;
      const changed = editor.update((p) => applyRegionEdits(p, result.edits));
      if (changed) toast.notify(`已填充 ${result.cells} 个相连格。`, 'success');
      return;
    }
    if (tool === 'replace') {
      if (!target.material) {
        toast.notify('该区域没有材质。', 'info');
        return;
      }
      const edits = replaceAllEdits(design, target.material, activeMaterial);
      if (edits.length === 0) {
        toast.notify('该区域已是当前材质。', 'info');
        return;
      }
      const changed = editor.update((p) => applyRegionEdits(p, edits));
      if (changed) toast.notify(`已全局替换 ${edits.length} 个区域。`, 'success');
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const el = event.currentTarget;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // pointer capture is a progressive enhancement
    }
    const p = localPoint(event.clientX, event.clientY);
    pointersRef.current.set(event.pointerId, p);
    const g = gestureRef.current;

    if (pointersRef.current.size === 1) {
      if (g.blockedUntilClear) return;
      const target = targetAtLocal(p);
      g.pointerId = event.pointerId;
      g.pinch = null;
      actOnTarget(target, p);
      return;
    }

    if (pointersRef.current.size === 2) {
      // The second finger always converts the gesture to pan/zoom. A brush mark
      // made by the first finger is rolled back to the stroke snapshot.
      if (g.mode === 'draw' && g.strokeActive) {
        editor.cancelStroke();
      }
      startPinch();
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    const p = localPoint(event.clientX, event.clientY);
    pointersRef.current.set(event.pointerId, p);
    const g = gestureRef.current;

    if (g.mode === 'pinch') {
      const pts = [...pointersRef.current.values()];
      if (pts.length >= 2 && g.pinch) {
        applyView(viewForPinch(g.pinch, pts[0], pts[1]));
      }
      return;
    }
    if (event.pointerId !== g.pointerId) return;
    if (g.mode === 'pan') {
      applyView({
        ...g.startView,
        tx: g.startView.tx + (p.x - g.start.x),
        ty: g.startView.ty + (p.y - g.start.y),
      });
      return;
    }
    if (g.mode === 'draw') {
      const target = targetAtLocal(p);
      const targetId = target?.id ?? null;
      if (targetId === g.lastTargetId) return;
      g.lastTargetId = targetId;
      if (!target) return;
      if (!g.strokeActive) {
        editor.beginStroke();
        g.strokeActive = true;
      }
      paintTarget(target, tool === 'eraser' ? null : activeMaterial);
    }
  };

  const onPointerUpOrCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    const g = gestureRef.current;
    const wasPinch = g.mode === 'pinch';
    pointersRef.current.delete(event.pointerId);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }

    if (wasPinch) {
      if (pointersRef.current.size >= 2) {
        startPinch();
      } else {
        g.mode = 'none';
        g.pinch = null;
        g.blockedUntilClear = true;
        setInteraction(null);
      }
    } else if (g.mode === 'draw' || g.mode === 'pan' || g.mode === 'acted') {
      finishGesture();
    }

    if (pointersRef.current.size === 0) {
      g.blockedUntilClear = false;
      if (g.mode === 'pinch' || g.mode === 'draw' || g.mode === 'pan' || g.mode === 'acted') {
        finishGesture();
        g.mode = 'none';
      }
      setInteraction(null);
    }
  };

  const cursorClass =
    interaction === 'panning'
      ? 'is-panning'
      : interaction === 'pinching'
        ? 'is-pinching'
        : tool === 'pan'
          ? 'is-pan'
          : tool === 'select'
            ? 'is-select'
          : tool === 'eyedropper'
            ? 'is-picker'
            : 'is-draw';

  return (
    <div className={`canvas-stage ${isDesktopLayout ? 'canvas-stage--desktop' : 'canvas-stage--mobile'}`} ref={containerRef}>
      <div
        ref={surfaceRef}
        className={`canvas-stage__surface ${cursorClass}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUpOrCancel}
        onPointerCancel={onPointerUpOrCancel}
        onLostPointerCapture={(event) => {
          // A lost capture (incoming call, browser gesture, window blur) must not leave
          // a stroke dangling or a button stuck down.
          if (pointersRef.current.has(event.pointerId)) {
            onPointerUpOrCancel(event);
          }
        }}
        onContextMenu={(event) => event.preventDefault()}
        role="application"
        aria-label="2D 拼花画布：单指绘制，双指缩放和平移，桌面端滚轮缩放。"
      >
        {size.width > 0 && size.height > 0 ? (
          <svg
            className="canvas-svg"
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            aria-hidden="true"
            focusable="false"
          >
            <rect width={size.width} height={size.height} fill={SURFACE_BG} />
            <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
              <ArtworkLayer
                project={project}
                design={design}
                prefix={prefix}
                selectedPiece={selectedPiece}
                allSelected={allSelected}
                showGrid={showGrid}
                showDims={showDims}
                scale={view.scale}
              />
            </g>
          </svg>
        ) : null}
      </div>

      <CanvasToolbar tool={tool} onChange={onToolChange} />

      <div className="canvas-zoom" role="group" aria-label="画布缩放">
        <button type="button" className="canvas-zoom__button" onClick={() => zoomByButton(1.22)} aria-label="放大画布">
          <Plus size={18} />
        </button>
        <button type="button" className="canvas-zoom__button" onClick={() => zoomByButton(1 / 1.22)} aria-label="缩小画布">
          <Minus size={18} />
        </button>
        <span className="canvas-zoom__divider" />
        <button type="button" className="canvas-zoom__button canvas-zoom__fit" onClick={fitView} aria-label="重置视图，适应房间">
          <Maximize2 size={16} />
          <span>适应</span>
        </button>
      </div>
    </div>
  );
}
