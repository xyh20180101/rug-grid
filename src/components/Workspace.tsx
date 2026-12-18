import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FileJson,
  Grid3X3,
  ImageDown,
  Pencil,
  Ruler,
  Trash,
} from 'lucide-react';
import {
  clearDesign,
  effectiveDesign,
} from '../core/design';
import {
  exportDesignPng,
  downloadProjectJson,
  downloadPurchaseCsv,
} from '../core/export';
import {
  DEFAULT_MATERIAL,
  normalizeMaterial,
} from '../core/materials';
import {
  exportProjectFile,
  renameProject,
} from '../core/project';
import type {
  CanvasTool,
  MaterialSpec,
  PanelId,
  Project,
  WorkspaceView,
} from '../core/types';
import { useAutosave } from '../hooks/useAutosave';
import { useCanvasSelection } from '../hooks/useCanvasSelection';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useProjectEditor, type ProjectEditor } from '../hooks/useProjectEditor';
import { usePurchaseReport } from '../hooks/usePurchaseReport';
import { BottomSheet } from './BottomSheet';
import { CanvasStage } from './CanvasStage';
import { Desktop3DPanel } from './Desktop3DPanel';
import { Inspector } from './Inspector';
import { MobileToolbar, PANEL_META, PANEL_ORDER } from './MobileToolbar';
import { Modal } from './Modal';
import { PurchaseView } from './PurchaseView';
import { useToast } from './Toast';
import { TopBar } from './TopBar';
import { ViewSwitch } from './ViewSwitch';
import { CutPanel } from './panels/CutPanel';
import { MaterialPanel } from './panels/MaterialPanel';
import { RoomPanel } from './panels/RoomPanel';
import { TemplatesPanel } from './panels/TemplatesPanel';

const ThreePreview = lazy(() =>
  import('./ThreePreview').then((module) => ({ default: module.ThreePreview })),
);

function ThreePreviewBoundary({
  project,
  editor,
}: {
  project: Project;
  editor: ProjectEditor;
}) {
  return (
    <Suspense
      fallback={
        <div className="three-preview" role="status" aria-live="polite">
          <div className="three-loading">
            <span className="spinner" aria-hidden="true" />
            <span>正在加载 3D 场景…</span>
          </div>
        </div>
      }
    >
      <ThreePreview project={project} editor={editor} />
    </Suspense>
  );
}

interface WorkspaceProps {
  initialProject: Project;
  onBack: () => void;
}

export function Workspace({ initialProject, onBack }: WorkspaceProps) {
  const editor = useProjectEditor(initialProject);
  const project = editor.project;
  const design = useMemo(() => effectiveDesign(project), [project.room, project.cells]);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const toast = useToast();
  const autosave = useAutosave(project);
  const reportState = usePurchaseReport(project);

  const [view, setView] = useState<WorkspaceView>('2d');
  const [activePanel, setActivePanel] = useState<PanelId>('material');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tool, setTool] = useState<CanvasTool>('brush');
  const [showGrid, setShowGrid] = useState(true);
  const [showDims, setShowDims] = useState(true);
  const [activeMaterial, setActiveMaterialState] = useState<MaterialSpec>(() => {
    const initial = effectiveDesign(initialProject).pieces.find((piece) => piece.material)?.material;
    return normalizeMaterial(initial ?? DEFAULT_MATERIAL);
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [clearOpen, setClearOpen] = useState(false);
  const [exporting2D, setExporting2D] = useState(false);
  const errorNotifiedRef = useRef<string | null>(null);
  const backRequestRef = useRef(false);

  const setActiveMaterial = useCallback((material: MaterialSpec) => {
    setActiveMaterialState(normalizeMaterial(material));
  }, []);
  const { select: setSelectedId, selectedPiece, allSelected, fillSelected: handleFillSelected } =
    useCanvasSelection(editor, design, activeMaterial, setActiveMaterial,
      view === '2d' && !moreOpen && !renameOpen && !clearOpen && !sheetOpen);

  useEffect(() => {
    if (isDesktop) setSheetOpen(false);
  }, [isDesktop]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);

  // Saving errors should be visible without blocking further editing; the header keeps
  // the persistent "保存失败" status and tooltip for as long as the error remains.
  useEffect(() => {
    if (autosave.status === 'error' && autosave.error && errorNotifiedRef.current !== autosave.error) {
      errorNotifiedRef.current = autosave.error;
      toast.notify(`自动保存失败：${autosave.error} 可在“更多”中导出 JSON 备份。`, 'error');
    }
    if (autosave.status === 'saved') errorNotifiedRef.current = null;
  }, [autosave.status, autosave.error, toast]);

  // Undo / redo shortcuts for desktop; inputs and dialogs keep their native behaviour.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || editor.isStroking || renameOpen || clearOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches('input:not([type="range"]), textarea, select') || target?.isContentEditable) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        editor.undo();
        if (view === '2d') toast.notify(editor.canUndo ? '已撤销。' : '没有可撤销的操作。');
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        editor.redo();
        if (view === '2d') toast.notify(editor.canRedo ? '已重做。' : '没有可重做的操作。');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor, renameOpen, clearOpen, toast, view]);

  const chooseTool = useCallback(
    (next: CanvasTool) => {
      setTool(next);
      if (!isDesktop) setSheetOpen(false);
    },
    [isDesktop],
  );

  const pickMaterial = useCallback(
    (material: MaterialSpec) => {
      setActiveMaterial(normalizeMaterial(material));
    },
    [setActiveMaterial],
  );

  const openPanel = (panel: PanelId) => {
    if (activePanel === panel && sheetOpen) {
      setSheetOpen(false);
      return;
    }
    setActivePanel(panel);
    setSheetOpen(true);
  };

  const changeView = (next: WorkspaceView) => {
    setView(next);
    setMoreOpen(false);
    setSheetOpen(false);
  };

  const handlePatternApplied = (cellKey: string) => {
    setSelectedId(`${cellKey}:r0`);
  };

  const handleTemplateApplied = () => {
    setSelectedId(null);
  };

  const handleExportProject = () => {
    setMoreOpen(false);
    downloadProjectJson(editor.project, exportProjectFile(editor.project));
    toast.notify('已导出项目 JSON 文件。', 'success');
  };

  const handleExport2D = async () => {
    setMoreOpen(false);
    if (exporting2D) return;
    setExporting2D(true);
    try {
      const kind = await exportDesignPng(editor.project);
      toast.notify(
        kind === 'png'
          ? '已导出 2D 高清效果图。'
          : '浏览器未能生成 PNG，已改为导出 SVG 矢量效果图。',
        kind === 'png' ? 'success' : 'info',
      );
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '2D 效果图导出失败。', 'error');
    } finally {
      setExporting2D(false);
    }
  };

  const handleExportCsv = () => {
    const report = reportState.report;
    if (!report) {
      toast.notify('排样尚未完成，请稍后再试。', 'info');
      return;
    }
    if (reportState.status === 'loading') {
      toast.notify('排样正在更新，请稍后再试。', 'info');
      return;
    }
    downloadPurchaseCsv(editor.project, report, editor.project.lossRate);
    toast.notify('已导出采购清单 CSV。', 'success');
  };

  const handleLossChange = (rate: number) => {
    const next = Math.round(Math.max(0, Math.min(0.5, rate)) * 100) / 100;
    editor.update((p) => (Math.abs(p.lossRate - next) < 1e-9 ? p : { ...p, lossRate: next }));
  };

  const openRename = () => {
    setMoreOpen(false);
    setRenameDraft(editor.project.name);
    setRenameOpen(true);
  };

  const submitRename = () => {
    const name = renameDraft.trim();
    if (!name) return;
    const changed = editor.update((p) => renameProject(p, name));
    setRenameOpen(false);
    if (changed) toast.notify('项目已重命名。', 'success');
  };

  const confirmClear = () => {
    const changed = editor.update((p) => clearDesign(p));
    setClearOpen(false);
    setSelectedId(null);
    if (changed) toast.notify('画布已清空，可撤销恢复。', 'success');
  };

  const handleBack = async () => {
    if (backRequestRef.current) return;
    backRequestRef.current = true;
    await autosave.flush();
    onBack();
  };

  const basePanelProps = {
    project,
    editor,
    design,
    selectedPiece,
    allSelected,
    activeMaterial,
    setActiveMaterial,
    onFillSelected: handleFillSelected,
  };
  const renderPanel = (panel: PanelId) => {
    switch (panel) {
      case 'material':
        return <MaterialPanel {...basePanelProps} />;
      case 'cut':
        return (
          <CutPanel
            {...basePanelProps}
            onPatternApplied={handlePatternApplied}
            onEnterSelectMode={() => {
              setTool('select');
              if (!isDesktop) setSheetOpen(false);
              toast.notify('已切换到选择工具。点按区域后可继续裁切或填色。', 'info');
            }}
          />
        );
      case 'templates':
        return <TemplatesPanel editor={editor} onTemplateApplied={handleTemplateApplied} />;
      case 'room':
        return <RoomPanel {...basePanelProps} />;
      default:
        return null;
    }
  };

  const sharedStageProps = {
    project,
    design,
    editor,
    tool,
    activeMaterial,
    selectedPiece,
    allSelected,
    onSelect: setSelectedId,
    onPickMaterial: pickMaterial,
    onToolChange: chooseTool,
    showGrid,
    showDims,
    isDesktopLayout: isDesktop,
  };

  const purchaseView = (
    <PurchaseView
      project={project}
      report={reportState.report}
      status={reportState.status}
      error={reportState.error}
      onRetry={reportState.retry}
      onLossChange={handleLossChange}
      onBackToEdit={() => changeView('2d')}
      onExportCsv={handleExportCsv}
      onExport2D={() => void handleExport2D()}
    />
  );

  const topBar = (
    <TopBar
      project={project}
      view={view}
      onViewChange={changeView}
      onBack={() => void handleBack()}
      onRename={openRename}
      onMore={() => setMoreOpen((v) => !v)}
      onUndo={() => {
        setMoreOpen(false);
        editor.undo();
      }}
      onRedo={() => {
        setMoreOpen(false);
        editor.redo();
      }}
      canUndo={editor.canUndo}
      canRedo={editor.canRedo}
      saveStatus={autosave.status}
      saveError={autosave.error}
      isDesktop={isDesktop}
      moreOpen={moreOpen}
    />
  );

  return (
    <div className={`workspace workspace--${view}`}>
      {topBar}

      {isDesktop ? (
        view === '2d' ? (
          <div className="workspace__desktop">
            <aside className="side-panel side-panel--tools" aria-label="编辑工具面板">
              <div className="side-panel__tabs" role="tablist" aria-label="编辑面板">
                {PANEL_ORDER.map((panel) => {
                  const meta = PANEL_META[panel];
                  const Icon = meta.icon;
                  const active = activePanel === panel;
                  return (
                    <button
                      key={panel}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`side-tab ${active ? 'is-active' : ''}`}
                      onClick={() => setActivePanel(panel)}
                    >
                      <Icon size={18} strokeWidth={1.95} aria-hidden="true" />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="side-panel__body">{renderPanel(activePanel)}</div>
            </aside>
            <main className="workspace__main workspace__main--canvas">
              <CanvasStage {...sharedStageProps} />
            </main>
            <Inspector
              project={project}
              selectedPiece={selectedPiece}
              allSelected={allSelected}
              editor={editor}
              report={reportState.report}
              reportStatus={reportState.status}
              onFillSelected={handleFillSelected}
              onGoPurchase={() => changeView('purchase')}
              showGrid={showGrid}
              showDims={showDims}
              onShowGridChange={setShowGrid}
              onShowDimsChange={setShowDims}
              onExport2D={() => void handleExport2D()}
              onExportProject={handleExportProject}
            />
          </div>
        ) : view === '3d' ? (
          <div className="workspace__desktop workspace__desktop--3d">
            <Desktop3DPanel project={project} design={design} editor={editor} />
            <main className="workspace__main workspace__main--preview">
              <ThreePreviewBoundary project={project} editor={editor} />
            </main>
          </div>
        ) : (
          <div className="workspace__desktop workspace__desktop--purchase">
            <main className="workspace__main workspace__main--purchase">{purchaseView}</main>
          </div>
        )
      ) : (
        <div className="workspace__mobile">
          <main className={`workspace__main workspace__main--${view}`}>
            <div className="workspace__floating-switch">
              <ViewSwitch view={view} onChange={changeView} />
            </div>
            {view === '2d' ? (
              <CanvasStage {...sharedStageProps} />
            ) : view === '3d' ? (
              <ThreePreviewBoundary project={project} editor={editor} />
            ) : (
              purchaseView
            )}
          </main>
          {view === '2d' ? (
            <>
              <MobileToolbar activePanel={activePanel} sheetOpen={sheetOpen} onPanelClick={openPanel} />
              <BottomSheet
                open={sheetOpen}
                onClose={() => setSheetOpen(false)}
                title={PANEL_META[activePanel].eyebrow}
                eyebrow="编辑面板"
              >
                {renderPanel(activePanel)}
              </BottomSheet>
            </>
          ) : null}
        </div>
      )}

      {moreOpen ? (
        <>
          <button
            type="button"
            className="menu-scrim"
            onClick={() => setMoreOpen(false)}
            aria-label="关闭更多操作菜单"
          />
          <div className="overflow-menu" role="menu" aria-label="更多操作">
            <div className="overflow-menu__head">
              <span>当前项目</span>
              <strong>{project.name}</strong>
            </div>
            <button type="button" role="menuitem" onClick={openRename}>
              <Pencil size={16} /> 重命名项目
            </button>
            <button type="button" role="menuitem" onClick={handleExportProject}>
              <FileJson size={16} /> 导出项目 JSON
            </button>
            <button type="button" role="menuitem" onClick={() => void handleExport2D()} disabled={exporting2D}>
              <ImageDown size={16} /> {exporting2D ? '正在生成高清图…' : '导出 2D 高清效果图'}
            </button>
            {view === '2d' ? (
              <>
                <span className="overflow-menu__divider" />
                <button type="button" role="menuitemcheckbox" aria-checked={showGrid} onClick={() => { setShowGrid((v) => !v); setMoreOpen(false); }}>
                  <Grid3X3 size={16} /> {showGrid ? '隐藏网格线' : '显示网格线'}
                </button>
                <button type="button" role="menuitemcheckbox" aria-checked={showDims} onClick={() => { setShowDims((v) => !v); setMoreOpen(false); }}>
                  <Ruler size={16} /> {showDims ? '隐藏尺寸标注' : '显示尺寸标注'}
                </button>
              </>
            ) : null}
            <span className="overflow-menu__divider" />
            <button
              type="button"
              role="menuitem"
              className="is-danger"
              onClick={() => {
                setMoreOpen(false);
                setClearOpen(true);
              }}
            >
              <Trash size={16} /> 清空画布…
            </button>
          </div>
        </>
      ) : null}

      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="重命名项目"
        eyebrow="项目名称"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitRename();
          }}
          className="dialog-form"
        >
          <label className="dialog-field">
            <span>项目名称</span>
            <input
              data-autofocus
              type="text"
              value={renameDraft}
              maxLength={60}
              onChange={(event) => setRenameDraft(event.target.value)}
              placeholder="例如：暮青拱廊 · 客厅方案"
            />
          </label>
          <div className="dialog-actions">
            <button type="button" className="button button--outline" onClick={() => setRenameOpen(false)}>
              取消
            </button>
            <button type="submit" className="button button--primary" disabled={!renameDraft.trim()}>
              保存名称
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="清空画布？"
        footer={
          <>
            <button type="button" className="button button--outline" onClick={() => setClearOpen(false)}>
              取消
            </button>
            <button type="button" className="button button--danger" onClick={confirmClear}>
              <Trash size={16} /> 清空画布
            </button>
          </>
        }
      >
        <p className="dialog-text">
          将移除全部材质与裁切，保留房间设置、禁铺区和自定义色库。清空后可撤销恢复。
        </p>
      </Modal>
    </div>
  );
}
