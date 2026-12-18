import { useCallback, useEffect, useRef, useState } from 'react';
import { putProject } from '../storage/db';
import type { Project } from '../core/types';

export type SaveStatus = 'saved' | 'saving' | 'error';

export function useAutosave(project: Project, onSaved?: (project: Project) => void): {
  status: SaveStatus;
  error: string | null;
  flush: () => Promise<void>;
} {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [error, setError] = useState<string | null>(null);
  const latestRef = useRef(project);
  const timerRef = useRef<number | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const savedCallbackRef = useRef(onSaved);
  savedCallbackRef.current = onSaved;
  const dirtyRef = useRef(false);
  const mountedRef = useRef(true);

  const write = useCallback((snapshot: Project): Promise<void> => {
    // Serialise writes so an older debounced save can never land after a flush.
    const task = queueRef.current
      .catch(() => undefined)
      .then(async () => {
        await putProject(snapshot);
        savedCallbackRef.current?.(snapshot);
        dirtyRef.current = latestRef.current !== snapshot ? dirtyRef.current : false;
        if (mountedRef.current && latestRef.current === snapshot) {
          setStatus('saved');
          setError(null);
        }
      })
      .catch((err: unknown) => {
        dirtyRef.current = true;
        if (mountedRef.current) {
          setStatus('error');
          setError(err instanceof Error ? err.message : '自动保存失败。');
        }
      });
    queueRef.current = task;
    return task;
  }, []);

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) {
      await queueRef.current.catch(() => undefined);
      return;
    }
    await write(latestRef.current);
  }, [write]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    latestRef.current = project;
    // Initial render writes once as well, which guarantees a freshly imported project
    // is already durable even if the user closes the tab immediately.
    dirtyRef.current = true;
    setStatus('saving');
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void write(latestRef.current);
    }, 320);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // Only the project snapshot should trigger debounce; write is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  useEffect(() => {
    const onHide = () => {
      if (dirtyRef.current) void flush();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      if (dirtyRef.current) void flush();
    };
  }, [flush]);

  return { status, error, flush };
}
