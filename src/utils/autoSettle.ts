import type { AdAccount, BillingTransaction, Campaign } from '../types/ads';

export const AUTO_SETTLE_STORAGE_KEY = 'meta_ads_auto_settle_v1';
export const AUTO_SETTLE_DELAY_MS = 7.5 * 60 * 60 * 1000; // 7.5 hours
const MIN_SETTLE_DELAY_MS = 60 * 60 * 1000; // 1 hour minimum if funded right before midnight
const SAME_DAY_NIGHT_HOUR = 23;
const SAME_DAY_NIGHT_MINUTE = 15;

export interface AutoSettleScheduleEntry {
  fundedAtMs: number;
  dueAtMs: number;
  targetDateISO: string;
}

export interface AutoSettlePlan {
  accountId: string;
  remainingAmount: number;
  fundedAtMs: number;
  dueAtMs: number;
  targetDateISO: string;
  settlementTxId: string;
  activeCampaigns: Campaign[];
}

function toLocalDateISO(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function safeSlug(raw: string): string {
  return (raw || 'acc')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48) || 'acc';
}

export function computeAutoSettleDueAt(fundedAtMs: number): {
  dueAtMs: number;
  targetDateISO: string;
} {
  const baseDate = new Date(fundedAtMs);
  const targetDateISO = toLocalDateISO(fundedAtMs);
  const sameDayNight = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    SAME_DAY_NIGHT_HOUR,
    SAME_DAY_NIGHT_MINUTE,
    0,
    0
  ).getTime();

  const delayTarget = fundedAtMs + AUTO_SETTLE_DELAY_MS;
  const earliestAllowed = fundedAtMs + MIN_SETTLE_DELAY_MS;
  const cappedByNight = Math.min(delayTarget, sameDayNight);
  const dueAtMs = Math.max(earliestAllowed, cappedByNight);

  return { dueAtMs, targetDateISO };
}

export function readAutoSettleSchedules(): Record<string, AutoSettleScheduleEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(AUTO_SETTLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AutoSettleScheduleEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function recordAutoSettleSchedule(accountId: string, fundedAtMs = Date.now()): void {
  if (typeof window === 'undefined' || !accountId) return;
  const { dueAtMs, targetDateISO } = computeAutoSettleDueAt(fundedAtMs);
  const map = readAutoSettleSchedules();
  map[accountId] = { fundedAtMs, dueAtMs, targetDateISO };
  try {
    window.localStorage.setItem(AUTO_SETTLE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAutoSettleSchedule(accountId: string): void {
  if (typeof window === 'undefined' || !accountId) return;
  const map = readAutoSettleSchedules();
  if (!(accountId in map)) return;
  delete map[accountId];
  try {
    window.localStorage.setItem(AUTO_SETTLE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function extractMsFromId(id: string, prefixRegex: RegExp): number | null {
  const m = prefixRegex.exec(id);
  if (!m) return null;
  const ms = Number(m[1]);
  if (!Number.isFinite(ms) || ms < 1_577_836_800_000) return null; // >= 2020-01-01
  return ms;
}

export function resolveAccountAutoSettlePlan(
  account: AdAccount,
  campaigns: Campaign[],
  transactions: BillingTransaction[],
  schedules = readAutoSettleSchedules()
): AutoSettlePlan | null {
  const remainingAmount = Math.round((Number(account.availableFunds) || 0) * 100) / 100;
  if (remainingAmount <= 0) return null;

  const activeCampaigns = campaigns.filter(
    (c) => c.accountId === account.id && c.status === 'Active'
  );
  if (activeCampaigns.length === 0) return null;

  const saved = schedules[account.id];
  const savedMs =
    saved && Number.isFinite(saved.fundedAtMs) && saved.fundedAtMs > 0
      ? saved.fundedAtMs
      : 0;

  // Check latest synced Funded transaction timestamp (works cross-device via Firestore)
  let latestFundMs = 0;
  for (const tx of transactions) {
    if (tx.accountId !== account.id || tx.status !== 'Funded') continue;
    const ms = extractMsFromId(tx.id, /^tx-fund-(\d{13})/);
    if (ms && ms > latestFundMs) {
      latestFundMs = ms;
    }
  }

  let fundedAtMs: number | null =
    savedMs > 0 || latestFundMs > 0 ? Math.max(savedMs, latestFundMs) : null;

  // Last fallback: latest active campaign creation timestamp
  if (!fundedAtMs) {
    let latestCampMs = 0;
    for (const c of activeCampaigns) {
      const ms = extractMsFromId(c.id, /^camp-(\d{13})/);
      if (ms && ms > latestCampMs) {
        latestCampMs = ms;
      }
    }
    if (latestCampMs > 0) {
      fundedAtMs = latestCampMs;
    }
  }

  if (!fundedAtMs) return null;

  const { dueAtMs, targetDateISO } = computeAutoSettleDueAt(fundedAtMs);
  const settlementTxId = `tx-autosettle-${safeSlug(account.id)}-${Math.floor(fundedAtMs / 1000)}`;

  // Idempotency guard: never settle the same funded cycle twice (even across devices)
  if (transactions.some((t) => t.id === settlementTxId)) {
    return null;
  }

  return {
    accountId: account.id,
    remainingAmount,
    fundedAtMs,
    dueAtMs,
    targetDateISO,
    settlementTxId,
    activeCampaigns,
  };
}

export function formatAutoSettleDueLabel(dueAtMs: number, targetDateISO: string): string {
  const due = new Date(dueAtMs);
  const timeText = due.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const todayISO = toLocalDateISO(Date.now());
  if (targetDateISO === todayISO) {
    return `Remaining balance will auto-pay to active ads by ${timeText} today.`;
  }
  const dateLabel = due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Remaining balance will auto-pay to active ads by ${timeText} (${dateLabel}).`;
}
