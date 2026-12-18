import { COLOR_MAP } from './materials';
import type {
  ColorDef,
  FloorSettings,
  FloorTextureId,
  Project,
} from './types';

export interface FloorTextureDef {
  id: FloorTextureId;
  name: string;
  description: string;
  /** Physical size of one seamless texture tile, in metres. */
  periodMeters: number;
  roughness: number;
  bumpScale: number;
}

export const FLOOR_TEXTURES: FloorTextureDef[] = [
  { id: 'solid', name: '纯色', description: '细颗粒哑光地面', periodMeters: 2.4, roughness: 0.86, bumpScale: 0.004 },
  { id: 'woodPlank', name: '直拼木地板', description: '错缝直铺木板', periodMeters: 1.6, roughness: 0.78, bumpScale: 0.014 },
  { id: 'herringbone', name: '人字拼木地板', description: '斜向木板拼成 V 形纹', periodMeters: 1.6, roughness: 0.8, bumpScale: 0.014 },
  { id: 'tile', name: '方砖', description: '带灰缝的方形地砖', periodMeters: 1.6, roughness: 0.62, bumpScale: 0.008 },
  { id: 'terrazzo', name: '水磨石', description: '碎石颗粒与细斑点', periodMeters: 1.6, roughness: 0.6, bumpScale: 0.006 },
  { id: 'concrete', name: '微水泥', description: '低对比云纹与细划痕', periodMeters: 2.6, roughness: 0.9, bumpScale: 0.008 },
];

export const FLOOR_TEXTURE_IDS = FLOOR_TEXTURES.map((texture) => texture.id);

export const FLOOR_COLOR_PRESETS: ColorDef[] = [
  { id: 'floor-oak', name: '浅橡', hex: '#C8AD86', family: 'earth' },
  { id: 'floor-natural', name: '原木', hex: '#B9966D', family: 'earth' },
  { id: 'floor-grey-oak', name: '灰橡', hex: '#AA9B86', family: 'earth' },
  { id: 'floor-walnut', name: '胡桃', hex: '#87674D', family: 'earth' },
  { id: 'floor-dark-walnut', name: '深胡桃', hex: '#61483A', family: 'earth' },
  { id: 'floor-ivory', name: '暖白', hex: '#E4DCCB', family: 'grey' },
  { id: 'floor-linen', name: '米灰', hex: '#CEC4B3', family: 'grey' },
  { id: 'floor-cement', name: '水泥灰', hex: '#A6A69F', family: 'grey' },
  { id: 'floor-slate', name: '石板灰', hex: '#70777A', family: 'grey' },
  { id: 'floor-charcoal', name: '炭黑', hex: '#464B4C', family: 'grey' },
  { id: 'floor-terracotta', name: '赤陶', hex: '#B7745A', family: 'earth' },
  { id: 'floor-olive', name: '橄榄绿', hex: '#8B8D74', family: 'botanical' },
  { id: 'floor-navy', name: '深海蓝', hex: '#3E5565', family: 'coast' },
];

export const FLOOR_SCALE = { min: 25, max: 300, step: 5 };

export const DEFAULT_FLOOR: FloorSettings = {
  colorId: 'floor-oak',
  textureId: 'woodPlank',
  scalePercent: 100,
};

/** Validated floor settings; old projects without a floor field receive the default. */
export function resolveFloorSettings(input: unknown): FloorSettings {
  const record = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const colorId =
    typeof record.colorId === 'string' && record.colorId.trim()
      ? record.colorId.trim().slice(0, 80)
      : DEFAULT_FLOOR.colorId;
  const textureId =
    typeof record.textureId === 'string' && FLOOR_TEXTURE_IDS.includes(record.textureId as FloorTextureId)
      ? (record.textureId as FloorTextureId)
      : DEFAULT_FLOOR.textureId;
  const scalePercent = typeof record.scalePercent === 'number' && Number.isFinite(record.scalePercent)
    ? Math.min(FLOOR_SCALE.max, Math.max(FLOOR_SCALE.min, Math.round(record.scalePercent / FLOOR_SCALE.step) * FLOOR_SCALE.step))
    : DEFAULT_FLOOR.scalePercent;
  return { colorId, textureId, scalePercent };
}

export function ensureFloorDefaults(project: Project): Project {
  const current = project.floor;
  const floor = resolveFloorSettings(current);
  if (current && current.colorId === floor.colorId && current.textureId === floor.textureId &&
      current.scalePercent === floor.scalePercent) {
    return project;
  }
  return { ...project, floor };
}

export function findFloorColor(
  project: Pick<Project, 'customColors'>,
  colorId: string,
): ColorDef {
  return (
    project.customColors?.find((color) => color.id === colorId) ??
    FLOOR_COLOR_PRESETS.find((color) => color.id === colorId) ??
    COLOR_MAP[colorId] ?? {
      id: colorId,
      name: '未知颜色',
      hex: '#B9A58A',
      family: 'custom',
    }
  );
}

export function getFloorColorOptions(project: Pick<Project, 'customColors'>): ColorDef[] {
  return [...project.customColors, ...FLOOR_COLOR_PRESETS];
}

export function floorTextureDef(textureId: FloorTextureId): FloorTextureDef {
  return FLOOR_TEXTURES.find((texture) => texture.id === textureId) ?? FLOOR_TEXTURES[1];
}

export function floorSettingsLabel(
  project: Pick<Project, 'customColors'>,
  settings: FloorSettings,
): string {
  return `${findFloorColor(project, settings.colorId).name} · ${floorTextureDef(settings.textureId).name}`;
}
