import { effectiveDesign, findTargetAtRoomPoint } from './design';
import { DEFAULT_FLOOR, resolveFloorSettings } from './floor';
import { PATTERNS } from './geometry';
import { findColor, materialKey, normalizeMaterial, TEXTURE_MAP, TEXTURE_IDS } from './materials';
import {
  cellFreeSpace,
  cellKey,
  centerRoomGrid,
  centeredOffset,
  gridBounds,
  normalizeRoom,
  parseCellKey,
  roundTo,
} from './room';
import type {
  CellLayout,
  ColorDef,
  CutPatternId,
  Keepout,
  MaterialSpec,
  Project,
  RegionState,
  Rotation,
} from './types';

let idCounter = 0;

export function newId(prefix: string): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `${prefix}-${cryptoObj.randomUUID()}`;
  }
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneCells(cells: Record<string, CellLayout>): Record<string, CellLayout> {
  return JSON.parse(JSON.stringify(cells)) as Record<string, CellLayout>;
}

export function cloneProject(project: Project): Project {
  return {
    ...project,
    room: { ...project.room, keepouts: project.room.keepouts.map((k) => ({ ...k })) },
    cells: cloneCells(project.cells),
    customColors: project.customColors.map((c) => ({ ...c })),
    floor: { ...resolveFloorSettings(project.floor) },
  };
}

function fullCell(material: MaterialSpec): CellLayout {
  return { pattern: 'full', rotation: 0, regions: [{ material: normalizeMaterial(material) }] };
}

function mat(colorId: string, textureId: MaterialSpec['textureId'] = 'shortPile', texRotation: Rotation = 0): MaterialSpec {
  return { colorId, textureId, texRotation };
}

function patternCell(
  pattern: CutPatternId,
  rotation: CellLayout['rotation'],
  materials: MaterialSpec[],
): CellLayout {
  return { pattern, rotation, regions: materials.map((material) => ({ material: normalizeMaterial(material) })) };
}

/**
 * First-run showcase: deep-teal woven fragments around a room, an ochre arch panel,
 * terracotta corner triangles, and paired geometric triangles. Grid is centred so
 * all four edges demonstrate automatic clipping.
 */
export function createExampleProject(): Project {
  const now = new Date().toISOString();
  const baseRoom = normalizeRoom({
    // Leaves a 7.5 cm side margin and 10 cm front/back margin after centring,
    // so every edge of the showcase demonstrates a real partial offcut.
    widthCm: 285,
    heightCm: 245,
    tileSizeCm: 45,
    offsetX: 0,
    offsetY: 0,
    keepouts: [],
  });
  const room = centerRoomGrid(baseRoom);
  const grid = gridBounds(room);
  const cells: Record<string, CellLayout> = {};
  const tealBorder = mat('deep-teal', 'weave');

  for (let row = grid.minRow; row <= grid.maxRow; row += 1) {
    for (let col = grid.minCol; col <= grid.maxCol; col += 1) {
      const key = cellKey(col, row);
      const space = cellFreeSpace(room, col, row);
      if (!space) continue;

      if (!space.standard) {
        cells[key] = patternCell('full', 0, [tealBorder]);
        continue;
      }

      // Interior coordinates: 6 columns (0..5) × 5 rows (0..4).
      const corners: Record<string, CellLayout['rotation']> = {
        '0,0': 0,
        '5,0': 1,
        '5,4': 2,
        '0,4': 3,
      };
      const cornerRotation = corners[key];
      if (cornerRotation !== undefined) {
        cells[key] = patternCell('diag', cornerRotation, [mat('terracotta', 'shortPile'), mat('linen', 'shortPile')]);
        continue;
      }

      const inArchPanel = col >= 1 && col <= 4 && row >= 1 && row <= 3;
      if (inArchPanel) {
        const lx = col - 1;
        const ly = row - 1;
        // Each two-column pair makes one golden arch held by a deep-teal / slate field.
        const rotation = (lx % 2 === 0 ? 1 : 0) as CellLayout['rotation'];
        // Large quiet quarter-disks of juniper/slate let the smaller marigold
        // complements read as gilded arches rather than overpowering the room.
        const arch = ly === 1 ? mat('slate-blue', 'shortPile') : mat('juniper', 'shortPile');
        cells[key] = patternCell('arc', rotation, [arch, mat('marigold', 'grain')]);
        continue;
      }

      const pinwheelCell = (row === 0 || row === 4) && (col === 2 || col === 3);
      if (pinwheelCell) {
        const accentRegion = col % 2 === 0 ? 1 : 0;
        const accent = mat('marigold', 'shortPile');
        const ground = row === 0 ? mat('slate-blue', 'shortPile') : mat('terracotta', 'shortPile');
        const regions: MaterialSpec[] = [accentRegion === 0 ? accent : ground, accentRegion === 1 ? accent : ground];
        cells[key] = patternCell('diag', 0, regions);
        continue;
      }

      cells[key] = fullCell(mat((col + row) % 2 === 0 ? 'linen' : 'sage', 'shortPile'));
    }
  }

  return {
    schemaVersion: 1,
    id: newId('prj'),
    name: '暮青拱廊 · 客厅方案',
    createdAt: now,
    updatedAt: now,
    room,
    cells,
    customColors: [],
    lossRate: 0.05,
    floor: { ...DEFAULT_FLOOR },
  };
}

export function createBlankProject(name = '未命名项目'): Project {
  const now = new Date().toISOString();
  const room = normalizeRoom({
    widthCm: 320,
    heightCm: 240,
    tileSizeCm: 40,
    offsetX: 0,
    offsetY: 0,
    keepouts: [],
  });
  return {
    schemaVersion: 1,
    id: newId('prj'),
    name: name.trim().slice(0, 60) || '未命名项目',
    createdAt: now,
    updatedAt: now,
    room,
    cells: {},
    customColors: [],
    lossRate: 0.05,
    floor: { ...DEFAULT_FLOOR },
  };
}

export function touchProject(project: Project, now = new Date()): Project {
  return { ...project, updatedAt: now.toISOString() };
}

export function renameProject(project: Project, name: string): Project {
  return touchProject({ ...project, name: name.trim().slice(0, 60) || '未命名项目' });
}

export function duplicateProject(project: Project): Project {
  const now = new Date().toISOString();
  const copy = cloneProject(project);
  return {
    ...copy,
    id: newId('prj'),
    name: `${project.name} 副本`.slice(0, 60),
    createdAt: now,
    updatedAt: now,
  };
}

export function resizeRoom(project: Project, widthCm: number, heightCm: number): Project {
  return {
    ...project,
    room: normalizeRoom({ ...project.room, widthCm, heightCm }),
  };
}

export function recenterProjectGrid(project: Project): Project {
  return {
    ...project,
    room: {
      ...project.room,
      offsetX: centeredOffset(project.room.widthCm, project.room.tileSizeCm),
      offsetY: centeredOffset(project.room.heightCm, project.room.tileSizeCm),
    },
  };
}

export function setGridOffset(project: Project, offsetX: number, offsetY: number): Project {
  return {
    ...project,
    room: normalizeRoom({ ...project.room, offsetX, offsetY }),
  };
}

export function addKeepout(project: Project): Project {
  if (project.room.keepouts.length >= 12) return project;
  const width = roundTo(Math.min(80, Math.max(20, project.room.widthCm * 0.24)), 1);
  const height = roundTo(Math.min(60, Math.max(20, project.room.heightCm * 0.22)), 1);
  const keepout: Keepout = {
    id: newId('keep'),
    x: roundTo((project.room.widthCm - width) / 2, 1),
    y: roundTo((project.room.heightCm - height) / 2, 1),
    width,
    height,
  };
  return { ...project, room: { ...project.room, keepouts: [...project.room.keepouts, keepout] } };
}

export function updateKeepout(
  project: Project,
  id: string,
  patch: Partial<Omit<Keepout, 'id'>>,
): Project {
  return {
    ...project,
    room: {
      ...project.room,
      keepouts: project.room.keepouts.map((k) => (k.id === id ? { ...k, ...patch } : k)),
    },
  };
}

export function removeKeepout(project: Project, id: string): Project {
  return {
    ...project,
    room: { ...project.room, keepouts: project.room.keepouts.filter((k) => k.id !== id) },
  };
}

/**
 * Changing tile size remaps every new cell to the material found at its centre in the old
 * design. Cut layouts cannot be preserved across a different module size, but colours and
 * the overall composition are kept as faithfully as possible.
 */
export function remapForTileSize(project: Project, tileSizeCm: number): Project {
  const newRoom = centerRoomGrid(
    normalizeRoom({ ...project.room, tileSizeCm, offsetX: 0, offsetY: 0 }),
  );
  const oldEffective = effectiveDesign(project);
  const grid = gridBounds(newRoom);
  const cells: Record<string, CellLayout> = {};

  for (let row = grid.minRow; row <= grid.maxRow; row += 1) {
    for (let col = grid.minCol; col <= grid.maxCol; col += 1) {
      const space = cellFreeSpace(newRoom, col, row);
      if (!space) continue;
      // Area-weighted 4×4 sampling keeps more tonal information than a single centre
      // sample (arches, corner triangles and edge borders would otherwise disappear).
      const tally = new Map<string, { material: MaterialSpec; weight: number }>();
      for (const rect of space.free) {
        const sx = 4;
        const sy = 4;
        const weight = (rect.width * rect.height) / (sx * sy);
        for (let iy = 0; iy < sy; iy += 1) {
          for (let ix = 0; ix < sx; ix += 1) {
            const sample = findTargetAtRoomPoint(
              oldEffective,
              project.room,
              rect.x + (rect.width * (ix + 0.5)) / sx,
              rect.y + (rect.height * (iy + 0.5)) / sy,
            );
            if (!sample?.material) continue;
            const material = normalizeMaterial(sample.material);
            const key = materialKey(material);
            const entry = tally.get(key);
            if (entry) entry.weight += weight;
            else tally.set(key, { material, weight });
          }
        }
      }
      let best: { key: string; material: MaterialSpec; weight: number } | null = null;
      for (const [key, entry] of tally) {
        // Exact 50/50 ties are resolved by material key, never by sample insertion order.
        if (
          !best ||
          entry.weight > best.weight + 1e-8 ||
          (Math.abs(entry.weight - best.weight) <= 1e-8 && key < best.key)
        ) {
          best = { key, ...entry };
        }
      }
      if (best) {
        cells[cellKey(col, row)] = fullCell(best.material);
      }
    }
  }

  return { ...project, room: newRoom, cells };
}

export interface ProjectExportFile {
  app: 'zhige-rug-grid';
  version: 1;
  exportedAt: string;
  project: Project;
}

export function exportProjectFile(project: Project): string {
  const payload: ProjectExportFile = {
    app: 'zhige-rug-grid',
    version: 1,
    exportedAt: new Date().toISOString(),
    project: cloneProject(project),
  };
  return JSON.stringify(payload, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validRotation(value: unknown): value is Rotation {
  return value === 0 || value === 90 || value === 180 || value === 270;
}

function sanitizeCustomColor(value: unknown): ColorDef | null {
  if (!isRecord(value)) return null;
  const hex = typeof value.hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.hex) ? value.hex.toUpperCase() : null;
  if (!hex || typeof value.id !== 'string' || !value.id.trim()) return null;
  return {
    id: value.id.trim().slice(0, 80),
    name: (typeof value.name === 'string' ? value.name.trim() : '自定义颜色').slice(0, 24) || '自定义颜色',
    hex,
    family: 'custom',
  };
}

function sanitizeMaterial(value: unknown): MaterialSpec | null {
  if (!isRecord(value)) return null;
  if (typeof value.colorId !== 'string' || !value.colorId.trim()) return null;
  if (typeof value.textureId !== 'string' || !TEXTURE_IDS.includes(value.textureId as MaterialSpec['textureId'])) return null;
  if (!validRotation(value.texRotation)) return null;
  return normalizeMaterial({
    colorId: value.colorId.trim().slice(0, 80),
    textureId: value.textureId as MaterialSpec['textureId'],
    texRotation: value.texRotation,
  });
}

/**
 * Validates untrusted JSON and returns a clean, self-consistent project. Unknown fields
 * are ignored; invalid cells/materials are dropped instead of breaking the editor later.
 */
export function sanitizeProject(raw: unknown, options: { newId?: boolean; fallbackName?: string } = {}): Project {
  if (!isRecord(raw)) throw new Error('项目文件内容不是有效的对象。');
  const now = new Date().toISOString();
  const rawRoom = raw.room;
  if (!isRecord(rawRoom)) throw new Error('项目文件缺少房间设置，无法导入。');
  if (typeof rawRoom.widthCm !== 'number' || typeof rawRoom.heightCm !== 'number' || typeof rawRoom.tileSizeCm !== 'number') {
    throw new Error('房间宽度、长度或地毯规格缺失。');
  }
  if (!Number.isFinite(rawRoom.widthCm) || !Number.isFinite(rawRoom.heightCm) || !Number.isFinite(rawRoom.tileSizeCm)) {
    throw new Error('房间尺寸必须是有效数字。');
  }
  const customColors: ColorDef[] = [];
  if (Array.isArray(raw.customColors)) {
    for (const item of raw.customColors.slice(0, 240)) {
      const color = sanitizeCustomColor(item);
      if (color && !customColors.some((c) => c.id === color.id)) customColors.push(color);
    }
  }
  const rawKeepouts = Array.isArray(rawRoom.keepouts) ? rawRoom.keepouts.slice(0, 12) : [];
  const keepouts: Keepout[] = [];
  const keepoutIds = new Set<string>();
  for (const item of rawKeepouts) {
    if (!isRecord(item)) continue;
    if (typeof item.x !== 'number' || typeof item.y !== 'number' || typeof item.width !== 'number' || typeof item.height !== 'number') continue;
    let keepoutId = typeof item.id === 'string' && item.id ? item.id.slice(0, 80) : newId('keep');
    if (keepoutIds.has(keepoutId)) keepoutId = newId('keep');
    keepoutIds.add(keepoutId);
    keepouts.push({
      id: keepoutId,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    });
  }
  const room = normalizeRoom({
    widthCm: rawRoom.widthCm,
    heightCm: rawRoom.heightCm,
    tileSizeCm: rawRoom.tileSizeCm,
    offsetX: typeof rawRoom.offsetX === 'number' ? rawRoom.offsetX : 0,
    offsetY: typeof rawRoom.offsetY === 'number' ? rawRoom.offsetY : 0,
    keepouts,
  });

  const cells: Record<string, CellLayout> = {};
  if (isRecord(raw.cells)) {
    let count = 0;
    for (const [key, value] of Object.entries(raw.cells)) {
      if (count >= 30000) break;
      if (!parseCellKey(key) || !isRecord(value)) continue;
      const pattern = value.pattern;
      if (typeof pattern !== 'string' || !(pattern in PATTERNS)) continue;
      const def = PATTERNS[pattern as CutPatternId];
      const rotation = typeof value.rotation === 'number' && value.rotation >= 0 && value.rotation <= 3 ? Math.round(value.rotation) as CellLayout['rotation'] : 0;
      if (!Array.isArray(value.regions)) continue;
      const regions: RegionState[] = [];
      for (const rawRegion of value.regions) {
        regions.push({ material: isRecord(rawRegion) ? sanitizeMaterial(rawRegion.material) : null });
      }
      while (regions.length < def.regions.length) regions.push({ material: null });
      cells[key] = { pattern: pattern as CutPatternId, rotation, regions: regions.slice(0, def.regions.length) };
      count += 1;
    }
  }

  const createdAt = typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? raw.createdAt : now;
  const updatedAt = typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? raw.updatedAt : now;
  return {
    schemaVersion: 1,
    id: options.newId || typeof raw.id !== 'string' || !raw.id ? newId('prj') : raw.id,
    name: (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : options.fallbackName || '导入项目').slice(0, 60),
    createdAt,
    updatedAt,
    room,
    cells,
    customColors,
    floor: resolveFloorSettings(raw.floor),
    lossRate:
      typeof raw.lossRate === 'number' && Number.isFinite(raw.lossRate)
        ? Math.max(0, Math.min(0.5, raw.lossRate))
        : 0.05,
  };
}

export function parseImportedProject(text: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('无法读取文件：它不是有效的 JSON。');
  }
  if (!isRecord(parsed)) throw new Error('项目文件结构不正确。');
  const payload = parsed.project ?? parsed;
  if (isRecord(parsed) && parsed.app !== undefined && parsed.app !== 'zhige-rug-grid') {
    throw new Error('这不是织格导出的项目文件。');
  }
  return sanitizeProject(payload, { newId: true });
}

export function materialColorHex(project: Project, material: MaterialSpec): string {
  return findColor(project, material.colorId).hex;
}

export function textureClass(project: Project, material: MaterialSpec): string {
  return `${findColor(project, material.colorId).name} ${TEXTURE_MAP[material.textureId].name}`;
}
