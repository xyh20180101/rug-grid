import {
  ArrowUpRight,
  Download,
  FileJson,
  Grid3X3,
  ImageDown,
  RotateCw,
  Ruler,
  Sparkles,
} from 'lucide-react';
import { paintPiece } from '../core/design';
import { REGION_NAMES } from '../core/geometry';
import {
  TEXTURE_MAP,
  materialLabel,
  normalizeMaterial,
} from '../core/materials';
import { addLossAllowance, tileAreaM2 } from '../core/purchase';
import type {
  DesignPiece,
  Project,
  PurchaseReport,
  Rotation,
} from '../core/types';
import type { ProjectEditor } from '../hooks/useProjectEditor';
import type { ReportStatus } from '../hooks/usePurchaseReport';
import { MaterialThumb } from './MaterialBits';
import { useToast } from './Toast';

interface InspectorProps {
  project: Project;
  selectedPiece: DesignPiece | null;
  allSelected: boolean;
  editor: ProjectEditor;
  report: PurchaseReport | null;
  reportStatus: ReportStatus;
  onFillSelected: () => void;
  onGoPurchase: () => void;
  showGrid: boolean;
  showDims: boolean;
  onShowGridChange: (value: boolean) => void;
  onShowDimsChange: (value: boolean) => void;
  onExport2D: () => void;
  onExportProject: () => void;
}

function regionName(piece: DesignPiece): string {
  if (piece.kind === 'fragment') return '实际剩余矩形裁片';
  return REGION_NAMES[piece.source]?.[piece.stateRegion] ?? '裁切区域';
}

export function Inspector({
  project,
  selectedPiece,
  allSelected,
  editor,
  report,
  reportStatus,
  onFillSelected,
  onGoPurchase,
  showGrid,
  showDims,
  onShowGridChange,
  onShowDimsChange,
  onExport2D,
  onExportProject,
}: InspectorProps) {
  const toast = useToast();
  const selectedMaterial = selectedPiece?.material ? normalizeMaterial(selectedPiece.material) : null;
  const selectedTexture = selectedMaterial ? TEXTURE_MAP[selectedMaterial.textureId] : null;
  const canRotate = Boolean(selectedPiece && selectedMaterial && selectedTexture?.directional);

  const rotateSelected = () => {
    if (!selectedPiece || !selectedMaterial || !canRotate) return;
    const nextRotation = ((selectedMaterial.texRotation + 90) % 360) as Rotation;
    const changed = editor.update((p) =>
      paintPiece(p, selectedPiece, { ...selectedMaterial, texRotation: nextRotation }),
    );
    if (changed) toast.notify(`纹理方向已旋转至 ${nextRotation}°。`, 'success');
  };

  const allowance = report ? addLossAllowance(report, project.lossRate) : null;
  const utilization =
    report && report.totals.reuseTiles > 0
      ? (report.totals.usedTiles / report.totals.reuseTiles) * 100
      : 0;
  const wasteM2 = report ? report.totals.wasteTiles * tileAreaM2(project) : 0;

  return (
    <aside className="inspector" aria-label="所选区域与用料概览">
      <section className="inspector__section">
        <div className="inspector__heading">
          <h2>当前所选</h2>
          {selectedPiece ? <span className="cell-badge">{selectedPiece.cellKey}</span> : null}
        </div>
        {allSelected ? (
          <>
            <p className="inspector__note">已全选所有可铺区域。按 Esc 取消选择。</p>
            <button type="button" className="button button--dark button--small" onClick={onFillSelected}>
              全图填入当前材质
            </button>
          </>
        ) : selectedPiece ? (
          <>
            <div className="inspector-selected">
              {selectedMaterial ? (
                <MaterialThumb project={project} material={selectedMaterial} className="inspector-selected__thumb" />
              ) : (
                <span className="inspector-selected__thumb inspector-selected__thumb--empty" aria-hidden="true" />
              )}
              <div className="inspector-selected__copy">
                <strong>{selectedMaterial ? materialLabel(project, selectedMaterial) : '空区域 · 尚未铺设'}</strong>
                <span>{regionName(selectedPiece)}</span>
              </div>
            </div>
            <div className="inspector-selected__actions">
              <button
                type="button"
                className="button button--dark button--small"
                onClick={onFillSelected}
              >
                填入当前材质
              </button>
              <button
                type="button"
                className="button button--outline button--small"
                onClick={rotateSelected}
                disabled={!canRotate}
                title={
                  !selectedMaterial
                    ? '先填入材质'
                    : !selectedTexture?.directional
                      ? '此纹理没有明显方向'
                      : '仅旋转所选区域的纹理方向'
                }
              >
                <RotateCw size={14} /> 纹理 +90°
              </button>
            </div>
            {selectedPiece.kind === 'fragment' ? (
              <p className="inspector__note">位于边缘或禁铺区旁，按实际矩形裁片计料。</p>
            ) : null}
          </>
        ) : (
          <div className="inspector-empty">
            <span className="inspector-empty__mark" aria-hidden="true" />
            <p>在画布上点选区域后，这里会显示它的材质与快捷操作。</p>
          </div>
        )}
      </section>

      <section className="inspector__section">
        <div className="inspector__heading">
          <h2>用料概览</h2>
          <span className="inspector__loss">损耗 {Math.round(project.lossRate * 100)}%</span>
        </div>
        {!report && reportStatus !== 'error' ? (
          <div className="usage-skeleton" aria-label="正在计算用料">
            <span />
            <span />
            <span />
          </div>
        ) : reportStatus === 'error' && !report ? (
          <p className="inspector__note inspector__note--error">用料计算失败，请在采购清单中重试。</p>
        ) : report && allowance ? (
          <>
            <div className="usage-hero">
              <span className="usage-hero__label">建议采购</span>
              <strong className="usage-hero__number">
                {allowance.recommendedTotal}
                <small>块</small>
              </strong>
              <span className="usage-hero__sub">
                复用后 {report.totals.reuseTiles} 块，比不复用少{' '}
                {Math.max(0, report.totals.noReuseTiles - report.totals.reuseTiles)} 块
              </span>
            </div>
            <div className="usage-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, Math.max(0, utilization))}%` }} />
            </div>
            <div className="usage-bar-caption">
              <span>材料利用率</span>
              <strong>{utilization.toFixed(1)}%</strong>
            </div>
            <dl className="usage-grid">
              <div>
                <dt>不复用采购</dt>
                <dd>{report.totals.noReuseTiles} 块</dd>
              </div>
              <div>
                <dt>预计余料</dt>
                <dd>{wasteM2.toFixed(2)} ㎡</dd>
              </div>
            </dl>
            <button type="button" className="button button--soft button--block" onClick={onGoPurchase}>
              查看采购清单与排样
              <ArrowUpRight size={16} />
            </button>
          </>
        ) : null}
      </section>

      <section className="inspector__section">
        <div className="inspector__heading">
          <h2>画布显示</h2>
        </div>
        <div className="inspector-toggles">
          <button
            type="button"
            className={`inspector-toggle ${showGrid ? 'is-active' : ''}`}
            aria-pressed={showGrid}
            onClick={() => onShowGridChange(!showGrid)}
          >
            <Grid3X3 size={16} /> 网格线
          </button>
          <button
            type="button"
            className={`inspector-toggle ${showDims ? 'is-active' : ''}`}
            aria-pressed={showDims}
            onClick={() => onShowDimsChange(!showDims)}
          >
            <Ruler size={16} /> 尺寸标注
          </button>
        </div>
      </section>

      <section className="inspector__section inspector__section--export">
        <div className="inspector__heading">
          <h2>导出</h2>
          <Sparkles size={15} aria-hidden="true" />
        </div>
        <button type="button" className="button button--outline button--block" onClick={onExport2D}>
          <ImageDown size={16} /> 导出 2D 高清效果图
        </button>
        <button type="button" className="inspector-export-link" onClick={onExportProject}>
          <FileJson size={15} /> 导出项目 JSON
          <Download size={14} className="inspector-export-link__end" />
        </button>
      </section>
    </aside>
  );
}
