import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import {
  FLOOR_COLOR_PRESETS,
  FLOOR_SCALE,
  DEFAULT_FLOOR,
  FLOOR_TEXTURES,
  findFloorColor,
  floorSettingsLabel,
  floorTextureDef,
  getFloorColorOptions,
  resolveFloorSettings,
} from '../core/floor';
import { getFloorTextureDataUrl } from '../core/floorTextures';
import {
  hexToRgb,
  makeCustomColor,
  normalizeHex,
} from '../core/materials';
import type {
  ColorDef,
  FloorSettings,
  FloorTextureId,
  Project,
} from '../core/types';
import type { ProjectEditor } from '../hooks/useProjectEditor';
import { useToast } from './Toast';

interface FloorPickerProps {
  project: Project;
  editor: ProjectEditor;
  onClose?: () => void;
}

/**
 * Floor finish picker for the 3D view. Choices update the project immediately and are
 * undoable / autosaved like carpet edits; empty cells and keep-outs expose the floor.
 */
export function FloorPicker({ project, editor, onClose }: FloorPickerProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customHex, setCustomHex] = useState('#B79E88');
  const [customName, setCustomName] = useState('');
  const toast = useToast();
  const floor = resolveFloorSettings(project.floor);
  const activeColor = findFloorColor(project, floor.colorId);
  const activeTexture = floorTextureDef(floor.textureId);
  const colors = useMemo(() => getFloorColorOptions(project), [project.customColors]);
  const previewUrl = getFloorTextureDataUrl(activeColor.hex, floor.textureId);
  const dragging = useRef(false);
  const { endStroke } = editor;
  useEffect(() => () => {
    if (dragging.current) endStroke();
  }, [endStroke]);

  const updateFloor = (patch: Partial<FloorSettings>) => {
    const apply = dragging.current ? editor.previewStroke : editor.update;
    apply((current) => {
      const previous = resolveFloorSettings(current.floor);
      const next = resolveFloorSettings({ ...previous, ...patch });
      if (next.colorId === previous.colorId && next.textureId === previous.textureId &&
          next.scalePercent === previous.scalePercent) return current;
      return { ...current, floor: next };
    });
  };

  const chooseColor = (color: ColorDef) => {
    updateFloor({ colorId: color.id });
  };

  const chooseTexture = (textureId: FloorTextureId) => {
    updateFloor({ textureId });
  };

  const addCustomColor = () => {
    const trimmed = customHex.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(trimmed)) {
      toast.notify('请输入 6 位十六进制色值，例如 #B79E88。', 'error');
      return;
    }
    const hex = normalizeHex(trimmed);
    const existing = [...project.customColors, ...FLOOR_COLOR_PRESETS].find(
      (color) => color.hex.toUpperCase() === hex,
    );
    if (existing) {
      chooseColor(existing);
      setCustomOpen(false);
      toast.notify('该颜色已在地板颜色中，已设为当前地板色。', 'info');
      return;
    }
    const color = makeCustomColor(project, hex, customName.trim() || undefined);
    editor.update((current) => {
      const previous = resolveFloorSettings(current.floor);
      return {
        ...current,
        customColors: [...current.customColors, color],
        floor: resolveFloorSettings({ ...previous, colorId: color.id }),
      };
    });
    setCustomOpen(false);
    setCustomName('');
    toast.notify(`已加入色库并设为地板色：${color.name}。`, 'success');
  };

  return (
    <section className={onClose ? 'floor-picker' : 'floor-panel'} role={onClose ? 'dialog' : 'region'} aria-label="地板设置">
      {onClose && (
        <header className="floor-picker__head">
          <h2>地板</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭地板设置">
            <X size={19} />
          </button>
        </header>
      )}

      <div className="floor-picker__body">
        <div className="floor-current">
          <span
            className="floor-thumb floor-current__thumb"
            style={{ backgroundImage: `url("${previewUrl}")`, backgroundSize: `${floor.scalePercent}%` }}
            role="img"
            aria-label={`当前地板：${floorSettingsLabel(project, floor)}`}
          />
          <div className="floor-current__copy">
            <p className="eyebrow">当前地板</p>
            <strong>{floorSettingsLabel(project, floor)}</strong>
            <span>空格和禁铺区会露出地板</span>
          </div>
        </div>

        <section className="panel-section floor-scale">
          <div className="section-heading">
            <h3>纹理尺寸 <output>{floor.scalePercent}%</output></h3>
            <button type="button" className="text-button" disabled={floor.scalePercent === DEFAULT_FLOOR.scalePercent}
              onClick={() => updateFloor({ scalePercent: DEFAULT_FLOOR.scalePercent })}>
              重置尺寸
            </button>
          </div>
          <input
            type="range"
            aria-label="地板纹理尺寸"
            aria-valuetext={`${floor.scalePercent}%`}
            {...FLOOR_SCALE}
            value={floor.scalePercent}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              dragging.current = true;
              editor.beginStroke();
            }}
            onLostPointerCapture={() => {
              dragging.current = false;
              editor.endStroke();
            }}
            onChange={(event) => updateFloor({ scalePercent: event.currentTarget.valueAsNumber })}
          />
        </section>

        <section className="panel-section">
          <div className="section-heading">
            <div>
              <h3>纹理</h3>
            </div>
          </div>
          <div className="floor-texture-grid" role="group" aria-label="地板纹理">
            {FLOOR_TEXTURES.map((texture) => {
              const active = texture.id === activeTexture.id;
              return (
                <button
                  key={texture.id}
                  type="button"
                  className={`floor-texture-card ${active ? 'is-active' : ''}`}
                  onClick={() => chooseTexture(texture.id)}
                  aria-pressed={active}
                  aria-label={`${texture.name}。${texture.description}`}
                >
                  <span
                    className="floor-thumb floor-texture-card__thumb"
                    style={{
                      backgroundImage: `url("${getFloorTextureDataUrl(activeColor.hex, texture.id)}")`,
                    }}
                    aria-hidden="true"
                  />
                  <span className="floor-texture-card__copy">
                    <strong>{texture.name}</strong>
                    <small>{texture.description}</small>
                  </span>
                  {active ? (
                    <span className="floor-texture-card__check" aria-hidden="true">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="panel-section">
          <div className="section-heading">
            <div>
              <h3>颜色</h3>
              <p>{colors.length} 色 · 点选设为当前地板色</p>
            </div>
            <button
              type="button"
              className={`text-button ${customOpen ? 'is-active' : ''}`}
              onClick={() => setCustomOpen((value) => !value)}
              aria-expanded={customOpen}
            >
              {customOpen ? <X size={14} /> : <Plus size={14} />}
              {customOpen ? '收起' : '自定义颜色'}
            </button>
          </div>
          {customOpen ? (
            <div className="custom-color floor-custom-color">
              <label className="custom-color__picker" aria-label="选择自定义地板颜色">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#B79E88'}
                  onChange={(event) => setCustomHex(event.target.value.toUpperCase())}
                />
                <span style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#B79E88' }} />
              </label>
              <div className="custom-color__inputs">
                <label>
                  <span>十六进制</span>
                  <input
                    type="text"
                    value={customHex}
                    maxLength={7}
                    spellCheck={false}
                    onChange={(event) => setCustomHex(event.target.value)}
                    aria-label="自定义地板颜色十六进制值"
                  />
                </label>
                <label>
                  <span>名称（可选）</span>
                  <input
                    type="text"
                    value={customName}
                    maxLength={16}
                    placeholder="例如：烟熏橡木"
                    onChange={(event) => setCustomName(event.target.value)}
                    aria-label="自定义地板颜色名称"
                  />
                </label>
              </div>
              <button type="button" className="button button--dark button--small" onClick={addCustomColor}>
                加入色库并设为地板色
              </button>
            </div>
          ) : null}
          <div className="floor-color-grid" role="list" aria-label="地板颜色">
            {colors.map((color) => {
              const active = color.id === activeColor.id;
              const [r, g, b] = hexToRgb(color.hex);
              const isLight = 0.299 * r + 0.587 * g + 0.114 * b > 158;
              return (
                <button
                  key={color.id}
                  type="button"
                  className={`floor-color-swatch ${active ? 'is-active' : ''} ${isLight ? 'is-light' : ''}`}
                  style={{ backgroundColor: color.hex }}
                  onClick={() => chooseColor(color)}
                  aria-label={`${color.name}，${color.hex}`}
                  aria-pressed={active}
                  title={`${color.name} · ${color.hex}`}
                >
                  {active ? <Check size={15} strokeWidth={2.8} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
          <p className="floor-color-caption">
            当前：{activeColor.name} <span>{activeColor.hex}</span>
          </p>
        </section>
      </div>
    </section>
  );
}
