import {
  PATTERNS,
  cornerIndexAt,
  rotateAndNormalizeShape,
  shapeBounds,
} from './geometry';
import type { GeoShape } from './geometry';
import type {
  PackingBin,
  PackingShapeKind,
  Placement,
  QuarterTurn,
} from './types';

export type PackingItemKind = 'rect' | PackingShapeKind;

export interface PackingItem {
  id: string;
  label: string;
  kind: PackingItemKind;
  area: number;
  /** Installed geometry in tile-local coordinates. */
  shape: GeoShape;
  directional: boolean;
  /** Desired texture axis in quarter turns (only relevant when directional). */
  texQuarter: number;
}

interface PackOption {
  rotation: QuarterTurn;
  shape: GeoShape;
  width: number;
  height: number;
  variant: number;
}

interface FreeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WorkingBin {
  placements: Placement[];
  hasDirectional: boolean;
}

const EPS = 1e-7;
const SIZE = 1;

function mod4(n: number): QuarterTurn {
  return (((n % 4) + 4) % 4) as QuarterTurn;
}

/** Allowed rotations under one shared stock grain orientation G (in quarter turns). */
export function allowedRotationsForGrain(item: PackingItem, grain: QuarterTurn): QuarterTurn[] {
  if (!item.directional) return [0, 1, 2, 3];
  return [mod4(grain - item.texQuarter)];
}

function triangleVariant(shape: GeoShape): number {
  const vertices: Array<[number, number]> = [
    shape.start,
    ...shape.segments.map((s) => s.to),
  ];
  const corners: Array<[number, number]> = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  const missing = corners.findIndex(
    ([cx, cy]) => !vertices.some(([x, y]) => Math.abs(x - cx) < 1e-5 && Math.abs(y - cy) < 1e-5),
  );
  // A half-square triangle's right-angle corner is diagonally opposite its missing bbox corner.
  return ((Math.max(0, missing) + 2) % 4);
}

function arcCornerVariant(shape: GeoShape): number {
  const arc = shape.segments.find((s) => s.type === 'A');
  if (!arc || arc.type !== 'A') return 0;
  return cornerIndexAt(arc.center[0], arc.center[1]);
}

function variantOf(kind: PackingItemKind, shape: GeoShape): number {
  if (kind === 'triangle') return triangleVariant(shape);
  if (kind === 'sector' || kind === 'complement') return arcCornerVariant(shape);
  return 0;
}

function optionsFor(item: PackingItem, grain: QuarterTurn): PackOption[] {
  const rotations = allowedRotationsForGrain(item, grain);
  const out: PackOption[] = [];
  const seen = new Set<string>();
  for (const rotation of rotations) {
    const shape = rotateAndNormalizeShape(item.shape, rotation);
    const b = shapeBounds(shape);
    const width = Math.round(b.width * 1e8) / 1e8;
    const height = Math.round(b.height * 1e8) / 1e8;
    // Rectangles are axis aligned: 0° and 180° (and 90°/270°) are identical for packing.
    const dedupe = item.kind === 'rect' ? `${width.toFixed(5)}x${height.toFixed(5)}` : String(rotation);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({
      rotation,
      shape,
      width,
      height,
      variant: variantOf(item.kind, shape),
    });
  }
  return out;
}

function placementFrom(
  item: PackingItem,
  option: PackOption,
  x: number,
  y: number,
): Placement {
  return {
    itemId: item.id,
    label: item.label,
    rotation: option.rotation,
    shape: option.shape,
    x,
    y,
    width: option.width,
    height: option.height,
    area: item.area,
    shapeKind: item.kind,
  };
}

function singleBin(item: PackingItem, option: PackOption): WorkingBin {
  return {
    placements: [placementFrom(item, option, 0, 0)],
    hasDirectional: item.directional,
  };
}

/**
 * Deterministic MaxRects (Best Short Side Fit) for the axis-aligned pieces:
 * whole square blocks, half strips, quarters, and rectangular edge/keep-out offcuts.
 */
function packRectangles(
  items: PackingItem[],
  options: Map<string, PackOption[]>,
  _grain: QuarterTurn,
): WorkingBin[] {
  interface Bin {
    free: FreeRect[];
    bin: WorkingBin;
  }
  const sorted = items.slice().sort((a, b) => {
    const am = Math.max(...(options.get(a.id) ?? []).map((o) => Math.max(o.width, o.height)));
    const bm = Math.max(...(options.get(b.id) ?? []).map((o) => Math.max(o.width, o.height)));
    return b.area - a.area || bm - am || a.id.localeCompare(b.id);
  });
  const bins: Bin[] = [];

  for (const item of sorted) {
    const itemOptions = options.get(item.id) ?? [];
    let best: {
      binIndex: number;
      freeIndex: number;
      option: PackOption;
      score: [number, number, number, number];
      x: number;
      y: number;
    } | null = null;

    for (let b = 0; b < bins.length; b += 1) {
      const bin = bins[b];
      for (let f = 0; f < bin.free.length; f += 1) {
        const fr = bin.free[f];
        for (const option of itemOptions) {
          if (option.width > fr.width + EPS || option.height > fr.height + EPS) continue;
          const dw = fr.width - option.width;
          const dh = fr.height - option.height;
          const score: [number, number, number, number] = [
            Math.min(dw, dh),
            Math.max(dw, dh),
            b,
            f,
          ];
          if (!best || compareScore(score, best.score) < 0) {
            best = { binIndex: b, freeIndex: f, option, score, x: fr.x, y: fr.y };
          }
        }
      }
    }

    if (!best) {
      const option = itemOptions[0];
      if (!option) throw new Error(`No packing orientation available for ${item.id}`);
      const newBin: Bin = {
        free: [{ x: 0, y: 0, width: SIZE, height: SIZE }],
        bin: { placements: [], hasDirectional: false },
      };
      bins.push(newBin);
      best = {
        binIndex: bins.length - 1,
        freeIndex: 0,
        option,
        score: [0, 0, bins.length - 1, 0],
        x: 0,
        y: 0,
      };
    }

    const chosen = best;
    const bin = bins[chosen.binIndex];
    const used: FreeRect = {
      x: chosen.x,
      y: chosen.y,
      width: chosen.option.width,
      height: chosen.option.height,
    };
    bin.bin.placements.push(placementFrom(item, chosen.option, used.x, used.y));
    bin.bin.hasDirectional ||= item.directional;
    bin.free = splitFreeRects(bin.free, used);
  }

  return bins.map((b) => b.bin);
}

function compareScore(a: [number, number, number, number], b: [number, number, number, number]): number {
  for (let i = 0; i < a.length; i += 1) {
    if (Math.abs(a[i] - b[i]) > 1e-12) return a[i] - b[i];
  }
  return 0;
}

function sameRect(a: FreeRect, b: FreeRect): boolean {
  return (
    Math.abs(a.x - b.x) < EPS &&
    Math.abs(a.y - b.y) < EPS &&
    Math.abs(a.width - b.width) < EPS &&
    Math.abs(a.height - b.height) < EPS
  );
}

function containsRect(outer: FreeRect, inner: FreeRect): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.width <= outer.x + outer.width + EPS &&
    inner.y + inner.height <= outer.y + outer.height + EPS
  );
}

function splitFreeRects(free: FreeRect[], used: FreeRect): FreeRect[] {
  const raw: FreeRect[] = [];
  for (const fr of free) {
    const overlaps =
      used.x < fr.x + fr.width - EPS &&
      used.x + used.width > fr.x + EPS &&
      used.y < fr.y + fr.height - EPS &&
      used.y + used.height > fr.y + EPS;
    if (!overlaps) {
      raw.push(fr);
      continue;
    }
    if (used.x > fr.x + EPS) {
      raw.push({ x: fr.x, y: fr.y, width: used.x - fr.x, height: fr.height });
    }
    if (used.x + used.width < fr.x + fr.width - EPS) {
      raw.push({
        x: used.x + used.width,
        y: fr.y,
        width: fr.x + fr.width - (used.x + used.width),
        height: fr.height,
      });
    }
    if (used.y > fr.y + EPS) {
      raw.push({ x: fr.x, y: fr.y, width: fr.width, height: used.y - fr.y });
    }
    if (used.y + used.height < fr.y + fr.height - EPS) {
      raw.push({
        x: fr.x,
        y: used.y + used.height,
        width: fr.width,
        height: fr.y + fr.height - (used.y + used.height),
      });
    }
  }
  const unique: FreeRect[] = [];
  for (const r of raw) {
    if (r.width <= EPS || r.height <= EPS) continue;
    if (!unique.some((u) => sameRect(u, r))) unique.push(r);
  }
  return unique.filter((r, i) => {
    return !unique.some((o, j) => {
      if (i === j || !containsRect(o, r)) return false;
      // Remove duplicates/contained rectangles; keep the first when identical.
      return !containsRect(r, o) || j < i;
    });
  });
}

function directionalFirst(items: PackingItem[]): PackingItem[] {
  return items.slice().sort((a, b) => Number(b.directional) - Number(a.directional) || a.id.localeCompare(b.id));
}

/** Pair diagonal triangles into complete 1×1 blocks when their allowed variants complement. */
function pairTriangles(
  triangles: PackingItem[],
  options: Map<string, PackOption[]>,
): { pairs: WorkingBin[]; singles: WorkingBin[] } {
  const remaining = directionalFirst(triangles);
  const used = new Set<string>();
  const pairs: WorkingBin[] = [];

  for (let i = 0; i < remaining.length; i += 1) {
    const a = remaining[i];
    if (used.has(a.id)) continue;
    const aOpts = options.get(a.id) ?? [];
    let matched: { b: PackingItem; oa: PackOption; ob: PackOption } | null = null;
    for (let j = i + 1; j < remaining.length && !matched; j += 1) {
      const b = remaining[j];
      if (used.has(b.id)) continue;
      const bOpts = options.get(b.id) ?? [];
      for (const oa of aOpts) {
        const ob = bOpts.find((o) => ((oa.variant + 2) % 4) === o.variant);
        if (ob) {
          matched = { b, oa, ob };
          break;
        }
      }
    }
    if (matched) {
      used.add(a.id);
      used.add(matched.b.id);
      pairs.push({
        placements: [
          placementFrom(a, matched.oa, 0, 0),
          placementFrom(matched.b, matched.ob, 0, 0),
        ],
        hasDirectional: a.directional || matched.b.directional,
      });
    }
  }

  const singles: WorkingBin[] = [];
  for (const item of remaining) {
    if (used.has(item.id)) continue;
    const option = (options.get(item.id) ?? [])[0];
    if (option) singles.push(singleBin(item, option));
  }
  return { pairs, singles };
}

/**
 * Arc packing uses exact complementary identities, never a polygon approximation:
 * a quarter-circle sector and its complement share a bin only when both curves meet
 * on the same corner. Lone sectors or complements get their own bin; unlike square
 * quarters, four quarter-disks overlap near the centre and must never be grouped.
 */
function packArcPieces(
  sectors: PackingItem[],
  complements: PackingItem[],
  options: Map<string, PackOption[]>,
): WorkingBin[] {
  const bins: WorkingBin[] = [];
  const usedSector = new Set<string>();
  const usedComplement = new Set<string>();
  const secOrder = directionalFirst(sectors);
  const compOrder = directionalFirst(complements);

  for (const s of secOrder) {
    if (usedSector.has(s.id)) continue;
    const sOpts = options.get(s.id) ?? [];
    let matched: { c: PackingItem; os: PackOption; oc: PackOption } | null = null;
    for (const c of compOrder) {
      if (usedComplement.has(c.id)) continue;
      const cOpts = options.get(c.id) ?? [];
      for (const os of sOpts) {
        const oc = cOpts.find((o) => o.variant === os.variant);
        if (oc) {
          matched = { c, os, oc };
          break;
        }
      }
      if (matched) break;
    }
    if (matched) {
      usedSector.add(s.id);
      usedComplement.add(matched.c.id);
      bins.push({
        placements: [
          placementFrom(s, matched.os, 0, 0),
          placementFrom(matched.c, matched.oc, 0, 0),
        ],
        hasDirectional: s.directional || matched.c.directional,
      });
    }
  }

  for (const s of secOrder) {
    if (usedSector.has(s.id)) continue;
    const option = (options.get(s.id) ?? [])[0];
    if (option) bins.push(singleBin(s, option));
  }
  for (const c of compOrder) {
    if (usedComplement.has(c.id)) continue;
    const option = (options.get(c.id) ?? [])[0];
    if (option) bins.push(singleBin(c, option));
  }
  return bins;
}

function planForGrain(items: PackingItem[], grain: QuarterTurn): WorkingBin[] {
  const options = new Map<string, PackOption[]>();
  for (const item of items) options.set(item.id, optionsFor(item, grain));

  const rects = items.filter((i) => i.kind === 'rect');
  const triangles = items.filter((i) => i.kind === 'triangle');
  const sectors = items.filter((i) => i.kind === 'sector');
  const complements = items.filter((i) => i.kind === 'complement');

  const rectBins = packRectangles(rects, options, grain);
  const tri = pairTriangles(triangles, options);
  const arcBins = packArcPieces(sectors, complements, options);
  return [...rectBins, ...tri.pairs, ...tri.singles, ...arcBins];
}

/**
 * Optimises all cut pieces of ONE material group. Grain is chosen per stock tile so every
 * directional piece in that tile shares one physical texture axis. If no proven arrangement
 * fits, a piece receives its own bin: an unoptimised bin is conservative, never an undercount.
 */
export function packCutItems(items: PackingItem[]): PackingBin[] {
  if (items.length === 0) return [];
  const hasDirectional = items.some((i) => i.directional);
  const grains: QuarterTurn[] = hasDirectional ? [0, 1, 2, 3] : [0];
  let best: { grain: QuarterTurn; bins: WorkingBin[] } | null = null;
  for (const grain of grains) {
    const bins = planForGrain(items, grain);
    if (
      !best ||
      bins.length < best.bins.length ||
      (bins.length === best.bins.length &&
        bins.filter((b) => b.placements.length === 1 && b.placements[0].shapeKind !== 'rect').length <
          best.bins.filter((b) => b.placements.length === 1 && b.placements[0].shapeKind !== 'rect').length)
    ) {
      best = { grain, bins };
    }
  }
  const chosen = best!;
  return chosen.bins.map((working, i) => {
    const usedArea = Math.min(1, working.placements.reduce((sum, p) => sum + p.area, 0));
    const wasteArea = Math.max(0, 1 - usedArea);
    return {
      id: `bin-${i + 1}`,
      index: i + 1,
      kind: 'cut' as const,
      grainRotation: chosen.grain,
      hasDirectional: working.hasDirectional,
      placements: working.placements,
      usedArea,
      wasteArea,
    };
  });
}

/** Validate the common invariants of a finished bin plan. */
export function validatePackingInvariants(bins: PackingBin[], items: PackingItem[]): string[] {
  const errors: string[] = [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  for (const bin of bins) {
    let sum = 0;
    for (const p of bin.placements) {
      const item = byId.get(p.itemId);
      if (!item) {
        errors.push(`${bin.id}: unknown item ${p.itemId}`);
        continue;
      }
      if (seen.has(p.itemId)) errors.push(`${p.itemId}: placed more than once`);
      seen.add(p.itemId);
      sum += p.area;
      const allowed = allowedRotationsForGrain(item, bin.grainRotation);
      if (!allowed.includes(p.rotation)) {
        errors.push(`${p.itemId}: rotation ${p.rotation} violates grain ${bin.grainRotation}`);
      }
      if (p.x < -EPS || p.y < -EPS || p.x + p.width > 1 + EPS || p.y + p.height > 1 + EPS) {
        errors.push(`${p.itemId}: outside stock tile`);
      }
    }
    if (sum > 1 + 1e-6) errors.push(`${bin.id}: area sum ${sum} exceeds one tile`);
    if (Math.abs(sum - bin.usedArea) > 1e-6) errors.push(`${bin.id}: usedArea mismatch`);
  }
  for (const item of items) if (!seen.has(item.id)) errors.push(`${item.id}: not placed`);
  return errors;
}

export function packingKindForPiece(
  source: string,
  region: number,
): PackingItemKind {
  if (source === 'diag') return 'triangle';
  if (source === 'arc') return region === 0 ? 'sector' : 'complement';
  return 'rect';
}

export function patternPieceLabel(source: string, region: number): string {
  if (source === 'fragment') return '边缘或禁铺裁片';
  const def = PATTERNS[source as keyof typeof PATTERNS];
  return def?.regionLabels[region] ?? '裁片';
}
