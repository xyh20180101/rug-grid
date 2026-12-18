import type {
  ColorDef,
  ColorFamily,
  MaterialSpec,
  Project,
  Rotation,
  TextureId,
} from './types';

export interface TextureDef {
  id: TextureId;
  name: string;
  english: string;
  directional: boolean;
  description: string;
}

export const TEXTURES: TextureDef[] = [
  { id: 'solid', name: '纯色', english: 'Flatweave', directional: false, description: '细纤维素色底，带少量深浅斑驳' },
  { id: 'shortPile', name: '短绒', english: 'Loop pile', directional: false, description: '密集短线圈绒' },
  { id: 'longPile', name: '长绒', english: 'Shag', directional: false, description: '较长绒束，表面起伏明显' },
  { id: 'fineStripe', name: '细条纹', english: 'Pinstripe', directional: true, description: '窄幅平行条带' },
  { id: 'thickStripe', name: '粗条纹', english: 'Wide stripe', directional: true, description: '宽幅平行条带' },
  { id: 'weave', name: '编织纹', english: 'Basket weave', directional: true, description: '经纬交错的篮编纹理' },
  { id: 'grain', name: '颗粒纹', english: 'Bouclé', directional: false, description: '凸起的圈结颗粒' },
  { id: 'heather', name: '杂色纤维纹', english: 'Heather', directional: false, description: '多色短纤维混纺' },
];

export const TEXTURE_MAP: Record<TextureId, TextureDef> = Object.fromEntries(
  TEXTURES.map((t) => [t.id, t]),
) as Record<TextureId, TextureDef>;

export const TEXTURE_IDS: TextureId[] = TEXTURES.map((t) => t.id);

export function isDirectionalTexture(id: TextureId): boolean {
  return TEXTURE_MAP[id]?.directional ?? false;
}

export const COLOR_FAMILIES: { id: ColorFamily | 'all'; name: string }[] = [
  { id: 'all', name: '全部' },
  { id: 'earth', name: '大地' },
  { id: 'botanical', name: '低饱和' },
  { id: 'morandi', name: '莫兰迪' },
  { id: 'coast', name: '海岸' },
  { id: 'grey', name: '灰度' },
  { id: 'spice', name: '明快' },
];

export const COLOR_FAMILY_NAMES: Record<ColorFamily, string> = {
  earth: '大地色系',
  botanical: '低饱和色系',
  morandi: '莫兰迪色系',
  coast: '海岸色系',
  grey: '灰度色系',
  spice: '明快色系',
  custom: '自定义',
};

export const PRESET_COLORS: ColorDef[] = [
  // 大地色系
  { id: 'clay-sienna', name: '赭石红', hex: '#B7684F', family: 'earth' },
  { id: 'terracotta', name: '陶土', hex: '#B4513B', family: 'earth' },
  { id: 'toffee', name: '太妃棕', hex: '#9B6A43', family: 'earth' },
  { id: 'sandstone', name: '砂岩', hex: '#C7A57D', family: 'earth' },
  { id: 'wheat', name: '麦穗', hex: '#D5B679', family: 'earth' },
  { id: 'ochre', name: '姜黄', hex: '#C8943E', family: 'earth' },
  { id: 'mustard', name: '芥末', hex: '#B88C34', family: 'earth' },
  { id: 'cocoa', name: '可可', hex: '#6B4A3A', family: 'earth' },
  { id: 'cinnamon', name: '肉桂', hex: '#8D5A45', family: 'earth' },
  { id: 'sesame', name: '芝麻', hex: '#CDBB98', family: 'earth' },
  // 低饱和色系
  { id: 'sage', name: '鼠尾草', hex: '#9DA88F', family: 'botanical' },
  { id: 'olive', name: '橄榄灰绿', hex: '#7B8164', family: 'botanical' },
  { id: 'moss', name: '苔藓绿', hex: '#667457', family: 'botanical' },
  { id: 'eucalyptus', name: '尤加利', hex: '#7F9B92', family: 'botanical' },
  { id: 'juniper', name: '杜松绿', hex: '#4F6D60', family: 'botanical' },
  { id: 'tea', name: '茶绿', hex: '#A4AA8C', family: 'botanical' },
  { id: 'kelp', name: '海带灰绿', hex: '#59695C', family: 'botanical' },
  { id: 'willow', name: '柳芽', hex: '#B5B497', family: 'botanical' },
  { id: 'fern', name: '蕨叶', hex: '#6C816A', family: 'botanical' },
  { id: 'lichen', name: '地衣', hex: '#8A9A85', family: 'botanical' },
  // 莫兰迪色系
  { id: 'dusty-rose', name: '干枯玫瑰', hex: '#C39C96', family: 'morandi' },
  { id: 'mauve', name: '灰紫豆沙', hex: '#A7878C', family: 'morandi' },
  { id: 'milk-tea', name: '奶茶灰', hex: '#B5A08A', family: 'morandi' },
  { id: 'mist-blue', name: '雾蓝灰', hex: '#95A4AC', family: 'morandi' },
  { id: 'pistachio', name: '开心果灰', hex: '#B4B79A', family: 'morandi' },
  { id: 'lilac-ash', name: '丁香灰', hex: '#9C95A6', family: 'morandi' },
  { id: 'old-pink', name: '旧粉', hex: '#C8A9A2', family: 'morandi' },
  { id: 'ash-green', name: '灰豆绿', hex: '#8F9E93', family: 'morandi' },
  { id: 'taupe', name: '灰褐', hex: '#9B8E82', family: 'morandi' },
  { id: 'smoke-peach', name: '烟杏', hex: '#C8A895', family: 'morandi' },
  // 海岸色系
  { id: 'deep-teal', name: '深海松', hex: '#1F4B4B', family: 'coast' },
  { id: 'sea-pine', name: '海松', hex: '#2F625C', family: 'coast' },
  { id: 'tide', name: '潮汐青', hex: '#5D8985', family: 'coast' },
  { id: 'lagoon', name: '礁湖蓝', hex: '#78A7A3', family: 'coast' },
  { id: 'slate-blue', name: '石板蓝', hex: '#4C5B66', family: 'coast' },
  { id: 'harbor', name: '港湾蓝', hex: '#647B8A', family: 'coast' },
  { id: 'fog-blue', name: '海雾蓝', hex: '#A9B9BF', family: 'coast' },
  { id: 'navy', name: '藏青', hex: '#233B55', family: 'coast' },
  { id: 'denim', name: '单宁蓝', hex: '#527184', family: 'coast' },
  { id: 'shell', name: '贝壳米', hex: '#D4C9B6', family: 'coast' },
  // 灰度色系
  { id: 'ink', name: '墨黑', hex: '#252927', family: 'grey' },
  { id: 'charcoal', name: '炭灰', hex: '#3D4240', family: 'grey' },
  { id: 'graphite', name: '石墨', hex: '#555C59', family: 'grey' },
  { id: 'pebble', name: '卵石灰', hex: '#777D79', family: 'grey' },
  { id: 'ash', name: '烟灰', hex: '#9B9F9B', family: 'grey' },
  { id: 'silver', name: '银灰', hex: '#B9BCB8', family: 'grey' },
  { id: 'fog', name: '雾白灰', hex: '#CED1CD', family: 'grey' },
  { id: 'linen', name: '亚麻白', hex: '#E0DDD3', family: 'grey' },
  { id: 'chalk', name: '粉笔白', hex: '#ECEAE2', family: 'grey' },
  { id: 'steel', name: '钢青灰', hex: '#707B80', family: 'grey' },
  // 明快色系
  { id: 'paprika', name: '辣椒红', hex: '#CF4E35', family: 'spice' },
  { id: 'coral', name: '珊瑚橘', hex: '#DF7358', family: 'spice' },
  { id: 'marigold', name: '万寿菊', hex: '#E4A72F', family: 'spice' },
  { id: 'lemon', name: '柠檬黄', hex: '#E3C854', family: 'spice' },
  { id: 'pistachio-bright', name: '青开心果', hex: '#9CBF68', family: 'spice' },
  { id: 'emerald', name: '祖母绿', hex: '#23745F', family: 'spice' },
  { id: 'peacock', name: '孔雀蓝', hex: '#197C88', family: 'spice' },
  { id: 'cobalt', name: '钴蓝', hex: '#2E5AA8', family: 'spice' },
  { id: 'plum', name: '梅子紫', hex: '#774568', family: 'spice' },
  { id: 'berry', name: '莓果红', hex: '#B64D72', family: 'spice' },
];

export const COLOR_MAP: Record<string, ColorDef> = Object.fromEntries(
  PRESET_COLORS.map((c) => [c.id, c]),
);

export const DEFAULT_MATERIAL: MaterialSpec = {
  colorId: 'linen',
  textureId: 'shortPile',
  texRotation: 0,
};

export const ROTATIONS: Rotation[] = [0, 90, 180, 270];

export function getAllColors(project: Pick<Project, 'customColors'>): ColorDef[] {
  return [...project.customColors, ...PRESET_COLORS];
}

export function findColor(project: Pick<Project, 'customColors'>, colorId: string): ColorDef {
  return (
    project.customColors.find((c) => c.id === colorId) ??
    COLOR_MAP[colorId] ?? {
      id: colorId,
      name: '未知颜色',
      hex: '#A8AAA5',
      family: 'custom',
    }
  );
}

export function normalizeMaterial(material: MaterialSpec): MaterialSpec {
  const textureId = TEXTURE_MAP[material.textureId] ? material.textureId : 'solid';
  return {
    colorId: material.colorId,
    textureId,
    texRotation: isDirectionalTexture(textureId) ? material.texRotation : 0,
  };
}

export function materialKey(material: MaterialSpec): string {
  const m = normalizeMaterial(material);
  return `${m.colorId}|${m.textureId}|${m.texRotation}`;
}

export function sameMaterial(a: MaterialSpec | null, b: MaterialSpec | null): boolean {
  if (a === null || b === null) return a === b;
  return materialKey(a) === materialKey(b);
}

export function materialLabel(project: Pick<Project, 'customColors'>, material: MaterialSpec): string {
  const m = normalizeMaterial(material);
  const color = findColor(project, m.colorId);
  const texture = TEXTURE_MAP[m.textureId];
  const dir = texture.directional && m.texRotation !== 0 ? ` ${m.texRotation}°` : '';
  return `${color.name} · ${texture.name}${dir}`;
}

export function materialShortLabel(project: Pick<Project, 'customColors'>, material: MaterialSpec): string {
  const m = normalizeMaterial(material);
  const texture = TEXTURE_MAP[m.textureId];
  const direction = texture.directional && m.texRotation !== 0 ? ` ${m.texRotation}°` : '';
  return `${findColor(project, m.colorId).name} · ${texture.name}${direction}`;
}

export function makeCustomColor(project: Pick<Project, 'customColors'>, hex: string, name?: string): ColorDef {
  const normalizedHex = normalizeHex(hex);
  const cleanName = name?.trim() || `自定义 ${project.customColors.length + 1}`;
  const existingIds = new Set(project.customColors.map((c) => c.id));
  let id = `custom-${normalizedHex.slice(1).toLowerCase()}`;
  let n = 1;
  while (existingIds.has(id)) {
    id = `custom-${normalizedHex.slice(1).toLowerCase()}-${n}`;
    n += 1;
  }
  return { id, name: cleanName.slice(0, 16), hex: normalizedHex, family: 'custom' };
}

export function normalizeHex(input: string): string {
  const s = input.trim().replace(/^#/, '');
  const full = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#A8AAA5';
  return `#${full.toUpperCase()}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = normalizeHex(hex).slice(1);
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
}

function hexToOklab(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToHex(lab: [number, number, number]): string {
  const [L, a, b] = lab;
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return rgbToHex(linearToSrgb(r), linearToSrgb(g), linearToSrgb(bl));
}

/** Perceptually even mix in OKLab; also used for smooth gradient templates. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToOklab(a);
  const cb = hexToOklab(b);
  const k = Math.max(0, Math.min(1, t));
  return oklabToHex([
    ca[0] + (cb[0] - ca[0]) * k,
    ca[1] + (cb[1] - ca[1]) * k,
    ca[2] + (cb[2] - ca[2]) * k,
  ]);
}

export function shadeHex(hex: string, amount: number): string {
  const target = amount >= 0 ? '#FFFFFF' : '#000000';
  return mixHex(hex, target, Math.min(0.92, Math.abs(amount)));
}

export function rotateHue(hex: string, degrees: number): string {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  h = (((h + degrees) % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rr = 0;
  let gg = 0;
  let bb = 0;
  if (h < 60) [rr, gg, bb] = [c, x, 0];
  else if (h < 120) [rr, gg, bb] = [x, c, 0];
  else if (h < 180) [rr, gg, bb] = [0, c, x];
  else if (h < 240) [rr, gg, bb] = [0, x, c];
  else if (h < 300) [rr, gg, bb] = [x, 0, c];
  else [rr, gg, bb] = [c, 0, x];
  return rgbToHex((rr + m) * 255, (gg + m) * 255, (bb + m) * 255);
}

export interface TemplatePalette {
  id: string;
  name: string;
  /** primary, secondary, light, accent, contrast */
  colorIds: [string, string, string, string, string];
}

export const TEMPLATE_PALETTES: TemplatePalette[] = [
  {
    id: 'dusk-teal',
    name: '暮青',
    colorIds: ['deep-teal', 'sage', 'linen', 'marigold', 'terracotta'],
  },
  {
    id: 'wild-berry',
    name: '野莓',
    colorIds: ['plum', 'dusty-rose', 'chalk', 'marigold', 'slate-blue'],
  },
  {
    id: 'tundra',
    name: '苔原',
    colorIds: ['moss', 'sage', 'sesame', 'ochre', 'terracotta'],
  },
  {
    id: 'tidewater',
    name: '潮汐',
    colorIds: ['harbor', 'lagoon', 'shell', 'coral', 'deep-teal'],
  },
];
