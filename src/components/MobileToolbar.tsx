import { LayoutTemplate, Palette, Ruler, Scissors } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PanelId } from '../core/types';

export const PANEL_META: Record<PanelId, { label: string; eyebrow: string; icon: LucideIcon }> = {
  material: { label: '材质', eyebrow: '材质库', icon: Palette },
  cut: { label: '裁切', eyebrow: '几何裁切', icon: Scissors },
  templates: { label: '图案', eyebrow: '拼花模板', icon: LayoutTemplate },
  room: { label: '房间', eyebrow: '房间与网格', icon: Ruler },
};

export const PANEL_ORDER: PanelId[] = ['material', 'cut', 'templates', 'room'];

export function MobileToolbar({
  activePanel,
  sheetOpen,
  onPanelClick,
}: {
  activePanel: PanelId | null;
  sheetOpen: boolean;
  onPanelClick: (panel: PanelId) => void;
}) {
  return (
    <nav className="mobile-toolbar" aria-label="编辑面板">
      {PANEL_ORDER.map((id) => {
        const meta = PANEL_META[id];
        const Icon = meta.icon;
        const active = sheetOpen && activePanel === id;
        return (
          <button
            key={id}
            type="button"
            className={`mobile-toolbar__button ${active ? 'is-active' : ''}`}
            onClick={() => onPanelClick(id)}
            aria-expanded={active}
            aria-controls="mobile-editor-sheet"
          >
            <span className="mobile-toolbar__icon">
              <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span>{meta.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
