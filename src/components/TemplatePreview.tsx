import { useMemo } from 'react';
import { PATTERNS, rotateShape, scaleShape, shapeToSvgPath, translateShape } from '../core/geometry';
import { COLOR_MAP, TEMPLATE_PALETTES } from '../core/materials';
import { cellKey, gridBounds } from '../core/room';
import { buildTemplateDraft } from '../core/templates';
import type { TemplateId } from '../core/templates';

/**
 * Lightweight schematic preview for the template picker: the same template builder
 * and rotation geometry as the real design, with flat palette fills to keep the
 * picker instant on phones.
 */
export function TemplatePreview({
  templateId,
  paletteId,
  className = '',
}: {
  templateId: TemplateId;
  paletteId: string;
  className?: string;
}) {
  const cols = 4;
  const rows = 3;
  const tile = 40;
  const room = useMemo(
    () => ({
      widthCm: cols * tile,
      heightCm: rows * tile,
      tileSizeCm: tile,
      offsetX: 0,
      offsetY: 0,
      keepouts: [],
    }),
    [],
  );
  const draft = useMemo(
    () => buildTemplateDraft({ room, customColors: [] }, templateId, paletteId),
    [room, templateId, paletteId],
  );
  const palette = TEMPLATE_PALETTES.find((p) => p.id === paletteId) ?? TEMPLATE_PALETTES[0];
  const colorHex = (id: string): string => {
    if (id.startsWith('grad-')) return `#${id.slice(5)}`;
    return COLOR_MAP[id]?.hex ?? '#A8AAA5';
  };
  void palette;
  const g = gridBounds(room);
  const paths: Array<{ key: string; d: string; fill: string }> = [];
  for (let row = g.minRow; row <= g.maxRow; row += 1) {
    for (let col = g.minCol; col <= g.maxCol; col += 1) {
      const layout = draft.cells[cellKey(col, row)];
      if (!layout) continue;
      const def = PATTERNS[layout.pattern];
      const ox = col * tile;
      const oy = row * tile;
      layout.regions.forEach((region, index) => {
        const hex = region.material ? colorHex(region.material.colorId) : '#D8D6CE';
        const shape = translateShape(scaleShape(rotateShape(def.regions[index], layout.rotation), tile, tile), ox, oy);
        paths.push({
          key: `${col},${row}:${index}`,
          d: shapeToSvgPath(shape, 2),
          fill: hex,
        });
      });
    }
  }
  return (
    <svg
      className={`template-preview ${className}`}
      viewBox={`0 0 ${cols * tile} ${rows * tile}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((p) => (
        <path key={p.key} d={p.d} fill={p.fill} />
      ))}
    </svg>
  );
}
