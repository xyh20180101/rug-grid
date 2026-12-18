import { COLOR_MAP, mixHex, TEMPLATE_PALETTES } from './materials';
import type { TemplatePalette } from './materials';
import { cellFreeSpace, cellKey, gridBounds } from './room';
import type {
  CellLayout,
  ColorDef,
  CutPatternId,
  MaterialSpec,
  Project,
  QuarterTurn,
  RegionState,
  TextureId,
} from './types';

export type TemplateId =
  | 'solid'
  | 'checker'
  | 'horizontal'
  | 'vertical'
  | 'random'
  | 'gradient'
  | 'triangles'
  | 'pinwheel'
  | 'arcs';

export interface TemplateDef {
  id: TemplateId;
  name: string;
  description: string;
}

export const TEMPLATES: TemplateDef[] = [
  { id: 'solid', name: '纯色铺设', description: '所有格子使用主色' },
  { id: 'checker', name: '棋盘格', description: '两色隔格交替' },
  { id: 'horizontal', name: '横向条纹', description: '按行循环两行主色与两行浅色' },
  { id: 'vertical', name: '纵向条纹', description: '按列循环两列主色与两列浅色' },
  { id: 'random', name: '随机混色', description: '按固定随机序列混排五种颜色' },
  { id: 'gradient', name: '渐变配色', description: '沿房间对角线由浅至深渐变' },
  { id: 'triangles', name: '三角形几何拼花', description: '对角切分为两色三角并隔格换色' },
  { id: 'pinwheel', name: '风车拼花', description: '四片同色三角围绕 2 × 2 中心' },
  { id: 'arcs', name: '圆弧几何拼花', description: '四分之一圆与互补区错位旋转排列' },
];

export const TEMPLATE_TEXTURE: TextureId = 'shortPile';
const MAX_TEMPLATE_CUSTOM_COLORS = 160;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function mat(colorId: string, textureId: TextureId = TEMPLATE_TEXTURE): MaterialSpec {
  return { colorId, textureId, texRotation: 0 };
}

function region(material: MaterialSpec): RegionState {
  return { material };
}

function layout(
  pattern: CutPatternId,
  rotation: QuarterTurn,
  materials: MaterialSpec[],
): CellLayout {
  return { pattern, rotation, regions: materials.map(region) };
}

export function paletteColors(palette: TemplatePalette): string[] {
  return palette.colorIds;
}

function stableHash(c: number, r: number): number {
  let h = (Math.imul(c + 1013, 374761393) + Math.imul(r + 719, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

function gradientHex(palette: TemplatePalette, t: number): string {
  const [primary, , light, accent] = palette.colorIds;
  const hexOf = (id: string) => COLOR_MAP[id]?.hex ?? '#A8AAA5';
  // light → accent → primary, blended in OKLab for an even perceptual ramp.
  if (t <= 0.5) return mixHex(hexOf(light), hexOf(accent), t / 0.5);
  return mixHex(hexOf(accent), hexOf(primary), (t - 0.5) / 0.5);
}

export interface TemplateDraft {
  cells: Record<string, CellLayout>;
  generatedColors: ColorDef[];
}

export function buildTemplateDraft(
  project: Pick<Project, 'room' | 'customColors'>,
  templateId: TemplateId,
  paletteId: string,
): TemplateDraft {
  const palette = TEMPLATE_PALETTES.find((p) => p.id === paletteId) ?? TEMPLATE_PALETTES[0];
  const [primary, secondary, light, accent] = palette.colorIds;
  const { room } = project;
  const grid = gridBounds(room);
  const cells: Record<string, CellLayout> = {};
  const generatedColors: ColorDef[] = [];

  const totalCols = Math.max(1, grid.cols);
  const totalRows = Math.max(1, grid.rows);

  for (let row = grid.minRow; row <= grid.maxRow; row += 1) {
    for (let col = grid.minCol; col <= grid.maxCol; col += 1) {
      if (!cellFreeSpace(room, col, row)) continue;
      const key = cellKey(col, row);
      const lx = col - grid.minCol;
      const ly = row - grid.minRow;
      switch (templateId) {
        case 'solid':
          cells[key] = layout('full', 0, [mat(primary)]);
          break;
        case 'checker':
          cells[key] = layout('full', 0, [
            mat(mod(lx + ly, 2) === 0 ? light : primary),
          ]);
          break;
        case 'horizontal': {
          const phase = mod(ly, 4);
          cells[key] = layout('full', 0, [mat(phase < 2 ? primary : light)]);
          break;
        }
        case 'vertical': {
          const phase = mod(lx, 4);
          cells[key] = layout('full', 0, [mat(phase < 2 ? primary : light)]);
          break;
        }
        case 'random': {
          const pick = stableHash(lx, ly) % 8;
          const paletteIndex = pick === 0 ? 0 : pick <= 2 ? 1 : pick <= 4 ? 2 : pick <= 6 ? 3 : 4;
          cells[key] = layout('full', 0, [mat(palette.colorIds[paletteIndex])]);
          break;
        }
        case 'gradient': {
          const t =
            totalCols === 1 && totalRows === 1
              ? 0.5
              : (lx / Math.max(1, totalCols - 1) + ly / Math.max(1, totalRows - 1)) / 2;
          const hex = gradientHex(palette, t);
          const colorId = `grad-${hex.slice(1).toLowerCase()}`;
          if (
            !generatedColors.some((c) => c.id === colorId) &&
            !project.customColors?.some((c) => c.id === colorId)
          ) {
            generatedColors.push({
              id: colorId,
              name: `渐变 ${generatedColors.length + 1}`,
              hex,
              family: 'custom',
            });
          }
          cells[key] = layout('full', 0, [mat(colorId)]);
          break;
        }
        case 'triangles': {
          const rotation = (mod(lx, 2) === 0 ? 0 : 1) as QuarterTurn;
          const lightTone = mod(lx + ly, 2) === 0;
          cells[key] = layout('diag', rotation, lightTone ? [mat(primary), mat(light)] : [mat(secondary), mat(accent)]);
          break;
        }
        case 'pinwheel': {
          const accentRegion = mod(lx, 2) === 0 ? 1 : 0;
          const blockTone = mod(Math.floor(lx / 2) + Math.floor(ly / 2), 2) === 0 ? primary : secondary;
          const regions = [mat(accentRegion === 0 ? accent : blockTone), mat(accentRegion === 1 ? accent : blockTone)];
          cells[key] = layout('diag', 0, regions);
          break;
        }
        case 'arcs': {
          const rotation = mod(lx - ly, 4) as QuarterTurn;
          // Large teal/sage quarter-disks dominate; the smaller marigold complements
          // read as a continuous gilded wave between them.
          const sectorTone = mod(lx + ly, 2) === 0 ? primary : secondary;
          cells[key] = layout('arc', rotation, [mat(sectorTone), mat(accent)]);
          break;
        }
        default:
          cells[key] = layout('full', 0, [mat(light)]);
      }
    }
  }

  return { cells, generatedColors };
}

export function applyTemplate(
  project: Project,
  templateId: TemplateId,
  paletteId: string,
): Project {
  const draft = buildTemplateDraft(project, templateId, paletteId);
  const customColors = [...project.customColors];
  for (const color of draft.generatedColors) {
    if (!customColors.some((c) => c.id === color.id)) customColors.push(color);
  }
  // Keep projects tidy even after many template swaps; colours still in use are always kept.
  const usedIds = new Set<string>();
  for (const cell of Object.values(draft.cells)) {
    for (const region of cell.regions) {
      if (region.material) usedIds.add(region.material.colorId);
    }
  }
  const prunedCustom = customColors.filter(
    (color, i) => !color.id.startsWith('grad-') || usedIds.has(color.id) || i >= MAX_TEMPLATE_CUSTOM_COLORS,
  );
  return {
    ...project,
    cells: draft.cells,
    customColors: prunedCustom.slice(-MAX_TEMPLATE_CUSTOM_COLORS),
  };
}
