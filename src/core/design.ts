import {
  PATTERNS,
  isPointInShape,
  normalizeShape,
  patternRegionAtPoint,
  rectangleShape,
  rotateShape,
  scaleShape,
  translateShape,
} from './geometry';
import type { GeoShape } from './geometry';
import {
  materialKey,
  normalizeMaterial,
  sameMaterial,
} from './materials';
import { cellFreeSpace, cellKey, gridBounds, pointInKeepout } from './room';
import type {
  CellLayout,
  CutPatternId,
  DesignPiece,
  EffectiveDesign,
  MaterialSpec,
  Project,
  RegionState,
  Room,
} from './types';

export function createCellLayout(
  pattern: CutPatternId,
  rotation: CellLayout['rotation'],
  fill: MaterialSpec | null,
): CellLayout {
  const def = PATTERNS[pattern];
  return {
    pattern,
    rotation,
    regions: def.regions.map(() => ({ material: fill ? normalizeMaterial(fill) : null })),
  };
}

export function defaultCell(material: MaterialSpec | null = null): CellLayout {
  return createCellLayout('full', 0, material);
}

function fallbackLayout(cell: CellLayout | undefined): CellLayout {
  return cell ?? { pattern: 'full', rotation: 0, regions: [{ material: null }] };
}

/**
 * The single source of truth for 2D drawing, 3D meshes and purchasing.
 * Edge / keep-out fragments are the exact rectangle(s) that remain from each tile.
 * Cells touching an edge or keep-out are deliberately handled as rectangle offcuts
 * rather than allowing arbitrary partly-outside curved cuts.
 */
export function effectiveDesign(project: Project): EffectiveDesign {
  const { room } = project;
  const grid = gridBounds(room);
  const pieces: DesignPiece[] = [];
  const byCell: Record<string, DesignPiece[]> = {};
  const tile = room.tileSizeCm;
  const tileAreaCm2 = tile * tile;
  let fullCells = 0;
  let fragmentPieces = 0;
  let cutCells = 0;
  let coveredAreaCm2 = 0;

  for (let row = grid.minRow; row <= grid.maxRow; row += 1) {
    for (let col = grid.minCol; col <= grid.maxCol; col += 1) {
      const space = cellFreeSpace(room, col, row);
      if (!space) continue;
      const key = cellKey(col, row);
      const layout = fallbackLayout(project.cells[key]);
      const cellPieces: DesignPiece[] = [];

      if (!space.standard) {
        space.free.forEach((rect, index) => {
          const localX = (rect.x - space.cell.x) / tile;
          const localY = (rect.y - space.cell.y) / tile;
          const w = rect.width / tile;
          const h = rect.height / tile;
          // A cell that still sits wholly inside the room (only cut by a keep-out)
          // can keep the material of the original cut region under each remaining
          // rectangle. Truly partial edge cells conservatively use their first region.
          const insideRoom =
            space.cell.x >= -1e-7 &&
            space.cell.y >= -1e-7 &&
            space.cell.x + tile <= room.widthCm + 1e-7 &&
            space.cell.y + tile <= room.heightCm + 1e-7;
          let regionIndex = 0;
          if (insideRoom) {
            // Use an area-weighted sample rather than a single centre point: narrow
            // strips beside a keep-out often cross a cut boundary along their centre.
            const votes = new Array(PATTERNS[layout.pattern].regions.length).fill(0) as number[];
            const samples = 3;
            for (let sy = 0; sy < samples; sy += 1) {
              for (let sx = 0; sx < samples; sx += 1) {
                const px = (rect.x + (rect.width * (sx + 0.5)) / samples - space.cell.x) / tile;
                const py = (rect.y + (rect.height * (sy + 0.5)) / samples - space.cell.y) / tile;
                votes[patternRegionAtPoint(layout.pattern, layout.rotation, px, py)] += 1;
              }
            }
            regionIndex = votes.indexOf(Math.max(...votes));
          }
          const material = layout.regions[regionIndex]?.material ?? null;
          const piece: DesignPiece = {
            id: `${key}:f${index}`,
            cellKey: key,
            col,
            row,
            stateRegion: regionIndex,
            source: 'fragment',
            patternRotation: 0,
            shape: rectangleShape(localX, localY, w, h),
            area: w * h,
            material,
            kind: 'fragment',
          };
          cellPieces.push(piece);
          fragmentPieces += 1;
        });
        if (!byCell[key]) byCell[key] = [];
        // Empty fragments have no room to keep a tile alive; skip them below.
      } else {
        const def = PATTERNS[layout.pattern];
        if (layout.pattern === 'full') fullCells += 1;
        else cutCells += 1;
        for (let region = 0; region < def.regions.length; region += 1) {
          const material = layout.regions[region]?.material ?? null;
          const piece: DesignPiece = {
            id: `${key}:r${region}`,
            cellKey: key,
            col,
            row,
            stateRegion: region,
            source: layout.pattern,
            patternRotation: layout.rotation,
            shape: rotateShape(def.regions[region], layout.rotation),
            area: def.regionAreas[region],
            material,
            kind: layout.pattern === 'full' ? 'full' : 'cut',
          };
          cellPieces.push(piece);
        }
      }

      if (cellPieces.length > 0) {
        byCell[key] = cellPieces;
        for (const piece of cellPieces) {
          pieces.push(piece);
          if (piece.material) coveredAreaCm2 += piece.area * tileAreaCm2;
        }
      }
    }
  }

  return {
    pieces,
    byCell,
    grid,
    fullCells,
    fragmentPieces,
    cutCells,
    coveredAreaCm2,
    tileAreaCm2,
  };
}

export interface RegionEdit {
  cellKey: string;
  region: number;
  material: MaterialSpec | null;
}

export function applyRegionEdits(project: Project, edits: RegionEdit[]): Project {
  if (edits.length === 0) return project;
  let nextCells: Record<string, CellLayout> | null = null;
  const working: Record<string, CellLayout> = {};

  for (const edit of edits) {
    const current = working[edit.cellKey] ?? nextCells?.[edit.cellKey] ?? project.cells[edit.cellKey];
    const layout = fallbackLayout(current);
    const material = edit.material ? normalizeMaterial(edit.material) : null;
    const existing = layout.regions[edit.region]?.material ?? null;
    if (sameMaterial(existing, material)) continue;
    if (!current && material === null) continue;
    if (!nextCells) nextCells = { ...project.cells };
    const regions = layout.regions.slice();
    while (regions.length <= edit.region) regions.push({ material: null });
    regions[edit.region] = { material };
    working[edit.cellKey] = { ...layout, regions };
    nextCells[edit.cellKey] = working[edit.cellKey];
  }

  if (!nextCells) return project;
  return { ...project, cells: nextCells };
}

export function paintPiece(project: Project, piece: DesignPiece, material: MaterialSpec | null): Project {
  return applyRegionEdits(project, [{ cellKey: piece.cellKey, region: piece.stateRegion, material }]);
}

export function setCellPattern(
  project: Project,
  key: string,
  pattern: CutPatternId,
): Project {
  const old = project.cells[key];
  const oldRegions = fallbackLayout(old).regions;
  const def = PATTERNS[pattern];
  const rotation = old?.pattern === pattern ? (old.rotation ?? 0) : 0;
  const regions: RegionState[] = def.regions.map((_, i) => ({
    material: oldRegions[i % oldRegions.length]?.material ?? null,
  }));
  return {
    ...project,
    cells: {
      ...project.cells,
      [key]: { pattern, rotation, regions },
    },
  };
}

export function rotateCellPattern(project: Project, key: string, delta = 1): Project {
  const cell = project.cells[key];
  if (!cell) return project;
  const rotation = (((cell.rotation + delta) % 4 + 4) % 4) as CellLayout['rotation'];
  return { ...project, cells: { ...project.cells, [key]: { ...cell, rotation } } };
}

export function chooseMaterialForPattern(
  material: MaterialSpec | null | undefined,
): MaterialSpec | null {
  return material ? normalizeMaterial(material) : null;
}

export function clearDesign(project: Project): Project {
  return { ...project, cells: {} };
}

export function findTargetAtRoomPoint(
  effective: EffectiveDesign,
  room: Project['room'],
  x: number,
  y: number,
): DesignPiece | null {
  if (x < -1e-7 || y < -1e-7 || x > room.widthCm + 1e-7 || y > room.heightCm + 1e-7) return null;
  if (pointInKeepout(room, x, y)) return null;
  const col = Math.floor((x - room.offsetX) / room.tileSizeCm + 1e-9);
  const row = Math.floor((y - room.offsetY) / room.tileSizeCm + 1e-9);
  const key = cellKey(col, row);
  const cellPieces = effective.byCell[key];
  if (!cellPieces || cellPieces.length === 0) return null;
  const localX = (x - (room.offsetX + col * room.tileSizeCm)) / room.tileSizeCm;
  const localY = (y - (room.offsetY + row * room.tileSizeCm)) / room.tileSizeCm;
  if (cellPieces[0].source === 'arc') {
    return cellPieces[patternRegionAtPoint('arc', cellPieces[0].patternRotation, localX, localY)];
  }
  for (const piece of cellPieces) {
    if (isPointInShape(piece.shape, localX, localY)) return piece;
  }
  return null;
}

export interface ContiguousFillResult {
  edits: RegionEdit[];
  cells: number;
}

/**
 * Flood fill across cells connected through the same material. A curved cut is a
 * boundary even when the two regions inherited the same material.
 */
export function contiguousFillEdits(
  effective: EffectiveDesign,
  start: DesignPiece,
  material: MaterialSpec,
): ContiguousFillResult {
  if (sameMaterial(start.material, material)) return { edits: [], cells: 0 };
  if (start.source === 'arc' || (!start.material && start.kind === 'cut')) {
    return { edits: [{ cellKey: start.cellKey, region: start.stateRegion, material }], cells: 1 };
  }
  const visitedCells = new Set<string>();
  const editsByPiece = new Map<string, RegionEdit>();
  const queue: Array<{ col: number; row: number }> = [{ col: start.col, row: start.row }];
  let touched = 0;

  while (queue.length > 0) {
    const { col, row } = queue.shift()!;
    const key = cellKey(col, row);
    if (visitedCells.has(key)) continue;
    visitedCells.add(key);
    const pieces = effective.byCell[key];
    if (!pieces) continue;
    const matching = pieces.filter((p) =>
      p.source !== 'arc' && (start.material || p.kind !== 'cut') && sameMaterial(p.material, start.material),
    );
    if (matching.length === 0) continue;
    touched += 1;
    for (const piece of matching) {
      editsByPiece.set(piece.id, { cellKey: piece.cellKey, region: piece.stateRegion, material });
    }
    queue.push({ col: col + 1, row }, { col: col - 1, row }, { col, row: row + 1 }, { col, row: row - 1 });
  }
  return { edits: [...editsByPiece.values()], cells: touched };
}

export function replaceAllEdits(
  effective: EffectiveDesign,
  target: MaterialSpec,
  replacement: MaterialSpec,
): RegionEdit[] {
  const targetKey = materialKey(target);
  const newKey = materialKey(replacement);
  if (targetKey === newKey) return [];
  const seen = new Set<string>();
  const edits: RegionEdit[] = [];
  for (const piece of effective.pieces) {
    if (!piece.material || materialKey(piece.material) !== targetKey) continue;
    const id = `${piece.cellKey}:${piece.stateRegion}`;
    if (seen.has(id)) continue;
    seen.add(id);
    edits.push({ cellKey: piece.cellKey, region: piece.stateRegion, material: replacement });
  }
  return edits;
}

export function coveredShapeBounds(shape: GeoShape): { width: number; height: number } {
  const s = normalizeShape(shape);
  const xs: number[] = [s.start[0]];
  const ys: number[] = [s.start[1]];
  for (const seg of s.segments) {
    xs.push(seg.to[0]);
    ys.push(seg.to[1]);
  }
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/** Converts a tile-local piece outline (0..1) into room centimetres for SVG drawing. */
export function pieceShapeInRoom(
  piece: Pick<DesignPiece, 'shape' | 'col' | 'row'>,
  room: Pick<Room, 'tileSizeCm' | 'offsetX' | 'offsetY'>,
): GeoShape {
  const tile = room.tileSizeCm;
  return translateShape(
    scaleShape(piece.shape, tile, tile),
    room.offsetX + piece.col * tile,
    room.offsetY + piece.row * tile,
  );
}
