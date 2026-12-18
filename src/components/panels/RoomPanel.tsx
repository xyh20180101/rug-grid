import { useState } from 'react';
import { AlignCenter, Plus, SquareDashed, Trash2 } from 'lucide-react';
import {
  addKeepout,
  recenterProjectGrid,
  remapForTileSize,
  removeKeepout,
  resizeRoom,
  setGridOffset,
  updateKeepout,
} from '../../core/project';
import { formatNumber } from '../../core/geometry';
import { clamp } from '../../core/room';
import type { Keepout } from '../../core/types';
import { NumberField } from '../Controls';
import { useToast } from '../Toast';
import type { PanelBaseProps } from './types';

const TILE_PRESETS = [25, 30, 40, 45, 50];
const ROOM_PRESETS = [
  { name: '小卧', width: 260, height: 220 },
  { name: '客厅', width: 380, height: 300 },
  { name: '大平层', width: 520, height: 400 },
];

export function RoomPanel({ project, editor, design, onFillSelected: _onFillSelected }: PanelBaseProps) {
  const { room } = project;
  const tile = room.tileSizeCm;
  const presetMatch = TILE_PRESETS.includes(Math.round(tile));
  const [customTileOpen, setCustomTileOpen] = useState(!presetMatch);
  const toast = useToast();

  const changeSize = (width: number, height: number) => {
    editor.update((p) => resizeRoom(p, width, height));
  };

  const changeTile = (next: number) => {
    if (Math.abs(next - tile) < 1e-9) return;
    const changed = editor.update((p) => remapForTileSize(p, next));
    if (changed) {
      toast.notify(`规格已改为 ${formatNumber(next, 1)} cm，已按原设计重采样配色。`, 'success');
    }
  };

  const changeOffset = (axis: 'x' | 'y', value: number) => {
    editor.update((p) =>
      axis === 'x' ? setGridOffset(p, value, p.room.offsetY) : setGridOffset(p, p.room.offsetX, value),
    );
  };

  const center = () => {
    const changed = editor.update((p) => recenterProjectGrid(p));
    if (changed) toast.notify('网格已居中。', 'success');
  };

  const addZone = () => {
    if (room.keepouts.length >= 12) {
      toast.notify('最多添加 12 个禁铺区域。', 'info');
      return;
    }
    const changed = editor.update((p) => addKeepout(p));
    if (changed) toast.notify('已添加禁铺区，可在下方修改位置和尺寸。', 'success');
  };

  const patchKeepout = (id: string, patch: Partial<Omit<Keepout, 'id'>>) => {
    editor.update((p) => {
      const current = p.room.keepouts.find((k) => k.id === id);
      if (!current) return p;
      const next = { ...current, ...patch };
      next.x = clamp(next.x, 0, Math.max(0, p.room.widthCm - 1));
      next.y = clamp(next.y, 0, Math.max(0, p.room.heightCm - 1));
      next.width = clamp(next.width, 1, p.room.widthCm - next.x);
      next.height = clamp(next.height, 1, p.room.heightCm - next.y);
      return updateKeepout(p, id, {
        x: next.x,
        y: next.y,
        width: next.width,
        height: next.height,
      });
    });
  };

  const removeZone = (id: string) => {
    editor.update((p) => removeKeepout(p, id));
  };

  const standardCells = design.fullCells + design.cutCells;
  const coverageRatio = room.widthCm * room.heightCm > 0
    ? (design.coveredAreaCm2 / (room.widthCm * room.heightCm)) * 100
    : 0;

  return (
    <div className="panel-stack room-panel">
      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>房间尺寸</h3>
            <p>使用 cm 标注并按实际比例绘制。</p>
          </div>
        </div>
        <div className="room-presets" aria-label="常用房间尺寸">
          {ROOM_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className={`pill-button ${Math.abs(room.widthCm - preset.width) < 0.05 && Math.abs(room.heightCm - preset.height) < 0.05 ? 'is-active' : ''}`}
              onClick={() => changeSize(preset.width, preset.height)}
              title={`${preset.width} × ${preset.height} cm`}
            >
              {preset.name}
              <span>
                {preset.width}×{preset.height}
              </span>
            </button>
          ))}
        </div>
        <div className="field-grid field-grid--two">
          <NumberField
            label="宽度（左右）"
            value={room.widthCm}
            onCommit={(value) => changeSize(value, room.heightCm)}
            min={40}
            max={3000}
            step={1}
            unit="cm"
          />
          <NumberField
            label="长度（上下）"
            value={room.heightCm}
            onCommit={(value) => changeSize(room.widthCm, value)}
            min={40}
            max={3000}
            step={1}
            unit="cm"
          />
        </div>
        <p className="panel-hint panel-hint--tight">
          只改变房间边界时，已有格子会保留；新增区域为空，缩小不删除数据。
        </p>
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>地毯规格</h3>
            <p>更换规格后会按原设计重采样配色并自动居中。</p>
          </div>
        </div>
        <div className="tile-presets" role="group" aria-label="地毯规格">
          {TILE_PRESETS.map((preset) => {
            const active = !customTileOpen && Math.abs(tile - preset) < 0.05;
            return (
              <button
                key={preset}
                type="button"
                className={`tile-chip ${active ? 'is-active' : ''}`}
                onClick={() => {
                  setCustomTileOpen(false);
                  changeTile(preset);
                }}
                aria-pressed={active}
              >
                <span className="tile-chip__value">
                  <strong>{preset}</strong>
                  <span>cm</span>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className={`tile-chip tile-chip--custom ${customTileOpen ? 'is-active' : ''}`}
            onClick={() => setCustomTileOpen(true)}
            aria-expanded={customTileOpen}
          >
            <span className="tile-chip__value">
              <strong>自定</strong>
              <span>10–120</span>
            </span>
          </button>
        </div>
        {customTileOpen ? (
          <div className="custom-tile-row">
            <NumberField
              label="自定义规格"
              value={tile}
              onCommit={changeTile}
              min={10}
              max={120}
              step={1}
              unit="cm"
            />
            {!presetMatch ? <span className="custom-tile-row__note">当前使用自定义规格</span> : null}
          </div>
        ) : null}
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>网格起点</h3>
            <p>向右或向下移动网格起点；超出房间的部分自动裁为边缘片。</p>
          </div>
          <button type="button" className="text-button" onClick={center}>
            <AlignCenter size={15} />
            一键居中
          </button>
        </div>
        <div className="field-grid field-grid--two">
          <NumberField
            label="水平偏移 X"
            value={room.offsetX}
            onCommit={(value) => changeOffset('x', value)}
            min={0}
            max={Math.max(0, tile - 0.1)}
            step={0.5}
            unit="cm"
          />
          <NumberField
            label="垂直偏移 Y"
            value={room.offsetY}
            onCommit={(value) => changeOffset('y', value)}
            min={0}
            max={Math.max(0, tile - 0.1)}
            step={0.5}
            unit="cm"
          />
        </div>
        <div className="room-stats" aria-label="当前网格概览">
          <div>
            <span>网格</span>
            <strong>
              {design.grid.cols} × {design.grid.rows}
            </strong>
          </div>
          <div>
            <span>标准格</span>
            <strong>{standardCells}</strong>
          </div>
          <div>
            <span>边缘裁片</span>
            <strong>{design.fragmentPieces}</strong>
          </div>
          <div>
            <span>已铺面积</span>
            <strong>{(design.coveredAreaCm2 / 10000).toFixed(2)} ㎡</strong>
          </div>
        </div>
        <p className="panel-hint panel-hint--tight">
          已铺面积占房间的 {coverageRatio.toFixed(1)}%；边缘与禁铺区裁片均计入采购排样。
        </p>
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>矩形禁铺区</h3>
            <p>避让家具或柱子，最多 12 个。</p>
          </div>
          <button
            type="button"
            className="text-button"
            onClick={addZone}
            disabled={room.keepouts.length >= 12}
          >
            <Plus size={15} />
            添加
          </button>
        </div>
        {room.keepouts.length === 0 ? (
          <div className="keepout-empty">
            <SquareDashed size={22} aria-hidden="true" />
            <p>添加禁铺区并输入位置和尺寸，剩余区域会自动裁片。</p>
          </div>
        ) : (
          <div className="keepout-list">
            {room.keepouts.map((zone, index) => (
              <div className="keepout-card" key={zone.id}>
                <div className="keepout-card__head">
                  <span>
                    <i aria-hidden="true" />
                    禁铺区 {String(index + 1).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    className="icon-button icon-button--small"
                    onClick={() => removeZone(zone.id)}
                    aria-label={`删除禁铺区 ${index + 1}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="field-grid field-grid--four">
                  <NumberField
                    label="X"
                    value={zone.x}
                    onCommit={(value) => patchKeepout(zone.id, { x: value })}
                    min={0}
                    max={Math.max(0, room.widthCm - 1)}
                    step={1}
                    unit="cm"
                  />
                  <NumberField
                    label="Y"
                    value={zone.y}
                    onCommit={(value) => patchKeepout(zone.id, { y: value })}
                    min={0}
                    max={Math.max(0, room.heightCm - 1)}
                    step={1}
                    unit="cm"
                  />
                  <NumberField
                    label="宽"
                    value={zone.width}
                    onCommit={(value) => patchKeepout(zone.id, { width: value })}
                    min={1}
                    max={room.widthCm}
                    step={1}
                    unit="cm"
                  />
                  <NumberField
                    label="高"
                    value={zone.height}
                    onCommit={(value) => patchKeepout(zone.id, { height: value })}
                    min={1}
                    max={room.heightCm}
                    step={1}
                    unit="cm"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="panel-hint panel-hint--tight">
          禁铺区只扣除相交部分。整格在房间内时保留各位置的分区材质，位于房间边缘的格子取第一分区材质；移开禁铺区后恢复原裁切。
        </p>
      </section>
    </div>
  );
}
