import type { Project } from '../core/types';

const DB_NAME = 'zhige-rug-grid';
const DB_VERSION = 1;
const STORE = 'projects';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('当前浏览器不支持 IndexedDB，本地保存不可用。'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地项目数据库。'));
    request.onblocked = () => reject(new Error('本地数据库被其他标签页占用，请关闭旧标签页后重试。'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败。'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 写入失败。'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 写入已取消。'));
  });
}

export async function listProjects(): Promise<Project[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE, 'readonly');
  const all = await requestToPromise(tx.objectStore(STORE).getAll() as IDBRequest<Project[]>);
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await openDatabase();
  const tx = db.transaction(STORE, 'readonly');
  const project = await requestToPromise(tx.objectStore(STORE).get(id) as IDBRequest<Project | undefined>);
  return project ?? null;
}

export async function putProject(project: Project): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(project);
  await transactionDone(tx);
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await transactionDone(tx);
}

export async function putManyProjects(projects: Project[]): Promise<void> {
  if (projects.length === 0) return;
  const db = await openDatabase();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const project of projects) store.put(project);
  await transactionDone(tx);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}
