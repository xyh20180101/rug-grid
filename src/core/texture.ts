import {
  hexToRgb,
  mixHex,
  rgba,
  rotateHue,
  shadeHex,
  TEXTURE_MAP,
} from './materials';
import type { Rotation, TextureId } from './types';

const TILE_SIZE = 256;
const baseCache = new Map<string, HTMLCanvasElement>();
const orientedCache = new Map<string, HTMLCanvasElement>();
const dataUrlCache = new Map<string, string>();

type Ctx = CanvasRenderingContext2D;

function createCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function stringSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function rand(rnd: () => number, min: number, max: number): number {
  return min + (max - min) * rnd();
}

/** Draw a motif at wrapped positions so the canvas tiles without visible seams. */
function wrapped(
  ctx: Ctx,
  size: number,
  x: number,
  y: number,
  pad: number,
  draw: () => void,
): void {
  for (const dx of [-size, 0, size]) {
    if (x + dx + pad < 0 || x + dx - pad > size) continue;
    for (const dy of [-size, 0, size]) {
      if (y + dy + pad < 0 || y + dy - pad > size) continue;
      ctx.save();
      ctx.translate(dx, dy);
      draw();
      ctx.restore();
    }
  }
}

function fillBase(ctx: Ctx, size: number, hex: string): void {
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
}

function softMottle(
  ctx: Ctx,
  size: number,
  hex: string,
  rnd: () => number,
  count = 46,
  spread = 0.12,
): void {
  for (let i = 0; i < count; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const radius = rand(rnd, 14, 42);
    const delta = (rnd() - 0.5) * 2 * spread;
    const color = shadeHex(hex, delta);
    wrapped(ctx, size, x, y, radius, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, rgba(color, 0.28));
      g.addColorStop(0.5, rgba(color, 0.12));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function addGrain(ctx: Ctx, size: number, rnd: () => number, strength: number): void {
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rnd() - 0.5) * strength;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
}

function solidTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, hex);
  softMottle(ctx, size, hex, rnd, 34, 0.055);
  // A few hand-dyed fibres keep a flat colour from looking like a vector fill.
  for (let i = 0; i < 820; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 2, 6);
    const angle = rnd() * Math.PI;
    const color = rnd() < 0.5 ? shadeHex(hex, 0.14) : shadeHex(hex, -0.13);
    wrapped(ctx, size, x, y, 7, () => {
      ctx.strokeStyle = rgba(color, 0.1);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    });
  }
  addGrain(ctx, size, rnd, 7);
}

function shortPileTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, shadeHex(hex, -0.05));
  softMottle(ctx, size, hex, rnd, 52, 0.095);
  const light = shadeHex(hex, 0.24);
  const lighter = shadeHex(hex, 0.34);
  const dark = shadeHex(hex, -0.2);
  // Loop-pile: dense overlapping U-shaped yarn loops with a shadow side.
  for (let i = 0; i < 1550; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rx = rand(rnd, 2.3, 4.4);
    const ry = rand(rnd, 1.3, 2.6);
    const angle = rnd() * Math.PI;
    const useLight = rnd() < 0.58;
    wrapped(ctx, size, x, y, 9, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(useLight ? light : dark, useLight ? 0.34 : 0.24);
      ctx.lineWidth = useLight ? 1.15 : 1.35;
      ctx.beginPath();
      ctx.ellipse(useLight ? 0.4 : 0, useLight ? 0.5 : 0.8, rx, ry, 0, 0.15, Math.PI * 1.3);
      ctx.stroke();
      if (useLight && rnd() < 0.3) {
        ctx.strokeStyle = rgba(lighter, 0.26);
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.65, ry * 0.65, 0, Math.PI * 1.05, Math.PI * 1.65);
        ctx.stroke();
      }
      ctx.restore();
    });
  }
  addGrain(ctx, size, rnd, 6);
}

function longPileTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, shadeHex(hex, -0.14));
  softMottle(ctx, size, shadeHex(hex, -0.05), rnd, 44, 0.1);
  const light = shadeHex(hex, 0.3);
  const mid = shadeHex(hex, 0.12);
  const dark = shadeHex(hex, -0.24);
  // Soft diagonal-ish tufts, with a wide dark under-stroke and a thin bright filament.
  for (let i = 0; i < 520; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 18, 38);
    const tilt = rand(rnd, -0.65, 0.65);
    const bend = rand(rnd, -0.35, 0.35);
    const bright = rnd() < 0.56;
    wrapped(ctx, size, x, y, 46, () => {
      const ex = x + Math.sin(tilt) * length;
      const ey = y + Math.cos(tilt) * length;
      const cx = (x + ex) / 2 + bend * length * 0.45;
      const cy = (y + ey) / 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.strokeStyle = rgba(dark, 0.2);
      ctx.lineWidth = rand(rnd, 3.2, 5.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 0.6, y + 0.4);
      ctx.quadraticCurveTo(cx + 0.9, cy, ex + 0.6, ey);
      ctx.strokeStyle = rgba(bright ? light : mid, bright ? 0.32 : 0.22);
      ctx.lineWidth = rand(rnd, 1.2, 2.1);
      ctx.stroke();
    });
  }
  for (let i = 0; i < 600; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 5, 14);
    const angle = rand(rnd, 0.4, 2.7);
    wrapped(ctx, size, x, y, 16, () => {
      ctx.strokeStyle = rgba(rnd() < 0.5 ? light : dark, 0.12);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    });
  }
  addGrain(ctx, size, rnd, 5);
}

function fineStripeTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  const bands = 16;
  const h = size / bands;
  for (let j = 0; j < bands; j += 1) {
    ctx.fillStyle = j % 2 === 0 ? shadeHex(hex, -0.09) : shadeHex(hex, 0.15);
    ctx.fillRect(0, j * h, size, h + 0.5);
  }
  // Woven warp threads sit inside each band; edges are slightly blurred by fibres.
  for (let j = 0; j < bands; j += 1) {
    const { r, g, b } = (() => {
      const [rr, gg, bb] = hexToRgb(j % 2 === 0 ? shadeHex(hex, 0.16) : shadeHex(hex, 0.3));
      return { r: rr, g: gg, b: bb };
    })();
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.16)`;
    ctx.fillRect(0, j * h + 1.2, size, 1.5);
    ctx.fillStyle = rgba(shadeHex(hex, -0.3), 0.2);
    ctx.fillRect(0, (j + 1) * h - 1.3, size, 1.3);
  }
  for (let i = 0; i < 720; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 10, 40);
    wrapped(ctx, size, x, y, 44, () => {
      ctx.strokeStyle = rgba(rnd() < 0.5 ? shadeHex(hex, 0.3) : shadeHex(hex, -0.28), 0.08);
      ctx.lineWidth = rand(rnd, 0.6, 1.2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length, y + rand(rnd, -0.8, 0.8));
      ctx.stroke();
    });
  }
  // Soft yarn fuzz across band borders.
  for (let j = 0; j <= bands; j += 1) {
    const y = j * h;
    for (let k = 0; k < 26; k += 1) {
      const x = rnd() * size;
      const len = rand(rnd, 3, 11);
      ctx.strokeStyle = rgba(rnd() < 0.5 ? shadeHex(hex, 0.26) : shadeHex(hex, -0.23), 0.2);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y - len / 2 + rand(rnd, -1, 1));
      ctx.lineTo(x + rand(rnd, -1.5, 1.5), y + len / 2);
      ctx.stroke();
    }
  }
  addGrain(ctx, size, rnd, 5);
}

function thickStripeTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  const bands = 4;
  const h = size / bands;
  const bandShifts = [0.15, -0.06, 0.06, -0.17];
  for (let j = 0; j < bands; j += 1) {
    ctx.fillStyle = shadeHex(hex, bandShifts[j]);
    ctx.fillRect(0, j * h, size, h + 0.6);
  }
  softMottle(ctx, size, hex, rnd, 28, 0.07);
  for (let j = 0; j <= bands; j += 1) {
    const y = j * h;
    ctx.fillStyle = rgba(shadeHex(hex, -0.35), 0.14);
    ctx.fillRect(0, y - 1, size, 2);
    for (let k = 0; k < 42; k += 1) {
      const x = rnd() * size;
      const len = rand(rnd, 4, 15);
      ctx.strokeStyle = rgba(shadeHex(hex, rnd() < 0.5 ? 0.35 : -0.28), 0.2);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y - len / 2);
      ctx.lineTo(x + rand(rnd, 2, 8), y + len / 2);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 1100; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 8, 38);
    wrapped(ctx, size, x, y, 44, () => {
      ctx.strokeStyle = rgba(rnd() < 0.5 ? shadeHex(hex, 0.34) : shadeHex(hex, -0.3), 0.09);
      ctx.lineWidth = rand(rnd, 0.7, 1.4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + length * 0.5, y + rand(rnd, -2, 2), x + length, y + rand(rnd, -0.8, 0.8));
      ctx.stroke();
    });
  }
  addGrain(ctx, size, rnd, 5);
}

function weaveTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, shadeHex(hex, -0.19));
  softMottle(ctx, size, hex, rnd, 26, 0.06);
  const cells = 8;
  const cell = size / cells;
  const gap = 2.4;
  const light = shadeHex(hex, 0.3);
  const base = shadeHex(hex, 0.05);
  const dark = shadeHex(hex, -0.19);
  for (let j = 0; j < cells; j += 1) {
    for (let i = 0; i < cells; i += 1) {
      const horizontal = (i + j) % 2 === 0;
      const x0 = i * cell + gap;
      const y0 = j * cell + gap;
      const w = cell - gap * 2;
      const h = cell - gap * 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x0, y0, w, h, 6.5);
      ctx.clip();
      const grad = horizontal
        ? ctx.createLinearGradient(0, y0, 0, y0 + h)
        : ctx.createLinearGradient(x0, 0, x0 + w, 0);
      grad.addColorStop(0, dark);
      grad.addColorStop(0.22, base);
      grad.addColorStop(0.5, light);
      grad.addColorStop(0.72, base);
      grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, w, h);
      // Fine threads running along each woven strip.
      for (let k = 0; k < 8; k += 1) {
        const offset = (k + 0.5) / 8;
        ctx.strokeStyle = rgba(k % 2 === 0 ? shadeHex(hex, 0.42) : shadeHex(hex, -0.38), 0.16);
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        if (horizontal) {
          const yy = y0 + h * offset;
          ctx.moveTo(x0, yy);
          ctx.lineTo(x0 + w, yy + rand(rnd, -0.5, 0.5));
        } else {
          const xx = x0 + w * offset;
          ctx.moveTo(xx, y0);
          ctx.lineTo(xx + rand(rnd, -0.5, 0.5), y0 + h);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  addGrain(ctx, size, rnd, 6);
}

function grainTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, shadeHex(hex, -0.09));
  softMottle(ctx, size, hex, rnd, 38, 0.08);
  const light = shadeHex(hex, 0.32);
  const mid = shadeHex(hex, 0.15);
  const dark = shadeHex(hex, -0.28);
  // Bouclé knots: a shadow body, a loop stroke and a tiny specular arc.
  for (let i = 0; i < 470; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = rand(rnd, 3.2, 6.8);
    const start = rnd() * Math.PI * 2;
    const bright = rnd() < 0.64;
    wrapped(ctx, size, x, y, 12, () => {
      ctx.fillStyle = rgba(dark, 0.11);
      ctx.beginPath();
      ctx.ellipse(x + 1.1, y + 1.7, r * 0.9, r * 0.7, start, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(bright ? light : dark, bright ? 0.38 : 0.26);
      ctx.lineWidth = rand(rnd, 1.3, 2.1);
      ctx.beginPath();
      ctx.arc(x, y, r, start, start + Math.PI * 1.45);
      ctx.stroke();
      ctx.strokeStyle = rgba(mid, 0.24);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(x + 0.5, y + 0.7, r * 0.62, start + Math.PI * 0.15, start + Math.PI * 0.85);
      ctx.stroke();
    });
  }
  addGrain(ctx, size, rnd, 6);
}

function heatherTexture(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, hex);
  softMottle(ctx, size, hex, rnd, 42, 0.13);
  const light = shadeHex(hex, 0.36);
  const dark = shadeHex(hex, -0.34);
  const warm = mixHex(hex, rotateHue(hex, 24), 0.45);
  const cool = mixHex(hex, rotateHue(hex, -26), 0.4);
  const palette = [
    { color: light, weight: 0.25 },
    { color: dark, weight: 0.25 },
    { color: warm, weight: 0.17 },
    { color: cool, weight: 0.17 },
    { color: shadeHex(hex, 0.1), weight: 0.16 },
  ];
  const pick = (): string => {
    let v = rnd();
    for (const p of palette) {
      if (v < p.weight) return p.color;
      v -= p.weight;
    }
    return light;
  };
  for (let i = 0; i < 1900; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 5, 17);
    const angle = rnd() * Math.PI;
    const bend = rand(rnd, -2.2, 2.2);
    wrapped(ctx, size, x, y, 20, () => {
      ctx.strokeStyle = rgba(pick(), rand(rnd, 0.2, 0.42));
      ctx.lineWidth = rand(rnd, 0.8, 1.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(angle) * length * 0.5 - Math.sin(angle) * bend,
        y + Math.sin(angle) * length * 0.5 + Math.cos(angle) * bend,
        x + Math.cos(angle) * length,
        y + Math.sin(angle) * length,
      );
      ctx.stroke();
    });
  }
  addGrain(ctx, size, rnd, 8);
}

const RENDERERS: Record<
  TextureId,
  (ctx: Ctx, size: number, hex: string, rnd: () => number) => void
> = {
  solid: solidTexture,
  shortPile: shortPileTexture,
  longPile: longPileTexture,
  fineStripe: fineStripeTexture,
  thickStripe: thickStripeTexture,
  weave: weaveTexture,
  grain: grainTexture,
  heather: heatherTexture,
};

/** Procedural, deterministic tile — identical inputs always produce identical pixels. */
export function renderTextureTile(
  colorHex: string,
  textureId: TextureId,
  size = TILE_SIZE,
): HTMLCanvasElement {
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('浏览器无法创建 2D 纹理画布。');
  const rnd = seeded(stringSeed(`${colorHex.toLowerCase()}|${textureId}`));
  const hex = colorHex.toUpperCase();
  RENDERERS[textureId](ctx, size, hex, rnd);
  return canvas;
}

export function getTextureCanvas(
  colorHex: string,
  textureId: TextureId,
  rotation: Rotation = 0,
): HTMLCanvasElement {
  const hex = colorHex.toUpperCase();
  const baseKey = `${hex}|${textureId}`;
  let base = baseCache.get(baseKey);
  if (!base) {
    base = renderTextureTile(hex, textureId, TILE_SIZE);
    baseCache.set(baseKey, base);
  }
  const effectiveRotation = TEXTURE_MAP[textureId]?.directional ? rotation : 0;
  if (effectiveRotation === 0) return base;
  const orientedKey = `${baseKey}|${effectiveRotation}`;
  let oriented = orientedCache.get(orientedKey);
  if (!oriented) {
    oriented = createCanvas(TILE_SIZE);
    const ctx = oriented.getContext('2d');
    if (!ctx) throw new Error('浏览器无法创建旋转纹理画布。');
    ctx.translate(TILE_SIZE / 2, TILE_SIZE / 2);
    ctx.rotate((effectiveRotation * Math.PI) / 180);
    ctx.drawImage(base, -TILE_SIZE / 2, -TILE_SIZE / 2);
    orientedCache.set(orientedKey, oriented);
  }
  return oriented;
}

export function getTextureDataUrl(
  colorHex: string,
  textureId: TextureId,
  rotation: Rotation = 0,
): string {
  const hex = colorHex.toUpperCase();
  const effectiveRotation = TEXTURE_MAP[textureId]?.directional ? rotation % 360 : 0;
  const key = `${hex}|${textureId}|${effectiveRotation}`;
  let url = dataUrlCache.get(key);
  if (!url) {
    url = getTextureCanvas(hex, textureId, effectiveRotation as Rotation).toDataURL('image/jpeg', 0.92);
    dataUrlCache.set(key, url);
  }
  return url;
}

export function textureCacheSize(): number {
  return baseCache.size + orientedCache.size;
}

export function clearTextureCache(): void {
  baseCache.clear();
  orientedCache.clear();
  dataUrlCache.clear();
}
