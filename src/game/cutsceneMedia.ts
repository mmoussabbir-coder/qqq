export interface CutsceneMediaRecord {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  mimeType: string;
  size: number;
  createdAt: number;
  blob: Blob;
}

export type CutsceneMediaMeta = Omit<CutsceneMediaRecord, 'blob'>;

const DB_NAME = 'gravity_protocol_media_v1';
const STORE_NAME = 'cutscene_media';

const objectUrlCache = new Map<string, string>();

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open media DB'));
  });
}

export function classifyMediaFile(file: File): 'video' | 'image' | 'audio' {
  const mt = file.type.toLowerCase();
  const nm = file.name.toLowerCase();
  if (mt.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(nm)) return 'video';
  if (mt.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/.test(nm)) return 'audio';
  return 'image';
}

export async function saveCutsceneMediaFile(file: File): Promise<CutsceneMediaMeta> {
  const kind = classifyMediaFile(file);
  const id = `csm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const rec: CutsceneMediaRecord = {
    id,
    name: file.name,
    kind,
    mimeType: file.type || (kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/png'),
    size: file.size,
    createdAt: Date.now(),
    blob: file,
  };
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Media write failed'));
  });
  const url = URL.createObjectURL(file);
  objectUrlCache.set(id, url);
  return {
    id: rec.id,
    name: rec.name,
    kind: rec.kind,
    mimeType: rec.mimeType,
    size: rec.size,
    createdAt: rec.createdAt,
  };
}

export async function listCutsceneMedia(): Promise<CutsceneMediaMeta[]> {
  try {
    const db = await openMediaDb();
    return await new Promise<CutsceneMediaMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as CutsceneMediaRecord[]) ?? [];
        resolve(
          rows
            .map(({ blob: _b, ...meta }) => meta)
            .sort((a, b) => b.createdAt - a.createdAt)
        );
      };
      req.onerror = () => reject(req.error ?? new Error('Media list failed'));
    });
  } catch {
    return [];
  }
}

export async function getCutsceneMediaObjectUrl(id: string): Promise<string | null> {
  if (!id) return null;
  const cached = objectUrlCache.get(id);
  if (cached) return cached;
  try {
    const db = await openMediaDb();
    const rec = await new Promise<CutsceneMediaRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as CutsceneMediaRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error('Media read failed'));
    });
    if (!rec?.blob) return null;
    const url = URL.createObjectURL(rec.blob);
    objectUrlCache.set(id, url);
    return url;
  } catch {
    return null;
  }
}

export async function deleteCutsceneMedia(id: string): Promise<void> {
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Media delete failed'));
    });
  } catch {
    // Ignore cleanup errors when storage unavailable
  }
}
