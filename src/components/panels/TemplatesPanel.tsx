import { useState } from 'react';
import { Check, Shuffle } from 'lucide-react';
import { COLOR_MAP, TEMPLATE_PALETTES } from '../../core/materials';
import { TEMPLATES, applyTemplate } from '../../core/templates';
import type { TemplateId } from '../../core/templates';
import type { ProjectEditor } from '../../hooks/useProjectEditor';
import { TemplatePreview } from '../TemplatePreview';
import { useToast } from '../Toast';

export function TemplatesPanel({
  editor,
  onTemplateApplied,
}: {
  editor: ProjectEditor;
  onTemplateApplied: (name: string) => void;
}) {
  const [paletteId, setPaletteId] = useState(TEMPLATE_PALETTES[0].id);
  const toast = useToast();
  const palette = TEMPLATE_PALETTES.find((p) => p.id === paletteId) ?? TEMPLATE_PALETTES[0];

  const apply = (templateId: TemplateId, chosenPaletteId: string, name: string) => {
    const changed = editor.update((p) => applyTemplate(p, templateId, chosenPaletteId));
    if (changed) {
      onTemplateApplied(name);
      toast.notify(`已应用「${name}」。可继续逐区编辑。`, 'success');
    }
  };

  return (
    <div className="panel-stack templates-panel">
      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>模板配色</h3>
            <p>模板卡片底部的色条可直接应用对应配色。</p>
          </div>
        </div>
        <div className="palette-grid" role="group" aria-label="模板配色">
          {TEMPLATE_PALETTES.map((item) => {
            const active = item.id === paletteId;
            return (
              <button
                key={item.id}
                type="button"
                className={`palette-chip ${active ? 'is-active' : ''}`}
                onClick={() => setPaletteId(item.id)}
                aria-pressed={active}
              >
                <span className="palette-chip__dots" aria-hidden="true">
                  {item.colorIds.map((id) => (
                    <i key={id} style={{ backgroundColor: COLOR_MAP[id]?.hex }} />
                  ))}
                </span>
                <span className="palette-chip__name">{item.name}</span>
                {active ? <Check size={14} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
        <p className="panel-hint panel-hint--tight">
          应用会替换当前拼花，可撤销恢复。边缘不足一格处按第一分区的颜色裁片。
        </p>
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <h3>拼花模板</h3>
            <p>按当前房间网格重复铺设，共 9 款。</p>
          </div>
          <Shuffle size={17} className="section-heading__icon" aria-hidden="true" />
        </div>
        <div className="template-grid" role="group" aria-label="拼花模板">
          {TEMPLATES.map((template) => (
            <div key={template.id} className="template-card">
              <button
                type="button"
                className="template-card__main"
                onClick={() => apply(template.id, paletteId, template.name)}
                aria-label={`应用模板：${template.name}，配色：${palette.name}`}
              >
                <span className="template-card__preview">
                  <TemplatePreview templateId={template.id} paletteId={paletteId} />
                </span>
                <span className="template-card__copy">
                  <span className="template-card__name">{template.name}</span>
                  <span className="template-card__desc">{template.description}</span>
                </span>
              </button>
              <div className="template-card__quick" aria-label={`${template.name}的快速配色`}>
                {TEMPLATE_PALETTES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`quick-palette ${item.id === paletteId ? 'is-current' : ''}`}
                    style={{
                      background: `linear-gradient(135deg, ${COLOR_MAP[item.colorIds[0]]?.hex} 0 34%, ${COLOR_MAP[item.colorIds[3]]?.hex} 34% 67%, ${COLOR_MAP[item.colorIds[2]]?.hex} 67% 100%)`,
                    }}
                    onClick={() => apply(template.id, item.id, template.name)}
                    title={`${template.name} · ${item.name}配色`}
                    aria-label={`用${item.name}配色应用${template.name}`}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
