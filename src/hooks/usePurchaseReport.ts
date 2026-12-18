import { useEffect, useRef, useState } from 'react';
import { calculatePurchaseReport } from '../core/purchase';
import type { Project, PurchaseReport } from '../core/types';

export type ReportStatus = 'loading' | 'ready' | 'error';

interface WorkerResponse {
  id: number;
  report?: PurchaseReport;
  error?: string;
}

/**
 * Runs the 2D cutting-stock optimiser in a module worker. If a worker cannot be
 * created (very old browser / hardened embedding), the same pure algorithm falls back
 * to a debounced main-thread task. Results from stale requests are always ignored.
 */
export function usePurchaseReport(project: Project): {
  report: PurchaseReport | null;
  status: ReportStatus;
  error: string | null;
  retry: () => void;
} {
  const [report, setReport] = useState<PurchaseReport | null>(null);
  const [status, setStatus] = useState<ReportStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const workerRef = useRef<Worker | null>(null);
  const latestIdRef = useRef(0);
  const hasReportRef = useRef(false);

  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/purchase.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        if (event.data.id !== latestIdRef.current) return;
        if (event.data.error || !event.data.report) {
          setError(event.data.error ?? '裁切排样计算失败。');
          setStatus('error');
          return;
        }
        hasReportRef.current = true;
        setReport(event.data.report);
        setError(null);
        setStatus('ready');
      };
      worker.onerror = () => {
        // Let the next debounce fall back to the synchronous algorithm.
        if (workerRef.current === worker) {
          workerRef.current = null;
          worker?.terminate();
          setFallback(true);
        }
      };
      workerRef.current = worker;
      setFallback(false);
    } catch {
      workerRef.current = null;
      setFallback(true);
    }
    return () => {
      worker?.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
  }, [retryToken]);

  // Floor texture previews do not change carpet quantities or packing.
  useEffect(() => {
    const requestId = latestIdRef.current + 1;
    latestIdRef.current = requestId;
    setStatus('loading');
    let cancelled = false;
    const delay = hasReportRef.current ? 70 : 0;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      if (fallback || !workerRef.current) {
        try {
          const next = calculatePurchaseReport(project);
          if (cancelled || requestId !== latestIdRef.current) return;
          hasReportRef.current = true;
          setReport(next);
          setError(null);
          setStatus('ready');
        } catch (err) {
          if (cancelled || requestId !== latestIdRef.current) return;
          setError(err instanceof Error ? err.message : '采购统计失败。');
          setStatus('error');
        }
        return;
      }
      try {
        workerRef.current.postMessage({ id: requestId, project });
      } catch (err) {
        setError(err instanceof Error ? err.message : '无法提交排样任务。');
        setStatus('error');
      }
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [project.cells, project.room, fallback, retryToken]);

  return {
    report,
    status,
    error,
    retry: () => {
      setError(null);
      setStatus('loading');
      setRetryToken((n) => n + 1);
    },
  };
}
