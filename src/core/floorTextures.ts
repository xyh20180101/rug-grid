import {
  mixHex,
  rgba,
  rotateHue,
  shadeHex,
} from './materials';
import type { FloorTextureId } from './types';

const TILE_SIZE = 512;
export const FLOOR_PREVIEW_SIZE = 192;
const TAU = Math.PI * 2;
const baseCache = new Map<string, HTMLCanvasElement>();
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
  count: number,
  spread: number,
  radiusRange: [number, number] = [38, 112],
): void {
  for (let i = 0; i < count; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const radius = rand(rnd, radiusRange[0], radiusRange[1]);
    const delta = (rnd() - 0.5) * 2 * spread;
    const color = shadeHex(hex, delta);
    wrapped(ctx, size, x, y, radius, () => {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, rgba(color, 0.14));
      gradient.addColorStop(0.5, rgba(color, 0.06));
      gradient.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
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

function solidFloor(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, hex);
  softMottle(ctx, size, hex, rnd, 26, 0.065, [42, 120]);
  addGrain(ctx, size, rnd, 6);
}

interface WoodStroke {
  x: number;
  y: number;
  length: number;
  bend: number;
  width: number;
  color: string;
  alpha: number;
}

function makeWoodStrokes(
  x: number,
  y: number,
  width: number,
  height: number,
  hex: string,
  rnd: () => number,
  count: number,
): WoodStroke[] {
  const strokes: WoodStroke[] = [];
  for (let i = 0; i < count; i += 1) {
    const light = rnd() < 0.5;
    strokes.push({
      x: x + rnd() * width * 0.72,
      y: y + 3 + rnd() * Math.max(1, height - 6),
      length: rand(rnd, width * 0.16, width * 0.58),
      bend: rand(rnd, -4.5, 4.5),
      width: rand(rnd, 0.6, 1.7),
      color: shadeHex(hex, light ? rand(rnd, 0.18, 0.32) : rand(rnd, -0.34, -0.2)),
      alpha: rand(rnd, 0.07, 0.2),
    });
  }
  return strokes;
}

function drawClippedWood(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  hex: string,
  seedValue: number,
  horizontal: boolean,
  wrapSize: number | null = TILE_SIZE,
): void {
  const rnd = seeded(seedValue);
  const tone = rand(rnd, -0.095, 0.095);
  const color = shadeHex(hex, tone);
  const strokes = makeWoodStrokes(x, y, width, height, hex, rnd, horizontal ? 30 : 16);
  const knots = Array.from({ length: rnd() < 0.55 ? 1 : 0 }, () => ({
    x: x + rand(rnd, width * 0.15, width * 0.85),
    y: y + rand(rnd, height * 0.25, height * 0.75),
    rx: rand(rnd, 5, 13),
    ry: rand(rnd, 2.2, 4.6),
    angle: rand(rnd, -0.3, 0.3),
  }));

  const shifts = wrapSize === null ? [0] : [-wrapSize, 0, wrapSize];
  for (const dx of shifts) {
    if (wrapSize !== null && (x + dx + width <= 0 || x + dx >= wrapSize)) continue;
    ctx.save();
    ctx.translate(dx, 0);
    ctx.beginPath();
    ctx.rect(x + 1.2, y + 1, width - 2.4, height - 2);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
    ctx.beginPath();
    const gradient = horizontal
      ? ctx.createLinearGradient(0, y, 0, y + height)
      : ctx.createLinearGradient(x, 0, x + width, 0);
    gradient.addColorStop(0, 'rgba(255, 250, 238, 0.09)');
    gradient.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
    gradient.addColorStop(1, 'rgba(25, 18, 12, 0.07)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, width, height);
    ctx.lineCap = 'round';
    for (const stroke of strokes) {
      ctx.strokeStyle = rgba(stroke.color, stroke.alpha);
      ctx.lineWidth = stroke.width;
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(stroke.x, stroke.y);
        ctx.bezierCurveTo(
          stroke.x + stroke.length * 0.3,
          stroke.y + stroke.bend,
          stroke.x + stroke.length * 0.68,
          stroke.y - stroke.bend,
          stroke.x + stroke.length,
          stroke.y + stroke.bend * 0.3,
        );
      } else {
        ctx.moveTo(stroke.y, stroke.x);
        ctx.bezierCurveTo(
          stroke.y + stroke.bend,
          stroke.x + stroke.length * 0.3,
          stroke.y - stroke.bend,
          stroke.x + stroke.length * 0.68,
          stroke.y + stroke.bend * 0.3,
          stroke.x + stroke.length,
        );
      }
      ctx.stroke();
    }
    for (const knot of knots) {
      ctx.save();
      ctx.translate(knot.x, knot.y);
      ctx.rotate(knot.angle);
      ctx.fillStyle = rgba(shadeHex(hex, -0.36), 0.17);
      ctx.beginPath();
      ctx.ellipse(0, 0, knot.rx, knot.ry, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(shadeHex(hex, -0.4), 0.24);
      ctx.lineWidth = 1.2;
      for (const scale of [0.5, 0.92]) {
        ctx.beginPath();
        ctx.ellipse(0, 0, knot.rx * scale, knot.ry * scale, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

function woodPlankFloor(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, mixHex(hex, '#2B2017', 0.42));
  const rows = 8;
  const rowHeight = size / rows;
  const plankLength = size / 2;
  for (let row = 0; row < rows; row += 1) {
    const y = row * rowHeight;
    const offset = row % 2 === 0 ? 0 : plankLength / 2;
    for (let k = 0; k <= 1; k += 1) {
      const x = offset + k * plankLength;
      const seedValue = stringSeed(`plank|${row}|${k}|${hex}`) ^ Math.floor(rnd() * 0x7fffffff);
      drawClippedWood(ctx, x, y, plankLength, rowHeight, hex, seedValue, true, size);
      // End joints at each plank start, with a fine highlight beside the shadow.
      for (const dx of [-size, 0, size]) {
        if (x + dx < -2 || x + dx > size + 2) continue;
        ctx.fillStyle = 'rgba(35, 25, 17, 0.36)';
        ctx.fillRect(x + dx - 0.9, y + 1, 1.8, rowHeight - 1);
        ctx.fillStyle = 'rgba(255, 247, 231, 0.09)';
        ctx.fillRect(x + dx + 1, y + 2, 1, rowHeight - 3);
      }
    }
    ctx.fillStyle = 'rgba(32, 23, 16, 0.36)';
    ctx.fillRect(0, y - 0.8, size, 1.6);
    ctx.fillStyle = 'rgba(255, 247, 233, 0.1)';
    ctx.fillRect(0, y + 1, size, 1);
  }
  softMottle(ctx, size, hex, rnd, 14, 0.08, [70, 180]);
  addGrain(ctx, size, rnd, 5);
}

function drawHerringboneQuadrant(hex: string, baseSeed: number, size: number): HTMLCanvasElement {
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d')!;
  fillBase(ctx, size, shadeHex(hex, -0.08));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  ctx.clip();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(Math.PI / 4);
  const strip = size * (43 / 256);
  const plankLength = size * (152 / 256);
  const reach = size * 0.74;
  const rowLimit = Math.ceil(reach / strip) + 1;
  const columnLimit = Math.ceil(reach / plankLength) + 1;
  for (let iy = -rowLimit; iy <= rowLimit; iy += 1) {
    const y = iy * strip;
    const offset = iy % 2 === 0 ? 0 : plankLength / 2;
    for (let ix = -columnLimit; ix <= columnLimit; ix += 1) {
      const x = offset + ix * plankLength;
      const seedValue = baseSeed ^ Math.imul(iy + 11, 374761393) ^ Math.imul(ix + 13, 668265263);
      drawClippedWood(ctx, x, y, plankLength, strip, hex, seedValue, true, null);
    }
  }
  ctx.restore();
  return canvas;
}

function herringboneFloor(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, shadeHex(hex, -0.12));
  const half = size / 2;
  const quadrant = drawHerringboneQuadrant(hex, stringSeed(`herringbone|${hex}`), half);
  ctx.drawImage(quadrant, 0, 0, half, half);
  ctx.save();
  ctx.translate(size, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(quadrant, 0, 0, half, half);
  ctx.restore();
  ctx.save();
  ctx.translate(0, size);
  ctx.scale(1, -1);
  ctx.drawImage(quadrant, 0, 0, half, half);
  ctx.restore();
  ctx.save();
  ctx.translate(size, size);
  ctx.scale(-1, -1);
  ctx.drawImage(quadrant, 0, 0, half, half);
  ctx.restore();
  // Soft panel joints make the mirror blocks read as a deliberate parquet pattern.
  ctx.fillStyle = 'rgba(34, 24, 17, 0.2)';
  ctx.fillRect(0, half - 0.8, size, 1.6);
  ctx.fillRect(half - 0.8, 0, 1.6, size);
  ctx.fillStyle = 'rgba(255, 248, 234, 0.07)';
  ctx.fillRect(0, half + 1, size, 1);
  ctx.fillRect(half + 1, 0, 1, size);
  softMottle(ctx, size, hex, rnd, 16, 0.08, [60, 170]);
  addGrain(ctx, size, rnd, 5);
}

function tileFloor(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  const count = 4;
  const cell = size / count;
  const grout = 5.5;
  fillBase(ctx, size, mixHex(hex, '#211C18', 0.55));
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      const x = col * cell;
      const y = row * cell;
      const tileRnd = seeded(stringSeed(`tile|${row}|${col}|${hex}`));
      const tone = rand(tileRnd, -0.055, 0.07);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x + grout / 2, y + grout / 2, cell - grout, cell - grout, 5);
      ctx.clip();
      ctx.fillStyle = shadeHex(hex, tone);
      ctx.fillRect(x, y, cell, cell);
      const gradient = ctx.createLinearGradient(x, y, x + cell, y + cell);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
      gradient.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
      gradient.addColorStop(1, 'rgba(28, 23, 18, 0.08)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x, y, cell, cell);
      for (let i = 0; i < 4; i += 1) {
        const sx = x + tileRnd() * cell;
        const sy = y + tileRnd() * cell;
        ctx.strokeStyle = rgba(tileRnd() < 0.55 ? shadeHex(hex, 0.32) : shadeHex(hex, -0.28), 0.1);
        ctx.lineWidth = rand(tileRnd, 0.8, 2.1);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(
          sx + rand(tileRnd, -25, 40),
          sy + rand(tileRnd, -30, 35),
          sx + rand(tileRnd, 20, 70),
          sy + rand(tileRnd, -30, 30),
          sx + rand(tileRnd, 30, 95),
          sy + rand(tileRnd, -25, 45),
        );
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255, 252, 244, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x + grout / 2 + 0.7, y + grout / 2 + 0.7, cell - grout - 1.4, cell - grout - 1.4, 4);
      ctx.stroke();
    }
  }
  // Fine grit on the grout so the joints do not look purely vector-sharp.
  softMottle(ctx, size, hex, rnd, 10, 0.06, [45, 110]);
  addGrain(ctx, size, rnd, 5);
}

function terrazzoFloor(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, hex);
  softMottle(ctx, size, hex, rnd, 34, 0.11, [38, 100]);
  const chipColors = [
    shadeHex(hex, 0.5),
    shadeHex(hex, 0.28),
    shadeHex(hex, -0.3),
    shadeHex(hex, -0.46),
    mixHex(rotateHue(hex, 26), '#FFFFFF', 0.3),
    mixHex(rotateHue(hex, -32), '#F5EFE4', 0.3),
    '#EAE3D8',
    '#55524C',
  ];
  const densityScale = Math.max(0.35, (size * size) / (TILE_SIZE * TILE_SIZE));
  const layer = (count: number, minR: number, maxR: number) => {
    const scaledCount = Math.max(8, Math.round(count * densityScale));
    for (let i = 0; i < scaledCount; i += 1) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = rand(rnd, minR, maxR);
      const sides = 5 + Math.floor(rnd() * 3);
      const rotation = rnd() * TAU;
      const vertices = Array.from({ length: sides }, (_, k) => ({
        angle: rotation + (k / sides) * TAU + rand(rnd, -0.16, 0.16),
        radius: r * rand(rnd, 0.72, 1.15),
      }));
      const color = chipColors[Math.floor(rnd() * chipColors.length)];
      const alpha = rand(rnd, 0.68, 0.88);
      wrapped(ctx, size, x, y, r * 1.25, () => {
        ctx.beginPath();
        vertices.forEach((vertex, k) => {
          const px = x + Math.cos(vertex.angle) * vertex.radius;
          const py = y + Math.sin(vertex.angle) * vertex.radius;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = rgba(color, alpha);
        ctx.fill();
        if (r > 7) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      });
    }
  };
  layer(82, 9, 16);
  layer(220, 4, 9);
  layer(520, 1.2, 3.6);
  addGrain(ctx, size, rnd, 7);
}

function concreteFloor(ctx: Ctx, size: number, hex: string, rnd: () => number): void {
  fillBase(ctx, size, hex);
  softMottle(ctx, size, hex, rnd, 32, 0.17, [80, 190]);
  softMottle(ctx, size, hex, rnd, 48, 0.09, [18, 56]);
  const strokeCount = Math.max(80, Math.round(900 * (size * size) / (TILE_SIZE * TILE_SIZE)));
  for (let i = 0; i < strokeCount; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const length = rand(rnd, 6, 32);
    const angle = rnd() * Math.PI;
    wrapped(ctx, size, x, y, 35, () => {
      ctx.strokeStyle = rgba(rnd() < 0.5 ? shadeHex(hex, 0.32) : shadeHex(hex, -0.32), 0.055);
      ctx.lineWidth = rand(rnd, 0.6, 1.2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    });
  }
  addGrain(ctx, size, rnd, 9);
}

const RENDERERS: Record<FloorTextureId, (ctx: Ctx, size: number, hex: string, rnd: () => number) => void> = {
  solid: solidFloor,
  woodPlank: woodPlankFloor,
  herringbone: herringboneFloor,
  tile: tileFloor,
  terrazzo: terrazzoFloor,
  concrete: concreteFloor,
};

/** Deterministic 512px procedural floor tile; no external textures are loaded. */
export function renderFloorTexture(
  colorHex: string,
  textureId: FloorTextureId,
  size = TILE_SIZE,
): HTMLCanvasElement {
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('浏览器无法创建地板纹理画布。');
  const hex = colorHex.toUpperCase();
  const rnd = seeded(stringSeed(`floor|${hex}|${textureId}`));
  RENDERERS[textureId](ctx, size, hex, rnd);
  return canvas;
}

export function getFloorTextureCanvas(
  colorHex: string,
  textureId: FloorTextureId,
  size = TILE_SIZE,
): HTMLCanvasElement {
  const hex = colorHex.toUpperCase();
  const key = `${hex}|${textureId}|${size}`;
  let canvas = baseCache.get(key);
  if (!canvas) {
    canvas = renderFloorTexture(hex, textureId, size);
    baseCache.set(key, canvas);
  }
  return canvas;
}

export function getFloorTextureDataUrl(
  colorHex: string,
  textureId: FloorTextureId,
  size = FLOOR_PREVIEW_SIZE,
): string {
  const hex = colorHex.toUpperCase();
  const key = `${hex}|${textureId}|${size}`;
  let url = dataUrlCache.get(key);
  if (!url) {
    const full = getFloorTextureCanvas(hex, textureId);
    if (size === TILE_SIZE) {
      url = full.toDataURL('image/jpeg', 0.91);
    } else {
      const preview = createCanvas(size);
      const ctx = preview.getContext('2d');
      if (!ctx) throw new Error('浏览器无法创建地板预览画布。');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(full, 0, 0, size, size);
      url = preview.toDataURL('image/jpeg', 0.91);
    }
    dataUrlCache.set(key, url);
  }
  return url;
}
