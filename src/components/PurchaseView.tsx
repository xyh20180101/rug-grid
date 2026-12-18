import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  ImageDown,
  Info,
  RefreshCw,
  Scissors,
} from 'lucide-react';
import {
  addLossAllowance,
  tileAreaM2,
} from '../core/purchase';
import {
  findColor,
  normalizeMaterial,
  TEXTURE_MAP,
} from '../core/materials';
import type {
  Project,
  PurchaseGroup,
  PurchaseReport,
} from '../core/types';
import type { ReportStatus } from '../hooks/usePurchaseReport';
import { MaterialThumb } from './MaterialBits';
import { PackingDiagram } from './PackingDiagram';
import { Stepper } from './Controls';

interface PurchaseViewProps {
  project: Project;
  report: PurchaseReport | null;
  status: ReportStatus;
  error: string | null;
  onRetry: () => void;
  onLossChange: (rate: number) => void;
  onBackToEdit: () => void;
  onExportCsv: () => void;
  onExport2D: () => void;
}

function formatWaste(waste: number): string {
  if (waste < 0.0005) return '无余料';
  return `余料 ${(waste * 100).toFixed(waste < 0.01 ? 1 : 0)}%`;
}

function GroupDirection({ group }: { group: PurchaseGroup }) {
  const texture = TEXTURE_MAP[group.material.textureId];
  if (!texture.directional) return <span className="direction-tag">无方向</span>;
  return (
    <span className="direction-tag-group">
      {group.textureRotations.map((rotation) => (
        <span key={rotation} className="direction-tag">
          {rotation}°
        </span>
      ))}
    </span>
  );
}

function PurchaseGroupSection({
  project,
  group,
  allowance,
  expanded,
  onToggle,
  tileSizeCm,
  lossRate,
}: {
  project: Project;
  group: PurchaseGroup;
  allowance: { base: number; recommended: number; added: number };
  expanded: boolean;
  onToggle: () => void;
  tileSizeCm: number;
  lossRate: number;
}) {
  const material = normalizeMaterial(group.material);
  const color = findColor(project, material.colorId);
  const texture = TEXTURE_MAP[material.textureId];
  const tileArea = (tileSizeCm * tileSizeCm) / 10000;
  const usedArea = group.usedTiles * tileArea;
  const wasteArea = group.wasteTiles * tileArea;
  const utilization = group.reuseTiles > 0 ? (group.usedTiles / group.reuseTiles) * 100 : 0;
  const saved = Math.max(0, group.noReuseTiles - group.reuseTiles);
  return (
    <article className={`purchase-group ${expanded ? 'is-open' : ''}`}>
      <div className="purchase-group__head">
        <div className="purchase-group__identity">
          <MaterialThumb project={project} material={{ ...material, texRotation: 0 }} className="purchase-group__thumb" />
          <div className="purchase-group__name">
            <p className="eyebrow">材质 · {color.hex}</p>
            <h3>
              {color.name} <span>/</span> {texture.name}
            </h3>
            <div className="purchase-group__meta">
              <GroupDirection group={group} />
              <span>单块 {tileSizeCm} × {tileSizeCm} cm</span>
            </div>
          </div>
        </div>

        <dl className="purchase-group__figures">
          <div>
            <dt>完整 / 裁片</dt>
            <dd>
              {group.fullCount} <span>块</span> / {group.cutCount} <span>片</span>
            </dd>
          </div>
          <div>
            <dt>不复用 → 复用后</dt>
            <dd className="is-transition">
              {group.noReuseTiles} <span>→</span> <strong>{group.reuseTiles}</strong> 块
            </dd>
          </div>
          <div>
            <dt>实际使用 / 余料</dt>
            <dd>
              {usedArea.toFixed(2)} <span>㎡</span> / {wasteArea.toFixed(2)} <span>㎡</span>
            </dd>
          </div>
          <div>
            <dt>材料利用率</dt>
            <dd>
              {utilization.toFixed(1)}<span>%</span>
              {saved > 0 ? <em>省 {saved} 块</em> : null}
            </dd>
          </div>
          <div className="purchase-group__suggest">
            <dt>建议采购（含 {Math.round(lossRate * 100)}% 预留）</dt>
            <dd>
              <strong>{allowance.recommended}</strong> 块
            </dd>
          </div>
        </dl>

        <button
          type="button"
          className={`purchase-group__toggle ${expanded ? 'is-open' : ''}`}
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={`packing-${group.key}`}
        >
          <span>{expanded ? '收起排样' : '查看裁切排样'}</span>
          <small>{group.cutBins.length} 块裁切原毯</small>
          {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
      </div>

      {expanded ? (
        <div className="purchase-group__body" id={`packing-${group.key}`}>
          {group.cutBins.length === 0 ? (
            <div className="packing-empty">
              <span className="packing-empty__icon" aria-hidden="true">
                <Scissors size={19} />
              </span>
              <p>
                该材质使用 <strong>{group.fullCount} 块完整地毯</strong>，无需裁切，也没有排样图。
              </p>
            </div>
          ) : (
            <>
              <div className="packing-legend">
                <p>
                  <strong>{group.cutBins.length} 块</strong>裁切原毯，每格表示一块完整的 1 × 1 原毯
                  {group.fullCount > 0 ? `；另有 ${group.fullCount} 块完整地毯未列入` : ''}
                </p>
                <div className="packing-legend__keys" aria-hidden="true">
                  <span><i className="legend-hatch" /> 斜线：余料</span>
                  {texture.directional ? <span><i className="legend-arrow">↑</i> 箭头：原毯纹理方向</span> : null}
                </div>
              </div>
              <div className="packing-grid">
                {group.cutBins.map((bin) => (
                  <figure className="packing-tile" key={bin.id}>
                    <div className="packing-tile__frame">
                      <PackingDiagram project={project} group={group} bin={bin} />
                      <span className="packing-tile__index">{String(bin.index).padStart(2, '0')}</span>
                    </div>
                    <figcaption>
                      <span>
                        {bin.placements.length > 1 ? `${bin.placements.length} 片组合` : '单片排样'}
                      </span>
                      <small>
                        {formatWaste(bin.wasteArea)}
                        {texture.directional ? ` · 纹理 ${bin.grainRotation * 90}°` : ''}
                      </small>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}

export function PurchaseView({
  project,
  report,
  status,
  error,
  onRetry,
  onLossChange,
  onBackToEdit,
  onExportCsv,
  onExport2D,
}: PurchaseViewProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const allowance = useMemo(
    () => (report ? addLossAllowance(report, project.lossRate) : null),
    [report, project.lossRate],
  );
  const toggle = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const tileArea = tileAreaM2(project);
  const lossPercent = Math.round(project.lossRate * 100);

  if (!report && allowance === null) {
    return (
      <div className="purchase-view purchase-view--state">
        {status === 'error' ? (
          <div className="report-error" role="alert">
            <span className="report-error__mark">!</span>
            <h2>排样计算失败</h2>
            <p>{error ?? '裁切排样计算失败，请重试。'}</p>
            <button type="button" className="button button--primary" onClick={onRetry}>
              <RefreshCw size={16} /> 重新计算
            </button>
          </div>
        ) : (
          <div className="report-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <h2>正在裁切排样…</h2>
            <p>按材质逐片匹配互补形状、矩形组合与纹理方向。</p>
          </div>
        )}
      </div>
    );
  }

  const totals = report?.totals;
  const usedArea = totals ? totals.usedTiles * tileArea : 0;
  const wasteArea = totals ? totals.wasteTiles * tileArea : 0;
  const purchasedArea = totals ? totals.reuseTiles * tileArea : 0;
  const utilization = purchasedArea > 0 && totals ? (usedArea / purchasedArea) * 100 : 0;
  const savedTiles = totals ? Math.max(0, totals.noReuseTiles - totals.reuseTiles) : 0;
  const recommended = allowance?.recommendedTotal ?? 0;
  const baseTotal = allowance?.baseTotal ?? 0;
  const addedTotal = allowance?.addedTotal ?? 0;

  return (
    <div className="purchase-view">
      <div className="purchase-view__inner">
        <header className="purchase-heading">
          <div>
            <p className="eyebrow">采购清单 · {project.room.widthCm} × {project.room.heightCm} cm</p>
            <h1>采购清单与裁切排样</h1>
          </div>
          <div className="purchase-heading__actions">
            <button type="button" className="button button--outline button--small" onClick={onExport2D}>
              <ImageDown size={15} /> 导出 2D 效果图
            </button>
            <button
              type="button"
              className="button button--primary button--small"
              onClick={onExportCsv}
              disabled={!report || report.groups.length === 0 || status !== 'ready'}
            >
              <Download size={15} /> 导出采购清单 CSV
            </button>
          </div>
        </header>

        <section className="purchase-hero" aria-label="采购摘要">
          <div className="purchase-hero__lead">
            <div className="purchase-hero__count">
              <p>建议采购</p>
              <strong>{recommended}</strong>
              <span>块</span>
            </div>
            <p className="purchase-hero__explain">
              排样后需 {baseTotal} 块，另加 {addedTotal} 块损耗预留。较不复用少 <strong>{savedTiles} 块</strong>。
            </p>
            <div className="loss-control">
              <div>
                <span className="loss-control__label">损耗预留</span>
                <small>逐组上取整，默认 5%</small>
              </div>
              <Stepper
                label="损耗预留比例"
                value={`${lossPercent}%`}
                onDecrease={() => onLossChange(Math.max(0, project.lossRate - 0.01))}
                onIncrease={() => onLossChange(Math.min(0.5, project.lossRate + 0.01))}
                disableDecrease={project.lossRate <= 0}
                disableIncrease={project.lossRate >= 0.5}
              />
            </div>
            {status === 'loading' && report ? (
              <p className="purchase-updating" role="status">
                <span className="spinner spinner--small" aria-hidden="true" /> 设计已更新，正在重新排样…
              </p>
            ) : null}
            {status === 'error' && report ? (
              <p className="purchase-updating purchase-updating--error">
                重新排样失败，当前显示上一次结果。
                <button type="button" className="text-button" onClick={onRetry}>重试</button>
              </p>
            ) : null}
          </div>

          <dl className="purchase-metrics">
            <div>
              <dt>完整使用</dt>
              <dd><strong>{totals?.fullCount ?? 0}</strong><span>块</span></dd>
            </div>
            <div>
              <dt>裁切片</dt>
              <dd><strong>{totals?.cutCount ?? 0}</strong><span>片</span></dd>
            </div>
            <div>
              <dt>不考虑复用</dt>
              <dd><strong>{totals?.noReuseTiles ?? 0}</strong><span>块</span></dd>
            </div>
            <div>
              <dt>实际铺设</dt>
              <dd><strong>{usedArea.toFixed(2)}</strong><span>㎡</span></dd>
            </div>
            <div>
              <dt>预计余料</dt>
              <dd><strong>{wasteArea.toFixed(2)}</strong><span>㎡</span></dd>
            </div>
            <div>
              <dt>材料利用率</dt>
              <dd><strong>{utilization.toFixed(1)}</strong><span>%</span></dd>
            </div>
          </dl>
        </section>

        <div className="method-note">
          <Info size={16} aria-hidden="true" />
          <p>
            采购数量来自逐片二维排样，不按总面积估算。排样会按材质组合互补三角形、长条、方块及扇形与互补弧，并校验纹理方向；无法可靠排入同一块原毯的裁片会单独占一块。
          </p>
        </div>

        {!report || report.groups.length === 0 ? (
          <div className="purchase-empty">
            <span className="purchase-empty__mark" aria-hidden="true" />
            <h2>还没有铺设内容</h2>
            <p>请先在 2D 画布中为房间填入材质。</p>
            <button type="button" className="button button--primary" onClick={onBackToEdit}>
              <ArrowLeft size={16} /> 去 2D 画布绘制
            </button>
          </div>
        ) : (
          <section className="purchase-groups" aria-label="按材质分组的采购清单">
            <div className="purchase-groups__heading">
              <h2>材质清单</h2>
              <p>{report.groups.length} 种材质 · 单块 {project.room.tileSizeCm} × {project.room.tileSizeCm} cm · 展开查看原毯裁切图</p>
            </div>
            {report.groups.map((group) => (
              <PurchaseGroupSection
                key={group.key}
                project={project}
                group={group}
                allowance={allowance?.perGroup[group.key] ?? { base: group.reuseTiles, recommended: group.reuseTiles, added: 0 }}
                expanded={expanded.has(group.key)}
                onToggle={() => toggle(group.key)}
                tileSizeCm={project.room.tileSizeCm}
                lossRate={project.lossRate}
              />
            ))}
          </section>
        )}

        <footer className="purchase-footnote">
          <p>
            面积按 1 ㎡ = 10,000 cm² 换算。不复用：每片单独占一块原毯；复用后：二维排样块数；建议采购：复用后数量加损耗预留，逐组上取整。
          </p>
        </footer>
      </div>
    </div>
  );
}
