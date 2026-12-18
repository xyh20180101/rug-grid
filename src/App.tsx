import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  downloadProjectJson,
} from './core/export';
import { ensureFloorDefaults } from './core/floor';
import {
  createBlankProject,
  createExampleProject,
  duplicateProject,
  exportProjectFile,
  parseImportedProject,
  renameProject,
} from './core/project';
import type { Project } from './core/types';
import {
  deleteProjectFromDb,
  listProjects,
  putProject,
} from './storage/db';
import { ProjectHub } from './components/ProjectHub';
import { ToastProvider, useToast } from './components/Toast';

const Workspace = lazy(() =>
  import('./components/Workspace').then((module) => ({ default: module.Workspace })),
);

function AppInner() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const toast = useToast();
  const seededRef = useRef(false);

  const load = useCallback(async (shouldSeed = true) => {
    setLoadError(null);
    try {
      let all = (await listProjects()).map(ensureFloorDefaults);
      if (all.length === 0 && shouldSeed && !seededRef.current) {
        seededRef.current = true;
        const example = createExampleProject();
        await putProject(example);
        all = [example];
      }
      setProjects(all);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : '读取本地项目失败，请检查浏览器的存储权限。',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const sortedProjects = useCallback((items: Project[]) => {
    return items.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, []);

  const handleCreate = async () => {
    let nextNumber = 1;
    while (projects.some((project) => project.name === `未命名项目 ${nextNumber}`)) {
      nextNumber += 1;
    }
    const project = createBlankProject(`未命名项目 ${nextNumber}`);
    await putProject(project);
    seededRef.current = true;
    setProjects((prev) => sortedProjects([project, ...prev.filter((p) => p.id !== project.id)]));
    setActiveId(project.id);
  };

  const handleOpen = (id: string) => {
    setActiveId(id);
  };

  const handleBack = async () => {
    setActiveId(null);
    setLoading(true);
    // The active Workspace has already flushed its latest snapshot before calling back.
    await load(false);
  };

  const handleRename = async (project: Project, name: string) => {
    const updated = renameProject(project, name);
    await putProject(updated);
    setProjects((prev) => sortedProjects(prev.map((p) => (p.id === project.id ? updated : p))));
  };

  const handleDuplicate = async (project: Project) => {
    const copy = duplicateProject(project);
    await putProject(copy);
    setProjects((prev) => sortedProjects([copy, ...prev]));
  };

  const handleDelete = async (project: Project) => {
    await deleteProjectFromDb(project.id);
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
  };

  const handleExport = (project: Project) => {
    downloadProjectJson(project, exportProjectFile(project));
    toast.notify('已导出项目 JSON 文件。', 'success');
  };

  const handleImportFile = async (file: File) => {
    if (file.size > 12 * 1024 * 1024) {
      throw new Error('项目文件超过 12 MB，无法导入。');
    }
    const text = await file.text();
    const imported = parseImportedProject(text);
    await putProject(imported);
    seededRef.current = true;
    setProjects((prev) => sortedProjects([imported, ...prev]));
    toast.notify(`已导入并打开「${imported.name}」。`, 'success');
    setActiveId(imported.id);
  };

  if (activeId) {
    const active = projects.find((project) => project.id === activeId);
    if (active) {
      return (
        <Suspense
          fallback={
            <div className="workspace-boot" role="status" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              <span>正在打开设计画布…</span>
            </div>
          }
        >
          <Workspace
            key={active.id}
            initialProject={active}
            onBack={() => {
              void handleBack();
            }}
          />
        </Suspense>
      );
    }
  }

  return (
    <ProjectHub
      projects={projects}
      loading={loading}
      loadError={loadError}
      onRetryLoad={() => {
        setLoading(true);
        void load(true);
      }}
      onCreate={handleCreate}
      onOpen={handleOpen}
      onRename={handleRename}
      onDuplicate={handleDuplicate}
      onDelete={handleDelete}
      onExport={handleExport}
      onImportFile={handleImportFile}
    />
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
