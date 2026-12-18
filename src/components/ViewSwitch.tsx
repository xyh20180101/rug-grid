import { Box, LayoutGrid, ReceiptText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { WorkspaceView } from '../core/types';

const VIEWS: Array<{ id: WorkspaceView; label: string; short: string; icon: LucideIcon }> = [
  { id: '2d', label: '2D 编辑', short: '2D', icon: LayoutGrid },
  { id: '3d', label: '3D 预览', short: '3D', icon: Box },
  { id: 'purchase', label: '采购清单', short: '清单', icon: ReceiptText },
];

export function ViewSwitch({
  view,
  onChange,
  className = '',
}: {
  view: WorkspaceView;
  onChange: (view: WorkspaceView) => void;
  className?: string;
}) {
  return (
    <div className={`view-switch ${className}`} role="tablist" aria-label="工作视图">
      {VIEWS.map((item) => {
        const Icon = item.icon;
        const active = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`view-switch__tab ${active ? 'is-active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            <Icon size={15} strokeWidth={2.1} aria-hidden="true" />
            <span className="view-switch__long">{item.label}</span>
            <span className="view-switch__short">{item.short}</span>
          </button>
        );
      })}
    </div>
  );
}
