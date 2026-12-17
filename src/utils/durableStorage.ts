import type { PersistedWorkspace } from '../store/useAdsStore';
import { emitCapturedThumbnail } from './mediaThumbnail';

const DB_NAME = 'meta_ads_durable_db';
const DB_VERSION = 1;
const STORE_WORKSPACE = 'workspace';
const STORE_MEDIA = 'media';
const WORKSPACE_RECORD_KEY = 'current_workspace';

export const LIGHT_STORAGE_KEY = 'meta_ads_mobile_workspace_v3';

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_WORKSPACE)) {
          db.createObjectStore(STORE_WORKSPACE);
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          db.createObjectStore(STORE_MEDIA);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadWorkspaceFromIndexedDB(): Promise<Partial<PersistedWorkspace> | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_WORKSPACE, 'readonly');
      const store = tx.objectStore(STORE_WORKSPACE);
      const req = store.get(WORKSPACE_RECORD_KEY);
      req.onsuccess = () => {
        resolve((req.result as Partial<PersistedWorkspace> | undefined) || null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const uploadedMediaKeys = new Set<string>();
const verifiedServerMediaKeys = new Set<string>();
const savedIdbMediaKeys = new Set<string>();

export interface SavedMediaUploadResult {
  thumbnailDataUrl?: string;
  durationSeconds?: number;
  optimizedDataUrl?: string;
}

const savedUploadResults = new Map<string, SavedMediaUploadResult>();
const inFlightMediaSaves = new Map<string, Promise<SavedMediaUploadResult | null>>();

function putSingleMediaInIDB(mediaId: string, dataUrl: string): Promise<void> {
  if (!mediaId || !dataUrl) return Promise.resolve();
  const cacheKey = `${mediaId}:${dataUrl.length}`;
  if (savedIdbMediaKeys.has(cacheKey)) return Promise.resolve();

  return openDatabase().then((db) => {
    if (!db) return;
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        tx.objectStore(STORE_MEDIA).put(dataUrl, mediaId);
        tx.oncomplete = () => {
          savedIdbMediaKeys.add(cacheKey);
          resolve();
        };
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  });
}

export function saveMediaBlobToServerAndIDB(
  mediaId: string,
  dataUrl: string
): Promise<SavedMediaUploadResult | null> {
  if (!mediaId || !dataUrl) return Promise.resolve(null);
  const dedupeKey = `${mediaId}:${dataUrl.length}`;
  const cachedResult = savedUploadResults.get(dedupeKey);
  if (cachedResult) return Promise.resolve(cachedResult);

  const pending = inFlightMediaSaves.get(dedupeKey);
  if (pending) return pending;

  const task = (async (): Promise<SavedMediaUploadResult | null> => {
    await putSingleMediaInIDB(mediaId, dataUrl);

    if (uploadedMediaKeys.has(dedupeKey)) {
      return savedUploadResults.get(dedupeKey) || null;
    }
    uploadedMediaKeys.add(dedupeKey);

    try {
      const CHUNK_THRESHOLD = 10 * 1024 * 1024;
      let payload: SavedMediaUploadResult | null = null;

      if (dataUrl.length <= CHUNK_THRESHOLD) {
        // Do NOT set keepalive: true here — browsers hard-fail keepalive requests > 64KB
        const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        if (!res.ok) {
          uploadedMediaKeys.delete(dedupeKey);
          return null;
        }
        verifiedServerMediaKeys.add(dedupeKey);
        payload = (await res.json().catch(() => null)) as SavedMediaUploadResult | null;
      } else {
        const CHUNK_SIZE = 8 * 1024 * 1024;
        const total = Math.ceil(dataUrl.length / CHUNK_SIZE);
        let allOk = true;
        for (let index = 0; index < total; index++) {
          const chunk = dataUrl.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
          const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}/chunk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chunk, index, total }),
          });
          if (!res.ok) {
            allOk = false;
            break;
          }
          if (index === total - 1) {
            payload = (await res.json().catch(() => null)) as SavedMediaUploadResult | null;
          }
        }
        if (!allOk) {
          uploadedMediaKeys.delete(dedupeKey);
          return null;
        }
        verifiedServerMediaKeys.add(dedupeKey);
      }

      if (payload?.optimizedDataUrl && payload.optimizedDataUrl.startsWith('data:video')) {
        const optKey = `${mediaId}:${payload.optimizedDataUrl.length}`;
        uploadedMediaKeys.add(optKey);
        verifiedServerMediaKeys.add(optKey);
        savedUploadResults.set(optKey, payload);
        await putSingleMediaInIDB(mediaId, payload.optimizedDataUrl);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('meta-ads-media-optimized', {
              detail: { cacheKey: mediaId, dataUrl: payload.optimizedDataUrl },
            })
          );
        }
      }

      if (payload?.thumbnailDataUrl) {
        emitCapturedThumbnail(mediaId, payload.thumbnailDataUrl, payload.durationSeconds);
      }
      if (payload) {
        savedUploadResults.set(dedupeKey, payload);
      }
      return payload;
    } catch {
      uploadedMediaKeys.delete(dedupeKey);
      return null;
    }
  })().finally(() => {
    inFlightMediaSaves.delete(dedupeKey);
  });

  inFlightMediaSaves.set(dedupeKey, task);
  return task;
}

async function ensureServerHasMedia(mediaId: string, dataUrl: string): Promise<void> {
  if (!mediaId || !dataUrl) return;
  const dedupeKey = `${mediaId}:${dataUrl.length}`;
  if (verifiedServerMediaKeys.has(dedupeKey)) return;
  verifiedServerMediaKeys.add(dedupeKey);
  try {
    const headRes = await fetch(`/api/media/${encodeURIComponent(mediaId)}`, { method: 'HEAD' });
    if (headRes.ok) return;
    await saveMediaBlobToServerAndIDB(mediaId, dataUrl);
  } catch {
    verifiedServerMediaKeys.delete(dedupeKey);
  }
}

export async function saveWorkspaceToIndexedDB(workspace: PersistedWorkspace): Promise<void> {
  const db = await openDatabase();
  if (!db) return;

  // Store ONLY compact workspace in STORE_WORKSPACE so duplicate multi-adset blobs never abort IDB transactions on mobile Firefox
  const compact = compactWorkspaceMedia(workspace, false);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_WORKSPACE, 'readwrite');
      tx.objectStore(STORE_WORKSPACE).put(compact, WORKSPACE_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Persist each unique media blob individually in STORE_MEDIA
  const writtenKeys = new Map<string, string>();
  for (const camp of workspace.campaigns) {
    if (camp.creative?.customMediaDataUrl) {
      const mediaKey = camp.creative.mediaRefId || camp.id;
      if (!writtenKeys.has(mediaKey)) {
        writtenKeys.set(mediaKey, camp.creative.customMediaDataUrl);
      }
    }
  }

  for (const [mediaKey, dataUrl] of writtenKeys.entries()) {
    await putSingleMediaInIDB(mediaKey, dataUrl);
  }
}

export async function hydrateMediaFromIndexedDB(
  workspace: PersistedWorkspace
): Promise<PersistedWorkspace> {
  // Background-verify any already-present media blobs are also mirrored on the server
  const alreadyPresent = new Map<string, string>();
  for (const c of workspace.campaigns) {
    if (c.creative?.customMediaDataUrl && c.creative.customMediaDataUrl.length >= 20000) {
      const refId = c.creative.mediaRefId || c.id;
      if (!alreadyPresent.has(refId)) {
        alreadyPresent.set(refId, c.creative.customMediaDataUrl);
      }
    }
  }
  for (const [refId, dataUrl] of alreadyPresent.entries()) {
    void ensureServerHasMedia(refId, dataUrl);
  }

  const missingMediaCampaigns = workspace.campaigns.filter(
    (c) => (c.creative?.mediaRefId || c.creative?.creativeVariant === 'studio_blue') && !c.creative?.customMediaDataUrl
  );
  if (missingMediaCampaigns.length === 0) return workspace;

  const uniqueRefIds = Array.from(
    new Set(
      missingMediaCampaigns
        .map((c) => c.creative?.mediaRefId || c.id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const db = await openDatabase();
  const resolvedByRef = new Map<string, string>();
  const resolvedFromIDB = new Set<string>();

  if (db) {
    await Promise.all(
      uniqueRefIds.map(
        (refId) =>
          new Promise<void>((resolve) => {
            try {
              const tx = db.transaction(STORE_MEDIA, 'readonly');
              const req = tx.objectStore(STORE_MEDIA).get(refId);
              req.onsuccess = () => {
                if (typeof req.result === 'string' && req.result.length > 0) {
                  resolvedByRef.set(refId, req.result);
                  resolvedFromIDB.add(refId);
                }
                resolve();
              };
              req.onerror = () => resolve();
            } catch {
              resolve();
            }
          })
      )
    );
  }

  for (const refId of resolvedFromIDB) {
    const dataUrl = resolvedByRef.get(refId);
    if (dataUrl) {
      void ensureServerHasMedia(refId, dataUrl);
    }
  }

  // Fallback to server media store once per unique refId for anything not in IndexedDB
  await Promise.all(
    uniqueRefIds.map(async (refId) => {
      if (resolvedByRef.has(refId)) return;
      try {
        const res = await fetch(`/api/media/${encodeURIComponent(refId)}`);
        if (res.ok) {
          const data = (await res.json()) as { dataUrl?: string };
          if (data?.dataUrl) {
            resolvedByRef.set(refId, data.dataUrl);
            verifiedServerMediaKeys.add(`${refId}:${data.dataUrl.length}`);
            if (db) {
              try {
                const tx = db.transaction(STORE_MEDIA, 'readwrite');
                tx.objectStore(STORE_MEDIA).put(data.dataUrl, refId);
              } catch {
                // Ignore cache write error
              }
            }
          }
        }
      } catch {
        // Ignore network errors
      }
    })
  );

  if (resolvedByRef.size === 0) return workspace;

  return {
    ...workspace,
    campaigns: workspace.campaigns.map((camp) => {
      if (camp.creative?.customMediaDataUrl) return camp;
      const refId = camp.creative?.mediaRefId || camp.id;
      const dataUrl = resolvedByRef.get(refId) || resolvedByRef.get(camp.id);
      if (!dataUrl) return camp;
      return {
        ...camp,
        creative: {
          ...camp.creative,
          mediaRefId: refId,
          customMediaDataUrl: dataUrl,
        },
      };
    }),
  };
}

function compactWorkspaceMedia(
  workspace: PersistedWorkspace,
  stripThumbnails = false
): PersistedWorkspace {
  return {
    ...workspace,
    campaigns: workspace.campaigns.map((c) => {
      const rawMedia = c.creative?.customMediaDataUrl;
      const shouldStripMedia = Boolean(rawMedia && rawMedia.length >= 20000);
      if (!shouldStripMedia && !stripThumbnails) return c;
      return {
        ...c,
        creative: {
          ...c.creative,
          mediaRefId: shouldStripMedia ? c.creative.mediaRefId || c.id : c.creative.mediaRefId,
          customMediaDataUrl: shouldStripMedia ? undefined : c.creative.customMediaDataUrl,
          customThumbnailDataUrl: stripThumbnails ? undefined : c.creative.customThumbnailDataUrl,
        },
      };
    }),
  };
}

/**
 * Safely write to localStorage:
 * Compact large inline video/photo blobs into mediaRefId references while keeping lightweight
 * customThumbnailDataUrl JPEGs intact so home cards always render immediately on reload.
 */
export function saveWorkspaceToLocalStorageSafe(workspace: PersistedWorkspace): void {
  const compact = compactWorkspaceMedia(workspace, false);
  try {
    localStorage.setItem(LIGHT_STORAGE_KEY, JSON.stringify(compact));
    return;
  } catch {
    // Fallback if even thumbnails push over 5MB quota
  }

  try {
    localStorage.setItem(LIGHT_STORAGE_KEY, JSON.stringify(compactWorkspaceMedia(workspace, true)));
  } catch {
    // Ignore if storage is completely disabled
  }
}

export function buildServerSafeWorkspace(workspace: PersistedWorkspace): PersistedWorkspace {
  return compactWorkspaceMedia(workspace, false);
}

