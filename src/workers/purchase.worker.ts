/// <reference lib="webworker" />
import { calculatePurchaseReport } from '../core/purchase';
import type { Project } from '../core/types';

interface PurchaseRequest {
  id: number;
  project: Project;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<PurchaseRequest>) => {
  const { id, project } = event.data;
  try {
    const report = calculatePurchaseReport(project);
    scope.postMessage({ id, report });
  } catch (error) {
    scope.postMessage({
      id,
      error: error instanceof Error ? error.message : '裁切排样计算失败。',
    });
  }
};

export {};
