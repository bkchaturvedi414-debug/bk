import type { PersistedWorkspace } from '../store/useAdsStore';
import {
  blobToDataUrl,
  registerPlayableMediaUrl,
  registerTrackedObjectUrl,
} from './mediaThumbnail';

const DB_NAME = 'meta_ads_durable_db';
const DB_VERSION = 1;
const STORE_WORKSPACE = 'workspace';
const STORE_MEDIA = 'media';
const WORKSPACE_RECORD_KEY = 'current_workspace';

export const LIGHT_STORAGE_KEY = 'meta_ads_mobile_workspace_v3';
const PREV_STORAGE_KEY = 'meta_ads_mobile_workspace_v2';
const LAST_CLOUD_UID_KEY = 'meta_ads_last_cloud_uid_v1';

export const MAX_CLOUD_MEDIA_FILE_BYTES = 22 * 1024 * 1024;
export const MAX_LOCAL_MEDIA_FILE_BYTES = 60 * 1024 * 1024;
export const MAX_CLOUD_MEDIA_DATAURL_CHARS = 31360000;

function withIdbTimeout<T>(promise: Promise<T>, fallback: T, ms = 6000): Promise<T> {
  if (typeof window === 'undefined') return promise;
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(fallback);
    }, ms);
    promise.then(
      (val) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      },
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

export function getLastCloudUid(): string | null {
  try {
    const val = localStorage.getItem(LAST_CLOUD_UID_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setLastCloudUid(uid: string | null): void {
  try {
    if (uid && uid.trim().length > 0) {
      localStorage.setItem(LAST_CLOUD_UID_KEY, uid.trim());
    } else {
      localStorage.removeItem(LAST_CLOUD_UID_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return withIdbTimeout(
    new Promise<IDBDatabase | null>((resolve) => {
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
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    }),
    null,
    5000
  );
}

export async function loadWorkspaceFromIndexedDB(): Promise<Partial<PersistedWorkspace> | null> {
  const db = await openDatabase();
  if (!db) return null;
  return withIdbTimeout(
    new Promise<Partial<PersistedWorkspace> | null>((resolve) => {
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
    }),
    null,
    5000
  );
}

const savedIdbMediaKeys = new Set<string>();

export function markMediaDataUrlSavedInIDB(mediaId: string, dataUrlLength: number): void {
  if (!mediaId || dataUrlLength <= 0) return;
  savedIdbMediaKeys.add(`${mediaId}:${dataUrlLength}`);
}

async function dataUrlToBlobAsync(dataUrl: string): Promise<Blob | null> {
  try {
    const res = await fetch(dataUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return blob && blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

async function readIdbMediaValue(val: unknown): Promise<string | null> {
  if (typeof val === 'string' && val.startsWith('data:')) {
    return val;
  }
  if (typeof Blob !== 'undefined' && val instanceof Blob && val.size > 0) {
    const blobUrl = registerTrackedObjectUrl(URL.createObjectURL(val));
    if (val.size > MAX_CLOUD_MEDIA_FILE_BYTES) {
      return blobUrl;
    }
    const dataUrl = await blobToDataUrl(val, 15000);
    if (dataUrl) {
      registerPlayableMediaUrl(dataUrl, blobUrl);
      return dataUrl;
    }
    return blobUrl;
  }
  return null;
}

/**
 * Store a raw File/Blob directly in IndexedDB without any base64 encoding/decoding.
 */
export async function saveRawBlobToIDB(
  mediaId: string,
  blob: Blob,
  knownDataUrlLength?: number
): Promise<boolean> {
  if (!mediaId || !blob || blob.size <= 0) return false;
  const blobKey = `${mediaId}:blob:${blob.size}`;
  if (savedIdbMediaKeys.has(blobKey)) {
    if (knownDataUrlLength) savedIdbMediaKeys.add(`${mediaId}:${knownDataUrlLength}`);
    return true;
  }

  const db = await openDatabase();
  if (!db) return false;

  const ok = await withIdbTimeout(
    new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        tx.objectStore(STORE_MEDIA).put(blob, mediaId);
        tx.oncomplete = () => {
          savedIdbMediaKeys.add(blobKey);
          if (knownDataUrlLength) savedIdbMediaKeys.add(`${mediaId}:${knownDataUrlLength}`);
          resolve(true);
        };
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    }),
    false,
    8000
  );
  return ok;
}

/**
 * Store media as binary Blob in IndexedDB using native async decoding (zero UI freeze).
 */
export async function saveMediaBlobToIDB(mediaId: string, dataUrl: string): Promise<void> {
  if (!mediaId || !dataUrl || !dataUrl.startsWith('data:')) return;
  const cacheKey = `${mediaId}:${dataUrl.length}`;
  if (savedIdbMediaKeys.has(cacheKey)) return;

  const db = await openDatabase();
  if (!db) return;

  const blob = await dataUrlToBlobAsync(dataUrl);
  const valueToStore: Blob | string = blob || dataUrl;

  await withIdbTimeout(
    new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        tx.objectStore(STORE_MEDIA).put(valueToStore, mediaId);
        tx.oncomplete = () => {
          savedIdbMediaKeys.add(cacheKey);
          if (blob) savedIdbMediaKeys.add(`${mediaId}:blob:${blob.size}`);
          resolve();
        };
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    }),
    undefined,
    8000
  );
}

export async function getSingleMediaFromIDB(mediaId: string): Promise<string | null> {
  if (!mediaId) return null;
  const db = await openDatabase();
  if (!db) return null;

  const raw = await withIdbTimeout(
    new Promise<unknown>((resolve) => {
      try {
        const tx = db.transaction(STORE_MEDIA, 'readonly');
        const req = tx.objectStore(STORE_MEDIA).get(mediaId);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }),
    null,
    6000
  );

  if (!raw) return null;
  return readIdbMediaValue(raw);
}

export async function clearLocalWorkspaceAndMedia(): Promise<void> {
  savedIdbMediaKeys.clear();
  try {
    localStorage.removeItem(LIGHT_STORAGE_KEY);
    localStorage.removeItem(PREV_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }

  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_WORKSPACE, STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_WORKSPACE).clear();
      tx.objectStore(STORE_MEDIA).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveWorkspaceToIndexedDB(workspace: PersistedWorkspace): Promise<void> {
  const db = await openDatabase();
  if (!db) return;

  // Store ONLY compact workspace in STORE_WORKSPACE so duplicate multi-adset blobs never abort IDB transactions on mobile browsers
  const compact = compactWorkspaceMedia(workspace, false);
  await withIdbTimeout(
    new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_WORKSPACE, 'readwrite');
        tx.objectStore(STORE_WORKSPACE).put(compact, WORKSPACE_RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    }),
    undefined,
    5000
  );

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
    await saveMediaBlobToIDB(mediaKey, dataUrl);
  }
}

export async function hydrateMediaFromIndexedDB(
  workspace: PersistedWorkspace
): Promise<PersistedWorkspace> {
  const missingMediaCampaigns = workspace.campaigns.filter(
    (c) =>
      (c.creative?.mediaRefId || c.creative?.creativeVariant === 'studio_blue') &&
      !c.creative?.customMediaDataUrl
  );
  if (missingMediaCampaigns.length === 0) return workspace;

  const uniqueRefIds = Array.from(
    new Set(
      missingMediaCampaigns
        .flatMap((c) => [c.creative?.mediaRefId, c.id])
        .filter((id): id is string => Boolean(id))
    )
  );

  const resolvedByRef = new Map<string, string>();
  for (const refId of uniqueRefIds) {
    const dataUrl = await getSingleMediaFromIDB(refId);
    if (dataUrl) {
      resolvedByRef.set(refId, dataUrl);
      if (dataUrl.startsWith('data:')) {
        savedIdbMediaKeys.add(`${refId}:${dataUrl.length}`);
      }
    }
  }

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
      const shouldStripMedia = Boolean(
        rawMedia && (rawMedia.length >= 20000 || rawMedia.startsWith('blob:'))
      );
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
