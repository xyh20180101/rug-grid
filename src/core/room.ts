import type { GridBounds, Keepout, Room } from './types';

const EPS = 1e-8;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function roundTo(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function normalizeRoom(room: Room): Room {
  const widthCm = clamp(roundTo(Number.isFinite(room.widthCm) ? room.widthCm : 300, 1), 40, 3000);
  const heightCm = clamp(roundTo(Number.isFinite(room.heightCm) ? room.heightCm : 240, 1), 40, 3000);
  const tileSizeCm = clamp(roundTo(Number.isFinite(room.tileSizeCm) ? room.tileSizeCm : 40, 1), 10, 120);
  const offsetX = clamp(roundTo(Number.isFinite(room.offsetX) ? room.offsetX : 0, 1), 0, tileSizeCm - 0.1);
  const offsetY = clamp(roundTo(Number.isFinite(room.offsetY) ? room.offsetY : 0, 1), 0, tileSizeCm - 0.1);
  const keepouts = (room.keepouts ?? []).slice(0, 12).map((k, i) => ({
    id: k.id || `keepout-${i}-${Date.now()}`,
    x: roundTo(clamp(Number.isFinite(k.x) ? k.x : 0, 0, widthCm), 1),
    y: roundTo(clamp(Number.isFinite(k.y) ? k.y : 0, 0, heightCm), 1),
    width: roundTo(clamp(Number.isFinite(k.width) ? k.width : 20, 1, widthCm), 1),
    height: roundTo(clamp(Number.isFinite(k.height) ? k.height : 20, 1, heightCm), 1),
  }));
  return { widthCm, heightCm, tileSizeCm, offsetX, offsetY, keepouts };
}

export function centeredOffset(roomSize: number, tileSize: number): number {
  const remainder = ((roomSize % tileSize) + tileSize) % tileSize;
  if (Math.abs(remainder) < 1e-7 || Math.abs(remainder - tileSize) < 1e-7) return 0;
  return roundTo(remainder / 2, 1);
}

export function centerRoomGrid(room: Room): Room {
  return {
    ...room,
    offsetX: centeredOffset(room.widthCm, room.tileSizeCm),
    offsetY: centeredOffset(room.heightCm, room.tileSizeCm),
  };
}

export function gridBounds(room: Pick<Room, 'widthCm' | 'heightCm' | 'tileSizeCm' | 'offsetX' | 'offsetY'>): GridBounds {
  const tile = room.tileSizeCm;
  const minCol = Math.floor((0 - room.offsetX) / tile + 1e-9);
  const maxCol = Math.ceil((room.widthCm - room.offsetX) / tile - 1e-9) - 1;
  const minRow = Math.floor((0 - room.offsetY) / tile + 1e-9);
  const maxRow = Math.ceil((room.heightCm - room.offsetY) / tile - 1e-9) - 1;
  return {
    minCol,
    maxCol,
    minRow,
    maxRow,
    cols: Math.max(0, maxCol - minCol + 1),
    rows: Math.max(0, maxRow - minRow + 1),
  };
}

export function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function parseCellKey(key: string): { col: number; row: number } | null {
  const match = /^(-?\d+),(-?\d+)$/.exec(key);
  if (!match) return null;
  return { col: Number(match[1]), row: Number(match[2]) };
}

export function cellOrigin(room: Pick<Room, 'tileSizeCm' | 'offsetX' | 'offsetY'>, col: number, row: number): { x: number; y: number } {
  return {
    x: room.offsetX + col * room.tileSizeCm,
    y: room.offsetY + row * room.tileSizeCm,
  };
}

export function pointInKeepout(room: Room, x: number, y: number): boolean {
  return room.keepouts.some(
    (k) => x >= k.x - EPS && x <= k.x + k.width + EPS && y >= k.y - EPS && y <= k.y + k.height + EPS,
  );
}

export interface CellFreeSpace {
  /** Cell rectangle relative to the room, before clipping. */
  cell: Rect;
  /** Bounding rectangle left after room clipping. */
  clip: Rect;
  /** Exact union of the cell minus keep-outs and outside-room area. */
  free: Rect[];
  /** True when the whole 1×1 tile belongs to the room and no keep-out enters it. */
  standard: boolean;
}

interface LocalRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const localEps = 1e-6;

function uniqueSorted(values: number[]): number[] {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted.filter((v, i) => i === 0 || Math.abs(v - sorted[i - 1]) > localEps);
}

function mergeFreeRects(rects: LocalRect[]): LocalRect[] {
  let current = rects.slice();
  // Merge horizontally within identical y-bands.
  for (let pass = 0; pass < 2; pass += 1) {
    current.sort((a, b) => a.y0 - b.y0 || a.y1 - b.y1 || a.x0 - b.x0);
    const merged: LocalRect[] = [];
    for (const rect of current) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        Math.abs(prev.y0 - rect.y0) < localEps &&
        Math.abs(prev.y1 - rect.y1) < localEps &&
        Math.abs(prev.x1 - rect.x0) < localEps
      ) {
        prev.x1 = rect.x1;
      } else {
        merged.push({ ...rect });
      }
    }
    current = merged;
    // Merge vertically within identical x-bands.
    current.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1 || a.y0 - b.y0);
    const mergedV: LocalRect[] = [];
    for (const rect of current) {
      const prev = mergedV[mergedV.length - 1];
      if (
        prev &&
        Math.abs(prev.x0 - rect.x0) < localEps &&
        Math.abs(prev.x1 - rect.x1) < localEps &&
        Math.abs(prev.y1 - rect.y0) < localEps
      ) {
        prev.y1 = rect.y1;
      } else {
        mergedV.push({ ...rect });
      }
    }
    current = mergedV;
  }
  return current;
}

/**
 * Clips one tile cell to the room and subtracts all rectangular keep-outs exactly.
 * Only rectangle boundaries are introduced, so no curved cut is approximated here.
 */
export function cellFreeSpace(room: Room, col: number, row: number): CellFreeSpace | null {
  const tile = room.tileSizeCm;
  const x = room.offsetX + col * tile;
  const y = room.offsetY + row * tile;
  const cell: Rect = { x, y, width: tile, height: tile };
  const cx0 = Math.max(0, x);
  const cy0 = Math.max(0, y);
  const cx1 = Math.min(room.widthCm, x + tile);
  const cy1 = Math.min(room.heightCm, y + tile);
  if (cx1 - cx0 < 1e-7 || cy1 - cy0 < 1e-7) return null;
  const clip: Rect = { x: cx0, y: cy0, width: cx1 - cx0, height: cy1 - cy0 };

  const hits = room.keepouts.filter(
    (k) => k.x < cx1 - localEps && k.x + k.width > cx0 + localEps && k.y < cy1 - localEps && k.y + k.height > cy0 + localEps,
  );
  const standard =
    Math.abs(cx0 - x) < localEps &&
    Math.abs(cy0 - y) < localEps &&
    Math.abs(cx1 - (x + tile)) < localEps &&
    Math.abs(cy1 - (y + tile)) < localEps &&
    hits.length === 0;

  if (hits.length === 0) {
    return {
      cell,
      clip,
      free: [clip],
      standard,
    };
  }

  const xs: number[] = [cx0, cx1];
  const ys: number[] = [cy0, cy1];
  for (const k of hits) {
    const kx0 = Math.max(cx0, k.x);
    const kx1 = Math.min(cx1, k.x + k.width);
    const ky0 = Math.max(cy0, k.y);
    const ky1 = Math.min(cy1, k.y + k.height);
    if (kx1 - kx0 > localEps) xs.push(kx0, kx1);
    if (ky1 - ky0 > localEps) ys.push(ky0, ky1);
  }
  const ux = uniqueSorted(xs);
  const uy = uniqueSorted(ys);
  const freeLocal: LocalRect[] = [];
  for (let i = 0; i < ux.length - 1; i += 1) {
    for (let j = 0; j < uy.length - 1; j += 1) {
      const mx = (ux[i] + ux[i + 1]) / 2;
      const my = (uy[j] + uy[j + 1]) / 2;
      const blocked = hits.some(
        (k) => mx >= k.x - localEps && mx <= k.x + k.width + localEps && my >= k.y - localEps && my <= k.y + k.height + localEps,
      );
      if (!blocked) freeLocal.push({ x0: ux[i], y0: uy[j], x1: ux[i + 1], y1: uy[j + 1] });
    }
  }
  const merged = mergeFreeRects(freeLocal);
  const free = merged.map((r) => ({ x: r.x0, y: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0 }));
  return { cell, clip, free, standard };
}

export function keepoutRect(room: Room, keepout: Keepout): Rect | null {
  const x0 = clamp(keepout.x, 0, room.widthCm);
  const y0 = clamp(keepout.y, 0, room.heightCm);
  const x1 = clamp(keepout.x + keepout.width, 0, room.widthCm);
  const y1 = clamp(keepout.y + keepout.height, 0, room.heightCm);
  if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
