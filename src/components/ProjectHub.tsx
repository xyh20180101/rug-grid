import { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Download,
  HardDrive,
  Pencil,
  Plus,
  RefreshCw,
  Trash,
  Upload,
} from 'lucide-react';
import type { Project } from '../core/types';
import { Modal } from './Modal';
import { RugArtwork } from './RugArtwork';
import { useToast } from './Toast';
import { BrandLockup } from './BrandMark';

interface ProjectHubProps {
  projects: Project[];
  loading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onCreate: () => Promise<void>;
  onOpen: (id: string) => void;
  onRename: (project: Project, name: string) => Promise<void>;
  onDuplicate: (project: Project) => Promise<void>;
  onDelete: (project: Project) => Promise<void>;
  onExport: (project: Project) => void;
  onImportFile: (file: File) => Promise<void>;
}

function updatedLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '刚刚更新';
  const diff = Date.now() - date.getTime();
  if (diff < 60_000) return '刚刚更新';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前更新`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前更新`;
  const now = new Date();
  const sameYear = now.getFullYear() === date.getFullYear();
  const md = `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  return sameYear ? `${md}更新` : `${date.getFullYear()} 年 ${md}更新`;
}

export function ProjectHub({
  projects,
  loading,
  loadError,
  onRetryLoad,
  onCreate,
  onOpen,
  onRename,
  onDuplicate,
  onDelete,
  onExport,
  onImportFile,
}: ProjectHubProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'create' | 'import' | null>(null);
  const [renameTarget, setRenameTarget] = useState<Project | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const handleCreate = async () => {
    if (busy) return;
    setBusy('create');
    try {
      await onCreate();
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '无法创建项目，请重试。', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    setBusy('import');
    try {
      await onImportFile(file);
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '项目文件导入失败。', 'error');
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openRename = (project: Project) => {
    setRenameTarget(project);
    setRenameDraft(project.name);
  };

  const submitRename = async () => {
    if (!renameTarget || !renameDraft.trim() || renaming) return;
    setRenaming(true);
    try {
      await onRename(renameTarget, renameDraft.trim());
      setRenameTarget(null);
      toast.notify('项目名称已更新。', 'success');
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '重命名失败，请重试。', 'error');
    } finally {
      setRenaming(false);
    }
  };

  const duplicate = async (project: Project) => {
    try {
      await onDuplicate(project);
      toast.notify(`已复制「${project.name}」。`, 'success');
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '复制失败，请重试。', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget);
      toast.notify(`已删除「${deleteTarget.name}」。`, 'success');
      setDeleteTarget(null);
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '删除失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="hub hub--center">
        <div className="hub-loading" role="status" aria-live="polite">
          <BrandLockup />
          <span className="spinner" aria-hidden="true" />
          <p>正在读取本地项目…</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="hub hub--center">
        <div className="hub-error" role="alert">
          <BrandLockup />
          <h1>无法读取本地项目</h1>
          <p>{loadError}</p>
          <p className="hub-error__hint">
            项目保存在当前浏览器的 IndexedDB 中。无痕模式或站点数据限制可能导致读取失败，请检查后重试。
          </p>
          <button type="button" className="button button--primary" onClick={onRetryLoad}>
            <RefreshCw size={16} /> 重新读取
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="hub">
      <header className="hub-header">
        <BrandLockup />
        <div className="hub-header__actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={(event) => void handleImport(event.target.files?.[0])}
            aria-label="选择要导入的项目 JSON 文件"
          />
          <button
            type="button"
            className="button button--outline button--header"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy !== null}
          >
            <Upload size={16} />
            <span>{busy === 'import' ? '正在导入…' : '导入项目'}</span>
          </button>
          <button
            type="button"
            className="button button--primary button--header"
            onClick={() => void handleCreate()}
            disabled={busy !== null}
          >
            <Plus size={17} />
            <span>{busy === 'create' ? '正在创建…' : '新建项目'}</span>
          </button>
        </div>
      </header>

      <main className="hub-main">
        <section className="hub-hero">
          <div className="hub-hero__copy">
            <p className="eyebrow">拼花设计工具</p>
            <h1>模块地毯拼花设计</h1>
            <p className="hub-hero__lead">
              按房间网格组合颜色、纹理和几何裁切，实时统计采购数量并预览 3D 铺设效果。
            </p>
          </div>
          <div className="hub-hero__note">
            <span className="hub-hero__note-icon" aria-hidden="true">
              <HardDrive size={18} />
            </span>
            <p>
              <strong>本地保存</strong>
              项目自动保存在当前浏览器，不上传云端。
            </p>
          </div>
        </section>

        <section className="hub-projects" aria-label="我的项目">
          <div className="hub-projects__heading">
            <h2>我的项目</h2>
            <span>{projects.length} 个项目</span>
          </div>

          {projects.length === 0 ? (
            <div className="hub-empty">
              <div className="hub-empty__art" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <h3>还没有项目</h3>
              <p>新建空白项目，或导入之前导出的 JSON 文件。</p>
              <button type="button" className="button button--primary" onClick={() => void handleCreate()}>
                <Plus size={17} /> 新建第一个项目
              </button>
            </div>
          ) : (
            <div className="project-grid">
              {projects.map((project) => (
                <article className="project-tile" key={project.id}>
                  <button
                    type="button"
                    className="project-tile__preview"
                    onClick={() => onOpen(project.id)}
                    aria-label={`打开项目：${project.name}`}
                  >
                    <RugArtwork project={project} className="project-tile__art" />
                    <span className="project-tile__open">
                      打开项目 <ArrowUpRight size={15} />
                    </span>
                  </button>
                  <div className="project-tile__meta">
                    <div className="project-tile__title-row">
                      <button
                        type="button"
                        className="project-tile__title"
                        onClick={() => onOpen(project.id)}
                        title={project.name}
                      >
                        {project.name}
                      </button>
                      <div className="project-tile__actions">
                        <button
                          type="button"
                          className="icon-button icon-button--small"
                          onClick={() => openRename(project)}
                          aria-label={`重命名 ${project.name}`}
                          title="重命名"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button--small"
                          onClick={() => void duplicate(project)}
                          aria-label={`复制 ${project.name}`}
                          title="复制项目"
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button--small"
                          onClick={() => onExport(project)}
                          aria-label={`导出 ${project.name} 的项目文件`}
                          title="导出 JSON"
                        >
                          <Download size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button--small project-tile__delete"
                          onClick={() => setDeleteTarget(project)}
                          aria-label={`删除 ${project.name}`}
                          title="删除项目"
                        >
                          <Trash size={15} />
                        </button>
                      </div>
                    </div>
                    <p className="project-tile__facts">
                      {project.room.widthCm} × {project.room.heightCm} cm
                      <i aria-hidden="true" />
                      单块 {project.room.tileSizeCm} cm
                      <i aria-hidden="true" />
                      {updatedLabel(project.updatedAt)}
                    </p>
                  </div>
                </article>
              ))}
              <button type="button" className="project-new-tile" onClick={() => void handleCreate()}>
                <span className="project-new-tile__icon">
                  <Plus size={22} />
                </span>
                <strong>新建空白项目</strong>
                <small>默认房间 320 × 240 cm</small>
              </button>
            </div>
          )}
        </section>
      </main>

      <footer className="hub-footer">
        <span>织格 ZHIGE · 本地设计工具</span>
        <span>自动保存 · 支持 JSON 导入导出</span>
      </footer>

      <Modal
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title="重命名项目"
        eyebrow="项目名称"
      >
        <form
          className="dialog-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submitRename();
          }}
        >
          <label className="dialog-field">
            <span>项目名称</span>
            <input
              data-autofocus
              type="text"
              maxLength={60}
              value={renameDraft}
              onChange={(event) => setRenameDraft(event.target.value)}
              placeholder="例如：客厅拼花"
            />
          </label>
          <div className="dialog-actions">
            <button type="button" className="button button--outline" onClick={() => setRenameTarget(null)}>
              取消
            </button>
            <button
              type="submit"
              className="button button--primary"
              disabled={!renameDraft.trim() || renaming}
            >
              {renaming ? '保存中…' : '保存名称'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="删除这个项目？"
        eyebrow="删除后无法恢复"
        footer={
          <>
            <button
              type="button"
              className="button button--outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              取消
            </button>
            <button
              type="button"
              className="button button--danger"
              onClick={() => void confirmDelete()}
              disabled={deleting}
            >
              <Trash size={16} /> {deleting ? '正在删除…' : '删除项目'}
            </button>
          </>
        }
      >
        <p className="dialog-text">
          将删除「{deleteTarget?.name}」的房间设置、拼花、自定义颜色和采购数据。需要备份时，请先导出 JSON。
        </p>
      </Modal>
    </div>
  );
}
