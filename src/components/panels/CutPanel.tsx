import { useMemo } from 'react';
import { Info, RotateCcw, RotateCw } from 'lucide-react';
import {
  createCellLayout,
  paintPiece,
  rotateCellPattern,
  setCellPattern,
} from '../../core/design';
import {
  PATTERNS,
  PATTERN_LIST,
  shapeToSvgPath,
} from '../../core/geometry';
import { normalizeMaterial, TEXTURE_MAP } from '../../core/materials';
import type { CutPatternId, Rotation } from '../../core/types';
import { useToast } from '../Toast';
import type { PanelBaseProps } from './types';

function PatternDiagram({ pattern, active }: { pattern: CutPatternId; active: boolean }) {
  const def = PATTERNS[pattern];
  return (
    <svg className="pattern-diagram" viewBox="-0.06 -0.06 1.12 1.12" aria-hidden="true" focusable="false">
      {def.regions.map((shape, i) => (
        <path
          key={i}
          d={shapeToSvgPath(shape, 4)}
          fill={active ? (i % 2 === 0 ? '#E4A72F' : '#F2CE89') : i % 2 === 0 ? '#D7DED7' : '#EEF0E9'}
          stroke={active ? '#263A33' : '#67736B'}
          strokeWidth="0.025"
          strokeLinejoin="round"
        />
      ))}
      <rect
        x="0"
        y="0"
        width="1"
        height="1"
        fill="none"
        stroke={active ? '#263A33' : '#AAB3AA'}
        strokeWidth="0.028"
      />
    </svg>
  );
}

export function CutPanel({
  project,
  editor,
  selectedPiece,
  onFillSelected,
  onPatternApplied,
  onEnterSelectMode,
}: PanelBaseProps & {
  onPatternApplied: (cellKey: string) => void;
  onEnterSelectMode: () => void;
}) {
  const toast = useToast();
  const selectedCell = selectedPiece?.cellKey ?? null;
  const isFragment = selectedPiece?.kind === 'fragment';
  const layout = useMemo(() => {
    if (!selectedCell) return null;
    return project.cells[selectedCell] ?? createCellLayout('full', 0, null);
  }, [project.cells, selectedCell]);
  const canDivide = selectedPiece !== null && !isFragment;
  const activePattern: CutPatternId = layout?.pattern ?? 'full';
  const rotationDeg = (layout?.rotation ?? 0) * 90;
  const selectedTexture = selectedPiece?.material ? TEXTURE_MAP[selectedPiece.material.textureId] : null;

  const applyPattern = (pattern: CutPatternId) => {
    if (!selectedPiece || !selectedCell || !canDivide) return;
    const changed = editor.update((p) => setCellPattern(p, selectedCell, pattern));
    if (changed) {
      // Keep a region selected under the same cell so "填入选中" works immediately.
      onPatternApplied(selectedCell);
      toast.notify(`已改为「${PATTERNS[pattern].label}」。现在可分别给各区域填色。`, 'success');
    }
  };

  const rotateCut = (delta: 1 | -1) => {
    if (!selectedCell || !canDivide) return;
    editor.update((p) => rotateCellPattern(p, selectedCell, delta));
  };

  const rotateSelectedTexture = () => {
    if (!selectedPiece || !selectedPiece.material || !selectedTexture?.directional) return;
    const material = normalizeMaterial(selectedPiece.material);
    const nextRotation = ((material.texRotation + 90) % 360) as Rotation;
    const changed = editor.update((p) =>
      paintPiece(p, selectedPiece, { ...material, texRotation: nextRotation }),
    );
    if (changed) toast.notify(`纹理方向已旋转至 ${nextRotation}°。`, 'success');
  };

  if (!selectedPiece) {
    return (
      <div className="panel-empty">
        <div className="panel-empty__mark">
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <path d="M4 4h18v18A18 18 0 0 1 4 22Z" fill="#E4A72F" />
            <path d="M22 4h14v14H22Z" fill="#DDE3DB" />
            <path d="M22 22h14v14H22Z" fill="#9DA88F" />
            <path d="M4 22h18v14H4Z" fill="#B9C3B8" />
          </svg>
        </div>
        <h3>选择一块地毯后裁切</h3>
        <p>先在画布上点选一块地毯，再选择裁切方式。</p>
        <button type="button" className="button button--primary button--small panel-empty__action" onClick={onEnterSelectMode}>
          用选择工具点选区域
        </button>
      </div>
    );
  }

  return (
    <div className="panel-stack cut-panel">
      <div className={`selected-cell-card ${isFragment ? 'is-fragment' : ''}`}>
        <div>
          <p className="eyebrow">当前所选</p>
          <p className="selected-cell-card__title">
            {isFragment ? '边缘 / 禁铺裁片' : '标准地毯格'}
            <span className="cell-badge">{selectedCell}</span>
          </p>
        </div>
        <span className="selected-cell-card__state">
          {isFragment ? '按实际矩形' : `${PATTERNS[activePattern].label} · ${rotationDeg}°`}
        </span>
      </div>

      {isFragment ? (
        <div className="notice notice--soft">
          <Info size={17} aria-hidden="true" />
          <p>
            边缘和禁铺区旁的格子按实际剩余矩形计料，不能再细分。恢复为完整格后，会重新使用已保存的裁切。
          </p>
        </div>
      ) : (
        <>
          <section className="panel-section">
            <div className="section-heading">
              <div>
                <h3>裁切方式</h3>
                <p>各分区拼合为一块完整原毯；选择后可分别填色。</p>
              </div>
            </div>
            <div className="pattern-grid" role="group" aria-label="裁切方式">
              {PATTERN_LIST.map((pattern) => {
                const active = activePattern === pattern.id;
                return (
                  <button
                    key={pattern.id}
                    type="button"
                    className={`pattern-card ${active ? 'is-active' : ''}`}
                    onClick={() => applyPattern(pattern.id)}
                    aria-pressed={active}
                  >
                    <span className="pattern-card__diagram">
                      <PatternDiagram pattern={pattern.id} active={active} />
                    </span>
                    <span className="pattern-card__name">{pattern.label}</span>
                    <span className="pattern-card__desc">{pattern.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="panel-section">
            <div className="section-heading">
              <div>
                <h3>旋转</h3>
                <p>旋转整个裁切时分区材质不变；纹理方向单独调整。</p>
              </div>
            </div>
            <div className="rotate-grid">
              <div className="rotate-control">
                <span className="rotate-control__label">
                  裁切方向 <strong>{rotationDeg}°</strong>
                </span>
                <div className="rotate-control__buttons">
                  <button
                    type="button"
                    className="button button--outline button--small"
                    onClick={() => rotateCut(-1)}
                    aria-label="裁切逆时针旋转 90 度"
                  >
                    <RotateCcw size={15} /> −90°
                  </button>
                  <button
                    type="button"
                    className="button button--outline button--small"
                    onClick={() => rotateCut(1)}
                    aria-label="裁切顺时针旋转 90 度"
                  >
                    <RotateCw size={15} /> +90°
                  </button>
                </div>
              </div>
              <div className="rotate-control">
                <span className="rotate-control__label">
                  纹理方向 <strong>{selectedTexture?.directional && selectedPiece.material ? `${selectedPiece.material.texRotation}°` : '无方向'}</strong>
                </span>
                <button
                  type="button"
                  className="button button--outline button--small"
                  onClick={rotateSelectedTexture}
                  disabled={!selectedPiece.material || !selectedTexture?.directional}
                  title={
                    !selectedPiece.material
                      ? '先为所选区域填入材质'
                      : !selectedTexture?.directional
                        ? '这种纹理没有明显方向'
                        : '仅旋转当前所选区域的纹理方向'
                  }
                >
                  <RotateCw size={15} /> 纹理 +90°
                </button>
              </div>
            </div>
            <p className="panel-hint panel-hint--tight">
              旋转仅作用于所选区域；可用下方按钮将当前材质填入该区域。
            </p>
          </section>

          <button type="button" className="button button--primary button--block" onClick={onFillSelected}>
            把当前材质填入所选区域
          </button>
        </>
      )}
    </div>
  );
}
