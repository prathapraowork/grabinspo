export type CaptureKind = 'still' | 'gif';

export type CaptureRecord = {
  id: string;
  kind: CaptureKind;
  blob: Blob;
  title: string;
  sourceUrl: string;
  capturedAt: number;
  startTime: number;
  endTime?: number;
};

const DATABASE = 'grabinspo-local';
const VERSION = 1;
const STORE = 'captures';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('capturedAt', 'capturedAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local capture history.'));
  });
}

export async function addCapture(record: Omit<CaptureRecord, 'id' | 'capturedAt'>): Promise<CaptureRecord> {
  const item: CaptureRecord = { ...record, id: crypto.randomUUID(), capturedAt: Date.now() };
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(item);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not save this capture.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Capture history write was cancelled.'));
  });
  db.close();
  return item;
}

export async function listCaptures(): Promise<CaptureRecord[]> {
  const db = await openDatabase();
  const items = await new Promise<CaptureRecord[]>((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as CaptureRecord[]).sort((a, b) => b.capturedAt - a.capturedAt));
    request.onerror = () => reject(request.error ?? new Error('Could not read local capture history.'));
  });
  db.close();
  return items;
}

export async function removeCapture(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Could not remove this capture.'));
  });
  db.close();
}

export async function clearCaptures(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Could not clear capture history.'));
  });
  db.close();
}

export async function pruneCaptures(retentionDays: number | 'forever'): Promise<void> {
  if (retentionDays === 'forever') return;
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const items = await listCaptures();
  const expired = items.filter((item) => item.capturedAt < cutoff);
  if (!expired.length) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const item of expired) store.delete(item.id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not clean expired history.'));
  });
  db.close();
}
