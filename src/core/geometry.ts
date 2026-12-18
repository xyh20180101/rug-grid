import type { CutPatternId, QuarterTurn, SourcePattern } from './types';

export type Pt = [number, number];

export interface LineSegment {
  type: 'L';
  to: Pt;
}

export interface ArcSegment {
  type: 'A';
  r: number;
  largeArc: 0 | 1;
  sweep: 0 | 1;
  to: Pt;
  /** Kept explicitly so 2D SVG, Three.js and analysis share one true curve. */
  center: Pt;
}

export type PathSegment = LineSegment | ArcSegment;

export interface GeoShape {
  start: Pt;
  segments: PathSegment[];
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface PatternDef {
  id: CutPatternId;
  label: string;
  description: string;
  regions: GeoShape[];
  regionAreas: number[];
  regionLabels: string[];
}

const TAU = Math.PI * 2;
const EPS = 1e-9;

const clean = (n: number): number => (Math.abs(n) < 1e-10 ? 0 : Math.round(n * 1e10) / 1e10);
const cleanPt = (p: Pt): Pt => [clean(p[0]), clean(p[1])];

export function polygonShape(points: Pt[]): GeoShape {
  const [first, ...rest] = points;
  return {
    start: [...first] as Pt,
    segments: rest.map((to) => ({ type: 'L' as const, to: [...to] as Pt })),
  };
}

export function rectangleShape(x: number, y: number, width: number, height: number): GeoShape {
  return polygonShape([
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ]);
}

/** Rotate 90° clockwise in the top-down coordinate system (x right, y down). */
export function rotatePoint(p: Pt, turns: QuarterTurn): Pt {
  let [x, y] = p;
  for (let i = 0; i < turns; i += 1) {
    [x, y] = [1 - y, x];
  }
  return cleanPt([x, y]);
}

export function rotateShape(shape: GeoShape, turns: QuarterTurn): GeoShape {
  const k = (((turns % 4) + 4) % 4) as QuarterTurn;
  if (k === 0) return shape;
  return {
    start: rotatePoint(shape.start, k),
    segments: shape.segments.map((seg) => {
      if (seg.type === 'L') return { type: 'L', to: rotatePoint(seg.to, k) };
      return { ...seg, to: rotatePoint(seg.to, k), center: rotatePoint(seg.center, k) };
    }),
  };
}

function arcSweepAngles(center: Pt, start: Pt, end: Pt, sweep: 0 | 1, largeArc: 0 | 1): [number, number] {
  const a0 = Math.atan2(start[1] - center[1], start[0] - center[0]);
  const a1 = Math.atan2(end[1] - center[1], end[0] - center[0]);
  let delta = sweep === 1 ? mod(a1 - a0, TAU) : -mod(a0 - a1, TAU);
  if (Math.abs(delta) < EPS) delta = sweep === 1 ? TAU : -TAU;
  if (largeArc === 1) {
    if (Math.abs(delta) < Math.PI) delta += delta > 0 ? TAU : -TAU;
  } else if (Math.abs(delta) > Math.PI + 0.02) {
    delta += delta > 0 ? -TAU : TAU;
  }
  return [a0, delta];
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function shapeBounds(shape: GeoShape): Bounds {
  let minX = shape.start[0];
  let minY = shape.start[1];
  let maxX = shape.start[0];
  let maxY = shape.start[1];
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  let current: Pt = shape.start;
  for (const seg of shape.segments) {
    if (seg.type === 'L') {
      add(seg.to[0], seg.to[1]);
    } else {
      const [a0, delta] = arcSweepAngles(seg.center, current, seg.to, seg.sweep, seg.largeArc);
      for (let q = 0; q < 4; q += 1) {
        const angle = q * (Math.PI / 2);
        const step = delta >= 0 ? mod(angle - a0, TAU) : mod(a0 - angle, TAU);
        if (step <= Math.abs(delta) + 1e-8) {
          add(seg.center[0] + Math.cos(angle) * seg.r, seg.center[1] + Math.sin(angle) * seg.r);
        }
      }
      add(seg.to[0], seg.to[1]);
    }
    current = seg.to;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function transformShape(shape: GeoShape, fn: (p: Pt) => Pt, radiusScale = 1): GeoShape {
  return {
    start: fn(shape.start),
    segments: shape.segments.map((seg) => {
      if (seg.type === 'L') return { type: 'L', to: fn(seg.to) };
      return { ...seg, r: clean(seg.r * radiusScale), to: fn(seg.to), center: fn(seg.center) };
    }),
  };
}

export function translateShape(shape: GeoShape, dx: number, dy: number): GeoShape {
  return transformShape(shape, ([x, y]) => [clean(x + dx), clean(y + dy)]);
}

export function scaleShape(shape: GeoShape, sx: number, sy: number): GeoShape {
  // A non-uniform scale would require elliptical arcs, which GeoShape cannot represent.
  if (sx !== sy && shape.segments.some((segment) => segment.type === 'A')) {
    throw new RangeError('圆弧需要等比缩放');
  }
  return transformShape(shape, ([x, y]) => [clean(x * sx), clean(y * sy)], Math.abs(sx));
}

export function normalizeShape(shape: GeoShape): GeoShape {
  const b = shapeBounds(shape);
  if (Math.abs(b.minX) < EPS && Math.abs(b.minY) < EPS) return shape;
  return translateShape(shape, -b.minX, -b.minY);
}

export function rotateAndNormalizeShape(shape: GeoShape, turns: QuarterTurn): GeoShape {
  return normalizeShape(rotateShape(shape, turns));
}

/** Flattened copy used only for point hit tests and sampling, never for drawing. */
export function flattenShape(shape: GeoShape, arcSegments = 20): Pt[] {
  const points: Pt[] = [[...shape.start] as Pt];
  let current = shape.start;
  for (const seg of shape.segments) {
    if (seg.type === 'L') {
      points.push([...seg.to] as Pt);
    } else {
      const [a0, delta] = arcSweepAngles(seg.center, current, seg.to, seg.sweep, seg.largeArc);
      const n = Math.max(3, Math.ceil((Math.abs(delta) / (Math.PI / 2)) * arcSegments));
      for (let i = 1; i <= n; i += 1) {
        const a = a0 + (delta * i) / n;
        points.push([seg.center[0] + Math.cos(a) * seg.r, seg.center[1] + Math.sin(a) * seg.r]);
      }
    }
    current = seg.to;
  }
  return points;
}

/** Winding-number independent even-odd hit test (our outlines are simple, closed shapes). */
export function isPointInShape(shape: GeoShape, x: number, y: number): boolean {
  const pts = flattenShape(shape, 28);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y) {
      const ix = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
      if (x < ix) inside = !inside;
    }
  }
  return inside;
}

export function shapeToSvgPath(shape: GeoShape, precision = 5): string {
  const num = (v: number) => {
    const s = v.toFixed(precision);
    return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  };
  let d = `M${num(shape.start[0])} ${num(shape.start[1])}`;
  for (const seg of shape.segments) {
    if (seg.type === 'L') {
      d += ` L${num(seg.to[0])} ${num(seg.to[1])}`;
    } else {
      d += ` A${num(seg.r)} ${num(seg.r)} 0 ${seg.largeArc} ${seg.sweep} ${num(seg.to[0])} ${num(seg.to[1])}`;
    }
  }
  return `${d} Z`;
}

/** Index of a [0,1] bbox corner: 0 TL, 1 TR, 2 BR, 3 BL. */
export function cornerIndexAt(x: number, y: number): number {
  const right = x > 0.5;
  const bottom = y > 0.5;
  if (!right && !bottom) return 0;
  if (right && !bottom) return 1;
  if (right && bottom) return 2;
  return 3;
}

export function patternRegionAtPoint(pattern: CutPatternId, turns: QuarterTurn, x: number, y: number): number {
  if (pattern === 'arc') {
    const [cx, cy] = rotatePoint([0, 0], turns);
    return (x - cx) ** 2 + (y - cy) ** 2 <= ARC_RADIUS_IN_TILES ** 2 ? 0 : 1;
  }
  const def = PATTERNS[pattern];
  for (let i = 0; i < def.regions.length; i += 1) {
    if (isPointInShape(rotateShape(def.regions[i], turns), x, y)) return i;
  }
  return 0;
}

const R = Math.PI / 4;
/**
 * Radius in tile units. One unit equals one tile side, so the radius is the side length,
 * never the diagonal (√2). With the centre on a corner, the arc joins the two adjacent
 * corners and leaves the opposite corner as the complement. A diagonal radius would
 * extend outside the unit square and is not a valid partition.
 */
const ARC_RADIUS_IN_TILES = 1;

const fullShape = polygonShape([
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]);

const sectorShape: GeoShape = {
  start: [0, 0],
  segments: [
    { type: 'L', to: [1, 0] },
    { type: 'A', r: ARC_RADIUS_IN_TILES, largeArc: 0, sweep: 1, to: [0, 1], center: [0, 0] },
  ],
};

const complementShape: GeoShape = {
  start: [0, 1],
  segments: [
    { type: 'A', r: ARC_RADIUS_IN_TILES, largeArc: 0, sweep: 0, to: [1, 0], center: [0, 0] },
    { type: 'L', to: [1, 1] },
    { type: 'L', to: [0, 1] },
  ],
};

export const PATTERNS: Record<CutPatternId, PatternDef> = {
  full: {
    id: 'full',
    label: '完整方块',
    description: '一整块地毯，不裁切',
    regions: [fullShape],
    regionAreas: [1],
    regionLabels: ['整块'],
  },
  diag: {
    id: 'diag',
    label: '对角三角',
    description: '分成两个全等直角三角形',
    regions: [
      polygonShape([
        [0, 0],
        [1, 0],
        [0, 1],
      ]),
      polygonShape([
        [1, 1],
        [1, 0],
        [0, 1],
      ]),
    ],
    regionAreas: [0.5, 0.5],
    regionLabels: ['左上三角', '右下三角'],
  },
  hsplit: {
    id: 'hsplit',
    label: '水平二等分',
    description: '上下两条等宽长条',
    regions: [
      polygonShape([
        [0, 0],
        [1, 0],
        [1, 0.5],
        [0, 0.5],
      ]),
      polygonShape([
        [0, 0.5],
        [1, 0.5],
        [1, 1],
        [0, 1],
      ]),
    ],
    regionAreas: [0.5, 0.5],
    regionLabels: ['上半条', '下半条'],
  },
  vsplit: {
    id: 'vsplit',
    label: '垂直二等分',
    description: '左右两条等宽长条',
    regions: [
      polygonShape([
        [0, 0],
        [0.5, 0],
        [0.5, 1],
        [0, 1],
      ]),
      polygonShape([
        [0.5, 0],
        [1, 0],
        [1, 1],
        [0.5, 1],
      ]),
    ],
    regionAreas: [0.5, 0.5],
    regionLabels: ['左半条', '右半条'],
  },
  quarters: {
    id: 'quarters',
    label: '四等分',
    description: '四个等大的小方块',
    regions: [
      rectangleShape(0, 0, 0.5, 0.5),
      rectangleShape(0.5, 0, 0.5, 0.5),
      rectangleShape(0.5, 0.5, 0.5, 0.5),
      rectangleShape(0, 0.5, 0.5, 0.5),
    ],
    regionAreas: [0.25, 0.25, 0.25, 0.25],
    regionLabels: ['左上四分之一', '右上四分之一', '右下四分之一', '左下四分之一'],
  },
  arc: {
    id: 'arc',
    label: '四分之一圆',
    description: '以格边长为半径，分成扇形与互补区',
    regions: [sectorShape, complementShape],
    regionAreas: [R, 1 - R],
    regionLabels: ['四分之一圆扇形', '圆弧互补区域'],
  },
};

export const PATTERN_LIST: PatternDef[] = Object.values(PATTERNS);

export const REGION_NAMES: Record<SourcePattern, string[]> = {
  ...(Object.fromEntries(PATTERN_LIST.map((p) => [p.id, p.regionLabels])) as Record<CutPatternId, string[]>),
  fragment: ['实际裁片'],
};

export function patternRegionArea(pattern: CutPatternId, region: number): number {
  return PATTERNS[pattern].regionAreas[region] ?? 1;
}

export function isSamePoint(a: Pt, b: Pt, tolerance = 1e-6): boolean {
  return Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance;
}

export function formatNumber(n: number, digits = 1): string {
  const rounded = Math.round(n * 10 ** digits) / 10 ** digits;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
}

export type { QuarterTurn };
