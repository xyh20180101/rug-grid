import {
  ArrowLeft,
  Check,
  CloudOff,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Redo2,
  Undo2,
} from 'lucide-react';
import type { Project, WorkspaceView } from '../core/types';
import type { SaveStatus } from '../hooks/useAutosave';
import { BrandLockup } from './BrandMark';
import { ViewSwitch } from './ViewSwitch';

interface TopBarProps {
  project: Project;
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  onBack: () => void;
  onRename: () => void;
  onMore: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: SaveStatus;
  saveError: string | null;
  isDesktop: boolean;
  moreOpen: boolean;
}

export function TopBar({
  project,
  view,
  onViewChange,
  onBack,
  onRename,
  onMore,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  saveStatus,
  saveError,
  isDesktop,
  moreOpen,
}: TopBarProps) {
  const saveLabel =
    saveStatus === 'saved' ? '已自动保存' : saveStatus === 'saving' ? '正在保存…' : '保存失败';
  return (
    <header className="topbar">
      <div className="topbar__left">
        <button type="button" className="icon-button topbar__back" onClick={onBack} aria-label="返回项目列表">
          <ArrowLeft size={21} />
        </button>
        <span className="topbar__brand">
          <BrandLockup />
        </span>
        <span className="topbar__divider topbar__brand" aria-hidden="true" />
        <button
          type="button"
          className="project-title"
          onClick={onRename}
          title="点击重命名项目"
          aria-label={`项目：${project.name}。点击重命名`}
        >
          <span className="project-title__name">{project.name}</span>
          <Pencil size={13} className="project-title__edit" aria-hidden="true" />
        </button>
        <span
          className={`save-state save-state--${saveStatus}`}
          title={saveError ?? saveLabel}
          aria-label={saveError ? `保存失败：${saveError}` : saveLabel}
        >
          {saveStatus === 'saved' ? (
            <Check size={14} aria-hidden="true" />
          ) : saveStatus === 'saving' ? (
            <LoaderCircle size={14} className="spin" aria-hidden="true" />
          ) : (
            <CloudOff size={14} aria-hidden="true" />
          )}
          <span className="save-state__text">{saveLabel}</span>
        </span>
      </div>

      {isDesktop ? (
        <div className="topbar__center">
          <ViewSwitch view={view} onChange={onViewChange} />
        </div>
      ) : null}

      <div className="topbar__actions">
        <button
          type="button"
          className="icon-button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="撤销上一步"
          title="撤销 (Ctrl / ⌘ + Z)"
        >
          <Undo2 size={19} />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="重做"
          title="重做 (Ctrl / ⌘ + Shift + Z)"
        >
          <Redo2 size={19} />
        </button>
        <span className="topbar__actions-divider" aria-hidden="true" />
        <button
          type="button"
          className={`icon-button ${moreOpen ? 'is-active' : ''}`}
          onClick={onMore}
          aria-label="更多操作"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
        >
          <MoreHorizontal size={21} />
        </button>
      </div>
    </header>
  );
}
