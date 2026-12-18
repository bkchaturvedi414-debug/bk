import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { AdAccount, BillingTransaction, Campaign, CurrencyCode } from '../types/ads';

const clampStr = (val: string | undefined | null, max: number, fallback = ''): string =>
  String(val ?? fallback).slice(0, max);

const safeId = (val: string): string =>
  val.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item';

const safeUsername = (val: string, fallbackId: string): string =>
  val
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 64) || `user_${fallbackId.slice(-6)}`;

const safeCurrency = (c: CurrencyCode): CurrencyCode =>
  c === 'INR' || c === 'USD' || c === 'EUR' || c === 'GBP' ? c : 'INR';

const safeStatus = (s: Campaign['status']): Campaign['status'] =>
  s === 'Active' || s === 'Paused' || s === 'Draft' || s === 'Completed' ? s : 'Active';

function serializeAccount(
  acc: AdAccount,
  uid: string,
  unreadCount: number,
  isUpdate: boolean,
  existingCreatedAt?: unknown
) {
  const cleanId = safeId(acc.id);
  const base = {
    ownerId: uid,
    id: cleanId,
    username: safeUsername(acc.username || acc.name, cleanId),
    name: clampStr(acc.name, 120, 'Ad Account') || 'Ad Account',
    currency: safeCurrency(acc.currency),
    availableFunds: Math.max(0, Number(acc.availableFunds) || 0),
    spendingLimitRemaining: Math.max(0, Number(acc.spendingLimitRemaining) || 0),
    opportunityScore: Math.min(100, Math.max(0, Number(acc.opportunityScore) || 0)),
    recommendationsCount: Math.max(0, Number(acc.recommendationsCount) || 0),
    taxBannerDismissed: Boolean(acc.taxBannerDismissed),
    gstNumber: clampStr(acc.gstNumber, 32),
    taxVerified: Boolean(acc.taxVerified),
    businessName: clampStr(acc.businessName, 160),
    billingAddress: clampStr(acc.billingAddress, 240),
    cityState: clampStr(acc.cityState, 120),
    country: clampStr(acc.country, 80),
    unreadNotificationsCount: Math.max(0, Number(unreadCount) || 0),
    paymentMethods: (acc.paymentMethods || []).slice(0, 20),
    notifications: (acc.notifications || []).slice(0, 20),
    updatedAt: serverTimestamp(),
  };

  if (isUpdate && existingCreatedAt) {
    return { ...base, createdAt: existingCreatedAt };
  }
  return { ...base, createdAt: serverTimestamp() };
}

function serializeCampaign(
  camp: Campaign,
  uid: string,
  isUpdate: boolean,
  existingCreatedAt?: unknown
) {
  const cleanId = safeId(camp.id);
  const cleanAccId = safeId(camp.accountId);
  const c = camp.creative;
  const cleanCreative: Record<string, unknown> = {
    pageName: clampStr(c?.pageName, 120),
    pageHandle: clampStr(c?.pageHandle, 120),
    adName: clampStr(c?.adName, 160, 'Ad'),
    mediaType: c?.mediaType === 'Image' ? 'Image' : 'Video',
    primaryText: clampStr(c?.primaryText, 1000),
    destinationUrl: clampStr(c?.destinationUrl, 500),
    ctaLabel: clampStr(c?.ctaLabel, 40, 'Learn more'),
    durationSeconds: Math.max(1, Number(c?.durationSeconds) || 14),
    likesCount: Math.max(0, Number(c?.likesCount) || 0),
    isLiked: Boolean(c?.isLiked),
    commentsCount: Math.max(0, Number(c?.commentsCount) || 0),
    headline: clampStr(c?.headline, 255),
    aiDisclosure: Boolean(c?.aiDisclosure),
    mediaFilename: clampStr(c?.mediaFilename, 160),
    websiteOptions: Array.isArray(c?.websiteOptions)
      ? c.websiteOptions.slice(0, 10).map((u) => clampStr(u, 500)).filter(Boolean)
      : [],
    creativeVariant: c?.creativeVariant || 'portrait_red',
  };
  if (c?.mediaRefId || c?.customMediaDataUrl) {
    cleanCreative.mediaRefId = safeId(c.mediaRefId || camp.id);
  }
  if (
    typeof c?.customThumbnailDataUrl === 'string' &&
    c.customThumbnailDataUrl.startsWith('data:image') &&
    c.customThumbnailDataUrl.length <= 180000
  ) {
    cleanCreative.customThumbnailDataUrl = c.customThumbnailDataUrl;
  }
  if (c?.defaultVideoUrl) {
    cleanCreative.defaultVideoUrl = clampStr(c.defaultVideoUrl, 240);
  }

  const base = {
    ownerId: uid,
    id: cleanId,
    accountId: cleanAccId,
    name: clampStr(camp.name, 160, 'Campaign') || 'Campaign',
    status: safeStatus(camp.status),
    objective: clampStr(camp.objective, 80, 'Engagement'),
    resultLabel: clampStr(camp.resultLabel, 80, 'Website Subscribes'),
    dailyBudget: Math.max(0, Number(camp.dailyBudget) || 0),
    startDate: clampStr(camp.startDate, 64),
    startTime: clampStr(camp.startTime, 32),
    optimizationGoal: clampStr(camp.optimizationGoal, 160),
    billingEvent: clampStr(camp.billingEvent, 64, 'Impression'),
    adSetName: clampStr(camp.adSetName, 160, camp.name || 'Ad Set'),
    adSetStatus: safeStatus(camp.adSetStatus),
    adSetStartDate: clampStr(camp.adSetStartDate, 64),
    conversionLocation: clampStr(camp.conversionLocation, 80, 'Website'),
    audienceSummary: clampStr(camp.audienceSummary, 240),
    placements: clampStr(camp.placements, 240),
    attributionSetting: clampStr(camp.attributionSetting, 120),
    creative: cleanCreative,
    metricsByDate: camp.metricsByDate,
    updatedAt: serverTimestamp(),
  };

  if (isUpdate && existingCreatedAt) {
    return { ...base, createdAt: existingCreatedAt };
  }
  return { ...base, createdAt: serverTimestamp() };
}

function serializeTransaction(tx: BillingTransaction, uid: string) {
  return {
    ownerId: uid,
    id: safeId(tx.id),
    accountId: safeId(tx.accountId),
    dateISO: clampStr(tx.dateISO, 32),
    displayDateShort: clampStr(tx.displayDateShort, 64),
    displayDateFull: clampStr(tx.displayDateFull, 64),
    status: tx.status === 'Funded' ? 'Funded' : 'Paid',
    amount: Math.max(0, Number(tx.amount) || 0),
    subtotal: Math.max(0, Number(tx.subtotal) || 0),
    tax: Math.max(0, Number(tx.tax) || 0),
    billingReason: clampStr(tx.billingReason, 200),
    paymentMethod: clampStr(tx.paymentMethod, 100),
    transactionId: clampStr(tx.transactionId, 80),
    productType: clampStr(tx.productType, 40, 'Facebook'),
    billingAddress: clampStr(tx.billingAddress, 240),
    campaignDateRange: clampStr(tx.campaignDateRange, 120),
    campaigns: (tx.campaigns || []).slice(0, 20),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export interface CloudWorkspaceLoadResult {
  accounts: AdAccount[];
  campaigns: Campaign[];
  transactions: BillingTransaction[];
  selectedAccountId: string | null;
  loggedInAccountId: string | null;
  unreadCountOverrides: Record<string, number>;
  accountCreatedAtMap: Record<string, unknown>;
  campaignCreatedAtMap: Record<string, unknown>;
  profileCreatedAt: unknown;
}

export async function loadCloudWorkspace(uid: string): Promise<CloudWorkspaceLoadResult> {
  const userPath = `users/${uid}`;
  let selectedAccountId: string | null = null;
  let loggedInAccountId: string | null = null;
  let profileCreatedAt: unknown = null;

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const data = userSnap.data();
      selectedAccountId = typeof data.selectedAccountId === 'string' ? data.selectedAccountId : null;
      loggedInAccountId =
        typeof data.loggedInAccountId === 'string' && data.loggedInAccountId.length > 0
          ? data.loggedInAccountId
          : null;
      profileCreatedAt = data.createdAt || null;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const accPath = `users/${uid}/accounts`;
  const accounts: AdAccount[] = [];
  const unreadCountOverrides: Record<string, number> = {};
  const accountCreatedAtMap: Record<string, unknown> = {};

  try {
    const q = query(collection(db, accPath), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const raw = d.data();
      accountCreatedAtMap[d.id] = raw.createdAt;
      if (typeof raw.unreadNotificationsCount === 'number') {
        unreadCountOverrides[d.id] = raw.unreadNotificationsCount;
      }
      accounts.push({
        id: String(raw.id || d.id),
        username: String(raw.username || ''),
        name: String(raw.name || 'Ad Account'),
        currency: safeCurrency(raw.currency),
        availableFunds: Number(raw.availableFunds || 0),
        spendingLimitRemaining: Number(raw.spendingLimitRemaining || 0),
        opportunityScore: Number(raw.opportunityScore ?? 100),
        recommendationsCount: Number(raw.recommendationsCount || 0),
        taxBannerDismissed: Boolean(raw.taxBannerDismissed),
        gstNumber: String(raw.gstNumber || ''),
        taxVerified: Boolean(raw.taxVerified),
        businessName: String(raw.businessName || ''),
        billingAddress: String(raw.billingAddress || ''),
        cityState: String(raw.cityState || ''),
        country: String(raw.country || ''),
        paymentMethods: Array.isArray(raw.paymentMethods) ? raw.paymentMethods : [],
        notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, accPath);
  }

  const campPath = `users/${uid}/campaigns`;
  const campaigns: Campaign[] = [];
  const campaignCreatedAtMap: Record<string, unknown> = {};

  try {
    const q = query(collection(db, campPath), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const raw = d.data();
      campaignCreatedAtMap[d.id] = raw.createdAt;
      campaigns.push({
        id: String(raw.id || d.id),
        accountId: String(raw.accountId || ''),
        name: String(raw.name || ''),
        status: safeStatus(raw.status),
        objective: String(raw.objective || 'Engagement'),
        resultLabel: String(raw.resultLabel || 'Website Subscribes'),
        dailyBudget: Number(raw.dailyBudget || 0),
        startDate: String(raw.startDate || ''),
        startTime: raw.startTime ? String(raw.startTime) : undefined,
        endDate: null,
        optimizationGoal: String(raw.optimizationGoal || ''),
        billingEvent: String(raw.billingEvent || 'Impression'),
        adSetName: String(raw.adSetName || ''),
        adSetStatus: safeStatus(raw.adSetStatus),
        adSetStartDate: String(raw.adSetStartDate || ''),
        conversionLocation: String(raw.conversionLocation || 'Website'),
        audienceSummary: String(raw.audienceSummary || ''),
        placements: String(raw.placements || ''),
        attributionSetting: String(raw.attributionSetting || ''),
        creative: raw.creative,
        metricsByDate: raw.metricsByDate,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, campPath);
  }

  const txPath = `users/${uid}/transactions`;
  const transactions: BillingTransaction[] = [];

  try {
    const q = query(collection(db, txPath), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const raw = d.data();
      transactions.push({
        id: String(raw.id || d.id),
        accountId: String(raw.accountId || ''),
        dateISO: String(raw.dateISO || ''),
        displayDateShort: String(raw.displayDateShort || ''),
        displayDateFull: String(raw.displayDateFull || ''),
        status: raw.status === 'Funded' ? 'Funded' : 'Paid',
        amount: Number(raw.amount || 0),
        subtotal: Number(raw.subtotal || 0),
        tax: Number(raw.tax || 0),
        billingReason: String(raw.billingReason || ''),
        paymentMethod: String(raw.paymentMethod || ''),
        transactionId: String(raw.transactionId || ''),
        productType: (raw.productType || 'Facebook') as BillingTransaction['productType'],
        billingAddress: String(raw.billingAddress || ''),
        campaignDateRange: raw.campaignDateRange ? String(raw.campaignDateRange) : undefined,
        campaigns: Array.isArray(raw.campaigns) && raw.campaigns.length > 0 ? raw.campaigns : undefined,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, txPath);
  }

  // Sort newest transactions first by dateISO desc
  transactions.sort((a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id));

  return {
    accounts,
    campaigns,
    transactions,
    selectedAccountId,
    loggedInAccountId,
    unreadCountOverrides,
    accountCreatedAtMap,
    campaignCreatedAtMap,
    profileCreatedAt,
  };
}

export async function ensureUserProfileAndSyncAll(params: {
  uid: string;
  email: string;
  displayName: string;
  selectedAccountId: string;
  loggedInAccountId: string | null;
  accountsToCreate: AdAccount[];
  campaignsToCreate: Campaign[];
  transactionsToCreate: BillingTransaction[];
  unreadCountOverrides: Record<string, number>;
  hasExistingProfile: boolean;
  existingProfileCreatedAt?: unknown;
}) {
  const {
    uid,
    email,
    displayName,
    selectedAccountId,
    loggedInAccountId,
    accountsToCreate,
    campaignsToCreate,
    transactionsToCreate,
    unreadCountOverrides,
    hasExistingProfile,
    existingProfileCreatedAt,
  } = params;

  const userRef = doc(db, 'users', uid);
  let userDocExists = hasExistingProfile && Boolean(existingProfileCreatedAt);
  if (!userDocExists) {
    try {
      const snap = await getDoc(userRef);
      userDocExists = snap.exists();
    } catch {
      // Proceed with hasExistingProfile fallback
    }
  }

  const batch = writeBatch(db);

  if (userDocExists) {
    batch.update(userRef, {
      displayName: clampStr(displayName, 120),
      selectedAccountId: safeId(selectedAccountId),
      loggedInAccountId: loggedInAccountId ? safeId(loggedInAccountId) : '',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(userRef, {
      uid,
      email: clampStr(email, 200),
      displayName: clampStr(displayName, 120),
      selectedAccountId: safeId(selectedAccountId),
      loggedInAccountId: loggedInAccountId ? safeId(loggedInAccountId) : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const acc of accountsToCreate) {
    const cleanAccId = safeId(acc.id);
    const unread =
      acc.id in unreadCountOverrides
        ? unreadCountOverrides[acc.id]
        : acc.notifications.filter((n) => n.unread).length;
    batch.set(
      doc(db, 'users', uid, 'accounts', cleanAccId),
      serializeAccount(acc, uid, unread, false)
    );
  }

  for (const camp of campaignsToCreate) {
    const cleanCampId = safeId(camp.id);
    batch.set(
      doc(db, 'users', uid, 'campaigns', cleanCampId),
      serializeCampaign(camp, uid, false)
    );
  }

  for (const tx of transactionsToCreate) {
    const cleanTxId = safeId(tx.id);
    batch.set(
      doc(db, 'users', uid, 'transactions', cleanTxId),
      serializeTransaction(tx, uid)
    );
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function cloudUpdateSessionSelection(
  uid: string,
  selectedAccountId: string,
  loggedInAccountId: string | null
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      selectedAccountId: safeId(selectedAccountId),
      loggedInAccountId: loggedInAccountId ? safeId(loggedInAccountId) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cloudCreateAccount(
  uid: string,
  account: AdAccount,
  welcomeTx: BillingTransaction | null,
  unreadCount: number
) {
  const cleanAccId = safeId(account.id);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    selectedAccountId: cleanAccId,
    loggedInAccountId: cleanAccId,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'users', uid, 'accounts', cleanAccId),
    serializeAccount(account, uid, unreadCount, false)
  );
  if (welcomeTx) {
    batch.set(
      doc(db, 'users', uid, 'transactions', safeId(welcomeTx.id)),
      serializeTransaction(welcomeTx, uid)
    );
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/accounts/${cleanAccId}`);
  }
}

export async function cloudUpsertAccountFields(
  uid: string,
  accountId: string,
  patch: Record<string, unknown>
) {
  const cleanAccId = safeId(accountId);
  const path = `users/${uid}/accounts/${cleanAccId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'accounts', cleanAccId), {
      ...patch,
      updatedAt: serverTimestamp() as FieldValue,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cloudRenameAccountId(params: {
  uid: string;
  oldAccountId: string;
  newAccount: AdAccount;
  unreadCount: number;
  selectedAccountId: string;
  loggedInAccountId: string | null;
}) {
  const { uid, oldAccountId, newAccount, unreadCount, selectedAccountId, loggedInAccountId } = params;
  const cleanOldId = safeId(oldAccountId);
  const cleanNewId = safeId(newAccount.id);
  if (!cleanOldId || !cleanNewId || cleanOldId === cleanNewId) return;

  const userRef = doc(db, 'users', uid);
  const oldAccRef = doc(db, 'users', uid, 'accounts', cleanOldId);
  const newAccRef = doc(db, 'users', uid, 'accounts', cleanNewId);
  const newAccPath = `users/${uid}/accounts/${cleanNewId}`;

  let userExists = false;
  let newAccExists = false;
  try {
    const [userSnap, newAccSnap] = await Promise.all([getDoc(userRef), getDoc(newAccRef)]);
    userExists = userSnap.exists();
    if (newAccSnap.exists()) {
      const existingUname = String(newAccSnap.data().username || '').toLowerCase();
      const targetUname = safeUsername(newAccount.username || newAccount.name, cleanNewId);
      if (existingUname && existingUname !== targetUname) {
        throw new Error(`Account ID ${cleanNewId} already exists in cloud.`);
      }
      newAccExists = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, newAccPath);
  }

  const campDocIds: string[] = [];
  const txDocIds: string[] = [];
  try {
    const [campSnap, txSnap] = await Promise.all([
      getDocs(query(collection(db, `users/${uid}/campaigns`), where('ownerId', '==', uid), limit(500))),
      getDocs(query(collection(db, `users/${uid}/transactions`), where('ownerId', '==', uid), limit(500))),
    ]);
    for (const d of campSnap.docs) {
      if (String(d.data().accountId || '') === cleanOldId) {
        campDocIds.push(d.id);
      }
    }
    for (const d of txSnap.docs) {
      if (String(d.data().accountId || '') === cleanOldId) {
        txDocIds.push(d.id);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }

  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const ops: BatchOp[] = [];

  if (!newAccExists) {
    ops.push((batch) => {
      batch.set(newAccRef, serializeAccount({ ...newAccount, id: cleanNewId }, uid, unreadCount, false));
    });
  } else {
    ops.push((batch) => {
      batch.update(newAccRef, {
        name: clampStr(newAccount.name, 120, 'Ad Account') || 'Ad Account',
        currency: safeCurrency(newAccount.currency),
        availableFunds: Math.max(0, Number(newAccount.availableFunds) || 0),
        spendingLimitRemaining: Math.max(0, Number(newAccount.spendingLimitRemaining) || 0),
        unreadNotificationsCount: Math.max(0, Number(unreadCount) || 0),
        updatedAt: serverTimestamp(),
      });
    });
  }

  for (const cid of campDocIds) {
    const ref = doc(db, 'users', uid, 'campaigns', cid);
    ops.push((batch) => {
      batch.update(ref, {
        accountId: cleanNewId,
        updatedAt: serverTimestamp(),
      });
    });
  }

  for (const tid of txDocIds) {
    const ref = doc(db, 'users', uid, 'transactions', tid);
    ops.push((batch) => {
      batch.update(ref, {
        accountId: cleanNewId,
        updatedAt: serverTimestamp(),
      });
    });
  }

  if (userExists) {
    ops.push((batch) => {
      batch.update(userRef, {
        selectedAccountId: safeId(selectedAccountId),
        loggedInAccountId: loggedInAccountId ? safeId(loggedInAccountId) : '',
        updatedAt: serverTimestamp(),
      });
    });
  }

  ops.push((batch) => {
    batch.delete(oldAccRef);
  });

  const CHUNK_SIZE = 450;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK_SIZE)) {
        op(batch);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, newAccPath);
  }
}

export async function cloudSaveAdRun(params: {
  uid: string;
  campaigns: Campaign[];
  transactions: BillingTransaction[];
  updatedAccount?: AdAccount;
}) {
  const { uid, campaigns, transactions, updatedAccount } = params;
  const batch = writeBatch(db);

  for (const camp of campaigns) {
    batch.set(
      doc(db, 'users', uid, 'campaigns', safeId(camp.id)),
      serializeCampaign(camp, uid, false)
    );
  }

  for (const tx of transactions) {
    batch.set(
      doc(db, 'users', uid, 'transactions', safeId(tx.id)),
      serializeTransaction(tx, uid)
    );
  }

  if (updatedAccount) {
    const cleanAccId = safeId(updatedAccount.id);
    batch.update(doc(db, 'users', uid, 'accounts', cleanAccId), {
      availableFunds: Math.max(0, Number(updatedAccount.availableFunds) || 0),
      spendingLimitRemaining: Math.max(0, Number(updatedAccount.spendingLimitRemaining) || 0),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/campaigns`);
  }
}

export async function cloudUpdateCampaign(
  uid: string,
  campaign: Campaign,
  existingCreatedAt?: unknown
) {
  const cleanCampId = safeId(campaign.id);
  const path = `users/${uid}/campaigns/${cleanCampId}`;
  try {
    if (existingCreatedAt) {
      await setDoc(
        doc(db, 'users', uid, 'campaigns', cleanCampId),
        serializeCampaign(campaign, uid, true, existingCreatedAt)
      );
    } else {
      const snap = await getDoc(doc(db, 'users', uid, 'campaigns', cleanCampId));
      if (snap.exists()) {
        await setDoc(
          doc(db, 'users', uid, 'campaigns', cleanCampId),
          serializeCampaign(campaign, uid, true, snap.data().createdAt)
        );
      } else {
        await setDoc(
          doc(db, 'users', uid, 'campaigns', cleanCampId),
          serializeCampaign(campaign, uid, false)
        );
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cloudUpdateCampaignStatus(
  uid: string,
  campaignId: string,
  status: Campaign['status']
) {
  const cleanCampId = safeId(campaignId);
  const path = `users/${uid}/campaigns/${cleanCampId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'campaigns', cleanCampId), {
      status: safeStatus(status),
      adSetStatus: safeStatus(status),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cloudDeleteCampaign(uid: string, campaignId: string) {
  const cleanCampId = safeId(campaignId);
  const path = `users/${uid}/campaigns/${cleanCampId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'campaigns', cleanCampId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function cloudAddFunds(
  uid: string,
  account: AdAccount,
  tx: BillingTransaction
) {
  const cleanAccId = safeId(account.id);
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'users', uid, 'transactions', safeId(tx.id)),
    serializeTransaction(tx, uid)
  );
  batch.update(doc(db, 'users', uid, 'accounts', cleanAccId), {
    availableFunds: Math.max(0, Number(account.availableFunds) || 0),
    spendingLimitRemaining: Math.max(0, Number(account.spendingLimitRemaining) || 0),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/transactions`);
  }
}

const MEDIA_CHUNK_SIZE = 490000;
const MAX_MEDIA_CHUNKS = 64;
const uploadedCloudMediaKeys = new Set<string>();
const knownExistingMediaIds = new Set<string>();
const uploadedChunkIndicesByKey = new Map<string, Set<number>>();
const inFlightMediaUploads = new Map<string, Promise<void>>();
const uploadProgressListeners = new Map<string, Set<(pct: number) => void>>();
const uploadLastProgress = new Map<string, number>();
const inFlightMediaDownloads = new Map<string, Promise<string | null>>();

export function clearCloudMediaCaches(): void {
  uploadedCloudMediaKeys.clear();
  knownExistingMediaIds.clear();
  uploadedChunkIndicesByKey.clear();
  uploadProgressListeners.clear();
  uploadLastProgress.clear();
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  if (typeof window === 'undefined') return promise;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${label} (timed out after ${Math.round(ms / 1000)}s).`));
    }, ms);
    promise.then(
      (val) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function extractRawErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
        return parsed.error.trim();
      }
    } catch {
      // Not JSON
    }
  }
  return raw;
}

function isAuthOrPermissionError(err: unknown): boolean {
  const msg = extractRawErrorMessage(err).toLowerCase();
  return (
    msg.includes('permission') ||
    msg.includes('missing or insufficient') ||
    msg.includes('unauthenticated') ||
    msg.includes('email_verified')
  );
}

function isQuotaError(err: unknown): boolean {
  const msg = extractRawErrorMessage(err).toLowerCase();
  return (
    msg.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('quota_exceeded') ||
    msg.includes('exceeded your')
  );
}

export function formatCloudMediaError(err: unknown): string {
  const raw = extractRawErrorMessage(err);
  const msg = raw.toLowerCase();
  if (isQuotaError(err)) {
    return 'Aaj ki free cloud storage limit poori ho gayi hai. Video is phone par safe hai — kal dobara try karein ya Firebase plan upgrade karein.';
  }
  if (isAuthOrPermissionError(err)) {
    return 'Google session verify nahi hua. Video is phone par safe hai — ek baar dobara Google se sign in karke Retry dabayein.';
  }
  if (msg.includes('22 mb') || msg.includes('exceeds the') || msg.includes('too large')) {
    return 'Video 22 MB cloud sync limit se bada hai. Chhota video upload karein ya is phone par save rakhein.';
  }
  if (msg.includes('timed out') || msg.includes('deadline-exceeded') || msg.includes('timeout')) {
    return 'Network slow hone ki wajah se upload ruk gaya. Video is phone par safe hai — Retry dabane par wahin se aage upload hoga.';
  }
  if (
    msg.includes('unavailable') ||
    msg.includes('offline') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  ) {
    return 'Internet connection kamzor ya band hai. Video is phone par safe hai — network aane par Retry dabayein.';
  }
  return 'Cloud upload fail ho gaya, par video is phone par safe hai. Retry dabayein.';
}

function notifyUploadProgress(dedupeKey: string, pct: number): void {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  uploadLastProgress.set(dedupeKey, clamped);
  const listeners = uploadProgressListeners.get(dedupeKey);
  if (!listeners) return;
  for (const cb of listeners) {
    try {
      cb(clamped);
    } catch {
      // Ignore listener error
    }
  }
}

export async function cloudSaveMediaBlob(
  uid: string,
  mediaId: string,
  dataUrl: string,
  onProgress?: (pct: number) => void,
  options?: { isFresh?: boolean }
): Promise<void> {
  if (!uid || !mediaId || !dataUrl || !dataUrl.startsWith('data:')) return;
  const cleanMediaId = safeId(mediaId);
  const totalBytes = dataUrl.length;
  const totalChunks = Math.ceil(totalBytes / MEDIA_CHUNK_SIZE);
  if (totalChunks < 1 || totalChunks > MAX_MEDIA_CHUNKS || totalBytes > 31360000) {
    throw new Error(
      'Video exceeds the 22 MB cloud sync limit. Please choose a smaller or compressed video.'
    );
  }

  const dedupeKey = `${uid}:${cleanMediaId}:${totalBytes}`;
  if (uploadedCloudMediaKeys.has(dedupeKey)) {
    onProgress?.(100);
    return;
  }

  if (onProgress) {
    let set = uploadProgressListeners.get(dedupeKey);
    if (!set) {
      set = new Set();
      uploadProgressListeners.set(dedupeKey, set);
    }
    set.add(onProgress);
    const lastPct = uploadLastProgress.get(dedupeKey);
    if (typeof lastPct === 'number') {
      onProgress(lastPct);
    }
  }

  const existingTask = inFlightMediaUploads.get(dedupeKey);
  if (existingTask) {
    return existingTask.finally(() => {
      if (onProgress) uploadProgressListeners.get(dedupeKey)?.delete(onProgress);
    });
  }

  const task = (async () => {
    const mediaPath = `users/${uid}/media/${cleanMediaId}`;
    const mediaRef = doc(db, 'users', uid, 'media', cleanMediaId);
    const commaIdx = dataUrl.indexOf(',');
    const header = commaIdx !== -1 ? dataUrl.slice(5, commaIdx) : '';
    const mimeType = clampStr(header.split(';')[0] || 'application/octet-stream', 80, 'video/mp4');

    let doneSet = uploadedChunkIndicesByKey.get(dedupeKey);
    if (!doneSet) {
      doneSet = new Set<number>();
      uploadedChunkIndicesByKey.set(dedupeKey, doneSet);
    }

    const mediaKeyForUser = `${uid}:${cleanMediaId}`;
    const canResumeFromMemory = knownExistingMediaIds.has(mediaKeyForUser) && doneSet.size > 0;
    const isBrandNewFresh =
      Boolean(options?.isFresh) && !knownExistingMediaIds.has(mediaKeyForUser) && doneSet.size === 0;

    let mediaDocExists = canResumeFromMemory;
    let sameSizeAndCount = canResumeFromMemory;
    const existingChunkIds = new Set<string>();
    for (const idx of doneSet) {
      existingChunkIds.add(`chunk_${String(idx).padStart(3, '0')}`);
    }

    notifyUploadProgress(
      dedupeKey,
      doneSet.size > 0 ? Math.max(3, (doneSet.size / totalChunks) * 99) : 2
    );

    if (!isBrandNewFresh && !canResumeFromMemory) {
      try {
        const existingSnap = await withTimeout(
          getDoc(mediaRef),
          8000,
          'Cloud media check'
        );
        if (existingSnap.exists()) {
          mediaDocExists = true;
          knownExistingMediaIds.add(mediaKeyForUser);
          const d = existingSnap.data();
          sameSizeAndCount = d.totalBytes === totalBytes && d.totalChunks === totalChunks;
          const chunksSnap = await withTimeout(
            getDocs(
              query(
                collection(db, `${mediaPath}/chunks`),
                where('ownerId', '==', uid),
                limit(MAX_MEDIA_CHUNKS)
              )
            ),
            12000,
            'Cloud chunk check'
          );
          for (const cd of chunksSnap.docs) {
            existingChunkIds.add(cd.id);
            if (sameSizeAndCount) {
              const match = /^chunk_(\d+)$/.exec(cd.id);
              if (match) {
                const parsedIdx = Number(match[1]);
                if (Number.isInteger(parsedIdx) && parsedIdx >= 0 && parsedIdx < totalChunks) {
                  doneSet.add(parsedIdx);
                }
              }
            }
          }
          if (!sameSizeAndCount) {
            doneSet.clear();
          }
          if (sameSizeAndCount && doneSet.size >= totalChunks) {
            uploadedCloudMediaKeys.add(dedupeKey);
            uploadedChunkIndicesByKey.delete(dedupeKey);
            notifyUploadProgress(dedupeKey, 100);
            return;
          }
          if (doneSet.size > 0) {
            notifyUploadProgress(dedupeKey, Math.max(3, (doneSet.size / totalChunks) * 99));
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, mediaPath);
      }
    }

    const writeChunkOp = (batch: ReturnType<typeof writeBatch>, i: number) => {
      const chunkId = `chunk_${String(i).padStart(3, '0')}`;
      const chunkRef = doc(db, 'users', uid, 'media', cleanMediaId, 'chunks', chunkId);
      const slice = dataUrl.slice(i * MEDIA_CHUNK_SIZE, (i + 1) * MEDIA_CHUNK_SIZE);
      if (existingChunkIds.has(chunkId)) {
        batch.update(chunkRef, {
          index: i,
          chunk: slice,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(chunkRef, {
          ownerId: uid,
          mediaId: cleanMediaId,
          id: chunkId,
          index: i,
          chunk: slice,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    };

    const commitBatchWithRetry = async (
      buildBatch: () => ReturnType<typeof writeBatch>,
      errPath: string
    ) => {
      const delays = [800, 1800];
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        try {
          await withTimeout(buildBatch().commit(), 18000, 'Video chunk upload');
          return;
        } catch (err) {
          if (isAuthOrPermissionError(err) || isQuotaError(err) || attempt === delays.length) {
            handleFirestoreError(err, OperationType.WRITE, errPath);
          }
          await new Promise((r) => setTimeout(r, delays[attempt]));
        }
      }
    };

    // Write parent metadata + chunk 0 first, then 1 chunk (~490 KB) per commit so long-polling on mobile 4G+ never stalls
    const needsMetaWrite = !mediaDocExists || !sameSizeAndCount;
    const needsChunkZero = totalChunks > 0 && !doneSet.has(0);
    if (needsMetaWrite || needsChunkZero) {
      await commitBatchWithRetry(() => {
        const firstBatch = writeBatch(db);
        if (!mediaDocExists) {
          firstBatch.set(mediaRef, {
            ownerId: uid,
            id: cleanMediaId,
            mimeType,
            totalChunks,
            totalBytes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (!sameSizeAndCount) {
          firstBatch.update(mediaRef, {
            mimeType,
            totalChunks,
            totalBytes,
            updatedAt: serverTimestamp(),
          });
        }
        if (needsChunkZero) {
          writeChunkOp(firstBatch, 0);
        }
        return firstBatch;
      }, mediaPath);
      mediaDocExists = true;
      sameSizeAndCount = true;
      knownExistingMediaIds.add(mediaKeyForUser);
      if (needsChunkZero) {
        doneSet.add(0);
        existingChunkIds.add('chunk_000');
      }
      notifyUploadProgress(dedupeKey, Math.max(3, (doneSet.size / totalChunks) * 99));
    }

    for (let i = 1; i < totalChunks; i++) {
      if (doneSet.has(i)) continue;
      await commitBatchWithRetry(() => {
        const batch = writeBatch(db);
        writeChunkOp(batch, i);
        return batch;
      }, `${mediaPath}/chunks`);
      doneSet.add(i);
      existingChunkIds.add(`chunk_${String(i).padStart(3, '0')}`);
      notifyUploadProgress(dedupeKey, Math.max(3, (doneSet.size / totalChunks) * 99));
    }

    uploadedCloudMediaKeys.add(dedupeKey);
    uploadedChunkIndicesByKey.delete(dedupeKey);
    notifyUploadProgress(dedupeKey, 100);
  })().finally(() => {
    inFlightMediaUploads.delete(dedupeKey);
    uploadProgressListeners.delete(dedupeKey);
    uploadLastProgress.delete(dedupeKey);
  });

  inFlightMediaUploads.set(dedupeKey, task);
  return task;
}

export async function cloudLoadMediaBlob(uid: string, mediaId: string): Promise<string | null> {
  if (!uid || !mediaId) return null;
  const cleanMediaId = safeId(mediaId);
  const key = `${uid}:${cleanMediaId}`;
  const pending = inFlightMediaDownloads.get(key);
  if (pending) return pending;

  const forgetUploadedKey = () => {
    const prefix = `${uid}:${cleanMediaId}:`;
    for (const k of Array.from(uploadedCloudMediaKeys)) {
      if (k.startsWith(prefix)) uploadedCloudMediaKeys.delete(k);
    }
    knownExistingMediaIds.delete(`${uid}:${cleanMediaId}`);
  };

  const withReadRetry = async <T,>(
    op: () => Promise<T>,
    opType: OperationType,
    errPath: string
  ): Promise<T> => {
    const delays = [700, 1600];
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await op();
      } catch (err) {
        if (isAuthOrPermissionError(err) || isQuotaError(err) || attempt === delays.length) {
          handleFirestoreError(err, opType, errPath);
        }
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
    throw new Error('Failed to load cloud media.');
  };

  const task = (async () => {
    const mediaPath = `users/${uid}/media/${cleanMediaId}`;
    const snap = await withReadRetry(
      () => withTimeout(getDoc(doc(db, 'users', uid, 'media', cleanMediaId)), 8000, 'Cloud read'),
      OperationType.GET,
      mediaPath
    );
    if (!snap.exists()) {
      forgetUploadedKey();
      return null;
    }
    const d = snap.data();
    const totalChunks = Number(d.totalChunks || 0);
    const totalBytes = Number(d.totalBytes || 0);
    if (totalChunks < 1 || totalChunks > MAX_MEDIA_CHUNKS) {
      forgetUploadedKey();
      return null;
    }

    const chunksPath = `${mediaPath}/chunks`;
    const chunksSnap = await withReadRetry(
      () =>
        withTimeout(
          getDocs(
            query(
              collection(db, chunksPath),
              where('ownerId', '==', uid),
              limit(MAX_MEDIA_CHUNKS)
            )
          ),
          18000,
          'Cloud download'
        ),
      OperationType.LIST,
      chunksPath
    );
    if (chunksSnap.empty) {
      forgetUploadedKey();
      return null;
    }

    const byIndex = new Map<number, string>();
    for (const docSnap of chunksSnap.docs) {
      const data = docSnap.data() as { index?: number; chunk?: string };
      if (
        typeof data.index === 'number' &&
        data.index >= 0 &&
        data.index < totalChunks &&
        typeof data.chunk === 'string'
      ) {
        byIndex.set(data.index, data.chunk);
      }
    }

    if (byIndex.size < totalChunks) {
      forgetUploadedKey();
      return null;
    }

    const joinedParts: string[] = [];
    for (let i = 0; i < totalChunks; i++) {
      const part = byIndex.get(i);
      if (!part) {
        forgetUploadedKey();
        return null;
      }
      joinedParts.push(part);
    }
    const joined = joinedParts.join('');
    if (!joined.startsWith('data:')) {
      forgetUploadedKey();
      return null;
    }
    if (totalBytes > 0 && joined.length !== totalBytes) {
      forgetUploadedKey();
      return null;
    }

    uploadedCloudMediaKeys.add(`${uid}:${cleanMediaId}:${joined.length}`);
    return joined;
  })().finally(() => {
    inFlightMediaDownloads.delete(key);
  });

  inFlightMediaDownloads.set(key, task);
  return task;
}

