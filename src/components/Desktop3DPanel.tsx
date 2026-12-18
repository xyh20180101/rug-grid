import { useState } from 'react';
import { Info, Layers, MousePointer2, Move3D, ZoomIn } from 'lucide-react';
import type { ProjectEditor } from '../hooks/useProjectEditor';
import { FloorPicker } from './FloorPicker';
import {
  materialLabel,
  materialKey,
  normalizeMaterial,
} from '../core/materials';
import type { EffectiveDesign, MaterialSpec, Project } from '../core/types';
import { MaterialThumb } from './MaterialBits';

interface PanelProps {
  project: Project;
  design: EffectiveDesign;
  editor: ProjectEditor;
}

export function Desktop3DPanel({ project, design, editor }: PanelProps) {
  const [showFloor, setShowFloor] = useState(true);
  return (
    <aside className="side-panel side-panel--3d" aria-label="3D 工具面板">
      <div className="side-panel__tabs" role="tablist" aria-label="3D 面板">
        <button type="button" role="tab" aria-selected={showFloor}
          className={`side-tab ${showFloor ? 'is-active' : ''}`} onClick={() => setShowFloor(true)}>
          <Layers size={18} />地板
        </button>
        <button type="button" role="tab" aria-selected={!showFloor}
          className={`side-tab ${!showFloor ? 'is-active' : ''}`} onClick={() => setShowFloor(false)}>
          <Info size={18} />预览信息
        </button>
      </div>
      <div className="side-panel__body" key={showFloor ? 'floor' : 'info'}>
        {showFloor ? <FloorPicker project={project} editor={editor} /> : <PreviewInfo project={project} design={design} />}
      </div>
    </aside>
  );
}

function PreviewInfo({
  project,
  design,
}: {
  project: Project;
  design: EffectiveDesign;
}) {
  const groups = new Map<string, { material: MaterialSpec; count: number }>();
  for (const piece of design.pieces) {
    if (!piece.material) continue;
    const material = normalizeMaterial(piece.material);
    const key = materialKey(material);
    const entry = groups.get(key);
    if (entry) entry.count += 1;
    else groups.set(key, { material, count: 1 });
  }
  const used = [...groups.values()].sort((a, b) => b.count - a.count);
  return (
    <>
      <div className="side-panel__intro">
        <p className="eyebrow">3D 预览</p>
        <h2>实时铺设效果</h2>
        <p className="side-panel__lead">
          与 2D 画布共享同一份设计数据，颜色、裁切、纹理和方向会同步到场景中。
        </p>
      </div>
      <ol className="three-help">
        <li>
          <span><MousePointer2 size={17} /></span>
          <div><strong>旋转视角</strong><small>左键或触屏单指拖动</small></div>
        </li>
        <li>
          <span><ZoomIn size={17} /></span>
          <div><strong>缩放</strong><small>滚轮或双指捏合</small></div>
        </li>
        <li>
          <span><Move3D size={17} /></span>
          <div><strong>平移</strong><small>右键或双指拖动</small></div>
        </li>
      </ol>
      <div className="three-material-list">
        <div className="section-heading">
          <div>
            <h3>项目材质</h3>
            <p>{used.length} 种材质 · {used.reduce((s, item) => s + item.count, 0)} 片</p>
          </div>
        </div>
        {used.length === 0 ? (
          <p className="panel-hint">还没有铺设内容，请回到 2D 视图绘制。</p>
        ) : (
          <ul>
            {used.map(({ material, count }) => (
              <li key={materialKey(material)}>
                <MaterialThumb project={project} material={material} className="three-material-list__thumb" />
                <span>{materialLabel(project, material)}</span>
                <small>{count} 片</small>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="side-panel__footnote">
        地毯厚度为 12 mm 并带实时阴影。空毯格和禁铺区会直接露出地板。
      </p>
    </>
  );
}
