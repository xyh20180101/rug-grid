import { effectiveDesign } from './design';
import { findColor, normalizeMaterial, TEXTURE_MAP } from './materials';
import {
  packingKindForPiece,
  packCutItems,
  patternPieceLabel,
} from './packing';
import type { PackingItem } from './packing';
import type {
  MaterialSpec,
  Project,
  PurchaseGroup,
  PurchaseReport,
  Rotation,
} from './types';

interface GroupAccumulator {
  material: MaterialSpec;
  textureRotations: Rotation[];
  fullCount: number;
  cutCount: number;
  usedTiles: number;
  items: PackingItem[];
}

/**
 * True 2D cutting-stock calculation. Complete tiles are counted directly; every cut
 * piece of a material enters the stock packer separately. Purchase counts never come
 * from total area divided by tile area.
 */
export function calculatePurchaseReport(project: Project): PurchaseReport {
  const design = effectiveDesign(project);
  const byKey = new Map<string, GroupAccumulator>();

  for (const piece of design.pieces) {
    if (!piece.material) continue;
    const material = normalizeMaterial(piece.material);
    // Purchasable stock is identified by colour + texture. Directional pieces with
    // different desired axes can share stock when the grain trial proves a fit.
    const key = `${material.colorId}|${material.textureId}`;
    let acc = byKey.get(key);
    if (!acc) {
      acc = { material, textureRotations: [], fullCount: 0, cutCount: 0, usedTiles: 0, items: [] };
      byKey.set(key, acc);
    }
    if (!acc.textureRotations.includes(material.texRotation)) {
      acc.textureRotations.push(material.texRotation);
    }
    acc.usedTiles += piece.area;
    if (piece.kind === 'full') {
      acc.fullCount += 1;
      continue;
    }
    acc.cutCount += 1;
    const kind = packingKindForPiece(piece.source, piece.stateRegion);
    const baseLabel = patternPieceLabel(piece.source, piece.stateRegion);
    let label = `${baseLabel} · ${piece.cellKey}`;
    if (piece.kind === 'fragment') {
      label = `边缘/禁铺裁片 · ${piece.cellKey} · 占整块 ${Math.round(piece.area * 100)}%`;
    }
    acc.items.push({
      id: piece.id,
      label,
      kind,
      area: piece.area,
      shape: piece.shape,
      directional: TEXTURE_MAP[material.textureId].directional,
      texQuarter: material.texRotation / 90,
    });
  }

  const groups: PurchaseGroup[] = [];
  let totalFull = 0;
  let totalCut = 0;
  let totalUsed = 0;
  let totalNoReuse = 0;
  let totalReuse = 0;
  let totalWaste = 0;

  for (const [key, acc] of byKey) {
    const cutBins = packCutItems(acc.items).map((bin, index) => ({
      ...bin,
      id: `${key}#${index + 1}`,
      index: index + 1,
    }));
    const reuseTiles = acc.fullCount + cutBins.length;
    const noReuseTiles = acc.fullCount + acc.cutCount;
    const wasteTiles = Math.max(0, reuseTiles - acc.usedTiles);
    groups.push({
      key,
      material: acc.material,
      textureRotations: acc.textureRotations.slice().sort((a, b) => a - b),
      fullCount: acc.fullCount,
      cutCount: acc.cutCount,
      usedTiles: acc.usedTiles,
      noReuseTiles,
      reuseTiles,
      wasteTiles,
      cutBins,
    });
    totalFull += acc.fullCount;
    totalCut += acc.cutCount;
    totalUsed += acc.usedTiles;
    totalNoReuse += noReuseTiles;
    totalReuse += reuseTiles;
    totalWaste += wasteTiles;
  }

  return {
    groups,
    totals: {
      fullCount: totalFull,
      cutCount: totalCut,
      usedTiles: totalUsed,
      noReuseTiles: totalNoReuse,
      reuseTiles: totalReuse,
      wasteTiles: Math.max(0, totalWaste),
    },
    tileAreaCm2: design.tileAreaCm2,
  };
}

export interface LossAllowance {
  lossRate: number;
  perGroup: Record<string, { base: number; recommended: number; added: number }>;
  baseTotal: number;
  recommendedTotal: number;
  addedTotal: number;
}

export function addLossAllowance(report: PurchaseReport, lossRate: number): LossAllowance {
  const rate = Math.max(0, Math.min(0.5, Number.isFinite(lossRate) ? lossRate : 0.05));
  const perGroup: LossAllowance['perGroup'] = {};
  let recommendedTotal = 0;
  let baseTotal = 0;
  for (const group of report.groups) {
    const base = group.reuseTiles;
    const recommended = base <= 0 ? 0 : rate === 0 ? base : Math.ceil(base * (1 + rate) - 1e-9);
    perGroup[group.key] = { base, recommended, added: recommended - base };
    recommendedTotal += recommended;
    baseTotal += base;
  }
  return {
    lossRate: rate,
    perGroup,
    baseTotal,
    recommendedTotal,
    addedTotal: recommendedTotal - baseTotal,
  };
}

export function tileAreaM2(project: Project): number {
  return (project.room.tileSizeCm * project.room.tileSizeCm) / 10000;
}

export function purchaseCsv(
  project: Project,
  report: PurchaseReport,
  lossRate: number,
): string {
  const allowance = addLossAllowance(report, lossRate);
  const areaFactor = tileAreaM2(project);
  const header = [
    '颜色',
    '色值',
    '纹理',
    '纹理方向',
    '完整地毯数量',
    '裁切片数量',
    '实际使用面积(㎡)',
    '不考虑余料复用采购数量',
    '考虑余料复用预计采购数量',
    '剩余材料面积(㎡)',
    '材料利用率(%)',
    '损耗预留比例(%)',
    '最终建议采购数量',
  ];
  const rows = report.groups.map((group) => {
    const m = group.material;
    const hex = findColor(project, m.colorId).hex;
    const texture = TEXTURE_MAP[m.textureId];
    const direction = texture.directional
      ? group.textureRotations.map((r) => `${r}°`).join(' / ')
      : '无方向';
    const usedArea = group.usedTiles * areaFactor;
    const purchasedArea = group.reuseTiles * areaFactor;
    const wasteArea = group.wasteTiles * areaFactor;
    const utilization = purchasedArea > 0 ? (usedArea / purchasedArea) * 100 : 0;
    return [
      findColor(project, m.colorId).name,
      hex,
      texture.name,
      direction,
      group.fullCount,
      group.cutCount,
      usedArea.toFixed(3),
      group.noReuseTiles,
      group.reuseTiles,
      wasteArea.toFixed(3),
      utilization.toFixed(1),
      (allowance.lossRate * 100).toFixed(1),
      allowance.perGroup[group.key]?.recommended ?? 0,
    ];
  });
  const totalUsed = report.totals.usedTiles * areaFactor;
  const totalPurchased = report.totals.reuseTiles * areaFactor;
  const totalWaste = report.totals.wasteTiles * areaFactor;
  const totalUtil = totalPurchased > 0 ? (totalUsed / totalPurchased) * 100 : 0;
  rows.push([
    '合计',
    '',
    '',
    '',
    report.totals.fullCount,
    report.totals.cutCount,
    totalUsed.toFixed(3),
    report.totals.noReuseTiles,
    report.totals.reuseTiles,
    totalWaste.toFixed(3),
    totalUtil.toFixed(1),
    (allowance.lossRate * 100).toFixed(1),
    allowance.recommendedTotal,
  ]);
  const encode = (value: string | number) => {
    const s = String(value);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\ufeff${[header, ...rows].map((row) => row.map(encode).join(',')).join('\r\n')}\r\n`;
}
