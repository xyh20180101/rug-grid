import { useId, useMemo } from 'react';
import { scaleShape, shapeToSvgPath, translateShape } from '../core/geometry';
import { findColor, normalizeMaterial, TEXTURE_MAP } from '../core/materials';
import { getTextureDataUrl } from '../core/texture';
import type { PackingBin, Project, PurchaseGroup } from '../core/types';
import { sanitizeDomId } from './RugArtwork';

/**
 * A top-down cutting diagram for one purchased stock tile. Geometry coordinates are
 * written directly in the 0..100 stock space so the SVG texture pattern stays fixed
 * to the sheet (and to its grain), not to each rotated piece.
 */
export function PackingDiagram({
  project,
  group,
  bin,
}: {
  project: Project;
  group: PurchaseGroup;
  bin: PackingBin;
}) {
  const rawId = useId();
  const prefix = useMemo(() => `bin${sanitizeDomId(rawId)}`, [rawId]);
  const material = normalizeMaterial(group.material);
  const color = findColor(project, material.colorId);
  const texture = TEXTURE_MAP[material.textureId];
  const textureRotation = texture.directional ? bin.grainRotation * 90 : 0;
  const textureUrl = getTextureDataUrl(color.hex, material.textureId, textureRotation as 0 | 90 | 180 | 270);
  const paths = useMemo(
    () =>
      bin.placements.map((place, index) => ({
        key: `${place.itemId}-${index}`,
        d: shapeToSvgPath(
          translateShape(scaleShape(place.shape, 100, 100), place.x * 100, place.y * 100),
          3,
        ),
      })),
    [bin.placements],
  );
  const itemLabel =
    bin.placements.length === 1
      ? '单片排样；空白为余料'
      : bin.placements.length === 2 && bin.placements[0].shapeKind === 'triangle'
        ? '两块互补三角铺满原毯'
        : bin.placements.length === 2 && (bin.placements[0].shapeKind === 'sector' || bin.placements[0].shapeKind === 'complement')
          ? '扇形与互补弧铺满原毯'
          : `${bin.placements.length} 片裁切片排入同一块原毯`;
  return (
    <svg
      className="packing-diagram"
      viewBox="0 0 100 100"
      role="img"
      aria-label={`原毯 ${bin.index} 的裁切排样：${itemLabel}，余料 ${(bin.wasteArea * 100).toFixed(1)}%`}
      focusable="false"
    >
      <defs>
        <pattern
          id={`${prefix}-grain`}
          width="100"
          height="100"
          patternUnits="userSpaceOnUse"
        >
          <image href={textureUrl} x="0" y="0" width="100" height="100" preserveAspectRatio="none" />
        </pattern>
        <pattern
          id={`${prefix}-hatch`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="6" height="6" fill="#F1F0E9" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#C8CEC3" strokeWidth="1.35" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="100" height="100" fill={`url(#${prefix}-hatch)`} />
      {paths.map((path) => (
        <path
          key={path.key}
          d={path.d}
          fill={`url(#${prefix}-grain)`}
          stroke="rgba(18,38,32,0.62)"
          strokeWidth="0.55"
          strokeLinejoin="round"
        />
      ))}
      <rect
        x="0.55"
        y="0.55"
        width="98.9"
        height="98.9"
        fill="none"
        stroke="rgba(24,48,40,0.64)"
        strokeWidth="1.1"
      />
      {texture.directional ? (
        <g transform={`translate(86 14) rotate(${bin.grainRotation * 90})`} aria-hidden="true">
          <circle r="7.4" fill="rgba(20,43,36,0.8)" />
          <path d="M0 4.2V-4.2M-2.6 -1.7 0 -4.5 2.6 -1.7" fill="none" stroke="#F6F2E8" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ) : null}
    </svg>
  );
}
