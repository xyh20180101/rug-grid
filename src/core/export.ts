import { effectiveDesign, pieceShapeInRoom } from './design';
import { shapeToSvgPath } from './geometry';
import {
  findColor,
  materialKey,
  normalizeMaterial,
  TEXTURE_MAP,
} from './materials';
import { getTextureDataUrl } from './texture';
import type { MaterialSpec, Project, PurchaseReport } from './types';
import { purchaseCsv } from './purchase';

export function safeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return (cleaned || '织格设计').slice(0, 70);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(
  text: string,
  filename: string,
  mime: string,
  includeBom = false,
): void {
  const parts = includeBom ? [new Uint8Array([0xef, 0xbb, 0xbf]), text.replace(/^\ufeff/, '')] : [text];
  downloadBlob(new Blob(parts, { type: `${mime};charset=utf-8` }), filename);
}

export function downloadProjectJson(project: Project, json: string): void {
  downloadText(json, `${safeFileName(project.name)}.zhige.json`, 'application/json');
}

export function downloadPurchaseCsv(project: Project, report: PurchaseReport, lossRate: number): void {
  const csv = purchaseCsv(project, report, lossRate).replace(/^\ufeff/, '');
  downloadText(csv, `${safeFileName(project.name)}-采购清单.csv`, 'text/csv', true);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds a standalone vector render of the whole room, including embedded procedural
 * texture tiles. Used both for the high-resolution PNG and as a fallback SVG download.
 */
export function buildDesignSvg(project: Project, widthPx: number, heightPx: number): string {
  const design = effectiveDesign(project);
  const { room } = project;
  const tile = room.tileSizeCm;
  const px = ((room.offsetX % tile) + tile) % tile;
  const py = ((room.offsetY % tile) + tile) % tile;
  const materialsByKey = new Map<string, MaterialSpec>();
  for (const piece of design.pieces) {
    if (!piece.material) continue;
    const material = normalizeMaterial(piece.material);
    materialsByKey.set(materialKey(material), material);
  }
  const prefix = 'zgexport';
  const defs: string[] = [];
  for (const raw of materialsByKey.values()) {
    const m = normalizeMaterial(raw);
    const color = findColor(project, m.colorId);
    const url = getTextureDataUrl(color.hex, m.textureId, 0);
    const id = `${prefix}-${m.colorId.replace(/[^a-zA-Z0-9_-]/g, '_')}-${m.textureId}-${m.texRotation}`;
    const directional = TEXTURE_MAP[m.textureId].directional;
    defs.push(
      `<pattern id="${id}" width="${tile}" height="${tile}" x="${px}" y="${py}" patternUnits="userSpaceOnUse"${
        directional && m.texRotation ? ` patternTransform="rotate(${m.texRotation})"` : ''
      }><image href="${url}" x="0" y="0" width="${tile}" height="${tile}" preserveAspectRatio="none"/></pattern>`,
    );
  }
  const pieces: string[] = [];
  for (const piece of design.pieces) {
    if (!piece.material) continue;
    const m = normalizeMaterial(piece.material);
    const id = `${prefix}-${m.colorId.replace(/[^a-zA-Z0-9_-]/g, '_')}-${m.textureId}-${m.texRotation}`;
    pieces.push(
      `<path d="${shapeToSvgPath(pieceShapeInRoom(piece, room), 4)}" fill="url(#${id})" stroke="url(#${id})" stroke-width="0.28" stroke-linejoin="round"/>`,
    );
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${room.widthCm} ${room.heightCm}">`,
    `<title>${escapeXml(project.name)} · 2D 拼花效果图</title>`,
    `<desc>织格 ZHIGE 导出 · ${room.widthCm} × ${room.heightCm} cm · 单块 ${tile} cm</desc>`,
    `<defs>${defs.join('')}</defs>`,
    `<rect width="${room.widthCm}" height="${room.heightCm}" fill="#D8D6CE"/>`,
    ...pieces,
    '</svg>',
  ].join('');
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法渲染高清效果图，请稍后重试。'));
    };
    image.src = url;
  });
}

export async function exportDesignPng(project: Project): Promise<'png' | 'svg'> {
  const { widthCm, heightCm } = project.room;
  const scale = Math.max(2, Math.min(10, 2800 / Math.max(widthCm, heightCm)));
  const width = Math.max(1, Math.round(widthCm * scale));
  const height = Math.max(1, Math.round(heightCm * scale));
  const svg = buildDesignSvg(project, width, height);
  let image: HTMLImageElement;
  try {
    image = await loadSvgImage(svg);
  } catch (error) {
    // If SVG rasterisation is blocked by the browser, still deliver the vector export.
    downloadText(svg, `${safeFileName(project.name)}-2D.svg`, 'image/svg+xml');
    void error;
    return 'svg';
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器无法创建导出画布。');
  ctx.drawImage(image, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('高清效果图生成失败，请重试。');
  downloadBlob(blob, `${safeFileName(project.name)}-2D高清图.png`);
  return 'png';
}

export function exportDesignSvgFile(project: Project): void {
  const { widthCm, heightCm } = project.room;
  const width = Math.round(widthCm * 4);
  const height = Math.round(heightCm * 4);
  downloadText(buildDesignSvg(project, width, height), `${safeFileName(project.name)}-2D.svg`, 'image/svg+xml');
}
