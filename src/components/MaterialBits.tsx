import { findColor, materialShortLabel, normalizeMaterial, TEXTURE_MAP } from '../core/materials';
import { getTextureDataUrl } from '../core/texture';
import type { MaterialSpec, Project, Rotation } from '../core/types';

interface MaterialThumbProps {
  project: Pick<Project, 'customColors'>;
  material: MaterialSpec;
  rotation?: Rotation;
  className?: string;
  alt?: string;
}

/** A real procedural swatch; used in headers, inspector and purchasing. */
export function MaterialThumb({ project, material, rotation, className = '', alt }: MaterialThumbProps) {
  const m = normalizeMaterial(material);
  const color = findColor(project, m.colorId);
  const effectiveRotation = (rotation ?? m.texRotation) as Rotation;
  const url = getTextureDataUrl(color.hex, m.textureId, effectiveRotation);
  return (
    <span
      className={`material-thumb ${className}`}
      style={{ backgroundImage: `url("${url}")` }}
      role={alt ? 'img' : undefined}
      aria-label={alt}
      aria-hidden={alt ? undefined : true}
    />
  );
}

export function MaterialChip({
  project,
  material,
  active,
  onClick,
  ariaLabel,
}: {
  project: Pick<Project, 'customColors'>;
  material: MaterialSpec;
  active: boolean;
  onClick: () => void;
  ariaLabel: string;
}) {
  const m = normalizeMaterial(material);
  const color = findColor(project, m.colorId);
  const url = getTextureDataUrl(color.hex, m.textureId, m.texRotation);
  return (
    <button
      type="button"
      className={`material-chip ${active ? 'is-active' : ''}`}
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={active}
      title={materialShortLabel(project, m)}
    >
      <span
        className="material-chip__swatch"
        style={{ backgroundImage: `url("${url}")`, backgroundColor: color.hex }}
      />
      <span className="material-chip__copy">
        <span className="material-chip__name">{color.name}</span>
        <span className="material-chip__meta">
          {TEXTURE_MAP[m.textureId].name}
          {TEXTURE_MAP[m.textureId].directional && m.texRotation !== 0 ? ` · ${m.texRotation}°` : ''}
        </span>
      </span>
    </button>
  );
}
