import { describe, expect, it } from 'vitest';
import {
  PATTERNS,
  PATTERN_LIST,
  flattenShape,
  patternRegionAtPoint,
  rotateShape,
  shapeBounds,
  shapeToSvgPath,
  isPointInShape,
} from './geometry';
import {
  applyRegionEdits,
  clearDesign,
  contiguousFillEdits,
  effectiveDesign,
  findTargetAtRoomPoint,
  paintPiece,
  pieceShapeInRoom,
  replaceAllEdits,
  rotateCellPattern,
  setCellPattern,
} from './design';
import { resolveFloorSettings } from './floor';
import {
  cellFreeSpace,
  centerRoomGrid,
  centeredOffset,
  gridBounds,
  normalizeRoom,
  pointInKeepout,
} from './room';
import { TEMPLATE_PALETTES, TEXTURE_MAP, normalizeMaterial } from './materials';
import {
  addLossAllowance,
  calculatePurchaseReport,
  purchaseCsv,
} from './purchase';
import {
  packingKindForPiece,
  validatePackingInvariants,
} from './packing';
import type { PackingItem } from './packing';
import {
  createBlankProject,
  createExampleProject,
  exportProjectFile,
  parseImportedProject,
  remapForTileSize,
  sanitizeProject,
} from './project';
import {
  TEMPLATES,
  applyTemplate,
} from './templates';
import type {
  CellLayout,
  CutPatternId,
  Keepout,
  MaterialSpec,
  Project,
  PurchaseGroup,
  PurchaseReport,
  QuarterTurn,
  Room,
} from './types';

const M = (
  colorId = 'deep-teal',
  textureId: MaterialSpec['textureId'] = 'shortPile',
  texRotation: MaterialSpec['texRotation'] = 0,
): MaterialSpec => ({ colorId, textureId, texRotation });

function L(
  pattern: CutPatternId,
  rotation: QuarterTurn,
  materials: Array<MaterialSpec | null>,
): CellLayout {
  return { pattern, rotation, regions: materials.map((material) => ({ material })) };
}

function roomOf(partial: Partial<Room>): Room {
  return normalizeRoom({
    widthCm: 80,
    heightCm: 40,
    tileSizeCm: 40,
    offsetX: 0,
    offsetY: 0,
    keepouts: [],
    ...partial,
  });
}

function projectWith(
  roomInput: Partial<Room>,
  build: (col: number, row: number, key: string) => CellLayout | undefined,
): Project {
  const p = createBlankProject('单元测试');
  p.room = roomOf(roomInput);
  p.cells = {};
  const g = gridBounds(p.room);
  for (let row = g.minRow; row <= g.maxRow; row += 1) {
    for (let col = g.minCol; col <= g.maxCol; col += 1) {
      const key = `${col},${row}`;
      if (!cellFreeSpace(p.room, col, row)) continue;
      const cell = build(col, row, key);
      if (cell) p.cells[key] = cell;
    }
  }
  return p;
}

function gridProject(
  cols: number,
  rows: number,
  builder: (col: number, row: number, key: string) => CellLayout,
  tile = 40,
): Project {
  return projectWith(
    {
      widthCm: cols * tile,
      heightCm: rows * tile,
      tileSizeCm: tile,
      offsetX: 0,
      offsetY: 0,
    },
    builder,
  );
}

function polygonArea(points: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

function packingInputsFor(project: Project, group: PurchaseGroup): PackingItem[] {
  const design = effectiveDesign(project);
  return design.pieces
    .filter((piece) => {
      if (!piece.material || piece.kind === 'full') return false;
      const material = normalizeMaterial(piece.material);
      return `${material.colorId}|${material.textureId}` === group.key;
    })
    .map((piece) => {
      const m = normalizeMaterial(piece.material!);
      return {
        id: piece.id,
        label: piece.id,
        kind: packingKindForPiece(piece.source, piece.stateRegion),
        area: piece.area,
        shape: piece.shape,
        directional: TEXTURE_MAP[m.textureId].directional,
        texQuarter: m.texRotation / 90,
      };
    });
}

function assertPackingProvenBySampling(report: PurchaseReport, project: Project): void {
  let totalCut = 0;
  let totalBins = 0;
  for (const group of report.groups) {
    expect(group.reuseTiles).toBe(group.fullCount + group.cutBins.length);
    expect(group.noReuseTiles).toBe(group.fullCount + group.cutCount);
    expect(group.reuseTiles).toBeLessThanOrEqual(group.noReuseTiles);
    expect(group.usedTiles).toBeLessThanOrEqual(group.reuseTiles + 1e-7);
    expect(group.reuseTiles - group.usedTiles).toBeCloseTo(group.wasteTiles, 8);

    const inputs = packingInputsFor(project, group);
    expect(inputs).toHaveLength(group.cutCount);
    expect(validatePackingInvariants(group.cutBins, inputs)).toEqual([]);
    totalCut += group.cutCount;
    totalBins += group.cutBins.length;

    for (const bin of group.cutBins) {
      const N = 24;
      let covered = 0;
      let overlaps = 0;
      for (let i = 0; i < N; i += 1) {
        for (let j = 0; j < N; j += 1) {
          const px = (i + 0.37) / N;
          const py = (j + 0.61) / N;
          let count = 0;
          for (const p of bin.placements) {
            // Placement shapes are already normalised to their bbox origin; their
            // coordinates live directly in stock-tile space (0..width, 0..height).
            const nx = px - p.x;
            const ny = py - p.y;
            if (nx < -1e-6 || nx > p.width + 1e-6 || ny < -1e-6 || ny > p.height + 1e-6) continue;
            if (isPointInShape(p.shape, nx, ny)) count += 1;
          }
          if (count > 1) overlaps += 1;
          if (count === 1) covered += 1;
        }
      }
      expect(overlaps, `${group.key} ${bin.id} overlaps`).toBe(0);
      const coveredRatio = covered / (N * N);
      expect(
        Math.abs(coveredRatio - (1 - bin.wasteArea)),
        `${group.key} ${bin.id} covered=${coveredRatio} waste=${bin.wasteArea}`,
      ).toBeLessThan(0.07);
    }
  }
  expect(totalCut).toBe(report.totals.cutCount);
  expect(report.totals.noReuseTiles).toBe(report.totals.fullCount + report.totals.cutCount);
  expect(report.totals.reuseTiles).toBe(report.totals.fullCount + totalBins);
  expect(report.totals.usedTiles).toBeLessThanOrEqual(report.totals.reuseTiles + 1e-7);
  expect(report.totals.wasteTiles).toBeCloseTo(report.totals.reuseTiles - report.totals.usedTiles, 8);
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('geometry: one shared exact representation', () => {
  it('all six cutting patterns partition a unit tile with exact areas', () => {
    for (const def of PATTERN_LIST) {
      expect(def.regions).toHaveLength(def.regionAreas.length);
      expect(def.regionAreas.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
      def.regions.forEach((shape, i) => {
        const bounds = shapeBounds(shape);
        expect(bounds.minX).toBeGreaterThanOrEqual(-1e-9);
        expect(bounds.minY).toBeGreaterThanOrEqual(-1e-9);
        expect(bounds.maxX).toBeLessThanOrEqual(1 + 1e-9);
        expect(bounds.maxY).toBeLessThanOrEqual(1 + 1e-9);
        expect(polygonArea(flattenShape(shape, 96))).toBeCloseTo(def.regionAreas[i], 2);
      });
    }
  });

  it('quarter-circle cuts use a real SVG arc and keep their curve through rotation', () => {
    const sector = PATTERNS.arc.regions[0];
    const complement = PATTERNS.arc.regions[1];
    expect(shapeToSvgPath(sector)).toContain(' A1 1 0 0 1 0 1');
    expect(shapeToSvgPath(complement)).toContain(' A1 1 0 0 0 1 0');
    expect(flattenShape(sector, 200)).toHaveLength(202);
    const d1 = shapeToSvgPath(sector);
    expect(shapeToSvgPath(rotateShape(rotateShape(rotateShape(rotateShape(sector, 1), 1), 1), 1))).toBe(d1);
    const r1 = rotateShape(sector, 1);
    const arc1 = r1.segments.find((s) => s.type === 'A');
    expect(arc1 && arc1.type === 'A' ? arc1.center : null).toEqual([1, 0]);
    expect(patternRegionAtPoint('arc', 0, 0.2, 0.2)).toBe(0);
    expect(patternRegionAtPoint('arc', 0, 0.9, 0.9)).toBe(1);
    expect(patternRegionAtPoint('arc', 1, 0.8, 0.2)).toBe(0);
    expect(patternRegionAtPoint('diag', 0, 0.1, 0.1)).toBe(0);
    expect(patternRegionAtPoint('diag', 0, 0.9, 0.9)).toBe(1);
    expect(patternRegionAtPoint('diag', 1, 0.9, 0.1)).toBe(0);
  });

  it('uses the tile side as the quarter-circle radius, not the diagonal', () => {
    const sector = PATTERNS.arc.regions[0];
    const arc = sector.segments.find((segment) => segment.type === 'A');
    expect(arc).toBeDefined();
    if (!arc || arc.type !== 'A') return;
    expect(arc.r).toBe(1);
    expect(arc.r).toBeLessThan(Math.SQRT2);
    expect(arc.center).toEqual([0, 0]);
    expect(arc.to).toEqual([0, 1]);
    expect(PATTERNS.arc.regionAreas[0]).toBeCloseTo(Math.PI / 4, 10);
    const furthestPoint = Math.max(...flattenShape(sector, 80).map(([x, y]) => Math.hypot(x, y)));
    expect(furthestPoint).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('room grid, automatic edge clipping and keep-outs', () => {
  it('produces clipped edge rectangles that fully cover a non-multiple room', () => {
    const p = projectWith({ widthCm: 100, heightCm: 80, tileSizeCm: 40 }, () => L('full', 0, [M()]));
    const design = effectiveDesign(p);
    const g = gridBounds(p.room);
    expect([g.cols, g.rows]).toEqual([3, 2]);
    expect(design.fullCells).toBe(4);
    expect(design.fragmentPieces).toBe(2);
    expect(design.pieces.reduce((s, piece) => s + piece.area, 0)).toBeCloseTo((100 * 80) / 1600, 8);
    expect(design.coveredAreaCm2).toBeCloseTo(8000, 6);
    expect(design.pieces.filter((x) => x.kind === 'fragment').every((x) => x.source === 'fragment')).toBe(true);
  });

  it('centers both grid axes independently', () => {
    const room = centerRoomGrid({
      widthCm: 100,
      heightCm: 80,
      tileSizeCm: 40,
      offsetX: 0,
      offsetY: 0,
      keepouts: [],
    });
    expect(room.offsetX).toBe(10);
    expect(room.offsetY).toBe(0);
    expect(centeredOffset(90, 40)).toBe(5);
    const design = effectiveDesign({ ...createBlankProject(), room, cells: {} });
    expect(design.grid.cols).toBe(4);
    expect(design.grid.rows).toBe(2);
    expect(design.grid.minCol).toBe(-1);
    expect(Math.min(...design.pieces.filter((x) => x.kind === 'fragment').map((x) => shapeBounds(x.shape).width))).toBeCloseTo(0.25, 8);
  });

  it('subtracts a rectangular keep-out exactly, not by dropping whole tiles', () => {
    const keepout: Keepout = { id: 'table', x: 40, y: 20, width: 40, height: 40 };
    const room = roomOf({ widthCm: 120, heightCm: 80, tileSizeCm: 40, keepouts: [keepout] });
    const p = projectWith(room, () => L('full', 0, [M()]));
    const design = effectiveDesign(p);
    expect(design.fullCells).toBe(4);
    expect(design.fragmentPieces).toBe(2);
    expect(design.coveredAreaCm2).toBeCloseTo(9600 - 1600, 6);
    const fragment = design.byCell['1,0']?.find((x) => x.kind === 'fragment')!;
    expect(fragment.area).toBeCloseTo(0.5, 8);
    expect(pointInKeepout(p.room, 60, 30)).toBe(true);
    expect(findTargetAtRoomPoint(design, p.room, 60, 30)).toBeNull();
    expect(findTargetAtRoomPoint(design, p.room, 60, 10)?.kind).toBe('fragment');
  });

  it('handles keep-outs crossing multiple cells and merging free rectangles', () => {
    const room = roomOf({
      widthCm: 120,
      heightCm: 80,
      tileSizeCm: 40,
      keepouts: [{ id: 'pillar', x: 30, y: 20, width: 60, height: 40 }],
    });
    const p = projectWith(room, () => L('full', 0, [M()]));
    const design = effectiveDesign(p);
    expect(design.coveredAreaCm2).toBeCloseTo(120 * 80 - 60 * 40 - 0, 5);
    // Free area is the room minus keep-out; overlapping keep-outs must not double-subtract.
    const overlappingRoom = roomOf({
      ...room,
      keepouts: [
        { id: 'a', x: 30, y: 20, width: 60, height: 40 },
        { id: 'b', x: 50, y: 30, width: 30, height: 20 },
      ],
    });
    expect(effectiveDesign({ ...p, room: overlappingRoom }).coveredAreaCm2).toBeCloseTo(7200, 5);
  });

  it('keeps the original cut-region materials around an interior keep-out', () => {
    const p = projectWith(
      {
        widthCm: 40,
        heightCm: 40,
        tileSizeCm: 40,
        keepouts: [{ id: 'pillar', x: 10, y: 10, width: 8, height: 8 }],
      },
      () => L('quarters', 0, [M('linen'), M('terracotta'), M('cobalt'), M('sage')]),
    );
    const design = effectiveDesign(p);
    const fragments = design.pieces.filter((piece) => piece.kind === 'fragment');
    expect(fragments.length).toBeGreaterThanOrEqual(4);
    expect(new Set(fragments.map((piece) => piece.material?.colorId)).size).toBeGreaterThanOrEqual(3);
    expect(fragments.every((piece) => piece.stateRegion >= 0 && piece.stateRegion <= 3)).toBe(true);
    expect(design.coveredAreaCm2).toBeCloseTo(1600 - 64, 6);
    // Painting a fragment edits only the region that sits under its dominant area.
    const target = fragments.find((piece) => piece.material?.colorId === 'terracotta')!;
    const edited = paintPiece(p, target, M('marigold'));
    expect(edited.cells['0,0'].regions[1].material?.colorId).toBe('marigold');
    expect(edited.cells['0,0'].regions.filter((r) => r.material?.colorId === 'marigold')).toHaveLength(1);
  });

  it('keeps existing cells when room dimensions change and remaps colours for a new tile size', () => {
    const example = createExampleProject();
    const before = effectiveDesign(example);
    const materialsBefore = new Set(before.pieces.filter((x) => x.material).map((x) => x.material!.colorId));
    const remapped = remapForTileSize(example, 30);
    expect(remapped.room.tileSizeCm).toBe(30);
    expect(remapped.room.offsetX).toBe(centeredOffset(remapped.room.widthCm, 30));
    const after = effectiveDesign(remapped);
    const materialsAfter = new Set(after.pieces.filter((x) => x.material).map((x) => x.material!.colorId));
    for (const id of materialsBefore) expect(materialsAfter.has(id)).toBe(true);
    expect(after.coveredAreaCm2).toBeCloseTo(285 * 245, 4);
    expect(after.grid.cols).toBe(11);
  });

  it('keeps cell keys stable if the room is enlarged', () => {
    const p = gridProject(2, 1, () => L('diag', 2, [M('terracotta'), M('linen')]));
    const resized: Project = { ...p, room: normalizeRoom({ ...p.room, widthCm: 120 }) };
    expect(resized.cells['0,0']).toEqual(p.cells['0,0']);
    expect(effectiveDesign(resized).cutCells).toBe(2);
    expect(effectiveDesign(resized).pieces.filter((x) => x.material)).toHaveLength(4);
  });
});

describe('editing primitives', () => {
  it('starts with an empty room and leaves unpainted cuts empty', () => {
    const project = createBlankProject();
    const design = effectiveDesign(project);
    expect(design.pieces).toHaveLength(48);
    expect(design.coveredAreaCm2).toBe(0);
    expect(calculatePurchaseReport(project).groups).toEqual([]);
    const cut = setCellPattern(project, '2,1', 'arc');
    const pieces = effectiveDesign(cut).byCell['2,1'];
    expect(pieces.map((p) => p.material)).toEqual([null, null]);
    const painted = paintPiece(cut, pieces[0], M());
    expect(effectiveDesign(painted).coveredAreaCm2).toBeCloseTo(400 * Math.PI);
    expect(painted.cells['2,1'].regions[1].material).toBeNull();
  });

  it('scales both SVG arcs with the grid and keeps all rotations within the cell', () => {
    for (const rotation of [0, 1, 2, 3] as const) {
      const p = projectWith({ widthCm: 180, heightCm: 135, tileSizeCm: 45, offsetX: 4, offsetY: 6 },
        () => L('arc', rotation, [M(), M('sage')]));
      for (const piece of effectiveDesign(p).byCell['1,1']) {
        const shape = pieceShapeInRoom(piece, p.room);
        expect(shapeToSvgPath(shape)).toContain('A45 45 0 0');
        const bounds = shapeBounds(shape);
        expect(bounds.minX).toBeCloseTo(49);
        expect(bounds.minY).toBeCloseTo(51);
        expect(bounds.maxX).toBeCloseTo(94);
        expect(bounds.maxY).toBeCloseTo(96);
      }
    }
  });

  it('keeps a curved boundary during bucket fill, including on a blank canvas', () => {
    for (const original of [null, M('linen')]) {
      const p = gridProject(2, 1, (col) => col === 0 ? L('arc', 0, [original, original]) : L('full', 0, [original]));
      const design = effectiveDesign(p);
      for (const piece of design.byCell['0,0']) {
        const fill = contiguousFillEdits(design, piece, M('sage'));
        expect(fill.edits).toEqual([{ cellKey: '0,0', region: piece.stateRegion, material: M('sage') }]);
      }
    }
  });

  it('loads older floor settings at original scale and preserves scale through JSON', () => {
    const p = createBlankProject();
    expect(resolveFloorSettings({ textureId: 'tile' }).scalePercent).toBe(100);
    expect(resolveFloorSettings({ scalePercent: -20 }).scalePercent).toBe(25);
    expect(resolveFloorSettings({ scalePercent: 1000 }).scalePercent).toBe(300);
    p.floor.scalePercent = 175;
    expect(parseImportedProject(exportProjectFile(p)).floor).toEqual(p.floor);
  });

  it('changes a cut pattern without losing the original colour and rotates all regions together', () => {
    const p = gridProject(1, 1, () => L('full', 0, [M('sage')]));
    const cut = setCellPattern(p, '0,0', 'arc');
    expect(cut.cells['0,0'].regions.every((r) => r.material?.colorId === 'sage')).toBe(true);
    cut.cells['0,0'].regions[1] = { material: M('marigold') };
    const rotated = rotateCellPattern(cut, '0,0', 1);
    expect(rotated.cells['0,0'].rotation).toBe(1);
    expect(rotated.cells['0,0'].regions[1].material?.colorId).toBe('marigold');
    const target = findTargetAtRoomPoint(effectiveDesign(cut), cut.room, 10, 10);
    expect(target?.stateRegion).toBe(0);
  });

  it('paints one geometric region, flood-fills only connected matching cells, replaces globally and erases', () => {
    const p = gridProject(3, 1, (col) =>
      col === 0 ? L('diag', 0, [M('linen'), M('sage')]) : L('full', 0, [M('linen')]),
    );
    let edited = applyRegionEdits(p, [{ cellKey: '0,0', region: 1, material: M('terracotta') }]);
    expect(edited.cells['0,0'].regions[1].material?.colorId).toBe('terracotta');
    expect(edited.cells['0,0'].regions[0].material?.colorId).toBe('linen');

    const design = effectiveDesign(edited);
    const start = design.byCell['0,0'][0];
    const fill = contiguousFillEdits(design, start, M('cobalt'));
    // The linen triangle and both adjacent full linen cells are connected.
    expect(fill.cells).toBe(3);
    edited = applyRegionEdits(edited, fill.edits);
    expect(edited.cells['2,0'].regions[0].material?.colorId).toBe('cobalt');
    expect(edited.cells['0,0'].regions[1].material?.colorId).toBe('terracotta');

    const replaced = applyRegionEdits(edited, replaceAllEdits(effectiveDesign(edited), M('cobalt'), M('plum')));
    expect(effectiveDesign(replaced).pieces.filter((x) => x.material?.colorId === 'cobalt')).toHaveLength(0);
    expect(replaced.cells['2,0'].regions[0].material?.colorId).toBe('plum');
    expect(replaced.cells['0,0'].regions[1].material?.colorId).toBe('terracotta');

    const erased = applyRegionEdits(replaced, [{ cellKey: '2,0', region: 0, material: null }]);
    expect(effectiveDesign(erased).pieces.filter((x) => x.material)).toHaveLength(3);
    expect(clearDesign(erased).cells).toEqual({});
  });
});

describe('2D cutting stock: true reuse instead of area division', () => {
  it('pairs complementary triangles into one stock tile, even across different cells', () => {
    const p = gridProject(2, 1, () => L('diag', 0, [M(), M()]));
    const report = calculatePurchaseReport(p);
    expect(report.groups).toHaveLength(1);
    const g = report.groups[0];
    expect([g.fullCount, g.cutCount, g.noReuseTiles, g.reuseTiles]).toEqual([0, 4, 4, 2]);
    expect(g.cutBins).toHaveLength(2);
    expect(g.cutBins.every((b) => b.placements.length === 2)).toBe(true);
    expect(g.cutBins.every((b) => b.wasteArea < 1e-8)).toBe(true);
    expect(g.usedTiles).toBeCloseTo(2, 8);
    assertPackingProvenBySampling(report, p);
  });

  it('never mixes colours in one purchased tile', () => {
    const p = gridProject(2, 1, (col) =>
      col === 0 ? L('diag', 0, [M('deep-teal'), M('terracotta')]) : L('diag', 0, [M('marigold'), M('deep-teal')]),
    );
    const report = calculatePurchaseReport(p);
    expect(report.groups).toHaveLength(3);
    for (const g of report.groups) {
      const ownIds = new Set(packingInputsFor(p, g).map((item) => item.id));
      expect(g.cutBins.every((b) => b.placements.every((pl) => ownIds.has(pl.itemId)))).toBe(true);
    }
    const total = report.groups.reduce((s, g) => s + g.reuseTiles, 0);
    expect(total).toBe(report.totals.reuseTiles);
    expect(report.totals.cutCount).toBe(4);
    expect(report.totals.noReuseTiles).toBe(4);
    expect(report.totals.reuseTiles).toBe(3);
    assertPackingProvenBySampling(report, p);
  });

  it('packs two half strips and four quarter squares from one stock tile', () => {
    const halves = gridProject(2, 1, () => L('hsplit', 0, [M(), M()]));
    let r = calculatePurchaseReport(halves);
    expect(r.totals.cutCount).toBe(4);
    expect(r.totals.reuseTiles).toBe(2);
    expect(r.groups[0].cutBins.map((b) => b.placements.length)).toEqual([2, 2]);
    assertPackingProvenBySampling(r, halves);

    const quarters = gridProject(1, 1, () => L('quarters', 0, [M(), M(), M(), M()]));
    r = calculatePurchaseReport(quarters);
    expect(r.totals.cutCount).toBe(4);
    expect(r.totals.reuseTiles).toBe(1);
    expect(r.groups[0].cutBins[0].placements).toHaveLength(4);
    assertPackingProvenBySampling(r, quarters);
  });

  it('reuses rectangular edge offcuts and counts whole tiles directly', () => {
    const p = projectWith(
      { widthCm: 60, heightCm: 120, tileSizeCm: 40 },
      () => L('full', 0, [M('linen', 'shortPile')]),
    );
    const design = effectiveDesign(p);
    expect(design.fullCells).toBe(3);
    expect(design.fragmentPieces).toBe(3);
    const report = calculatePurchaseReport(p);
    const g = report.groups[0];
    expect([g.fullCount, g.cutCount, g.noReuseTiles, g.reuseTiles]).toEqual([3, 3, 6, 5]);
    expect(g.usedTiles).toBeCloseTo(4.5, 8);
    expect(g.wasteTiles).toBeCloseTo(0.5, 8);
    expect(g.cutBins[0].placements).toHaveLength(2);
    expect(g.cutBins[1].placements).toHaveLength(1);
    assertPackingProvenBySampling(report, p);
  });

  it('reuses a quarter-circle sector only with its true complementary arc', () => {
    const pair = gridProject(1, 1, () => L('arc', 0, [M('marigold', 'grain'), M('marigold', 'grain')]));
    let report = calculatePurchaseReport(pair);
    expect(report.totals.cutCount).toBe(2);
    expect(report.totals.reuseTiles).toBe(1);
    expect(report.totals.wasteTiles).toBeCloseTo(0, 8);
    expect(report.groups[0].cutBins[0].placements).toHaveLength(2);
    assertPackingProvenBySampling(report, pair);

    // Four lone quarter-disks overlap at the centre and must NOT be packed into one tile.
    const fourSectors = gridProject(4, 1, () => L('arc', 0, [M('deep-teal'), null]));
    report = calculatePurchaseReport(fourSectors);
    expect(report.totals.cutCount).toBe(4);
    expect(report.totals.reuseTiles).toBe(4);
    expect(report.groups[0].cutBins.every((b) => b.placements.length === 1)).toBe(true);
    assertPackingProvenBySampling(report, fourSectors);
  });

  it('conservatively keeps lone or differently coloured arcs in separate tiles', () => {
    const p = gridProject(2, 1, () => L('arc', 0, [M('deep-teal'), M('terracotta')]));
    const report = calculatePurchaseReport(p);
    expect(report.totals.cutCount).toBe(4);
    expect(report.totals.reuseTiles).toBe(4);
    expect(report.groups).toHaveLength(2);
    expect(report.groups.every((g) => g.cutBins.length === 2)).toBe(true);
    assertPackingProvenBySampling(report, p);
  });

  it('respects texture grain: compatible axes reuse, perpendicular axes do not', () => {
    // Same installed TL triangle. With desired axes 0° and 180°, a shared stock grain
    // can rotate one by 180° into the complementary BR half.
    const compatible = gridProject(2, 1, (col) =>
      L('diag', 0, [M('linen', 'fineStripe', col === 0 ? 0 : 180), null]),
    );
    let report = calculatePurchaseReport(compatible);
    expect(report.totals.cutCount).toBe(2);
    expect(report.totals.reuseTiles).toBe(1);
    expect(report.groups[0].textureRotations).toEqual([0, 180]);
    const bin = report.groups[0].cutBins[0];
    expect(bin.hasDirectional).toBe(true);
    assertPackingProvenBySampling(report, compatible);

    // Perpendicular grain cannot be rotated into a complementary half.
    const incompatible = gridProject(2, 1, (col) =>
      L('diag', 0, [M('linen', 'fineStripe', col === 0 ? 0 : 90), null]),
    );
    report = calculatePurchaseReport(incompatible);
    expect(report.totals.cutCount).toBe(2);
    expect(report.totals.reuseTiles).toBe(2);
    expect(report.groups[0].textureRotations).toEqual([0, 90]);
    expect(report.groups[0].cutBins.every((b) => b.placements.length === 1)).toBe(true);
    assertPackingProvenBySampling(report, incompatible);
  });

  it('counts complete tiles without adding them to cut-piece bins', () => {
    const p = gridProject(2, 1, (col) =>
      col === 0 ? L('full', 0, [M()]) : L('diag', 0, [M(), M()]),
    );
    const report = calculatePurchaseReport(p);
    const g = report.groups[0];
    expect([g.fullCount, g.cutCount, g.noReuseTiles, g.reuseTiles]).toEqual([1, 2, 3, 2]);
    expect(g.cutBins).toHaveLength(1);
    assertPackingProvenBySampling(report, p);
  });

  it('fuzzed mixed layouts always satisfy bounds, grain and non-overlap invariants', () => {
    const patterns: CutPatternId[] = ['full', 'diag', 'hsplit', 'vsplit', 'quarters', 'arc'];
    const materials: MaterialSpec[] = [
      M('deep-teal', 'shortPile'),
      M('linen', 'weave', 0),
      M('linen', 'weave', 90),
      M('marigold', 'fineStripe', 0),
      M('marigold', 'fineStripe', 180),
      M('terracotta', 'solid'),
    ];
    for (let seed = 1; seed <= 22; seed += 1) {
      const rnd = seeded(seed * 977 + 13);
      const cols = 3 + (seed % 2);
      const rows = 2 + (seed % 3 === 0 ? 1 : 0);
      const tile = 40;
      const width = cols * tile + (seed % 3 === 0 ? 23 : 0);
      const height = rows * tile + (seed % 4 === 0 ? 17 : 0);
      const p = projectWith({ widthCm: width, heightCm: height, tileSizeCm: tile }, () => {
        const pattern = patterns[Math.floor(rnd() * patterns.length)];
        const rotation = Math.floor(rnd() * 4) as QuarterTurn;
        const count = PATTERNS[pattern].regions.length;
        const mats = Array.from({ length: count }, () => {
          const m = materials[Math.floor(rnd() * materials.length)];
          return rnd() < 0.08 ? null : m;
        });
        return L(pattern, rotation, mats);
      });
      const report = calculatePurchaseReport(p);
      assertPackingProvenBySampling(report, p);
    }
  });
});

describe('loss allowance, CSV and full purchase report', () => {
  it('adds the reserved loss by group and never lowers the base count', () => {
    const p = createExampleProject();
    const report = calculatePurchaseReport(p);
    expect(report.totals.reuseTiles).toBeLessThan(report.totals.noReuseTiles);
    expect(report.totals.reuseTiles).toBeGreaterThan(0);
    for (const rate of [0, 0.05, 0.1, 0.3]) {
      const allowance = addLossAllowance(report, rate);
      expect(allowance.recommendedTotal).toBeGreaterThanOrEqual(report.totals.reuseTiles);
      expect(allowance.perGroup[report.groups[0].key].recommended).toBe(
        Math.ceil(report.groups[0].reuseTiles * (1 + rate) - 1e-9),
      );
    }
    expect(addLossAllowance(report, 0.05).recommendedTotal).toBe(
      report.groups.reduce((s, g) => s + Math.ceil(g.reuseTiles * 1.05 - 1e-9), 0),
    );
    assertPackingProvenBySampling(report, p);
  });

  it('exports a BOM-prefixed CSV with real per-group numbers and totals', () => {
    const p = createExampleProject();
    const report = calculatePurchaseReport(p);
    const csv = purchaseCsv(p, report, 0.05);
    expect(csv.startsWith('\ufeff颜色,色值,纹理')).toBe(true);
    expect(csv).toContain('合计');
    expect(csv).toContain('深海松');
    expect(csv.split('\r\n').length).toBe(report.groups.length + 3);
    expect(csv).toContain('5.0');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('covers every built-in template with real, packable cells and quick palettes', () => {
    const base = createBlankProject('模板测试');
    base.room = roomOf({ widthCm: 167, heightCm: 123, tileSizeCm: 33, offsetX: 9, offsetY: 7 });
    base.cells = {};
    expect(TEMPLATES).toHaveLength(9);
    expect(TEMPLATE_PALETTES.length).toBeGreaterThanOrEqual(4);
    for (const template of TEMPLATES) {
      const applied = applyTemplate(base, template.id, 'dusk-teal');
      const report = calculatePurchaseReport(applied);
      expect(report.totals.usedTiles, template.id).toBeGreaterThan(0);
      assertPackingProvenBySampling(report, applied);
      const design = effectiveDesign(applied);
      expect(design.coveredAreaCm2, template.id).toBeCloseTo(167 * 123, 4);
      if (template.id === 'gradient') {
        expect(applied.customColors.some((c) => c.id.startsWith('grad-'))).toBe(true);
        expect(new Set(applied.customColors.map((c) => c.id)).size).toBeGreaterThan(2);
      }
    }
    const arcs = applyTemplate(base, 'arcs', 'dusk-teal');
    expect(Object.values(arcs.cells).some((c) => c.pattern === 'arc')).toBe(true);
  });
});

describe('project file safety', () => {
  it('round-trips a project through export/import with a new id', () => {
    const p = createExampleProject();
    const json = exportProjectFile(p);
    const imported = parseImportedProject(json);
    expect(imported.id).not.toBe(p.id);
    expect(imported.name).toBe(p.name);
    expect(imported.room).toEqual(p.room);
    expect(effectiveDesign(imported).coveredAreaCm2).toBeCloseTo(effectiveDesign(p).coveredAreaCm2, 6);
    expect(calculatePurchaseReport(imported).totals).toEqual(calculatePurchaseReport(p).totals);
  });

  it('rejects non-JSON / wrong files and sanitises partially corrupt cells', () => {
    expect(() => parseImportedProject('not json')).toThrow(/JSON/);
    expect(() => parseImportedProject('{"app":"other","project":{}}')).toThrow(/织格/);
    expect(() => sanitizeProject({ schemaVersion: 1, name: 'x' })).toThrow(/房间/);
    const clean = sanitizeProject({
      id: 'prj-old',
      name: '  容忍损坏  ',
      room: { widthCm: 800, heightCm: 600, tileSizeCm: 40, offsetX: -8, offsetY: 3, keepouts: 'bad' },
      customColors: [{ id: 'mine', name: '我的颜色', hex: '#abc' }, { id: 'bad', hex: 'oops' }],
      cells: {
        '0,0': { pattern: 'arc', rotation: 1, regions: [{ material: { colorId: 'mandarin', textureId: 'grain', texRotation: 0 } }, { material: 'oops' }] },
        '0,1': { pattern: 'not-a-cut', rotation: 0, regions: [] },
        'bad': { pattern: 'full', rotation: 0, regions: [{}] },
      },
    });
    expect(clean.name).toBe('容忍损坏');
    expect(clean.room.widthCm).toBe(800);
    expect(clean.room.offsetX).toBe(0);
    expect(Object.keys(clean.cells)).toEqual(['0,0']);
    expect(clean.cells['0,0'].regions[0].material?.colorId).toBe('mandarin');
    expect(clean.customColors).toHaveLength(0);
    expect(clean.schemaVersion).toBe(1);
  });
});
