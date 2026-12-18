import { useId, useMemo } from 'react';
import { effectiveDesign, pieceShapeInRoom } from '../core/design';
import { shapeToSvgPath } from '../core/geometry';
import {
  findColor,
  materialKey,
  normalizeMaterial,
  TEXTURE_MAP,
} from '../core/materials';
import { getTextureDataUrl } from '../core/texture';
import type { DesignPiece, MaterialSpec, Project } from '../core/types';

export function sanitizeDomId(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'rug';
}

export function patternIdFor(prefix: string, material: MaterialSpec): string {
  const m = normalizeMaterial(material);
  return `${prefix}-${m.colorId.replace(/[^a-zA-Z0-9_-]/g, '_')}-${m.textureId}-${m.texRotation}`;
}

export function uniqueMaterials(pieces: DesignPiece[]): MaterialSpec[] {
  const seen = new Set<string>();
  const out: MaterialSpec[] = [];
  for (const piece of pieces) {
    if (!piece.material) continue;
    const key = materialKey(piece.material);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalizeMaterial(piece.material));
  }
  return out;
}

interface RugPatternDefsProps {
  project: Project;
  materials: MaterialSpec[];
  prefix: string;
}

/** SVG patterns use the procedural tile as an embedded data URL, so nothing loads from a CDN. */
export function RugPatternDefs({ project, materials, prefix }: RugPatternDefsProps) {
  const { room } = project;
  const tile = room.tileSizeCm;
  const px = ((room.offsetX % tile) + tile) % tile;
  const py = ((room.offsetY % tile) + tile) % tile;
  return (
    <>
      {materials.map((raw) => {
        const material = normalizeMaterial(raw);
        const color = findColor(project, material.colorId);
        const url = getTextureDataUrl(color.hex, material.textureId, 0);
        const id = patternIdFor(prefix, material);
        const directional = TEXTURE_MAP[material.textureId].directional;
        return (
          <pattern
            key={id}
            id={id}
            width={tile}
            height={tile}
            x={px}
            y={py}
            patternUnits="userSpaceOnUse"
            patternTransform={directional && material.texRotation ? `rotate(${material.texRotation})` : undefined}
          >
            <image href={url} x={0} y={0} width={tile} height={tile} preserveAspectRatio="none" />
          </pattern>
        );
      })}
    </>
  );
}

export function EmptySlotPattern({ id }: { id: string }) {
  return (
    <pattern id={id} width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="3.2" height="3.2" fill="#ECEDE6" />
      <line x1="0" y1="0" x2="0" y2="3.2" stroke="#CDD2C8" strokeWidth="0.16" />
    </pattern>
  );
}

interface RugPiecePathsProps {
  pieces: DesignPiece[];
  room: Project['room'];
  prefix: string;
  emptyPatternId?: string;
  includeEmpty?: boolean;
}

export function RugPiecePaths({
  pieces,
  room,
  prefix,
  emptyPatternId,
  includeEmpty = false,
}: RugPiecePathsProps) {
  const paths: Array<{ id: string; d: string; fill: string }> = [];
  for (const piece of pieces) {
    if (!piece.material) {
      if (includeEmpty && emptyPatternId) {
        paths.push({ id: piece.id, d: shapeToSvgPath(pieceShapeInRoom(piece, room), 4), fill: `url(#${emptyPatternId})` });
      }
      continue;
    }
    paths.push({
      id: piece.id,
      d: shapeToSvgPath(pieceShapeInRoom(piece, room), 4),
      fill: `url(#${patternIdFor(prefix, piece.material)})`,
    });
  }
  return (
    <g>
      {paths.map((path) => (
        <path
          key={path.id}
          d={path.d}
          fill={path.fill}
          stroke={path.fill}
          strokeWidth={0.28}
          strokeLinejoin="round"
        />
      ))}
    </g>
  );
}

interface RugArtworkProps {
  project: Project;
  className?: string;
  label?: string;
  decorative?: boolean;
}

/** Compact, non-interactive rendering used by project thumbnails and template previews. */
export function RugArtwork({ project, className = '', label, decorative = true }: RugArtworkProps) {
  const rawId = useId();
  const prefix = useMemo(() => `rug${sanitizeDomId(rawId)}`, [rawId]);
  const design = useMemo(() => effectiveDesign(project), [project]);
  const materials = useMemo(() => uniqueMaterials(design.pieces), [design.pieces]);
  const { widthCm, heightCm } = project.room;
  return (
    <svg
      className={`rug-artwork ${className}`}
      viewBox={`0 0 ${widthCm} ${heightCm}`}
      preserveAspectRatio="xMidYMid meet"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label ?? `${project.name} 平面预览`}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
    >
      <defs>
        <RugPatternDefs project={project} materials={materials} prefix={prefix} />
      </defs>
      <rect x="0" y="0" width={widthCm} height={heightCm} fill="#D8D6CE" />
      <RugPiecePaths pieces={design.pieces} room={project.room} prefix={prefix} />
    </svg>
  );
}
