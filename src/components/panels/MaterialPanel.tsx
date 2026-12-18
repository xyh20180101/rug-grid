import { useMemo, useState } from 'react';
import { Check, Pipette, Plus, X } from 'lucide-react';
import {
  COLOR_FAMILIES,
  COLOR_FAMILY_NAMES,
  ROTATIONS,
  TEXTURES,
  TEXTURE_MAP,
  findColor,
  getAllColors,
  hexToRgb,
  makeCustomColor,
  normalizeHex,
  normalizeMaterial,
} from '../../core/materials';
import type { ColorDef, ColorFamily, MaterialSpec, Rotation } from '../../core/types';
import { MaterialThumb } from '../MaterialBits';
import { useToast } from '../Toast';
import type { PanelBaseProps } from './types';

type FamilyFilter = ColorFamily | 'all';

export function MaterialPanel({
  project,
  editor,
  selectedPiece,
  allSelected,
  activeMaterial,
  setActiveMaterial,
  onFillSelected,
}: PanelBaseProps) {
  const [family, setFamily] = useState<FamilyFilter>('all');
  const [customOpen, setCustomOpen] = useState(false);
  const [customHex, setCustomHex] = useState('#B79E88');
  const [customName, setCustomName] = useState('');
  const toast = useToast();

  const active = normalizeMaterial(activeMaterial);
  const activeColor = findColor(project, active.colorId);
  const activeTexture = TEXTURE_MAP[active.textureId];
  const allColors = useMemo(() => getAllColors(project), [project.customColors]);
  const shownColors = useMemo(
    () => (family === 'all' ? allColors : allColors.filter((c) => c.family === family)),
    [allColors, family],
  );

  const chooseColor = (color: ColorDef) => {
    const next: MaterialSpec = { ...active, colorId: color.id };
    setActiveMaterial(next);
  };

  const chooseTexture = (textureId: MaterialSpec['textureId']) => {
    setActiveMaterial(normalizeMaterial({ ...active, textureId }));
  };

  const setRotation = (texRotation: Rotation) => {
    if (!activeTexture.directional) return;
    setActiveMaterial({ ...active, texRotation });
  };

  const addCustomColor = () => {
    const trimmed = customHex.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(trimmed)) {
      toast.notify('请输入 6 位十六进制色值，例如 #B79E88。', 'error');
      return;
    }
    const hex = normalizeHex(trimmed);
    const existing = allColors.find((c) => c.hex.toUpperCase() === hex);
    if (existing) {
      chooseColor(existing);
      setCustomOpen(false);
      toast.notify('该颜色已在色库中，已设为当前颜色。', 'info');
      return;
    }
    const color = makeCustomColor(project, hex, customName.trim() || undefined);
    const changed = editor.update((p) => ({ ...p, customColors: [...p.customColors, color] }));
    if (changed) {
      chooseColor(color);
      setCustomOpen(false);
      setCustomName('');
      setFamily('all');
      toast.notify(`已加入色库：${color.name}。`, 'success');
    }
  };

  return (
    <div className="panel-stack material-panel">
      <div className="active-material">
        <MaterialThumb project={project} material={active} className="active-material__thumb" />
        <div className="active-material__copy">
          <p className="eyebrow">当前材质</p>
          <p className="active-material__name">{activeColor.name}</p>
          <p className="active-material__meta">
            {activeTexture.name}
            {activeTexture.directional ? ` · ${active.texRotation}°` : ' · 无方向'}
            <span className="active-material__hex">{activeColor.hex}</span>
          </p>
        </div>
        <button
          type="button"
          className="button button--primary button--small active-material__fill"
          disabled={!selectedPiece && !allSelected}
          onClick={onFillSelected}
        >
          <Pipette size={15} />
          填入选中
        </button>
      </div>
      {allSelected ? (
        <p className="panel-hint panel-hint--tight">已全选，填入将覆盖所有可铺区域。按 Esc 取消选择。</p>
      ) : !selectedPiece ? (
        <p className="panel-hint panel-hint--tight">点选画布区域即可填入当前材质。</p>
      ) : (
        <p className="panel-hint panel-hint--tight">
          已选中
          <span className="text-strong">
            {selectedPiece.kind === 'fragment' ? '一块边缘 / 禁铺裁片' : '一个裁切区域'}
          </span>
          。关闭面板后也可用画笔绘制。
        </p>
      )}

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>颜色</h3>
            <p>{allColors.length} 色 · 点选设为当前材质</p>
          </div>
          <button
            type="button"
            className={`text-button ${customOpen ? 'is-active' : ''}`}
            onClick={() => setCustomOpen((v) => !v)}
            aria-expanded={customOpen}
          >
            {customOpen ? <X size={14} /> : <Plus size={14} />}
            {customOpen ? '收起' : '自定义颜色'}
          </button>
        </div>
        {customOpen ? (
          <div className="custom-color">
            <label className="custom-color__picker" aria-label="选择自定义颜色">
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
                  aria-label="自定义颜色十六进制值"
                />
              </label>
              <label>
                <span>名称（可选）</span>
                <input
                  type="text"
                  value={customName}
                  maxLength={16}
                  placeholder="例如：旧墙灰"
                  onChange={(event) => setCustomName(event.target.value)}
                  aria-label="自定义颜色名称"
                />
              </label>
            </div>
            <button type="button" className="button button--dark button--small" onClick={addCustomColor}>
              加入色库并选中
            </button>
          </div>
        ) : null}
        <div className="family-tabs" role="tablist" aria-label="颜色系列">
          {COLOR_FAMILIES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={family === item.id}
              className={`family-tab ${family === item.id ? 'is-active' : ''}`}
              onClick={() => setFamily(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
        {family === 'all' && project.customColors.length > 0 ? (
          <p className="micro-label">项目自定义颜色</p>
        ) : null}
        <div className="color-grid" role="list" aria-label="预设与自定义颜色">
          {shownColors.map((color) => {
            const isActive = active.colorId === color.id;
            const [r, g, b] = hexToRgb(color.hex);
            const isLight = 0.299 * r + 0.587 * g + 0.114 * b > 158;
            return (
              <button
                key={color.id}
                type="button"
                className={`color-swatch ${isActive ? 'is-active' : ''} ${isLight ? 'is-light' : ''}`}
                style={{ backgroundColor: color.hex }}
                onClick={() => chooseColor(color)}
                aria-label={`${color.name}，${color.hex}`}
                aria-pressed={isActive}
                title={`${color.name} · ${color.hex} · ${COLOR_FAMILY_NAMES[color.family]}`}
              >
                {isActive ? <Check size={15} strokeWidth={2.8} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
        <p className="color-caption">
          当前：{activeColor.name} <span>{activeColor.hex}</span>
        </p>
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>纹理</h3>
            <p>按当前颜色实时生成</p>
          </div>
        </div>
        <div className="texture-grid" role="list" aria-label="地毯纹理">
          {TEXTURES.map((texture) => {
            const isActive = active.textureId === texture.id;
            return (
              <button
                key={texture.id}
                type="button"
                className={`texture-card ${isActive ? 'is-active' : ''}`}
                onClick={() => chooseTexture(texture.id)}
                aria-pressed={isActive}
                title={texture.description}
              >
                <MaterialThumb
                  project={project}
                  material={{ colorId: active.colorId, textureId: texture.id, texRotation: 0 }}
                  className="texture-card__thumb"
                />
                <span className="texture-card__name">{texture.name}</span>
                {isActive ? (
                  <span className="texture-card__check" aria-hidden="true">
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
            <h3>纹理方向</h3>
            <p>{activeTexture.directional ? '每次旋转 90°。' : '此纹理无方向性。'}</p>
          </div>
        </div>
        <div className="direction-row" role="group" aria-label="纹理方向">
          {ROTATIONS.map((rotation) => (
            <button
              key={rotation}
              type="button"
              className={`direction-button ${active.texRotation === rotation ? 'is-active' : ''}`}
              onClick={() => setRotation(rotation)}
              disabled={!activeTexture.directional}
              aria-pressed={active.texRotation === rotation}
            >
              {rotation}°
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
