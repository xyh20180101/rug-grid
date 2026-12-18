import { useCallback, useMemo, useRef, useState } from 'react';
import { touchProject } from '../core/project';
import type { Project } from '../core/types';

const HISTORY_LIMIT = 60;

interface EditorState {
  project: Project;
  past: Project[];
  future: Project[];
  /** Non-null while a drag stroke is being previewed; never pushed until stroke end. */
  strokeBase: Project | null;
}

export interface ProjectEditor {
  project: Project;
  canUndo: boolean;
  canRedo: boolean;
  isStroking: boolean;
  /** Commit one undoable change. Returns false when updater made no change. */
  update: (updater: (project: Project) => Project) => boolean;
  beginStroke: () => void;
  previewStroke: (updater: (project: Project) => Project) => void;
  endStroke: () => void;
  cancelStroke: () => void;
  undo: () => void;
  redo: () => void;
}

/**
 * Synchronous ref-backed history so fast pointer-move strokes never lose an edit to a
 * stale React closure. A pinch arriving mid-stroke calls cancelStroke() to restore the
 * snapshot exactly, preventing accidental marks while zooming.
 */
export function useProjectEditor(initialProject: Project): ProjectEditor {
  const [state, setState] = useState<EditorState>({
    project: initialProject,
    past: [],
    future: [],
    strokeBase: null,
  });
  const ref = useRef(state);
  const apply = useCallback((next: EditorState) => {
    ref.current = next;
    setState(next);
  }, []);

  const update = useCallback(
    (updater: (project: Project) => Project): boolean => {
      const s = ref.current;
      if (s.strokeBase) return false;
      const candidate = updater(s.project);
      if (!candidate || candidate === s.project) return false;
      const next = touchProject(candidate);
      apply({
        project: next,
        past: [...s.past.slice(-(HISTORY_LIMIT - 1)), s.project],
        future: [],
        strokeBase: null,
      });
      return true;
    },
    [apply],
  );

  const beginStroke = useCallback(() => {
    const s = ref.current;
    if (s.strokeBase) return;
    apply({ ...s, strokeBase: s.project });
  }, [apply]);

  const previewStroke = useCallback(
    (updater: (project: Project) => Project) => {
      const s = ref.current;
      if (!s.strokeBase) return;
      const candidate = updater(s.project);
      if (!candidate || candidate === s.project) return;
      apply({ ...s, project: candidate });
    },
    [apply],
  );

  const endStroke = useCallback(() => {
    const s = ref.current;
    if (!s.strokeBase) return;
    if (s.project === s.strokeBase) {
      apply({ ...s, strokeBase: null });
      return;
    }
    apply({
      project: touchProject(s.project),
      past: [...s.past.slice(-(HISTORY_LIMIT - 1)), s.strokeBase],
      future: [],
      strokeBase: null,
    });
  }, [apply]);

  const cancelStroke = useCallback(() => {
    const s = ref.current;
    if (!s.strokeBase) return;
    apply({ ...s, project: s.strokeBase, strokeBase: null });
  }, [apply]);

  const undo = useCallback(() => {
    const s = ref.current;
    if (s.past.length === 0) return;
    const previous = s.past[s.past.length - 1];
    apply({
      project: touchProject(previous),
      past: s.past.slice(0, -1),
      future: [s.project, ...s.future].slice(0, HISTORY_LIMIT),
      strokeBase: null,
    });
  }, [apply]);

  const redo = useCallback(() => {
    const s = ref.current;
    if (s.future.length === 0) return;
    const [next, ...rest] = s.future;
    apply({
      project: touchProject(next),
      past: [...s.past.slice(-(HISTORY_LIMIT - 1)), s.project],
      future: rest,
      strokeBase: null,
    });
  }, [apply]);

  return useMemo(
    () => ({
      project: state.project,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      isStroking: state.strokeBase !== null,
      update,
      beginStroke,
      previewStroke,
      endStroke,
      cancelStroke,
      undo,
      redo,
    }),
    [
      state.project,
      state.past.length,
      state.future.length,
      state.strokeBase,
      update,
      beginStroke,
      previewStroke,
      endStroke,
      cancelStroke,
      undo,
      redo,
    ],
  );
}
