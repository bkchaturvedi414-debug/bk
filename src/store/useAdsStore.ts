import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { SEED_ACCOUNTS, SEED_CAMPAIGNS, SEED_TRANSACTIONS } from '../data/seedData';
import { auth, googleProvider } from '../firebase';
import type {
  AdAccount,
  BillingTransaction,
  Campaign,
  CampaignMetricSnapshot,
  CampaignStatus,
  DataSourceState,
  DateFilterKey,
  PaymentMethod,
  SortField,
  StatusFilterKey,
} from '../types/ads';

import {
  clearLocalWorkspaceAndMedia,
  getLastCloudUid,
  getSingleMediaFromIDB,
  hydrateMediaFromIndexedDB,
  LIGHT_STORAGE_KEY,
  loadWorkspaceFromIndexedDB,
  MAX_CLOUD_MEDIA_DATAURL_CHARS,
  saveMediaBlobToIDB,
  saveWorkspaceToIndexedDB,
  saveWorkspaceToLocalStorageSafe,
  setLastCloudUid,
} from '../utils/durableStorage';
import {
  clearMediaCaches,
  ensureThumbnailForSource,
  isImageDataUrlBlack,
  resolvePlayableMediaUrlAsync,
} from '../utils/mediaThumbnail';
import {
  diversifyDuplicateBudgetsAndLikes,
  generateUniqueAdSetBudgets,
  pickUniqueDailyBudget,
  pickUniqueLikesCount,
} from '../utils/adVariety';
import {
  clearCloudMediaCaches,
  cloudAddFunds,
  cloudCreateAccount,
  cloudDeleteCampaign,
  cloudLoadMediaBlob,
  cloudRenameAccountId,
  cloudSaveAdRun,
  cloudSaveMediaBlob,
  cloudUpdateCampaign,
  cloudUpdateCampaignStatus,
  cloudUpdateSessionSelection,
  cloudUpsertAccountFields,
  ensureUserProfileAndSyncAll,
  formatCloudMediaError,
  loadCloudWorkspace,
} from '../utils/firestoreSync';
import {
  addMetricSnapshots,
  buildMetricsByDateFromDaily,
  DAY_KEY_PREFIX,
  EMPTY_METRIC_SNAPSHOT,
  getCampaignMetricsForDate,
  getLocalDateISO,
  hasDayBuckets,
} from '../utils/dateMetrics';
import {
  clearAutoSettleSchedule,
  formatAutoSettleDueLabel,
  recordAutoSettleSchedule,
  resolveAccountAutoSettlePlan,
  safeSlug,
} from '../utils/autoSettle';

const SEED_CAMPAIGN_IDS = new Set(SEED_CAMPAIGNS.map((c) => c.id));
const SEED_TX_IDS = new Set(SEED_TRANSACTIONS.map((t) => t.id));

const STORAGE_KEY = LIGHT_STORAGE_KEY;
const PREV_STORAGE_KEY = 'meta_ads_mobile_workspace_v2';
const DELETED_CAMPAIGNS_KEY = 'meta_ads_deleted_campaign_ids_v1';
const PENDING_DELETE_CAMPAIGNS_KEY = 'meta_ads_pending_cloud_delete_ids_v1';
const KNOWN_CLOUD_CAMPAIGNS_KEY = 'meta_ads_known_cloud_campaign_ids_v1';

function readIdSet(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, ids: Set<string>) {
  try {
    // Keep storage bounded while preserving tombstones
    const list = Array.from(ids);
    const trimmed = list.length > 2000 ? list.slice(list.length - 2000) : list;
    window.localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

function extractCampaignTimestamp(campaign: Campaign): number {
  const m = /(?:^|-)(\d{13})(?:$|[-_])/.exec(campaign.id);
  if (m) return Number(m[1]) || 0;
  return 0;
}

function hasSnapshotActivity(snap: CampaignMetricSnapshot): boolean {
  return (
    (Number(snap.amountSpent) || 0) > 0 ||
    (Number(snap.results) || 0) > 0 ||
    (Number(snap.impressions) || 0) > 0 ||
    (Number(snap.reach) || 0) > 0 ||
    (Number(snap.linkClicks) || 0) > 0
  );
}

export interface PersistedWorkspace {
  accounts: AdAccount[];
  campaigns: Campaign[];
  transactions: BillingTransaction[];
  selectedAccountId: string;
  loggedInAccountId: string | null;
  unreadCountOverrides: Record<string, number>;
  updatedAt: number;
}

function generateUniqueAccountId(existingIds: Set<string>): string {
  for (let i = 0; i < 20; i++) {
    const candidate = String(Math.floor(7000000000000 + Math.random() * 2999999999999));
    if (!existingIds.has(candidate)) return candidate;
  }
  return String(Date.now()).padStart(13, '7').slice(0, 13);
}

function generateUniqueMetaTxId(existingTxIds: Set<string>): string {
  const randDigits = (len: number) =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 10)).join('');
  for (let i = 0; i < 20; i++) {
    const candidate = `${randDigits(17)}-${randDigits(17)}`;
    if (!existingTxIds.has(candidate)) return candidate;
  }
  return `${Date.now()}-${Math.floor(Math.random() * 1e15)}`;
}

function formatReadableDateFromISO(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '8 December 2026';
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatShortDateFromISO(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '08 December 2026';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatFullDateFromISO(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'December 8, 2026';
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function normalizeWorkspace(parsed: Partial<PersistedWorkspace>): PersistedWorkspace | null {
  if (
    !Array.isArray(parsed.accounts) ||
    parsed.accounts.length === 0 ||
    !Array.isArray(parsed.campaigns) ||
    !Array.isArray(parsed.transactions)
  ) {
    return null;
  }

  const migratedAccounts = parsed.accounts.map((acc) => ({
    ...acc,
    username:
      acc.username && acc.username.trim().length > 0
        ? acc.username.trim().toLowerCase()
        : acc.id === '7083683629854'
          ? 'asthetic'
          : acc.name.toLowerCase().replace(/[^a-z0-9_]/g, '') || `user_${acc.id.slice(-4)}`,
  }));

  const migratedCampaigns = parsed.campaigns.map((camp) => {
    // Ensure defaultVideoUrl is attached to seeded portrait_red creatives
    if (camp.creative?.creativeVariant === 'portrait_red' && !camp.creative.defaultVideoUrl) {
      return {
        ...camp,
        creative: {
          ...camp.creative,
          defaultVideoUrl: '/assets/asthetic_ad.mp4',
        },
      };
    }
    return camp;
  });

  const validSelected =
    parsed.selectedAccountId && migratedAccounts.some((a) => a.id === parsed.selectedAccountId)
      ? parsed.selectedAccountId
      : migratedAccounts[0].id;

  const validLoggedIn =
    parsed.loggedInAccountId === null
      ? null
      : parsed.loggedInAccountId && migratedAccounts.some((a) => a.id === parsed.loggedInAccountId)
        ? parsed.loggedInAccountId
        : validSelected;

  return {
    accounts: migratedAccounts,
    campaigns: migratedCampaigns,
    transactions: parsed.transactions,
    selectedAccountId: validSelected,
    loggedInAccountId: validLoggedIn,
    unreadCountOverrides: parsed.unreadCountOverrides || { '7083683629854': 38 },
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
  };
}

function mergeWorkspaces(candidatesInput: PersistedWorkspace[]): PersistedWorkspace {
  const candidates = [...candidatesInput].sort((a, b) => {
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    return (
      b.accounts.length +
      b.campaigns.length +
      b.transactions.length -
      (a.accounts.length + a.campaigns.length + a.transactions.length)
    );
  });

  const freshest = candidates[0];
  const accountMap = new Map<string, AdAccount>();
  const usernameToId = new Map<string, string>();
  const idRemap = new Map<string, string>();

  for (const acc of freshest.accounts) {
    accountMap.set(acc.id, acc);
    usernameToId.set(acc.username.toLowerCase(), acc.id);
  }

  for (const cand of candidates.slice(1)) {
    for (const acc of cand.accounts) {
      if (accountMap.has(acc.id)) continue;
      const uname = acc.username.toLowerCase();
      const canonicalId = usernameToId.get(uname);
      if (canonicalId) {
        idRemap.set(acc.id, canonicalId);
      } else {
        accountMap.set(acc.id, acc);
        usernameToId.set(uname, acc.id);
      }
    }
  }

  const campMap = new Map<string, Campaign>();
  for (const cand of candidates) {
    for (const rawCamp of cand.campaigns) {
      const mappedAccountId = idRemap.get(rawCamp.accountId) || rawCamp.accountId;
      const camp: Campaign =
        mappedAccountId !== rawCamp.accountId ? { ...rawCamp, accountId: mappedAccountId } : rawCamp;
      const existing = campMap.get(camp.id);
      if (!existing) {
        campMap.set(camp.id, camp);
      } else {
        const mergedMedia = existing.creative?.customMediaDataUrl || camp.creative?.customMediaDataUrl;
        const mergedThumb =
          existing.creative?.customThumbnailDataUrl || camp.creative?.customThumbnailDataUrl;
        const mergedRefId =
          existing.creative?.mediaRefId ||
          camp.creative?.mediaRefId ||
          (mergedMedia ? camp.id : undefined);
        const existingHasMedia = Boolean(existing.creative?.customMediaDataUrl || existing.creative?.mediaRefId);
        const campHasMedia = Boolean(camp.creative?.customMediaDataUrl || camp.creative?.mediaRefId);

        campMap.set(camp.id, {
          ...existing,
          creative: {
            ...existing.creative,
            ...(mergedRefId ? { mediaRefId: mergedRefId } : {}),
            ...(mergedMedia ? { customMediaDataUrl: mergedMedia } : {}),
            ...(mergedThumb ? { customThumbnailDataUrl: mergedThumb } : {}),
            ...(!existingHasMedia && campHasMedia
              ? {
                  mediaType: camp.creative.mediaType,
                  creativeVariant: camp.creative.creativeVariant,
                  defaultVideoUrl: camp.creative.defaultVideoUrl,
                  mediaFilename: camp.creative.mediaFilename,
                  durationSeconds: camp.creative.durationSeconds || existing.creative.durationSeconds,
                }
              : {}),
          },
        });
      }
    }
  }

  const txMap = new Map<string, BillingTransaction>();
  for (const cand of candidates) {
    for (const rawTx of cand.transactions) {
      const mappedAccountId = idRemap.get(rawTx.accountId) || rawTx.accountId;
      const tx: BillingTransaction =
        mappedAccountId !== rawTx.accountId ? { ...rawTx, accountId: mappedAccountId } : rawTx;
      if (!txMap.has(tx.id)) {
        txMap.set(tx.id, tx);
      }
    }
  }

  const mergedAccounts = Array.from(accountMap.values());
  const mergedAccIds = new Set(mergedAccounts.map((a) => a.id));
  const mergedCampaigns = Array.from(campMap.values());
  const mergedTransactions = Array.from(txMap.values()).sort(
    (a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id)
  );

  const mergedUnread: Record<string, number> = {};
  for (const cand of [...candidates].reverse()) {
    Object.assign(mergedUnread, cand.unreadCountOverrides);
  }

  const selectedAccountId = mergedAccIds.has(freshest.selectedAccountId)
    ? freshest.selectedAccountId
    : mergedAccounts[0].id;

  const loggedInAccountId =
    freshest.loggedInAccountId === null
      ? null
      : freshest.loggedInAccountId && mergedAccIds.has(freshest.loggedInAccountId)
        ? freshest.loggedInAccountId
        : selectedAccountId;

  return {
    accounts: mergedAccounts,
    campaigns: mergedCampaigns,
    transactions: mergedTransactions,
    selectedAccountId,
    loggedInAccountId,
    unreadCountOverrides: mergedUnread,
    updatedAt: freshest.updatedAt,
  };
}

function createSeedWorkspace(): PersistedWorkspace {
  return {
    accounts: SEED_ACCOUNTS,
    campaigns: SEED_CAMPAIGNS,
    transactions: SEED_TRANSACTIONS,
    selectedAccountId: SEED_ACCOUNTS[0].id,
    loggedInAccountId: SEED_ACCOUNTS[0].id,
    unreadCountOverrides: {
      '7083683629854': 38,
    },
    updatedAt: 0,
  };
}

function loadInitialWorkspace(): { data: PersistedWorkspace; wasFromStorage: boolean } {
  try {
    const rawV3 = localStorage.getItem(STORAGE_KEY);
    if (rawV3) {
      const normalized = normalizeWorkspace(JSON.parse(rawV3) as Partial<PersistedWorkspace>);
      if (normalized) return { data: normalized, wasFromStorage: true };
    }

    // Preserve any user-created accounts from v2 cleanly
    const rawV2 = localStorage.getItem(PREV_STORAGE_KEY);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2) as Partial<PersistedWorkspace>;
      const hasCustomUserAccounts =
        Array.isArray(parsedV2.accounts) && parsedV2.accounts.some((a) => a.id !== '7083683629854');
      if (hasCustomUserAccounts) {
        const normalized = normalizeWorkspace(parsedV2);
        if (normalized) return { data: normalized, wasFromStorage: true };
      }
    }
  } catch {
    // Fallback to seed workspace
  }

  return {
    wasFromStorage: false,
    data: createSeedWorkspace(),
  };
}

function persistWorkspaceEverywhere(next: PersistedWorkspace) {
  saveWorkspaceToLocalStorageSafe(next);
  void saveWorkspaceToIndexedDB(next);
}

export function useAdsStore() {
  const initialRef = useRef(loadInitialWorkspace());
  const [workspace, setWorkspaceState] = useState<PersistedWorkspace>(() => initialRef.current.data);
  const latestWorkspaceRef = useRef<PersistedWorkspace>(initialRef.current.data);
  const hasHydratedRef = useRef(false);
  const hasUserMutatedRef = useRef(false);
  const hydrationPromiseRef = useRef<Promise<void> | null>(null);

  const [cloudUser, setCloudUser] = useState<{
    uid: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [cloudAuthReady, setCloudAuthReady] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [, setActiveDayISO] = useState<string>(() => getLocalDateISO(0));
  const cloudMetaRef = useRef<{
    profileCreatedAt: unknown;
    accountCreatedAtMap: Record<string, unknown>;
    campaignCreatedAtMap: Record<string, unknown>;
  }>({
    profileCreatedAt: null,
    accountCreatedAtMap: {},
    campaignCreatedAtMap: {},
  });
  const pendingCloudTasksRef = useRef(0);
  const profileReadyPromiseRef = useRef<Promise<void> | null>(null);
  const resolveProfileReadyRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const syncDay = () => {
      const current = getLocalDateISO(0);
      setActiveDayISO((prev) => (prev === current ? prev : current));
    };
    const timer = window.setInterval(syncDay, 60000);
    const onVis = () => {
      if (document.visibilityState === 'visible') syncDay();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    const onThumbCaptured = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          cacheKey?: string;
          thumbnailDataUrl?: string;
          durationSeconds?: number;
        }>
      ).detail;
      if (!detail?.cacheKey || !detail.thumbnailDataUrl) return;

      const updatedCamps: Campaign[] = [];
      const nextCampaigns = latestWorkspaceRef.current.campaigns.map((c) => {
        const key = c.creative?.mediaRefId || c.id;
        const legacyPrefix = c.creative?.customMediaDataUrl?.slice(0, 128);
        if (key !== detail.cacheKey && (!legacyPrefix || legacyPrefix !== detail.cacheKey)) {
          return c;
        }
        if (c.creative?.customThumbnailDataUrl === detail.thumbnailDataUrl) return c;
        const nextCamp: Campaign = {
          ...c,
          creative: {
            ...c.creative,
            customThumbnailDataUrl: detail.thumbnailDataUrl,
            durationSeconds: detail.durationSeconds || c.creative.durationSeconds,
          },
        };
        updatedCamps.push(nextCamp);
        return nextCamp;
      });

      if (updatedCamps.length === 0) return;

      const nextWs: PersistedWorkspace = {
        ...latestWorkspaceRef.current,
        campaigns: nextCampaigns,
      };
      latestWorkspaceRef.current = nextWs;
      setWorkspaceState(nextWs);
      saveWorkspaceToLocalStorageSafe(nextWs);
      void saveWorkspaceToIndexedDB(nextWs);

      const activeUser = auth.currentUser;
      if (activeUser && activeUser.emailVerified) {
        for (const uc of updatedCamps) {
          void cloudUpdateCampaign(
            activeUser.uid,
            uc,
            cloudMetaRef.current.campaignCreatedAtMap[uc.id]
          ).catch(() => {});
        }
      }
    };

    window.addEventListener('meta-ads-thumb-captured', onThumbCaptured);
    return () => {
      window.removeEventListener('meta-ads-thumb-captured', onThumbCaptured);
    };
  }, []);

  const [dateFilter, setDateFilter] = useState<DateFilterKey>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('all');
  const [sortField, setSortField] = useState<SortField>('default');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dataSource, setDataSource] = useState<DataSourceState>({
    mode: 'editable_test_workspace',
    graphVersion: 'v21.0',
    lastSyncedAt: null,
    syncError: null,
  });

  const runCloudTask = useCallback((task: () => Promise<void>) => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;
    pendingCloudTasksRef.current += 1;
    setCloudSyncStatus('syncing');
    setCloudError(null);
    void task()
      .then(() => {
        pendingCloudTasksRef.current = Math.max(0, pendingCloudTasksRef.current - 1);
        if (pendingCloudTasksRef.current === 0) {
          setCloudSyncStatus('synced');
        }
      })
      .catch((err) => {
        pendingCloudTasksRef.current = Math.max(0, pendingCloudTasksRef.current - 1);
        setCloudSyncStatus('error');
        setCloudError(formatCloudMediaError(err));
      });
  }, []);

  const setWorkspace = useCallback(
    (updater: PersistedWorkspace | ((prev: PersistedWorkspace) => PersistedWorkspace)) => {
      hasUserMutatedRef.current = true;
      const prev = latestWorkspaceRef.current;
      const rawNext = typeof updater === 'function' ? updater(prev) : updater;
      const stamped: PersistedWorkspace = {
        ...rawNext,
        updatedAt: Date.now(),
      };
      latestWorkspaceRef.current = stamped;
      setWorkspaceState(stamped);
      persistWorkspaceEverywhere(stamped);
    },
    []
  );

  const healCampaignThumbnails = useCallback(async (sourceWorkspace: PersistedWorkspace) => {
    const candidates = sourceWorkspace.campaigns.filter(
      (c) =>
        !(
          c.creative?.creativeVariant === 'portrait_red' &&
          !c.creative?.customMediaDataUrl &&
          !c.creative?.mediaRefId
        ) &&
        (c.creative?.mediaType === 'Video' ||
          c.creative?.customMediaDataUrl?.startsWith('data:video')) &&
        Boolean(c.creative?.customMediaDataUrl || c.creative?.mediaRefId || c.creative?.defaultVideoUrl)
    );
    if (candidates.length === 0) return;

    const validThumbByKey = new Map<string, string>();
    const mediaSrcByKey = new Map<string, string>();
    for (const c of candidates) {
      const key = c.creative.mediaRefId || c.id;
      if (c.creative.customMediaDataUrl && !mediaSrcByKey.has(key)) {
        mediaSrcByKey.set(key, c.creative.customMediaDataUrl);
      }
      const thumb = c.creative.customThumbnailDataUrl;
      if (thumb && !validThumbByKey.has(key) && !(await isImageDataUrlBlack(thumb))) {
        validThumbByKey.set(key, thumb);
      }
    }

    const brokenOrMissing: Campaign[] = [];
    for (const c of candidates) {
      const key = c.creative.mediaRefId || c.id;
      const thumb = c.creative?.customThumbnailDataUrl;
      if (!thumb || (await isImageDataUrlBlack(thumb))) {
        brokenOrMissing.push(c);
      } else if (!validThumbByKey.has(key)) {
        validThumbByKey.set(key, thumb);
      }
    }
    if (brokenOrMissing.length === 0) return;

    const thumbByKey = new Map<string, { thumbnailDataUrl?: string; durationSeconds?: number }>();
    for (const [key, thumbUrl] of validThumbByKey.entries()) {
      thumbByKey.set(key, { thumbnailDataUrl: thumbUrl });
    }

    const uniqueTargets = new Map<string, string>();
    for (const c of brokenOrMissing) {
      const key = c.creative.mediaRefId || c.id;
      if (!thumbByKey.has(key) && !uniqueTargets.has(key)) {
        const src =
          c.creative.customMediaDataUrl ||
          mediaSrcByKey.get(key) ||
          c.creative.defaultVideoUrl ||
          '';
        if (src) {
          uniqueTargets.set(key, src);
        }
      }
    }

    for (const [key, src] of uniqueTargets.entries()) {
      const thumbUrl = await ensureThumbnailForSource(src, key);
      if (thumbUrl) {
        thumbByKey.set(key, { thumbnailDataUrl: thumbUrl });
      }
    }

    if (thumbByKey.size === 0) return;

    const healedCampaigns: Campaign[] = [];
    const nextCampaigns = latestWorkspaceRef.current.campaigns.map((c) => {
      const key = c.creative?.mediaRefId || c.id;
      const cap = thumbByKey.get(key);
      if (!cap?.thumbnailDataUrl) return c;
      if (
        c.creative?.customThumbnailDataUrl === cap.thumbnailDataUrl &&
        (!cap.durationSeconds || c.creative.durationSeconds === cap.durationSeconds)
      ) {
        return c;
      }
      const updatedCamp: Campaign = {
        ...c,
        creative: {
          ...c.creative,
          customThumbnailDataUrl: cap.thumbnailDataUrl,
          durationSeconds: cap.durationSeconds || c.creative.durationSeconds,
        },
      };
      healedCampaigns.push(updatedCamp);
      return updatedCamp;
    });

    if (healedCampaigns.length === 0) return;

    const withThumbs: PersistedWorkspace = {
      ...latestWorkspaceRef.current,
      campaigns: nextCampaigns,
    };
    latestWorkspaceRef.current = withThumbs;
    setWorkspaceState(withThumbs);
    saveWorkspaceToLocalStorageSafe(withThumbs);
    void saveWorkspaceToIndexedDB(withThumbs);

    const activeUser = auth.currentUser;
    if (activeUser && activeUser.emailVerified) {
      for (const hc of healedCampaigns) {
        void cloudUpdateCampaign(
          activeUser.uid,
          hc,
          cloudMetaRef.current.campaignCreatedAtMap[hc.id]
        ).catch(() => {});
      }
    }
  }, []);

  // Reconcile IndexedDB with localStorage on mount so refresh never drops local edits or cached media
  useEffect(() => {
    let cancelled = false;

    const reconcile = async () => {
      const idbRaw = await loadWorkspaceFromIndexedDB();
      if (cancelled) return;

      const candidates: PersistedWorkspace[] = [latestWorkspaceRef.current];
      const idbNorm = idbRaw ? normalizeWorkspace(idbRaw) : null;
      if (idbNorm) candidates.push(idbNorm);

      const deletedIds = readIdSet(DELETED_CAMPAIGNS_KEY);
      const merged = mergeWorkspaces(candidates);
      const filteredMerged: PersistedWorkspace =
        deletedIds.size > 0
          ? {
              ...merged,
              campaigns: merged.campaigns.filter((c) => !deletedIds.has(c.id)),
            }
          : merged;
      const hydrated = await hydrateMediaFromIndexedDB(filteredMerged);
      if (cancelled || hasUserMutatedRef.current) {
        hasHydratedRef.current = true;
        return;
      }

      hasHydratedRef.current = true;
      const diversified = diversifyDuplicateBudgetsAndLikes(hydrated.campaigns);
      const finalHydrated: PersistedWorkspace =
        diversified.changed.length > 0
          ? { ...hydrated, campaigns: diversified.campaigns }
          : hydrated;
      latestWorkspaceRef.current = finalHydrated;
      setWorkspaceState(finalHydrated);
      saveWorkspaceToLocalStorageSafe(finalHydrated);
      void saveWorkspaceToIndexedDB(finalHydrated);

      if (!cancelled) {
        await healCampaignThumbnails(finalHydrated);
      }
    };

    const p = reconcile();
    hydrationPromiseRef.current = p;
    void p;
    return () => {
      cancelled = true;
    };
  }, [healCampaignThumbnails]);

  const applyHydratedMediaBlob = useCallback(
    (refId: string, dataUrl: string, options?: { skipIdbSave?: boolean; skipHeal?: boolean }) => {
      if (!refId || !dataUrl) return;
      if (!options?.skipIdbSave && dataUrl.startsWith('data:')) {
        void saveMediaBlobToIDB(refId, dataUrl);
      }
      if (dataUrl.startsWith('data:video')) {
        void resolvePlayableMediaUrlAsync(dataUrl, true).catch(() => {});
      }
      let changed = false;
      const nextCampaigns = latestWorkspaceRef.current.campaigns.map((c) => {
        const key = c.creative?.mediaRefId || c.id;
        if (key !== refId && c.id !== refId) return c;
        const existingMedia = c.creative?.customMediaDataUrl;
        if (existingMedia === dataUrl) return c;
        // Keep an already-active local blob URL untouched so playback never resets mid-session
        if (existingMedia?.startsWith('blob:') && dataUrl.startsWith('data:')) return c;
        changed = true;
        return {
          ...c,
          creative: {
            ...c.creative,
            mediaRefId: c.creative?.mediaRefId || refId,
            customMediaDataUrl: dataUrl,
          },
        };
      });
      if (!changed) return;
      const nextWs: PersistedWorkspace = {
        ...latestWorkspaceRef.current,
        campaigns: nextCampaigns,
      };
      latestWorkspaceRef.current = nextWs;
      setWorkspaceState(nextWs);
      saveWorkspaceToLocalStorageSafe(nextWs);
      if (!options?.skipIdbSave) {
        void saveWorkspaceToIndexedDB(nextWs);
      }
      if (!options?.skipHeal) {
        void healCampaignThumbnails(nextWs);
      }
    },
    [healCampaignThumbnails]
  );

  const syncCloudMediaForWorkspace = useCallback(
    async (uid: string, ws: PersistedWorkspace, isCancelled: () => boolean): Promise<string | null> => {
      const toUpload = new Map<string, string>();
      const toDownload = new Map<string, string | undefined>();

      for (const c of ws.campaigns) {
        const refId =
          c.creative?.mediaRefId ||
          (c.creative?.customMediaDataUrl ||
          (c.creative?.mediaType === 'Video' && c.creative?.creativeVariant === 'studio_blue')
            ? c.id
            : undefined);
        if (!refId) continue;
        if (c.creative?.customMediaDataUrl) {
          if (!toUpload.has(refId)) {
            toUpload.set(refId, c.creative.customMediaDataUrl);
          }
        } else if (!toDownload.has(refId)) {
          const fallbackId =
            c.creative?.mediaRefId && c.id && c.id !== c.creative.mediaRefId ? c.id : undefined;
          toDownload.set(refId, fallbackId);
        }
      }

      let mediaSyncError: string | null = null;

      // Download missing media first so old videos and thumbnails hydrate immediately without waiting behind slow uploads
      for (const [refId, fallbackId] of toDownload.entries()) {
        if (isCancelled()) return null;
        try {
          let localCached = await getSingleMediaFromIDB(refId);
          if (!localCached && fallbackId) {
            localCached = await getSingleMediaFromIDB(fallbackId);
          }
          if (localCached) {
            if (!isCancelled()) {
              applyHydratedMediaBlob(refId, localCached, { skipIdbSave: true });
              if (
                localCached.startsWith('data:') &&
                localCached.length <= MAX_CLOUD_MEDIA_DATAURL_CHARS
              ) {
                try {
                  await cloudSaveMediaBlob(uid, refId, localCached);
                } catch (err) {
                  mediaSyncError = formatCloudMediaError(err);
                }
              }
            }
            continue;
          }
          let dataUrl = await cloudLoadMediaBlob(uid, refId);
          if (!dataUrl && fallbackId) {
            dataUrl = await cloudLoadMediaBlob(uid, fallbackId);
          }
          if (!isCancelled() && dataUrl) {
            applyHydratedMediaBlob(refId, dataUrl);
          }
        } catch {
          // Non-fatal: individual view can retry on demand
        }
      }

      // Upload sequentially so mobile 4G+ connections do not stall with competing multi-megabyte chunk streams
      for (const [refId, rawDataUrl] of toUpload.entries()) {
        if (isCancelled()) return null;
        if (!rawDataUrl.startsWith('data:') || rawDataUrl.length > MAX_CLOUD_MEDIA_DATAURL_CHARS) {
          continue;
        }
        try {
          await cloudSaveMediaBlob(uid, refId, rawDataUrl);
        } catch (err) {
          mediaSyncError = formatCloudMediaError(err);
        }
      }

      if (mediaSyncError && !isCancelled()) {
        setCloudError(mediaSyncError);
      }
      return mediaSyncError;
    },
    [applyHydratedMediaBlob]
  );

  const ensureCampaignMediaLoaded = useCallback(
    async (campaign: Campaign): Promise<boolean> => {
      if (campaign.creative?.customMediaDataUrl) return true;
      const primaryRefId = campaign.creative?.mediaRefId;
      const candidateIds = Array.from(
        new Set([primaryRefId, campaign.id].filter((id): id is string => Boolean(id)))
      );
      if (candidateIds.length === 0) return false;

      const activeUser = auth.currentUser;

      // 1. Check in-memory workspace state (in case a sibling ad set or background sync already hydrated it)
      const inMemory = latestWorkspaceRef.current.campaigns.find(
        (c) =>
          Boolean(c.creative?.customMediaDataUrl) &&
          (candidateIds.includes(c.creative?.mediaRefId || '') || candidateIds.includes(c.id))
      );
      if (inMemory?.creative?.customMediaDataUrl) {
        applyHydratedMediaBlob(primaryRefId || campaign.id, inMemory.creative.customMediaDataUrl, {
          skipIdbSave: true,
          skipHeal: true,
        });
        return true;
      }

      // 2. Fast single-key IndexedDB lookup
      for (const refId of candidateIds) {
        const localDataUrl = await getSingleMediaFromIDB(refId).catch(() => null);
        if (localDataUrl) {
          applyHydratedMediaBlob(refId, localDataUrl, { skipIdbSave: true, skipHeal: true });
          if (
            activeUser &&
            activeUser.emailVerified &&
            localDataUrl.startsWith('data:') &&
            localDataUrl.length <= MAX_CLOUD_MEDIA_DATAURL_CHARS
          ) {
            void cloudSaveMediaBlob(activeUser.uid, refId, localDataUrl).catch(() => {});
          }
          return true;
        }
      }

      // 3. Per-user Firebase Firestore cloud media download
      if (activeUser && activeUser.emailVerified) {
        for (const refId of candidateIds) {
          try {
            const cloudDataUrl = await cloudLoadMediaBlob(activeUser.uid, refId);
            if (cloudDataUrl) {
              applyHydratedMediaBlob(refId, cloudDataUrl, { skipHeal: true });
              return true;
            }
          } catch {
            // Try next candidate or let user retry
          }
        }
      }

      return false;
    },
    [applyHydratedMediaBlob]
  );

  const uploadMediaToCloud = useCallback(
    async (
      mediaId: string,
      dataUrl: string,
      onProgress?: (pct: number) => void,
      options?: { isFresh?: boolean }
    ): Promise<{ ok: true; localOnly?: boolean } | { ok: false; error: string }> => {
      if (!dataUrl || !dataUrl.startsWith('data:')) {
        onProgress?.(100);
        return { ok: true, localOnly: true };
      }
      await saveMediaBlobToIDB(mediaId, dataUrl);
      if (dataUrl.length > MAX_CLOUD_MEDIA_DATAURL_CHARS) {
        return {
          ok: false,
          error:
            'Video 22 MB cloud sync limit se bada hai. Ye is phone par safe hai; doosre phones me sync karne ke liye 22 MB se chhota video chunein.',
        };
      }
      const activeUser = auth.currentUser;
      if (!activeUser || !activeUser.emailVerified) {
        onProgress?.(100);
        return { ok: true, localOnly: true };
      }
      if (!cloudMetaRef.current.profileCreatedAt && profileReadyPromiseRef.current) {
        await Promise.race([
          profileReadyPromiseRef.current,
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 5000);
          }),
        ]);
      }
      try {
        await cloudSaveMediaBlob(activeUser.uid, mediaId, dataUrl, onProgress, options);
        return { ok: true };
      } catch (err) {
        const msg = formatCloudMediaError(err);
        setCloudError(msg);
        setCloudSyncStatus('error');
        return { ok: false, error: msg };
      }
    },
    []
  );

  const performCloudMergeAndSync = useCallback(
    async (
      user: { uid: string; email: string; displayName: string },
      isCancelled: () => boolean
    ) => {
      // Never mix a previous Google user's local workspace/media into a different user's cloud account
      const prevCloudUid = getLastCloudUid();
      const switchedUser = Boolean(prevCloudUid && prevCloudUid !== user.uid);
      if (switchedUser) {
        await clearLocalWorkspaceAndMedia();
        clearMediaCaches();
        clearCloudMediaCaches();
        writeIdSet(DELETED_CAMPAIGNS_KEY, new Set());
        writeIdSet(PENDING_DELETE_CAMPAIGNS_KEY, new Set());
        writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, new Set());
        const freshSeed = createSeedWorkspace();
        latestWorkspaceRef.current = freshSeed;
        setWorkspaceState(freshSeed);
      }
      setLastCloudUid(user.uid);

      // Flush any campaign deletes queued while offline or before auth resolved
      const deletedIds = readIdSet(DELETED_CAMPAIGNS_KEY);
      const pendingDeleteIds = readIdSet(PENDING_DELETE_CAMPAIGNS_KEY);
      const knownCloudIds = readIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY);
      if (pendingDeleteIds.size > 0) {
        let pendingChanged = false;
        for (const delId of Array.from(pendingDeleteIds)) {
          if (isCancelled()) return;
          try {
            await cloudDeleteCampaign(user.uid, delId);
            pendingDeleteIds.delete(delId);
            knownCloudIds.delete(delId);
            pendingChanged = true;
          } catch {
            // Keep queued to retry on next cloud sync
          }
        }
        if (pendingChanged) {
          writeIdSet(PENDING_DELETE_CAMPAIGNS_KEY, pendingDeleteIds);
          writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, knownCloudIds);
        }
      }

      const startedLocalUpdatedAt = latestWorkspaceRef.current.updatedAt;
      const cloud = await loadCloudWorkspace(user.uid);
      if (isCancelled()) return;

      // Never allow locally deleted campaigns back even if a pending delete failed temporarily
      const liveCloudCampaigns = cloud.campaigns.filter((c) => !deletedIds.has(c.id));
      const liveCloudCampIdSet = new Set(liveCloudCampaigns.map((c) => c.id));
      // Campaigns previously synced from cloud that are now gone were permanently deleted on another device
      const removedFromCloudIds = new Set<string>();
      for (const knownId of knownCloudIds) {
        if (!liveCloudCampIdSet.has(knownId)) {
          removedFromCloudIds.add(knownId);
        }
      }
      const nextKnownCloudIds = new Set(liveCloudCampaigns.map((c) => c.id));
      writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, nextKnownCloudIds);

      cloudMetaRef.current = {
        profileCreatedAt: cloud.profileCreatedAt,
        accountCreatedAtMap: { ...cloud.accountCreatedAtMap },
        campaignCreatedAtMap: { ...cloud.campaignCreatedAtMap },
      };
      if (cloud.profileCreatedAt) {
        resolveProfileReadyRef.current?.();
        resolveProfileReadyRef.current = null;
      }

      const local = switchedUser ? createSeedWorkspace() : latestWorkspaceRef.current;

      if (cloud.accounts.length === 0) {
        await ensureUserProfileAndSyncAll({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          selectedAccountId: local.selectedAccountId,
          loggedInAccountId: local.loggedInAccountId,
          accountsToCreate: local.accounts,
          campaignsToCreate: local.campaigns,
          transactionsToCreate: local.transactions,
          unreadCountOverrides: local.unreadCountOverrides,
          hasExistingProfile: Boolean(cloud.profileCreatedAt),
          existingProfileCreatedAt: cloud.profileCreatedAt,
        });
        cloudMetaRef.current.profileCreatedAt = cloudMetaRef.current.profileCreatedAt || true;
        resolveProfileReadyRef.current?.();
        resolveProfileReadyRef.current = null;
        let mediaErr: string | null = null;
        if (!isCancelled()) {
          mediaErr = await syncCloudMediaForWorkspace(user.uid, local, isCancelled);
        }
        if (!isCancelled()) {
          await healCampaignThumbnails(latestWorkspaceRef.current);
        }
        if (!isCancelled()) {
          setCloudSyncStatus(mediaErr ? 'error' : 'synced');
        }
        return;
      }

      const cloudAccIdSet = new Set(cloud.accounts.map((a) => a.id));
      const cloudAccountByUsername = new Map(
        cloud.accounts.map((a) => [a.username.toLowerCase(), a])
      );
      const cloudCampIdSet = new Set(liveCloudCampaigns.map((c) => c.id));
      const cloudTxIdSet = new Set(cloud.transactions.map((t) => t.id));

      const localToCloudAccountIdMap = new Map<string, string>();
      for (const la of local.accounts) {
        if (!cloudAccIdSet.has(la.id)) {
          const matchingCloud = cloudAccountByUsername.get(la.username.toLowerCase());
          if (matchingCloud) {
            localToCloudAccountIdMap.set(la.id, matchingCloud.id);
          }
        }
      }

      const extraAccounts = local.accounts.filter(
        (a) =>
          !cloudAccIdSet.has(a.id) &&
          !cloudAccountByUsername.has(a.username.toLowerCase()) &&
          (a.id !== '7083683629854' || local.updatedAt > 0)
      );
      const extraAccIds = new Set(extraAccounts.map((a) => a.id));

      const extraCampaigns: Campaign[] = [];
      for (const c of local.campaigns) {
        if (cloudCampIdSet.has(c.id)) continue;
        if (deletedIds.has(c.id) || removedFromCloudIds.has(c.id)) continue;
        const mappedAccId = localToCloudAccountIdMap.get(c.accountId) || c.accountId;
        const belongsToExtra = extraAccIds.has(mappedAccId);
        const belongsToCloudCustom =
          cloudAccIdSet.has(mappedAccId) && !SEED_CAMPAIGN_IDS.has(c.id);
        if (belongsToExtra || belongsToCloudCustom) {
          extraCampaigns.push(
            mappedAccId !== c.accountId ? { ...c, accountId: mappedAccId } : c
          );
        }
      }

      const extraTransactions: BillingTransaction[] = [];
      for (const t of local.transactions) {
        if (cloudTxIdSet.has(t.id)) continue;
        const mappedAccId = localToCloudAccountIdMap.get(t.accountId) || t.accountId;
        const belongsToExtra = extraAccIds.has(mappedAccId);
        const belongsToCloudCustom = cloudAccIdSet.has(mappedAccId) && !SEED_TX_IDS.has(t.id);
        if (belongsToExtra || belongsToCloudCustom) {
          extraTransactions.push(
            mappedAccId !== t.accountId ? { ...t, accountId: mappedAccId } : t
          );
        }
      }

      const localCampById = new Map(local.campaigns.map((c) => [c.id, c]));
      const localMediaByRef = new Map<
        string,
        { customMediaDataUrl?: string; customThumbnailDataUrl?: string }
      >();
      for (const lc of local.campaigns) {
        const ref = lc.creative?.mediaRefId || lc.id;
        if (lc.creative?.customMediaDataUrl || lc.creative?.customThumbnailDataUrl) {
          const prev = localMediaByRef.get(ref);
          localMediaByRef.set(ref, {
            customMediaDataUrl: lc.creative.customMediaDataUrl || prev?.customMediaDataUrl,
            customThumbnailDataUrl:
              lc.creative.customThumbnailDataUrl || prev?.customThumbnailDataUrl,
          });
        }
      }

      const healedCloudCampaignsToWrite: Campaign[] = [];
      const hydratedCloudCampaigns = await Promise.all(
        liveCloudCampaigns.map(async (cc) => {
          const localMatch = localCampById.get(cc.id);
          const localHasMediaRefDiff = Boolean(
            localMatch?.creative?.mediaRefId &&
              localMatch.creative.mediaRefId !== cc.creative?.mediaRefId &&
              local.updatedAt > 0
          );
          const localReplacedMedia = Boolean(
            localHasMediaRefDiff &&
              (localMatch?.creative?.customMediaDataUrl || cc.creative?.mediaRefId)
          );

          const resolvedMediaRefId = localReplacedMedia
            ? localMatch?.creative?.mediaRefId
            : cc.creative?.mediaRefId ||
              localMatch?.creative?.mediaRefId ||
              undefined;

          const ref = resolvedMediaRefId || cc.id;
          const refMatch = localMediaByRef.get(ref);
          const preservedMedia = localReplacedMedia
            ? localMatch?.creative?.customMediaDataUrl
            : cc.creative?.customMediaDataUrl ||
              localMatch?.creative?.customMediaDataUrl ||
              refMatch?.customMediaDataUrl;

          const finalMediaRefId = resolvedMediaRefId || (preservedMedia ? cc.id : undefined);

          const cloudThumb = cc.creative?.customThumbnailDataUrl;
          const localThumb =
            localMatch?.creative?.customThumbnailDataUrl || refMatch?.customThumbnailDataUrl;
          const cloudThumbBroken = cloudThumb ? await isImageDataUrlBlack(cloudThumb) : true;
          const localThumbBroken = localThumb ? await isImageDataUrlBlack(localThumb) : true;
          const validLocalThumb = !localThumbBroken ? localThumb : undefined;
          const preservedThumb = localReplacedMedia
            ? validLocalThumb || (!cloudThumbBroken ? cloudThumb : undefined)
            : (!cloudThumbBroken ? cloudThumb : undefined) || validLocalThumb;

          const needsMediaMetaSync =
            localReplacedMedia ||
            Boolean(finalMediaRefId && cc.creative?.mediaRefId !== finalMediaRefId) ||
            Boolean(
              localMatch?.creative?.customMediaDataUrl &&
                cc.creative?.creativeVariant !== localMatch.creative?.creativeVariant
            );

          if (!preservedMedia && !preservedThumb && !needsMediaMetaSync) return cc;

          const nextCamp: Campaign = {
            ...cc,
            creative: {
              ...cc.creative,
              ...(finalMediaRefId ? { mediaRefId: finalMediaRefId } : {}),
              ...((localReplacedMedia || (localMatch?.creative?.customMediaDataUrl && !cc.creative?.mediaRefId))
                ? {
                    mediaType: localMatch!.creative.mediaType,
                    creativeVariant: localMatch!.creative.creativeVariant,
                    defaultVideoUrl: localMatch!.creative.defaultVideoUrl,
                  }
                : {}),
              ...(preservedMedia ? { customMediaDataUrl: preservedMedia } : {}),
              ...(preservedThumb ? { customThumbnailDataUrl: preservedThumb } : {}),
            },
          };

          if ((cloudThumbBroken && validLocalThumb) || needsMediaMetaSync) {
            healedCloudCampaignsToWrite.push(nextCamp);
          }
          return nextCamp;
        })
      );

      const mergedAccounts = [...cloud.accounts, ...extraAccounts];
      const mergedCampaigns = [...extraCampaigns, ...hydratedCloudCampaigns];
      const mergedTransactions = [...extraTransactions, ...cloud.transactions].sort(
        (a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id)
      );
      const mergedUnread = {
        ...local.unreadCountOverrides,
        ...cloud.unreadCountOverrides,
      };

      const mergedAccIdSet = new Set(mergedAccounts.map((a) => a.id));
      const remappedLocalLoggedIn =
        local.loggedInAccountId !== null
          ? localToCloudAccountIdMap.get(local.loggedInAccountId) || local.loggedInAccountId
          : null;

      let nextLoggedIn: string | null;
      let nextSelected: string;

      if (remappedLocalLoggedIn === null) {
        nextLoggedIn = null;
        nextSelected =
          cloud.selectedAccountId && mergedAccIdSet.has(cloud.selectedAccountId)
            ? cloud.selectedAccountId
            : mergedAccounts[0].id;
      } else if (
        remappedLocalLoggedIn !== '7083683629854' &&
        mergedAccIdSet.has(remappedLocalLoggedIn)
      ) {
        nextLoggedIn = remappedLocalLoggedIn;
        nextSelected = remappedLocalLoggedIn;
      } else if (cloud.loggedInAccountId && mergedAccIdSet.has(cloud.loggedInAccountId)) {
        nextLoggedIn = cloud.loggedInAccountId;
        nextSelected =
          cloud.selectedAccountId && mergedAccIdSet.has(cloud.selectedAccountId)
            ? cloud.selectedAccountId
            : cloud.loggedInAccountId;
      } else if (cloud.selectedAccountId && mergedAccIdSet.has(cloud.selectedAccountId)) {
        nextLoggedIn = cloud.selectedAccountId;
        nextSelected = cloud.selectedAccountId;
      } else {
        nextLoggedIn = mergedAccounts[0].id;
        nextSelected = mergedAccounts[0].id;
      }

      const mergedWorkspace: PersistedWorkspace = {
        accounts: mergedAccounts,
        campaigns: mergedCampaigns,
        transactions: mergedTransactions,
        selectedAccountId: nextSelected,
        loggedInAccountId: nextLoggedIn,
        unreadCountOverrides: mergedUnread,
        updatedAt: Date.now(),
      };

      const hydratedMerged = await hydrateMediaFromIndexedDB(mergedWorkspace);
      if (isCancelled()) return;

      const rawMergedState =
        latestWorkspaceRef.current.updatedAt > startedLocalUpdatedAt
          ? mergeWorkspaces([latestWorkspaceRef.current, hydratedMerged])
          : hydratedMerged;

      const blockedCampaignIds = new Set([...deletedIds, ...removedFromCloudIds]);
      const rawFinalMergedState: PersistedWorkspace =
        blockedCampaignIds.size > 0
          ? {
              ...rawMergedState,
              campaigns: rawMergedState.campaigns.filter((c) => !blockedCampaignIds.has(c.id)),
            }
          : rawMergedState;

      const diversifiedMerged = diversifyDuplicateBudgetsAndLikes(rawFinalMergedState.campaigns);
      const finalMergedState: PersistedWorkspace =
        diversifiedMerged.changed.length > 0
          ? { ...rawFinalMergedState, campaigns: diversifiedMerged.campaigns }
          : rawFinalMergedState;

      latestWorkspaceRef.current = finalMergedState;
      setWorkspaceState(finalMergedState);
      saveWorkspaceToLocalStorageSafe(finalMergedState);
      void saveWorkspaceToIndexedDB(finalMergedState);

      if (diversifiedMerged.changed.length > 0) {
        for (const dc of diversifiedMerged.changed) {
          if (!healedCloudCampaignsToWrite.some((h) => h.id === dc.id)) {
            healedCloudCampaignsToWrite.push(dc);
          }
        }
      }

      const needsCloudWrite =
        extraAccounts.length > 0 ||
        extraCampaigns.length > 0 ||
        extraTransactions.length > 0 ||
        !cloud.profileCreatedAt ||
        cloud.selectedAccountId !== nextSelected ||
        (cloud.loggedInAccountId || null) !== nextLoggedIn;

      if (needsCloudWrite) {
        await ensureUserProfileAndSyncAll({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          selectedAccountId: nextSelected,
          loggedInAccountId: nextLoggedIn,
          accountsToCreate: extraAccounts,
          campaignsToCreate: extraCampaigns,
          transactionsToCreate: extraTransactions,
          unreadCountOverrides: mergedUnread,
          hasExistingProfile: Boolean(cloud.profileCreatedAt),
          existingProfileCreatedAt: cloud.profileCreatedAt,
        });
        cloudMetaRef.current.profileCreatedAt = cloudMetaRef.current.profileCreatedAt || true;
        if (extraCampaigns.length > 0) {
          const updatedKnown = readIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY);
          for (const ec of extraCampaigns) updatedKnown.add(ec.id);
          writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, updatedKnown);
        }
      }
      resolveProfileReadyRef.current?.();
      resolveProfileReadyRef.current = null;

      if (healedCloudCampaignsToWrite.length > 0) {
        await Promise.all(
          healedCloudCampaignsToWrite.map((hc) =>
            cloudUpdateCampaign(
              user.uid,
              hc,
              cloudMetaRef.current.campaignCreatedAtMap[hc.id]
            ).catch(() => {})
          )
        );
      }

      let mediaErr: string | null = null;
      if (!isCancelled()) {
        mediaErr = await syncCloudMediaForWorkspace(user.uid, finalMergedState, isCancelled);
      }

      if (!isCancelled()) {
        await healCampaignThumbnails(latestWorkspaceRef.current);
      }

      if (!isCancelled()) {
        setCloudSyncStatus(mediaErr ? 'error' : 'synced');
      }
    },
    [healCampaignThumbnails, syncCloudMediaForWorkspace]
  );

  // Listen to Firebase Auth state & merge/restore cloud workspace when signed in
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (cancelled) return;

      if (!user || !user.emailVerified) {
        resolveProfileReadyRef.current?.();
        resolveProfileReadyRef.current = null;
        profileReadyPromiseRef.current = null;
        setCloudUser(null);
        setCloudSyncStatus('idle');
        setCloudError(null);
        setCloudAuthReady(true);
        return;
      }

      const userSummary = {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email || 'Cloud User',
      };
      profileReadyPromiseRef.current = new Promise<void>((resolve) => {
        resolveProfileReadyRef.current = resolve;
      });
      setCloudUser(userSummary);
      setCloudSyncStatus('syncing');
      setCloudError(null);
      setCloudAuthReady(true);

      const syncOnAuth = async () => {
        try {
          if (hydrationPromiseRef.current) {
            await hydrationPromiseRef.current.catch(() => {});
          }
          if (cancelled) return;
          await performCloudMergeAndSync(userSummary, () => cancelled);
        } catch (err) {
          if (!cancelled) {
            setCloudSyncStatus('error');
            setCloudError(formatCloudMediaError(err));
          }
        } finally {
          resolveProfileReadyRef.current?.();
          resolveProfileReadyRef.current = null;
        }
      };

      void syncOnAuth();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [performCloudMergeAndSync]);

  const retryCloudSync = useCallback(async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;
    setCloudSyncStatus('syncing');
    setCloudError(null);
    try {
      await performCloudMergeAndSync(
        {
          uid: activeUser.uid,
          email: activeUser.email || '',
          displayName: activeUser.displayName || activeUser.email || 'Cloud User',
        },
        () => false
      );
    } catch (err) {
      setCloudSyncStatus('error');
      setCloudError(err instanceof Error ? err.message : 'Unable to sync with cloud.');
    }
  }, [performCloudMergeAndSync]);

  useEffect(() => {
    if (cloudSyncStatus !== 'error' || !cloudUser) return;
    const onOnline = () => {
      void retryCloudSync();
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
    };
  }, [cloudSyncStatus, cloudUser, retryCloudSync]);

  const connectGoogleCloud = useCallback(async (): Promise<{ ok: true } | { ok: false; error: string }> => {
    setCloudError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return { ok: true };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      let msg = 'Unable to sign in with Google.';
      if (rawMsg.includes('popup-closed-by-user')) {
        msg = 'Google sign-in popup was closed.';
      } else if (rawMsg.includes('popup-blocked') || rawMsg.includes('cancelled-popup-request')) {
        msg = 'Popup was blocked by your browser. Please allow popups for this site and tap Sign in again.';
      } else if (rawMsg.includes('unauthorized-domain')) {
        msg = 'This domain is not authorized in Firebase Authentication settings yet.';
      } else if (rawMsg) {
        msg = rawMsg;
      }
      setCloudError(msg);
      return { ok: false, error: msg };
    }
  }, []);

  const disconnectGoogleCloud = useCallback(async () => {
    try {
      await signOut(auth);
      await clearLocalWorkspaceAndMedia();
      setLastCloudUid(null);
      clearMediaCaches();
      clearCloudMediaCaches();
      cloudMetaRef.current = {
        profileCreatedAt: null,
        accountCreatedAtMap: {},
        campaignCreatedAtMap: {},
      };
      const freshSeed = createSeedWorkspace();
      latestWorkspaceRef.current = freshSeed;
      setWorkspaceState(freshSeed);
      setCloudError(null);
      setCloudSyncStatus('idle');
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Sign out failed.');
    }
  }, []);

  // Flush latest state to localStorage if user refreshes or closes tab immediately after editing
  useEffect(() => {
    const flushOnUnload = () => {
      if (!hasHydratedRef.current && !hasUserMutatedRef.current) return;
      saveWorkspaceToLocalStorageSafe(latestWorkspaceRef.current);
    };
    window.addEventListener('pagehide', flushOnUnload);
    window.addEventListener('beforeunload', flushOnUnload);
    return () => {
      window.removeEventListener('pagehide', flushOnUnload);
      window.removeEventListener('beforeunload', flushOnUnload);
    };
  }, []);

  const checkMetaApiStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/meta/status');
      if (!res.ok) return;
      const status = (await res.json()) as { connected: boolean; graphVersion: string; mode: string };
      if (status.connected) {
        setDataSource({
          mode: 'live_meta_api',
          graphVersion: status.graphVersion || 'v21.0',
          lastSyncedAt: new Date().toISOString(),
          syncError: null,
        });
      } else {
        setDataSource((prev) => ({
          ...prev,
          mode: 'editable_test_workspace',
          graphVersion: status.graphVersion || 'v21.0',
          syncError: null,
        }));
      }
    } catch {
      // Offline or local-only mode
    }
  }, []);

  useEffect(() => {
    void checkMetaApiStatus();
  }, [checkMetaApiStatus]);

  const refreshData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/meta/status');
      if (res.ok) {
        const status = (await res.json()) as { connected: boolean; graphVersion: string };
        if (status.connected) {
          const accRes = await fetch('/api/meta/accounts');
          const accJson = await accRes.json();
          if (accJson.connected && Array.isArray(accJson.accounts) && accJson.accounts.length > 0) {
            const mappedAccounts: AdAccount[] = accJson.accounts.map((a: Record<string, unknown>) => ({
              id: String(a.account_id || a.id || ''),
              username: String(a.name || 'meta_user')
                .toLowerCase()
                .replace(/[^a-z0-9_]/g, ''),
              name: String(a.name || 'Meta Ad Account'),
              currency: (String(a.currency || 'INR') as AdAccount['currency']) || 'INR',
              availableFunds: Number(a.balance || 0) / 100,
              spendingLimitRemaining: Math.max(
                0,
                (Number(a.spend_cap || 0) - Number(a.amount_spent || 0)) / 100
              ),
              opportunityScore: 100,
              recommendationsCount: 0,
              taxBannerDismissed: Boolean(a.tax_id),
              gstNumber: String(a.tax_id || ''),
              taxVerified: Boolean(a.tax_id),
              businessName: String(a.business_name || a.name || ''),
              billingAddress: String(a.business_street || a.business_state || ''),
              cityState: String(a.business_state || ''),
              country: String(a.business_country_code || ''),
              paymentMethods: [],
              notifications: [],
            }));
            setWorkspace((prev) => ({
              ...prev,
              accounts: mappedAccounts,
              selectedAccountId: mappedAccounts[0]?.id || prev.selectedAccountId,
              loggedInAccountId: mappedAccounts[0]?.id || prev.loggedInAccountId,
            }));
            setDataSource({
              mode: 'live_meta_api',
              graphVersion: status.graphVersion || 'v21.0',
              lastSyncedAt: new Date().toISOString(),
              syncError: null,
            });
          }
        } else {
          setDataSource((prev) => ({
            ...prev,
            mode: 'editable_test_workspace',
            lastSyncedAt: new Date().toISOString(),
          }));
        }
      }
    } catch (err) {
      setDataSource((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Unable to reach server',
      }));
    } finally {
      setTimeout(() => setIsRefreshing(false), 900);
    }
  }, []);

  const currentAccount =
    workspace.accounts.find((a) => a.id === (workspace.loggedInAccountId || workspace.selectedAccountId)) ||
    workspace.accounts[0];

  const isAuthenticated =
    workspace.loggedInAccountId !== null &&
    workspace.accounts.some((a) => a.id === workspace.loggedInAccountId);

  const accountCampaigns = workspace.campaigns.filter((c) => c.accountId === currentAccount.id);

  const filteredCampaigns = accountCampaigns
    .filter((c) => (statusFilter === 'all' ? true : c.status === statusFilter))
    .sort((a, b) => {
      const mA = getCampaignMetricsForDate(a, dateFilter);
      const mB = getCampaignMetricsForDate(b, dateFilter);
      if (sortField === 'spent_desc') return mB.amountSpent - mA.amountSpent;
      if (sortField === 'results_desc') return mB.results - mA.results;
      if (sortField === 'cpr_asc') {
        const cprA = mA.results > 0 ? mA.amountSpent / mA.results : Number.MAX_SAFE_INTEGER;
        const cprB = mB.results > 0 ? mB.amountSpent / mB.results : Number.MAX_SAFE_INTEGER;
        return cprA - cprB;
      }
      if (sortField === 'name_asc') return a.name.localeCompare(b.name);

      // Default date-aware ordering:
      // - On "yesterday": campaigns that actually ran yesterday come first (active first),
      //   above today-only or off campaigns.
      // - On "today" and rolling ranges: active campaigns come first (with activity for that date
      //   above idle active), followed by off campaigns that had activity for that date, then off campaigns.
      const actA = hasSnapshotActivity(mA);
      const actB = hasSnapshotActivity(mB);
      const onA = a.status === 'Active';
      const onB = b.status === 'Active';

      const getTier = (isOn: boolean, hasAct: boolean): number => {
        if (dateFilter === 'yesterday') {
          if (hasAct && isOn) return 0;
          if (hasAct) return 1;
          if (isOn) return 2;
          return 3;
        }
        if (isOn && hasAct) return 0;
        if (isOn) return 1;
        if (hasAct) return 2;
        return 3;
      };

      const tierDiff = getTier(onA, actA) - getTier(onB, actB);
      if (tierDiff !== 0) return tierDiff;
      if (mB.amountSpent !== mA.amountSpent) return mB.amountSpent - mA.amountSpent;
      if (mB.results !== mA.results) return mB.results - mA.results;
      return extractCampaignTimestamp(b) - extractCampaignTimestamp(a);
    });

  const activeCampaignsCount = accountCampaigns.filter((c) => c.status === 'Active').length;

  const totalAmountSpentForDate = accountCampaigns.reduce(
    (sum, c) => sum + getCampaignMetricsForDate(c, dateFilter).amountSpent,
    0
  );

  const selectAccount = useCallback(
    (accountId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        selectedAccountId: accountId,
        loggedInAccountId: accountId,
      }));
      runCloudTask(() => cloudUpdateSessionSelection(auth.currentUser!.uid, accountId, accountId));
    },
    [runCloudTask, setWorkspace]
  );

  const loginByUsername = useCallback(
    (username: string): { ok: true; account: AdAccount } | { ok: false; error: string } => {
      const clean = username.trim().toLowerCase();
      if (!clean) {
        return { ok: false, error: 'Please enter a username.' };
      }
      const match = latestWorkspaceRef.current.accounts.find(
        (a) => a.username.toLowerCase() === clean || a.id === clean
      );
      if (!match) {
        return {
          ok: false,
          error: `No saved account found for "${username.trim()}". Create a new account or check username.`,
        };
      }
      setWorkspace((prev) => ({
        ...prev,
        loggedInAccountId: match.id,
        selectedAccountId: match.id,
      }));
      const activeUser = auth.currentUser;
      if (activeUser && activeUser.emailVerified) {
        runCloudTask(async () => {
          await cloudUpdateSessionSelection(activeUser.uid, match.id, match.id);
          await syncCloudMediaForWorkspace(activeUser.uid, latestWorkspaceRef.current, () => false);
        });
      }
      void healCampaignThumbnails(latestWorkspaceRef.current);
      return { ok: true, account: match };
    },
    [healCampaignThumbnails, runCloudTask, setWorkspace, syncCloudMediaForWorkspace]
  );

  const logoutAccount = useCallback(() => {
    setWorkspace((prev) => ({
      ...prev,
      loggedInAccountId: null,
    }));
    const selectedId = latestWorkspaceRef.current.selectedAccountId;
    runCloudTask(() => cloudUpdateSessionSelection(auth.currentUser!.uid, selectedId, null));
  }, [runCloudTask, setWorkspace]);

  const createAccount = useCallback(
    (input: {
      username?: string;
      name: string;
      currency: AdAccount['currency'];
      availableFunds: number;
      businessName: string;
      billingAddress: string;
    }): { ok: true; account: AdAccount } | { ok: false; error: string } => {
      const rawUserInput = (input.username?.trim() || input.name.trim()).toLowerCase();
      const cleanUsername = rawUserInput
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_.-]/g, '')
        .slice(0, 64);

      if (!cleanUsername) {
        return { ok: false, error: 'Username is required (letters or numbers).' };
      }

      const currentAccounts = latestWorkspaceRef.current.accounts;
      const currentTransactions = latestWorkspaceRef.current.transactions;

      if (currentAccounts.some((a) => a.username.toLowerCase() === cleanUsername)) {
        return {
          ok: false,
          error: `Username "${cleanUsername}" already exists. Log in with it or choose another username.`,
        };
      }

      const existingIds = new Set(currentAccounts.map((a) => a.id));
      const existingTxIds = new Set(currentTransactions.map((t) => t.transactionId));
      const newId = generateUniqueAccountId(existingIds);
      const todayISO = getLocalDateISO(0);

      const newAccount: AdAccount = {
        id: newId,
        username: cleanUsername,
        name: input.name.trim(),
        currency: input.currency,
        availableFunds: input.availableFunds,
        spendingLimitRemaining: input.availableFunds,
        opportunityScore: 100,
        recommendationsCount: 0,
        taxBannerDismissed: false,
        gstNumber: '',
        taxVerified: false,
        businessName: input.businessName.trim() || input.name.trim(),
        billingAddress: input.billingAddress.trim() || 'UP',
        cityState: '',
        country: input.currency === 'INR' ? 'India' : 'United States',
        paymentMethods: [],
        notifications: [
          {
            id: `notif-welcome-${Date.now()}`,
            title: `Ad account "${input.name.trim()}" ready`,
            body: `Account ID ${newId} (@${cleanUsername}) initialized with isolated billing & campaigns.`,
            timeAgo: 'Just now',
            unread: true,
            category: 'campaign',
          },
        ],
      };

      const initialTx: BillingTransaction[] =
        input.availableFunds > 0
          ? [
              {
                id: `tx-init-${Date.now()}`,
                accountId: newId,
                dateISO: todayISO,
                displayDateShort: formatShortDateFromISO(todayISO),
                displayDateFull: formatFullDateFromISO(todayISO),
                status: 'Funded',
                amount: input.availableFunds,
                subtotal: input.availableFunds,
                tax: 0,
                billingReason: 'Initial account funding.',
                paymentMethod: 'Manual payment',
                transactionId: generateUniqueMetaTxId(existingTxIds),
                productType: 'Facebook',
                billingAddress: newAccount.billingAddress,
              },
            ]
          : [];

      setWorkspace((prev) => ({
        ...prev,
        accounts: [...prev.accounts, newAccount],
        transactions: [...initialTx, ...prev.transactions],
        selectedAccountId: newId,
        loggedInAccountId: newId,
        unreadCountOverrides: { ...prev.unreadCountOverrides, [newId]: 1 },
      }));

      runCloudTask(() =>
        cloudCreateAccount(auth.currentUser!.uid, newAccount, initialTx[0] || null, 1)
      );

      return { ok: true, account: newAccount };
    },
    [runCloudTask, setWorkspace, workspace.accounts, workspace.transactions]
  );

  const renameAccountId = useCallback(
    (
      oldId: string,
      rawNewId: string
    ): { ok: true; newId: string } | { ok: false; error: string } => {
      const cleaned = rawNewId.replace(/\s+/g, '').trim();
      if (!cleaned) {
        return { ok: false, error: 'Naya Account ID daalein.' };
      }
      if (!/^[0-9]{4,24}$/.test(cleaned)) {
        return { ok: false, error: 'Account ID me sirf 4 se 24 digits daalein.' };
      }
      if (cleaned === oldId) {
        return { ok: false, error: 'Ye wahi purana Account ID hai.' };
      }

      const snapshot = latestWorkspaceRef.current;
      const target = snapshot.accounts.find((a) => a.id === oldId);
      if (!target) {
        return { ok: false, error: 'Account nahi mila.' };
      }
      if (snapshot.accounts.some((a) => a.id === cleaned)) {
        return { ok: false, error: 'Ye Account ID pehle se use me hai.' };
      }

      setWorkspace((prev) => {
        const nextUnread = { ...prev.unreadCountOverrides };
        if (oldId in nextUnread) {
          nextUnread[cleaned] = nextUnread[oldId];
          delete nextUnread[oldId];
        }
        return {
          ...prev,
          accounts: prev.accounts.map((a) => (a.id === oldId ? { ...a, id: cleaned } : a)),
          campaigns: prev.campaigns.map((c) =>
            c.accountId === oldId ? { ...c, accountId: cleaned } : c
          ),
          transactions: prev.transactions.map((t) =>
            t.accountId === oldId ? { ...t, accountId: cleaned } : t
          ),
          selectedAccountId: prev.selectedAccountId === oldId ? cleaned : prev.selectedAccountId,
          loggedInAccountId: prev.loggedInAccountId === oldId ? cleaned : prev.loggedInAccountId,
          unreadCountOverrides: nextUnread,
        };
      });

      delete cloudMetaRef.current.accountCreatedAtMap[oldId];

      const latest = latestWorkspaceRef.current;
      const updatedAccount = latest.accounts.find((a) => a.id === cleaned);
      if (updatedAccount) {
        const unreadCount =
          cleaned in latest.unreadCountOverrides
            ? latest.unreadCountOverrides[cleaned]
            : updatedAccount.notifications.filter((n) => n.unread).length;
        runCloudTask(() =>
          cloudRenameAccountId({
            uid: auth.currentUser!.uid,
            oldAccountId: oldId,
            newAccount: updatedAccount,
            unreadCount,
            selectedAccountId: latest.selectedAccountId,
            loggedInAccountId: latest.loggedInAccountId,
          })
        );
      }

      return { ok: true, newId: cleaned };
    },
    [runCloudTask, setWorkspace]
  );

  const createCampaign = useCallback(
    (input: {
      name: string;
      objective: string;
      resultLabel: string;
      dailyBudget: number;
      status: CampaignStatus;
      adSetName: string;
      adName: string;
      pageName: string;
      primaryText: string;
      destinationUrl: string;
      ctaLabel: string;
      startDateISO?: string;
      startTime?: string;
      targetDateKey?: DateFilterKey;
      initialMetrics?: CampaignMetricSnapshot;
      deductSpendFromFunds?: boolean;
      adRunAmount?: number;
      runScheduleMode?: 'split' | 'today_only' | 'yesterday_only' | 'custom';
      splitIntoFourAdSets?: boolean;
      todaySharePct?: number;
      customMediaDataUrl?: string;
      customThumbnailDataUrl?: string;
      durationSeconds?: number;
      mediaFilename?: string;
      mediaRefId?: string;
      mediaType?: 'Image' | 'Video';
    }) => {
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const zeroSnapshot: CampaignMetricSnapshot = {
        results: 0,
        amountSpent: 0,
        reach: 0,
        impressions: 0,
        linkClicks: 0,
      };

      const todayISO = getLocalDateISO(0);
      const yesterdayISO = getLocalDateISO(-1);
      const runMode = input.runScheduleMode || 'split';
      const runAmountPrecheck = Math.max(0, Number(input.adRunAmount) || 0);
      const manualTargetDate = input.targetDateKey || 'today';
      const hasValidStartISO = Boolean(
        input.startDateISO && /^\d{4}-\d{2}-\d{2}$/.test(input.startDateISO)
      );

      const iso =
        runMode === 'custom'
          ? hasValidStartISO
            ? input.startDateISO!
            : yesterdayISO
          : runAmountPrecheck > 0
            ? runMode === 'today_only'
              ? input.startDateISO || todayISO
              : input.startDateISO && input.startDateISO !== todayISO
                ? input.startDateISO
                : yesterdayISO
            : manualTargetDate === 'yesterday' &&
                (!input.startDateISO || input.startDateISO === todayISO)
              ? yesterdayISO
              : input.startDateISO || todayISO;
      const cleanTimeHHMM =
        input.startTime && /^\d{2}:\d{2}/.test(input.startTime.trim())
          ? input.startTime.trim().slice(0, 5)
          : '';
      const customTxDateISO = cleanTimeHHMM ? `${iso}T${cleanTimeHHMM.replace(':', '-')}` : iso;
      const readableStart = formatReadableDateFromISO(iso);
      const shortStart = formatShortDateFromISO(iso);
      const isImage = input.mediaType
        ? input.mediaType === 'Image'
        : Boolean(input.customMediaDataUrl?.startsWith('data:image'));
      const baseName = input.name.trim() || 'Untitled campaign';
      const baseAdSetName = input.adSetName.trim() || baseName;
      const baseStamp = Date.now();
      const sharedMediaRefId =
        input.mediaRefId || (input.customMediaDataUrl ? `media-${baseStamp}` : undefined);

      if (sharedMediaRefId && input.customMediaDataUrl) {
        void saveMediaBlobToIDB(sharedMediaRefId, input.customMediaDataUrl);
      }

      const existingUsedBudgets = new Set(
        latestWorkspaceRef.current.campaigns
          .map((c) => Math.round(Number(c.dailyBudget) || 0))
          .filter((b) => b > 0)
      );
      const existingUsedLikes = new Set(
        latestWorkspaceRef.current.campaigns
          .map((c) => Math.round(Number(c.creative?.likesCount) || 0))
          .filter((l) => l > 0)
      );
      const resolvedUrl = input.destinationUrl.trim() || 'https://t.me/+example';
      const buildCreative = (adIdx: number) => ({
        pageName: input.pageName.trim() || currentAccount.name.toLowerCase().replace(/\s+/g, '.'),
        pageHandle: input.pageName.trim() || currentAccount.name.toLowerCase().replace(/\s+/g, '.'),
        adName: input.adName.trim() || 'New Engagement Ad',
        mediaType: (isImage ? 'Image' : 'Video') as 'Image' | 'Video',
        primaryText: input.primaryText.trim(),
        destinationUrl: resolvedUrl,
        ctaLabel: input.ctaLabel || 'Learn more',
        durationSeconds: input.durationSeconds || 14,
        likesCount: pickUniqueLikesCount(
          existingUsedLikes,
          `${currentAccount.id}:${baseStamp}:${baseName}:likes:${adIdx}`
        ),
        isLiked: false,
        commentsCount: 0,
        mediaRefId: sharedMediaRefId,
        mediaFilename:
          input.mediaFilename ||
          (input.customMediaDataUrl
            ? isImage
              ? 'creative-image.jpg'
              : 'ads-setup-copy.mp4'
            : 'ads-setup-copy.mp4'),
        headline: input.primaryText.trim() || 'Get click and join',
        aiDisclosure: false,
        websiteOptions: [resolvedUrl],
        customMediaDataUrl: input.customMediaDataUrl,
        customThumbnailDataUrl: input.customThumbnailDataUrl,
        creativeVariant: (input.customMediaDataUrl ? 'studio_blue' : 'portrait_red') as
          | 'studio_blue'
          | 'portrait_red',
        defaultVideoUrl: input.customMediaDataUrl ? undefined : '/assets/asthetic_ad.mp4',
      });

      const runAmount = Math.max(0, Number(input.adRunAmount) || 0);
      const shouldSplitFour = input.splitIntoFourAdSets !== false;

      // Auto-run mode when user specifies an Ad Run Amount (Funded -> Paid with 18% GST)
      if (runAmount > 0) {
        const totalBilled = round2(runAmount * 0.985);
        const isCustomRun = runMode === 'custom';
        const todayPct =
          runMode === 'today_only'
            ? 1
            : runMode === 'yesterday_only' || isCustomRun
              ? 0
              : Math.min(5, Math.max(0.5, input.todaySharePct ?? 2)) / 100;
        const todayPaidTotal = round2(totalBilled * todayPct);
        const yesterdayPaidTotal = round2(totalBilled - todayPaidTotal);
        const yesterdaySpendTotal =
          yesterdayPaidTotal > 0 ? round2(yesterdayPaidTotal / 1.18) : 0;
        const primaryBucketISO = isCustomRun ? iso : yesterdayISO;

        const spendWeights = shouldSplitFour ? [0.35, 0.47, 0.155, 0.025] : [1];
        const uniqueBudgets = generateUniqueAdSetBudgets(
          input.dailyBudget,
          spendWeights.length,
          existingUsedBudgets,
          `${currentAccount.id}:${baseStamp}:${baseName}:auto`
        );
        // Target CPR & CPC strictly between ₹10 and ₹20 across ad sets
        const targetCprs = [12.4, 16.2, 13.9, 17.8];
        const targetCpcs = [11.6, 15.1, 13.2, 16.9];

        const buildAutoDayMetrics = (
          spend: number,
          idx: number,
          hintResults = 0
        ): CampaignMetricSnapshot => {
          if (spend <= 0) return { ...zeroSnapshot };
          const jitterA = (Math.random() - 0.5) * 1.4;
          const jitterB = (Math.random() - 0.5) * 1.4;
          const cprTarget = Math.min(19.2, Math.max(10.8, targetCprs[idx] + jitterA));
          const cpcTarget = Math.min(19.2, Math.max(10.6, targetCpcs[idx] + jitterB));

          const results =
            hintResults > 0
              ? Math.max(1, hintResults)
              : spend >= 10
                ? Math.max(1, Math.round(spend / cprTarget))
                : 1;
          const linkClicks =
            spend >= 10 ? Math.max(1, Math.round(spend / cpcTarget)) : 1;
          // Realistic Meta CTR (~1.4% - 2.1%) and frequency (~1.04 - 1.09)
          const impressions = Math.max(
            linkClicks * 46,
            Math.round(linkClicks * (52 + idx * 5 + Math.random() * 8))
          );
          const reach = Math.max(
            linkClicks * 42,
            Math.round(impressions * (0.95 - idx * 0.01))
          );

          return {
            results,
            amountSpent: spend,
            reach,
            impressions,
            linkClicks,
          };
        };

        const baseResultsHint = Math.max(0, input.initialMetrics?.results || 0);

        let ySpendAcc = 0;
        let tSpendAcc = 0;

        const createdCampaigns: Campaign[] = spendWeights.map((w, idx) => {
          const isLast = idx === spendWeights.length - 1;
          const ySpend =
            yesterdaySpendTotal <= 0
              ? 0
              : isLast
                ? round2(Math.max(0, yesterdaySpendTotal - ySpendAcc))
                : round2(yesterdaySpendTotal * w);
          const tSpend =
            todayPaidTotal <= 0
              ? 0
              : isLast
                ? round2(Math.max(0, todayPaidTotal - tSpendAcc))
                : round2(todayPaidTotal * w);

          ySpendAcc = round2(ySpendAcc + ySpend);
          tSpendAcc = round2(tSpendAcc + tSpend);

          const yHint = baseResultsHint > 0 ? Math.round(baseResultsHint * (1 - todayPct) * w) : 0;
          const tHint = baseResultsHint > 0 ? Math.round(baseResultsHint * todayPct * w) : 0;

          const dailyBuckets: Record<string, CampaignMetricSnapshot> = {};
          if (ySpend > 0) {
            dailyBuckets[primaryBucketISO] = buildAutoDayMetrics(ySpend, idx, yHint);
          }
          if (tSpend > 0) {
            dailyBuckets[todayISO] = buildAutoDayMetrics(tSpend, idx, tHint);
          }

          return {
            id: `camp-${baseStamp}-${idx + 1}`,
            accountId: currentAccount.id,
            name: baseName,
            status: input.status,
            objective: input.objective,
            resultLabel: input.resultLabel || 'Website Subscribes',
            dailyBudget: uniqueBudgets[idx],
            startDate: readableStart,
            startTime: input.startTime || undefined,
            endDate: null,
            optimizationGoal: 'Maximise number of website subscriptions',
            billingEvent: 'Impression',
            adSetName: baseAdSetName,
            adSetStatus: input.status,
            adSetStartDate: shortStart,
            conversionLocation: 'Website',
            audienceSummary: 'India · Ages 18–35 · Advantage+ audience',
            placements: 'Advantage+ placements (Facebook Feed, Instagram Stories)',
            attributionSetting: '7-day click or 1-day view',
            creative: buildCreative(idx),
            metricsByDate: buildMetricsByDateFromDaily(dailyBuckets),
          };
        });

        const totalYesterdayImpr = createdCampaigns.reduce((sum, c) => {
          const map = c.metricsByDate as Record<string, CampaignMetricSnapshot>;
          return sum + (map[`day:${primaryBucketISO}`]?.impressions || c.metricsByDate.yesterday.impressions);
        }, 0);
        const totalTodayImpr = createdCampaigns.reduce(
          (sum, c) => sum + c.metricsByDate.today.impressions,
          0
        );

        const prevSnapshot = latestWorkspaceRef.current;
        const existingTxIds = new Set(prevSnapshot.transactions.map((t) => t.transactionId));
        const fundedTxId = generateUniqueMetaTxId(existingTxIds);
        existingTxIds.add(fundedTxId);

        const fundDateISO = runMode === 'today_only' ? todayISO : primaryBucketISO;
        const fundDateSortISO = isCustomRun ? customTxDateISO : fundDateISO;
        const fundedTx: BillingTransaction = {
          id: `tx-fund-${baseStamp}`,
          accountId: currentAccount.id,
          dateISO: fundDateSortISO,
          displayDateShort: formatShortDateFromISO(fundDateISO),
          displayDateFull: formatFullDateFromISO(fundDateISO),
          status: 'Funded',
          amount: runAmount,
          subtotal: runAmount,
          tax: 0,
          billingReason: 'No reason available.',
          paymentMethod: 'Manual payment',
          transactionId: fundedTxId,
          productType: 'Facebook',
          billingAddress: currentAccount.billingAddress || 'UP',
        };

        const generatedTxs: BillingTransaction[] = [];

        if (todayPaidTotal > 0) {
          const tPaidTxId = generateUniqueMetaTxId(existingTxIds);
          existingTxIds.add(tPaidTxId);
          const tSubtotal = round2(todayPaidTotal / 1.18);
          const tTax = round2(todayPaidTotal - tSubtotal);
          generatedTxs.push({
            id: `tx-paid-t-${baseStamp}`,
            accountId: currentAccount.id,
            dateISO: todayISO,
            displayDateShort: formatShortDateFromISO(todayISO),
            displayDateFull: formatFullDateFromISO(todayISO),
            status: 'Paid',
            amount: todayPaidTotal,
            subtotal: tSubtotal,
            tax: tTax,
            billingReason: 'Ad costs since your last bill.',
            paymentMethod: 'Prepaid balance',
            transactionId: tPaidTxId,
            productType: 'Facebook',
            billingAddress: currentAccount.billingAddress || 'UP',
            campaignDateRange: `From ${formatFullDateFromISO(todayISO)} to ${formatFullDateFromISO(todayISO)}`,
            campaigns: [
              {
                campaignName: baseName,
                amount: tSubtotal,
                impressions: totalTodayImpr,
              },
            ],
          });
        }

        if (yesterdayPaidTotal > 0) {
          const yPaidTxId = generateUniqueMetaTxId(existingTxIds);
          existingTxIds.add(yPaidTxId);
          const ySubtotal = round2(yesterdayPaidTotal / 1.18);
          const yTax = round2(yesterdayPaidTotal - ySubtotal);
          generatedTxs.push({
            id: isCustomRun ? `tx-paid-c-${baseStamp}` : `tx-paid-y-${baseStamp}`,
            accountId: currentAccount.id,
            dateISO: isCustomRun ? customTxDateISO : primaryBucketISO,
            displayDateShort: formatShortDateFromISO(primaryBucketISO),
            displayDateFull: formatFullDateFromISO(primaryBucketISO),
            status: 'Paid',
            amount: yesterdayPaidTotal,
            subtotal: ySubtotal,
            tax: yTax,
            billingReason: 'Ad costs since your last bill.',
            paymentMethod: 'Prepaid balance',
            transactionId: yPaidTxId,
            productType: 'Facebook',
            billingAddress: currentAccount.billingAddress || 'UP',
            campaignDateRange: `From ${formatFullDateFromISO(primaryBucketISO)} to ${formatFullDateFromISO(primaryBucketISO)}`,
            campaigns: [
              {
                campaignName: baseName,
                amount: ySubtotal,
                impressions: totalYesterdayImpr,
              },
            ],
          });
        }

        generatedTxs.push(fundedTx);

        setWorkspace((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => {
            if (a.id !== currentAccount.id) return a;
            const nextBalance = Math.max(
              0,
              round2(a.availableFunds + runAmount - yesterdayPaidTotal - todayPaidTotal)
            );
            return {
              ...a,
              availableFunds: nextBalance,
              spendingLimitRemaining: nextBalance,
            };
          }),
          transactions: [...generatedTxs, ...prev.transactions].sort(
            (a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id)
          ),
          campaigns: [...createdCampaigns, ...prev.campaigns],
        }));

        const updatedAcc = latestWorkspaceRef.current.accounts.find(
          (a) => a.id === currentAccount.id
        );
        if (updatedAcc && updatedAcc.availableFunds > 0) {
          const scheduleRunDateISO = runMode === 'today_only' ? todayISO : primaryBucketISO;
          recordAutoSettleSchedule(currentAccount.id, baseStamp, scheduleRunDateISO);
        } else {
          clearAutoSettleSchedule(currentAccount.id);
        }
        runCloudTask(async () => {
          const activeUid = auth.currentUser!.uid;
          await cloudSaveAdRun({
            uid: activeUid,
            campaigns: createdCampaigns,
            transactions: generatedTxs,
            updatedAccount: updatedAcc,
          });
          const known = readIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY);
          for (const created of createdCampaigns) known.add(created.id);
          writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, known);
          if (
            sharedMediaRefId &&
            input.customMediaDataUrl &&
            input.customMediaDataUrl.startsWith('data:') &&
            input.customMediaDataUrl.length <= MAX_CLOUD_MEDIA_DATAURL_CHARS
          ) {
            await cloudSaveMediaBlob(activeUid, sharedMediaRefId, input.customMediaDataUrl);
          }
          const latestCamps = latestWorkspaceRef.current.campaigns;
          for (const created of createdCampaigns) {
            const latestCamp = latestCamps.find((c) => c.id === created.id);
            if (
              latestCamp?.creative?.customThumbnailDataUrl &&
              latestCamp.creative.customThumbnailDataUrl !== created.creative.customThumbnailDataUrl
            ) {
              await cloudUpdateCampaign(
                activeUid,
                latestCamp,
                cloudMetaRef.current.campaignCreatedAtMap[latestCamp.id]
              ).catch(() => {});
            }
          }
        });

        return createdCampaigns[0];
      }

      // Standard manual create (single or 4 ad sets with optional single-date metrics)
      const targetDateKey = input.targetDateKey || 'today';
      const rawSnap: CampaignMetricSnapshot = input.initialMetrics
        ? { ...input.initialMetrics }
        : { ...zeroSnapshot };
      const autoClicks =
        rawSnap.linkClicks > 0
          ? rawSnap.linkClicks
          : rawSnap.amountSpent >= 10
            ? Math.max(1, Math.round(rawSnap.amountSpent / 14.2))
            : rawSnap.amountSpent > 0
              ? 1
              : 0;
      const autoImpr =
        rawSnap.impressions > 0
          ? rawSnap.impressions
          : autoClicks > 0
            ? Math.max(autoClicks * 48, Math.round(autoClicks * 56))
            : 0;
      const initialSnap: CampaignMetricSnapshot = {
        results:
          rawSnap.results > 0
            ? rawSnap.results
            : rawSnap.amountSpent >= 10
              ? Math.max(1, Math.round(rawSnap.amountSpent / 14.8))
              : rawSnap.amountSpent > 0
                ? 1
                : 0,
        amountSpent: rawSnap.amountSpent,
        reach:
          rawSnap.reach > 0
            ? rawSnap.reach
            : autoImpr > 0
              ? Math.max(autoClicks * 44, Math.round(autoImpr * 0.94))
              : 0,
        impressions: autoImpr,
        linkClicks: autoClicks,
      };

      const count = shouldSplitFour ? 4 : 1;
      const weights = shouldSplitFour ? [0.35, 0.47, 0.155, 0.025] : [1];
      const uniqueManualBudgets = generateUniqueAdSetBudgets(
        input.dailyBudget,
        count,
        existingUsedBudgets,
        `${currentAccount.id}:${baseStamp}:${baseName}:manual`
      );

      const createdList: Campaign[] = Array.from({ length: count }, (_, idx) => {
        const w = weights[idx];
        const snap: CampaignMetricSnapshot = {
          results: Math.round(initialSnap.results * w),
          amountSpent: round2(initialSnap.amountSpent * w),
          reach: Math.round(initialSnap.reach * w),
          impressions: Math.round(initialSnap.impressions * w),
          linkClicks: Math.round(initialSnap.linkClicks * w),
        };

        let metricsByDate: Campaign['metricsByDate'];
        if (runMode === 'custom') {
          metricsByDate = buildMetricsByDateFromDaily({ [iso]: snap });
        } else if (targetDateKey === 'today') {
          metricsByDate = buildMetricsByDateFromDaily({ [todayISO]: snap });
        } else if (targetDateKey === 'yesterday') {
          metricsByDate = buildMetricsByDateFromDaily({ [yesterdayISO]: snap });
        } else if (targetDateKey === 'maximum') {
          metricsByDate = buildMetricsByDateFromDaily({ older: snap });
        } else {
          metricsByDate = buildMetricsByDateFromDaily({ older: snap });
          metricsByDate[targetDateKey] = { ...snap };
        }

        return {
          id: `camp-${baseStamp}-${idx + 1}`,
          accountId: currentAccount.id,
          name: baseName,
          status: input.status,
          objective: input.objective,
          resultLabel: input.resultLabel || 'Website Subscribes',
          dailyBudget: uniqueManualBudgets[idx],
          startDate: readableStart,
          startTime: input.startTime || undefined,
          endDate: null,
          optimizationGoal: 'Maximise number of website subscriptions',
          billingEvent: 'Impression',
          adSetName: baseAdSetName,
          adSetStatus: input.status,
          adSetStartDate: shortStart,
          conversionLocation: 'Website',
          audienceSummary: 'Advantage+ audience · Ages 18–45',
          placements: 'Advantage+ placements',
          attributionSetting: '7-day click or 1-day view',
          creative: buildCreative(idx),
          metricsByDate,
        };
      });

      const prevSnap = latestWorkspaceRef.current;
      const shouldRecordBilling = Boolean(input.deductSpendFromFunds && initialSnap.amountSpent > 0);
      let paidTx: BillingTransaction | null = null;

      if (shouldRecordBilling) {
        const existingTxIds = new Set(prevSnap.transactions.map((t) => t.transactionId));
        const spendAmt = round2(initialSnap.amountSpent);
        const subtotal = round2(spendAmt / 1.18);
        const tax = round2(spendAmt - subtotal);

        paidTx = {
          id: `tx-spend-${baseStamp}`,
          accountId: currentAccount.id,
          dateISO: runMode === 'custom' ? customTxDateISO : iso,
          displayDateShort: formatShortDateFromISO(iso),
          displayDateFull: formatFullDateFromISO(iso),
          status: 'Paid',
          amount: spendAmt,
          subtotal,
          tax,
          billingReason: 'Ad costs since your last bill.',
          paymentMethod: 'Prepaid balance',
          transactionId: generateUniqueMetaTxId(existingTxIds),
          productType: 'Facebook',
          billingAddress: currentAccount.billingAddress || 'UP',
          campaignDateRange: `From ${formatFullDateFromISO(iso)} to ${formatFullDateFromISO(iso)}`,
          campaigns: [
            {
              campaignName: baseName,
              amount: subtotal,
              impressions: initialSnap.impressions,
            },
          ],
        };
      }

      setWorkspace((prev) => {
        const nextTransactions = paidTx
          ? [paidTx, ...prev.transactions].sort(
              (a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id)
            )
          : prev.transactions;
        const spendAmt = round2(initialSnap.amountSpent);
        const nextAccounts = paidTx
          ? prev.accounts.map((a) =>
              a.id === currentAccount.id
                ? {
                    ...a,
                    availableFunds: Math.max(0, round2(a.availableFunds - spendAmt)),
                    spendingLimitRemaining: Math.max(0, round2(a.spendingLimitRemaining - spendAmt)),
                  }
                : a
            )
          : prev.accounts;

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTransactions,
          campaigns: [...createdList, ...prev.campaigns],
        };
      });

      const updatedAcc = paidTx
        ? latestWorkspaceRef.current.accounts.find((a) => a.id === currentAccount.id)
        : undefined;
      runCloudTask(async () => {
        const activeUid = auth.currentUser!.uid;
        await cloudSaveAdRun({
          uid: activeUid,
          campaigns: createdList,
          transactions: paidTx ? [paidTx] : [],
          updatedAccount: updatedAcc,
        });
        if (
          sharedMediaRefId &&
          input.customMediaDataUrl &&
          input.customMediaDataUrl.startsWith('data:') &&
          input.customMediaDataUrl.length <= MAX_CLOUD_MEDIA_DATAURL_CHARS
        ) {
          await cloudSaveMediaBlob(activeUid, sharedMediaRefId, input.customMediaDataUrl);
        }
        const latestCamps = latestWorkspaceRef.current.campaigns;
        for (const created of createdList) {
          const latestCamp = latestCamps.find((c) => c.id === created.id);
          if (
            latestCamp?.creative?.customThumbnailDataUrl &&
            latestCamp.creative.customThumbnailDataUrl !== created.creative.customThumbnailDataUrl
          ) {
            await cloudUpdateCampaign(
              activeUid,
              latestCamp,
              cloudMetaRef.current.campaignCreatedAtMap[latestCamp.id]
            ).catch(() => {});
          }
        }
      });

      return createdList[0];
    },
    [currentAccount.billingAddress, currentAccount.id, currentAccount.name, runCloudTask, setWorkspace]
  );

  const updateCampaign = useCallback(
    (campaignId: string, updater: (prev: Campaign) => Campaign) => {
      setWorkspace((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => {
          if (c.id !== campaignId) return c;
          const nextCamp = updater(c);
          if (nextCamp.creative?.customMediaDataUrl && !nextCamp.creative.mediaRefId) {
            return {
              ...nextCamp,
              creative: {
                ...nextCamp.creative,
                mediaRefId: `media-${Date.now()}`,
              },
            };
          }
          return nextCamp;
        }),
      }));
      const updated = latestWorkspaceRef.current.campaigns.find((c) => c.id === campaignId);
      if (updated) {
        if (updated.creative?.customMediaDataUrl && updated.creative?.mediaRefId) {
          void saveMediaBlobToIDB(
            updated.creative.mediaRefId,
            updated.creative.customMediaDataUrl
          );
        }
        runCloudTask(async () => {
          const activeUid = auth.currentUser!.uid;
          await cloudUpdateCampaign(
            activeUid,
            updated,
            cloudMetaRef.current.campaignCreatedAtMap[campaignId]
          );
          if (
            updated.creative?.customMediaDataUrl &&
            updated.creative?.mediaRefId &&
            updated.creative.customMediaDataUrl.startsWith('data:') &&
            updated.creative.customMediaDataUrl.length <= MAX_CLOUD_MEDIA_DATAURL_CHARS
          ) {
            await cloudSaveMediaBlob(
              activeUid,
              updated.creative.mediaRefId,
              updated.creative.customMediaDataUrl
            );
          }
        });
      }
    },
    [runCloudTask, setWorkspace]
  );

  const toggleCampaignStatus = useCallback(
    async (campaignId: string) => {
      const target = latestWorkspaceRef.current.campaigns.find((c) => c.id === campaignId);
      if (!target) return;
      const nextStatus: CampaignStatus = target.status === 'Active' ? 'Paused' : 'Active';

      setWorkspace((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) =>
          c.id === campaignId ? { ...c, status: nextStatus, adSetStatus: nextStatus } : c
        ),
      }));

      runCloudTask(() => cloudUpdateCampaignStatus(auth.currentUser!.uid, campaignId, nextStatus));

      if (dataSource.mode === 'live_meta_api') {
        try {
          await fetch(`/api/meta/campaigns/${encodeURIComponent(campaignId)}/status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: nextStatus === 'Active' ? 'ACTIVE' : 'PAUSED' }),
          });
        } catch {
          // Keep optimistic UI
        }
      }
    },
    [dataSource.mode, runCloudTask, setWorkspace]
  );

  const duplicateCampaign = useCallback(
    (campaignId: string) => {
      const source = latestWorkspaceRef.current.campaigns.find((c) => c.id === campaignId);
      if (!source) return null;
      const zeroSnapshot: CampaignMetricSnapshot = {
        results: 0,
        amountSpent: 0,
        reach: 0,
        impressions: 0,
        linkClicks: 0,
      };
      const todayIso = getLocalDateISO(0);
      const copyStamp = Date.now();
      const usedBudgets = new Set(
        latestWorkspaceRef.current.campaigns
          .map((c) => Math.round(Number(c.dailyBudget) || 0))
          .filter((b) => b > 0)
      );
      const usedLikes = new Set(
        latestWorkspaceRef.current.campaigns
          .map((c) => Math.round(Number(c.creative?.likesCount) || 0))
          .filter((l) => l > 0)
      );
      const duplicated: Campaign = {
        ...source,
        id: `camp-copy-${copyStamp}`,
        name: `${source.name} - Copy`,
        status: 'Paused',
        adSetStatus: 'Paused',
        dailyBudget: pickUniqueDailyBudget(
          source.dailyBudget,
          usedBudgets,
          `${source.accountId}:copy:${copyStamp}`
        ),
        startDate: formatReadableDateFromISO(todayIso),
        adSetStartDate: formatShortDateFromISO(todayIso),
        creative: {
          ...source.creative,
          adName: `${source.creative.adName} (Copy)`,
          likesCount: pickUniqueLikesCount(
            usedLikes,
            `${source.accountId}:copy-likes:${copyStamp}`
          ),
          isLiked: false,
          mediaRefId:
            source.creative.mediaRefId ||
            (source.creative.customMediaDataUrl ? source.id : undefined),
        },
        metricsByDate: buildMetricsByDateFromDaily({}),
      };

      setWorkspace((prev) => {
        const idx = prev.campaigns.findIndex((c) => c.id === campaignId);
        const nextCampaigns = [...prev.campaigns];
        nextCampaigns.splice(idx + 1, 0, duplicated);
        return {
          ...prev,
          campaigns: nextCampaigns,
        };
      });

      runCloudTask(async () => {
        await cloudSaveAdRun({
          uid: auth.currentUser!.uid,
          campaigns: [duplicated],
          transactions: [],
        });
        const known = readIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY);
        known.add(duplicated.id);
        writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, known);
      });

      return duplicated;
    },
    [runCloudTask, setWorkspace]
  );

  const deleteCampaign = useCallback(
    (campaignId: string) => {
      // Record permanent local tombstone and pending cloud delete before updating state
      const deletedIds = readIdSet(DELETED_CAMPAIGNS_KEY);
      deletedIds.add(campaignId);
      writeIdSet(DELETED_CAMPAIGNS_KEY, deletedIds);

      const pendingDeleteIds = readIdSet(PENDING_DELETE_CAMPAIGNS_KEY);
      pendingDeleteIds.add(campaignId);
      writeIdSet(PENDING_DELETE_CAMPAIGNS_KEY, pendingDeleteIds);

      delete cloudMetaRef.current.campaignCreatedAtMap[campaignId];

      setWorkspace((prev) => ({
        ...prev,
        campaigns: prev.campaigns.filter((c) => c.id !== campaignId),
      }));

      runCloudTask(async () => {
        await cloudDeleteCampaign(auth.currentUser!.uid, campaignId);
        const latestPending = readIdSet(PENDING_DELETE_CAMPAIGNS_KEY);
        if (latestPending.delete(campaignId)) {
          writeIdSet(PENDING_DELETE_CAMPAIGNS_KEY, latestPending);
        }
        const latestKnown = readIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY);
        if (latestKnown.delete(campaignId)) {
          writeIdSet(KNOWN_CLOUD_CAMPAIGNS_KEY, latestKnown);
        }
      });
    },
    [runCloudTask, setWorkspace]
  );

  const toggleAdLike = useCallback(
    (campaignId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => {
          if (c.id !== campaignId) return c;
          const nextLiked = !c.creative.isLiked;
          return {
            ...c,
            creative: {
              ...c.creative,
              isLiked: nextLiked,
              likesCount: Math.max(0, c.creative.likesCount + (nextLiked ? 1 : -1)),
            },
          };
        }),
      }));
      const updated = latestWorkspaceRef.current.campaigns.find((c) => c.id === campaignId);
      if (updated) {
        runCloudTask(() =>
          cloudUpdateCampaign(
            auth.currentUser!.uid,
            updated,
            cloudMetaRef.current.campaignCreatedAtMap[campaignId]
          )
        );
      }
    },
    [runCloudTask, setWorkspace]
  );

  const addFunds = useCallback(
    (accountId: string, amount: number, paymentMethodLabel: string) => {
      if (amount <= 0) return null;
      const now = new Date();
      const todayISO = getLocalDateISO(0);
      const targetAcc = latestWorkspaceRef.current.accounts.find((a) => a.id === accountId);
      if (!targetAcc) return null;

      const existingTxIds = new Set(latestWorkspaceRef.current.transactions.map((t) => t.transactionId));
      const createdTx: BillingTransaction = {
        id: `tx-fund-${now.getTime()}`,
        accountId,
        dateISO: todayISO,
        displayDateShort: formatShortDateFromISO(todayISO),
        displayDateFull: formatFullDateFromISO(todayISO),
        status: 'Funded',
        amount,
        subtotal: amount,
        tax: 0,
        billingReason: 'No reason available.',
        paymentMethod: paymentMethodLabel || 'Manual payment',
        transactionId: generateUniqueMetaTxId(existingTxIds),
        productType: 'Facebook',
        billingAddress: targetAcc.billingAddress || 'UP',
        isLocalTestEntry: true,
      };

      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId
            ? {
                ...a,
                availableFunds: Number((a.availableFunds + amount).toFixed(2)),
                spendingLimitRemaining: Number((a.spendingLimitRemaining + amount).toFixed(2)),
              }
            : a
        ),
        transactions: [createdTx, ...prev.transactions],
      }));

      recordAutoSettleSchedule(accountId, now.getTime(), todayISO);

      const updatedAcc = latestWorkspaceRef.current.accounts.find((a) => a.id === accountId);
      if (updatedAcc) {
        runCloudTask(() => cloudAddFunds(auth.currentUser!.uid, updatedAcc, createdTx));
      }

      return createdTx;
    },
    [runCloudTask, setWorkspace]
  );

  const settleDueRemainingBalances = useCallback(() => {
    const snapshot = latestWorkspaceRef.current;
    const nowMs = Date.now();
    const r2 = (n: number) => Math.round(n * 100) / 100;

    const plans = snapshot.accounts
      .map((acc) => resolveAccountAutoSettlePlan(acc, snapshot.campaigns, snapshot.transactions))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && nowMs >= p.dueAtMs));

    if (plans.length === 0) return;

    const existingTxIds = new Set(snapshot.transactions.map((t) => t.transactionId));
    const settledAccountIds = new Set<string>();
    const updatedCampaignById = new Map<string, Campaign>();
    const createdPaidTxs: BillingTransaction[] = [];
    const settledNotifByAccId = new Map<string, { title: string; body: string }>();

    for (const plan of plans) {
      const acc = snapshot.accounts.find((a) => a.id === plan.accountId);
      if (!acc) continue;

      const totalPaid = r2(plan.remainingAmount);
      const subtotal = r2(totalPaid / 1.18);
      const tax = r2(totalPaid - subtotal);
      if (totalPaid <= 0 || subtotal <= 0) continue;

      const active = plan.activeCampaigns;
      const totalBudgetWeight = active.reduce(
        (sum, c) => sum + Math.max(1, Number(c.dailyBudget) || 1),
        0
      );

      let spentAssigned = 0;
      let totalImprAdded = 0;
      const targetKey = `${DAY_KEY_PREFIX}${plan.targetDateISO}`;

      active.forEach((camp, idx) => {
        const isLast = idx === active.length - 1;
        const share = isLast
          ? Math.max(0, r2(subtotal - spentAssigned))
          : r2(
              subtotal *
                (Math.max(1, Number(camp.dailyBudget) || 1) / Math.max(1, totalBudgetWeight))
            );
        spentAssigned = r2(spentAssigned + share);

        const cprTarget = 12.8 + (idx % 4) * 1.4;
        const cpcTarget = 11.9 + (idx % 4) * 1.3;
        const resultsAdded = share >= 10 ? Math.max(1, Math.round(share / cprTarget)) : share > 0 ? 1 : 0;
        const clicksAdded = share >= 10 ? Math.max(1, Math.round(share / cpcTarget)) : share > 0 ? 1 : 0;
        const imprAdded =
          clicksAdded > 0 ? Math.max(clicksAdded * 46, Math.round(clicksAdded * (54 + (idx % 3) * 4))) : 0;
        const reachAdded =
          imprAdded > 0 ? Math.max(clicksAdded * 42, Math.round(imprAdded * 0.94)) : 0;
        totalImprAdded += imprAdded;

        const addSnap: CampaignMetricSnapshot = {
          results: resultsAdded,
          amountSpent: share,
          reach: reachAdded,
          impressions: imprAdded,
          linkClicks: clicksAdded,
        };

        const rawMap = (camp.metricsByDate || {}) as Record<string, CampaignMetricSnapshot>;
        const daily: Record<string, CampaignMetricSnapshot> = {};
        if (hasDayBuckets(rawMap)) {
          for (const [k, v] of Object.entries(rawMap)) {
            if (k.startsWith(DAY_KEY_PREFIX) && v) {
              daily[k] = { ...v };
            }
          }
        } else {
          const prevT = rawMap.today || EMPTY_METRIC_SNAPSHOT;
          const prevY = rawMap.yesterday || EMPTY_METRIC_SNAPSHOT;
          daily[`${DAY_KEY_PREFIX}${getLocalDateISO(0)}`] = { ...prevT };
          daily[`${DAY_KEY_PREFIX}${getLocalDateISO(-1)}`] = { ...prevY };
        }

        const existingDaySnap = daily[targetKey] || EMPTY_METRIC_SNAPSHOT;
        daily[targetKey] = addMetricSnapshots(existingDaySnap, addSnap);

        updatedCampaignById.set(camp.id, {
          ...camp,
          metricsByDate: buildMetricsByDateFromDaily(daily),
        });
      });

      const txNumber = generateUniqueMetaTxId(existingTxIds);
      existingTxIds.add(txNumber);
      const primaryCampName = active[0]?.name || 'Active Ad';

      const paidTx: BillingTransaction = {
        id: plan.settlementTxId,
        accountId: acc.id,
        dateISO: plan.targetDateISO,
        displayDateShort: formatShortDateFromISO(plan.targetDateISO),
        displayDateFull: formatFullDateFromISO(plan.targetDateISO),
        status: 'Paid',
        amount: totalPaid,
        subtotal,
        tax,
        billingReason: 'Remaining balance auto-settled.',
        paymentMethod: 'Prepaid balance',
        transactionId: txNumber,
        productType: 'Facebook',
        billingAddress: acc.billingAddress || 'UP',
        campaignDateRange: `From ${formatFullDateFromISO(plan.targetDateISO)} to ${formatFullDateFromISO(plan.targetDateISO)}`,
        campaigns: [
          {
            campaignName: primaryCampName,
            amount: subtotal,
            impressions: totalImprAdded,
          },
        ],
      };

      createdPaidTxs.push(paidTx);
      settledAccountIds.add(acc.id);
      settledNotifByAccId.set(acc.id, {
        title: 'Remaining balance paid',
        body: `${totalPaid.toFixed(2)} ${acc.currency} auto-paid to active ads and recorded in Billing.`,
      });
      clearAutoSettleSchedule(acc.id);
    }

    if (createdPaidTxs.length === 0) return;

    setWorkspace((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => {
        if (!settledAccountIds.has(a.id)) return a;
        const notifCopy = settledNotifByAccId.get(a.id);
        const nextNotifs = notifCopy
          ? [
              {
                id: `notif-settle-${Date.now()}-${a.id.slice(-4)}`,
                title: notifCopy.title,
                body: notifCopy.body,
                timeAgo: 'Just now',
                unread: true,
                category: 'billing' as const,
              },
              ...a.notifications,
            ].slice(0, 20)
          : a.notifications;
        return {
          ...a,
          availableFunds: 0,
          spendingLimitRemaining: 0,
          notifications: nextNotifs,
        };
      }),
      campaigns: prev.campaigns.map((c) => updatedCampaignById.get(c.id) || c),
      transactions: [...createdPaidTxs, ...prev.transactions].sort(
        (a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id)
      ),
    }));

    const latest = latestWorkspaceRef.current;
    runCloudTask(async () => {
      const activeUid = auth.currentUser!.uid;
      for (const paidTx of createdPaidTxs) {
        const updatedAcc = latest.accounts.find((a) => a.id === paidTx.accountId);
        if (updatedAcc) {
          await cloudAddFunds(activeUid, updatedAcc, paidTx);
        }
      }
      for (const camp of updatedCampaignById.values()) {
        await cloudUpdateCampaign(
          activeUid,
          camp,
          cloudMetaRef.current.campaignCreatedAtMap[camp.id]
        ).catch(() => {});
      }
    });
  }, [runCloudTask, setWorkspace]);

  // Run automatic 7.5-hour / same-day-night settlement once auth (and cloud sync, if signed in) is ready, every 60s, and on return to tab
  useEffect(() => {
    if (!cloudAuthReady) return;
    if (cloudUser && cloudSyncStatus !== 'synced') return;
    settleDueRemainingBalances();
    const timer = window.setInterval(settleDueRemainingBalances, 60000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        settleDueRemainingBalances();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [cloudAuthReady, cloudSyncStatus, cloudUser, settleDueRemainingBalances]);

  const payRemainingBalance = useCallback(
    (
      accountId: string,
      targetDateISO: string,
      customAmount?: number
    ): BillingTransaction | null => {
      const snapshot = latestWorkspaceRef.current;
      const acc = snapshot.accounts.find((a) => a.id === accountId);
      if (!acc) return null;

      const r2 = (n: number) => Math.round(n * 100) / 100;
      const available = r2(Math.max(0, Number(acc.availableFunds) || 0));
      if (available <= 0) return null;

      const requested =
        customAmount !== undefined && Number.isFinite(customAmount) && customAmount > 0
          ? r2(customAmount)
          : available;
      const totalPaid = r2(Math.min(available, requested));
      if (totalPaid <= 0) return null;

      const validDateISO = /^\d{4}-\d{2}-\d{2}$/.test(targetDateISO)
        ? targetDateISO
        : getLocalDateISO(0);
      const subtotal = r2(totalPaid / 1.18);
      const tax = r2(totalPaid - subtotal);
      const nextRemaining = Math.max(0, r2(available - totalPaid));

      // Prefer Active campaigns; fall back to the most recent campaign on this account if all are paused
      const accountCamps = snapshot.campaigns.filter((c) => c.accountId === accountId);
      const activeCamps = accountCamps.filter((c) => c.status === 'Active');
      const targetCamps =
        activeCamps.length > 0
          ? activeCamps
          : accountCamps.length > 0
            ? [accountCamps[0]]
            : [];

      const updatedCampaignById = new Map<string, Campaign>();
      let totalImprAdded = 0;

      if (targetCamps.length > 0 && subtotal > 0) {
        const totalBudgetWeight = targetCamps.reduce(
          (sum, c) => sum + Math.max(1, Number(c.dailyBudget) || 1),
          0
        );
        let spentAssigned = 0;
        const targetKey = `${DAY_KEY_PREFIX}${validDateISO}`;

        targetCamps.forEach((camp, idx) => {
          const isLast = idx === targetCamps.length - 1;
          const share = isLast
            ? Math.max(0, r2(subtotal - spentAssigned))
            : r2(
                subtotal *
                  (Math.max(1, Number(camp.dailyBudget) || 1) / Math.max(1, totalBudgetWeight))
              );
          spentAssigned = r2(spentAssigned + share);

          const cprTarget = 12.6 + (idx % 4) * 1.4;
          const cpcTarget = 11.7 + (idx % 4) * 1.3;
          const resultsAdded =
            share >= 10 ? Math.max(1, Math.round(share / cprTarget)) : share > 0 ? 1 : 0;
          const clicksAdded =
            share >= 10 ? Math.max(1, Math.round(share / cpcTarget)) : share > 0 ? 1 : 0;
          const imprAdded =
            clicksAdded > 0
              ? Math.max(clicksAdded * 46, Math.round(clicksAdded * (54 + (idx % 3) * 4)))
              : 0;
          const reachAdded =
            imprAdded > 0 ? Math.max(clicksAdded * 42, Math.round(imprAdded * 0.94)) : 0;
          totalImprAdded += imprAdded;

          const addSnap: CampaignMetricSnapshot = {
            results: resultsAdded,
            amountSpent: share,
            reach: reachAdded,
            impressions: imprAdded,
            linkClicks: clicksAdded,
          };

          const rawMap = (camp.metricsByDate || {}) as Record<string, CampaignMetricSnapshot>;
          const daily: Record<string, CampaignMetricSnapshot> = {};
          if (hasDayBuckets(rawMap)) {
            for (const [k, v] of Object.entries(rawMap)) {
              if (k.startsWith(DAY_KEY_PREFIX) && v) {
                daily[k] = { ...v };
              }
            }
          } else {
            const prevT = rawMap.today || EMPTY_METRIC_SNAPSHOT;
            const prevY = rawMap.yesterday || EMPTY_METRIC_SNAPSHOT;
            daily[`${DAY_KEY_PREFIX}${getLocalDateISO(0)}`] = { ...prevT };
            daily[`${DAY_KEY_PREFIX}${getLocalDateISO(-1)}`] = { ...prevY };
          }

          const existingDaySnap = daily[targetKey] || EMPTY_METRIC_SNAPSHOT;
          daily[targetKey] = addMetricSnapshots(existingDaySnap, addSnap);

          updatedCampaignById.set(camp.id, {
            ...camp,
            metricsByDate: buildMetricsByDateFromDaily(daily),
          });
        });
      }

      const existingTxIds = new Set(snapshot.transactions.map((t) => t.transactionId));
      const txNumber = generateUniqueMetaTxId(existingTxIds);
      const primaryCampName = targetCamps[0]?.name || `${acc.name} Ad Campaign`;
      const nowMs = Date.now();
      const shortDate = formatShortDateFromISO(validDateISO);
      const fullDate = formatFullDateFromISO(validDateISO);

      const paidTx: BillingTransaction = {
        id: `tx-manualpay-${safeSlug(acc.id)}-${nowMs}`,
        accountId: acc.id,
        dateISO: validDateISO,
        displayDateShort: shortDate,
        displayDateFull: fullDate,
        status: 'Paid',
        amount: totalPaid,
        subtotal,
        tax,
        billingReason: 'Ad costs since your last bill.',
        paymentMethod: 'Prepaid balance',
        transactionId: txNumber,
        productType: 'Facebook',
        billingAddress: acc.billingAddress || 'UP',
        campaignDateRange: `From ${fullDate} to ${fullDate}`,
        campaigns: [
          {
            campaignName: primaryCampName,
            amount: subtotal,
            impressions: totalImprAdded,
          },
        ],
      };

      if (nextRemaining <= 0) {
        clearAutoSettleSchedule(acc.id);
      }

      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => {
          if (a.id !== acc.id) return a;
          const nextNotifs = [
            {
              id: `notif-manualpay-${nowMs}-${a.id.slice(-4)}`,
              title: 'Remaining balance paid',
              body: `${totalPaid.toFixed(2)} ${a.currency} paid for ${shortDate} and recorded in Billing.`,
              timeAgo: 'Just now',
              unread: true,
              category: 'billing' as const,
            },
            ...a.notifications,
          ].slice(0, 20);
          return {
            ...a,
            availableFunds: nextRemaining,
            spendingLimitRemaining: nextRemaining,
            notifications: nextNotifs,
          };
        }),
        campaigns: prev.campaigns.map((c) => updatedCampaignById.get(c.id) || c),
        transactions: [paidTx, ...prev.transactions].sort(
          (a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id)
        ),
      }));

      const updatedAcc = latestWorkspaceRef.current.accounts.find((a) => a.id === acc.id);
      runCloudTask(async () => {
        const activeUid = auth.currentUser!.uid;
        if (updatedAcc) {
          await cloudAddFunds(activeUid, updatedAcc, paidTx);
        }
        for (const camp of updatedCampaignById.values()) {
          await cloudUpdateCampaign(
            activeUid,
            camp,
            cloudMetaRef.current.campaignCreatedAtMap[camp.id]
          ).catch(() => {});
        }
      });

      return paidTx;
    },
    [runCloudTask, setWorkspace]
  );

  const getAccountAutoSettleLabel = useCallback(
    (accountId: string): string | null => {
      const acc = workspace.accounts.find((a) => a.id === accountId);
      if (!acc) return null;
      const plan = resolveAccountAutoSettlePlan(acc, workspace.campaigns, workspace.transactions);
      if (!plan) return null;
      return formatAutoSettleDueLabel(plan.dueAtMs, plan.targetDateISO);
    },
    [workspace.accounts, workspace.campaigns, workspace.transactions]
  );

  const addPaymentMethod = useCallback(
    (accountId: string, method: Omit<PaymentMethod, 'id' | 'addedAt'>) => {
      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => {
          if (a.id !== accountId) return a;
          const nextMethods = method.isPrimary
            ? a.paymentMethods.map((m) => ({ ...m, isPrimary: false }))
            : [...a.paymentMethods];
          return {
            ...a,
            paymentMethods: [
              ...nextMethods,
              {
                ...method,
                id: `pm-${Date.now()}`,
                addedAt: '08 Dec 2026',
              },
            ],
          };
        }),
      }));
      const updatedAcc = latestWorkspaceRef.current.accounts.find((a) => a.id === accountId);
      if (updatedAcc) {
        runCloudTask(() =>
          cloudUpsertAccountFields(auth.currentUser!.uid, accountId, {
            paymentMethods: updatedAcc.paymentMethods,
          })
        );
      }
    },
    [runCloudTask, setWorkspace]
  );

  const removePaymentMethod = useCallback(
    (accountId: string, methodId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId
            ? { ...a, paymentMethods: a.paymentMethods.filter((m) => m.id !== methodId) }
            : a
        ),
      }));
      const updatedAcc = latestWorkspaceRef.current.accounts.find((a) => a.id === accountId);
      if (updatedAcc) {
        runCloudTask(() =>
          cloudUpsertAccountFields(auth.currentUser!.uid, accountId, {
            paymentMethods: updatedAcc.paymentMethods,
          })
        );
      }
    },
    [runCloudTask, setWorkspace]
  );

  const dismissTaxBanner = useCallback(
    (accountId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, taxBannerDismissed: true } : a
        ),
      }));
      runCloudTask(() =>
        cloudUpsertAccountFields(auth.currentUser!.uid, accountId, {
          taxBannerDismissed: true,
        })
      );
    },
    [runCloudTask, setWorkspace]
  );

  const verifyTaxInfo = useCallback(
    (accountId: string, gstNumber: string) => {
      const cleanGst = gstNumber.trim().toUpperCase();
      const verified = cleanGst.length > 0;
      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId
            ? {
                ...a,
                gstNumber: cleanGst,
                taxVerified: verified,
                taxBannerDismissed: true,
              }
            : a
        ),
      }));
      runCloudTask(() =>
        cloudUpsertAccountFields(auth.currentUser!.uid, accountId, {
          gstNumber: cleanGst,
          taxVerified: verified,
          taxBannerDismissed: true,
        })
      );
    },
    [runCloudTask, setWorkspace]
  );

  const updateBusinessInfo = useCallback(
    (
      accountId: string,
      info: { businessName: string; billingAddress: string; cityState: string; country: string }
    ) => {
      const cleanPatch = {
        businessName: info.businessName.trim(),
        billingAddress: info.billingAddress.trim(),
        cityState: info.cityState.trim(),
        country: info.country.trim(),
      };
      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, ...cleanPatch } : a
        ),
      }));
      runCloudTask(() => cloudUpsertAccountFields(auth.currentUser!.uid, accountId, cleanPatch));
    },
    [runCloudTask, setWorkspace]
  );

  const markNotificationsRead = useCallback(
    (accountId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId
            ? { ...a, notifications: a.notifications.map((n) => ({ ...n, unread: false })) }
            : a
        ),
        unreadCountOverrides: {
          ...prev.unreadCountOverrides,
          [accountId]: 0,
        },
      }));
      const updatedAcc = latestWorkspaceRef.current.accounts.find((a) => a.id === accountId);
      if (updatedAcc) {
        runCloudTask(() =>
          cloudUpsertAccountFields(auth.currentUser!.uid, accountId, {
            notifications: updatedAcc.notifications,
            unreadNotificationsCount: 0,
          })
        );
      }
    },
    [runCloudTask, setWorkspace]
  );

  const resetTestWorkspace = useCallback(() => {
    const fresh: PersistedWorkspace = {
      ...createSeedWorkspace(),
      updatedAt: Date.now(),
    };
    setWorkspace(fresh);
  }, [setWorkspace]);

  const getUnreadBadgeCount = useCallback(
    (accountId: string) => {
      if (accountId in workspace.unreadCountOverrides) {
        return workspace.unreadCountOverrides[accountId];
      }
      const acc = workspace.accounts.find((a) => a.id === accountId);
      return acc ? acc.notifications.filter((n) => n.unread).length : 0;
    },
    [workspace.accounts, workspace.unreadCountOverrides]
  );

  return {
    accounts: workspace.accounts,
    campaigns: workspace.campaigns,
    transactions: workspace.transactions,
    currentAccount,
    isAuthenticated,
    accountCampaigns,
    filteredCampaigns,
    activeCampaignsCount,
    totalAmountSpentForDate,
    dateFilter,
    setDateFilter,
    statusFilter,
    setStatusFilter,
    sortField,
    setSortField,
    isRefreshing,
    refreshData,
    dataSource,
    cloudUser,
    cloudAuthReady,
    cloudSyncStatus,
    cloudError,
    connectGoogleCloud,
    disconnectGoogleCloud,
    retryCloudSync,
    selectAccount,
    loginByUsername,
    logoutAccount,
    createAccount,
    renameAccountId,
    createCampaign,
    updateCampaign,
    toggleCampaignStatus,
    duplicateCampaign,
    deleteCampaign,
    toggleAdLike,
    addFunds,
    payRemainingBalance,
    getAccountAutoSettleLabel,
    addPaymentMethod,
    removePaymentMethod,
    dismissTaxBanner,
    verifyTaxInfo,
    updateBusinessInfo,
    markNotificationsRead,
    getUnreadBadgeCount,
    ensureCampaignMediaLoaded,
    uploadMediaToCloud,
    resetTestWorkspace,
  };
}
