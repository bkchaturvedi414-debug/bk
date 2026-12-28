import type { AdAccount, BillingTransaction, Campaign } from '../types/ads';

export const AUTO_SETTLE_STORAGE_KEY = 'meta_ads_auto_settle_v1';
const SAME_DAY_NIGHT_HOUR = 23;
const SAME_DAY_NIGHT_MINUTE = 15;

export interface AutoSettleScheduleEntry {
  fundedAtMs: number;
  runDateISO?: string;
  dueAtMs: number;
  targetDateISO: string;
}

export interface AutoSettlePlan {
  accountId: string;
  remainingAmount: number;
  fundedAtMs: number;
  runDateISO: string;
  dueAtMs: number;
  targetDateISO: string;
  settlementTxId: string;
  activeCampaigns: Campaign[];
}

export function toLocalDateISO(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToISO(iso: string, deltaDays: number): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!parts) return toLocalDateISO(Date.now() + deltaDays * 86_400_000);
  const d = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12, 0, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateISO(d.getTime());
}

function endOfDayNightMs(iso: string): number {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!parts) {
    const now = new Date();
    now.setHours(SAME_DAY_NIGHT_HOUR, SAME_DAY_NIGHT_MINUTE, 0, 0);
    return now.getTime();
  }
  return new Date(
    Number(parts[1]),
    Number(parts[2]) - 1,
    Number(parts[3]),
    SAME_DAY_NIGHT_HOUR,
    SAME_DAY_NIGHT_MINUTE,
    0,
    0
  ).getTime();
}

export function safeSlug(raw: string): string {
  return (raw || 'acc').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'acc';
}

/**
 * Rules requested by user:
 * - Run on Yesterday (runDateISO = today - 1 day) -> settles by Today night (23:15).
 * - Run on Today (runDateISO = today) -> settles by Tomorrow night (23:15).
 * - Run on any custom date D -> settles on D + 1 day night (23:15).
 */
export function computeAutoSettleDueAt(
  fundedAtMs: number,
  runDateISO?: string
): {
  runDateISO: string;
  dueAtMs: number;
  targetDateISO: string;
} {
  const effectiveRunISO =
    runDateISO && /^\d{4}-\d{2}-\d{2}$/.test(runDateISO)
      ? runDateISO
      : toLocalDateISO(fundedAtMs);
  const targetDateISO = addDaysToISO(effectiveRunISO, 1);
  const dueAtMs = endOfDayNightMs(targetDateISO);

  return { runDateISO: effectiveRunISO, dueAtMs, targetDateISO };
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

export function recordAutoSettleSchedule(
  accountId: string,
  fundedAtMs = Date.now(),
  runDateISO?: string
): void {
  if (typeof window === 'undefined' || !accountId) return;
  const computed = computeAutoSettleDueAt(fundedAtMs, runDateISO);
  const map = readAutoSettleSchedules();
  map[accountId] = {
    fundedAtMs,
    runDateISO: computed.runDateISO,
    dueAtMs: computed.dueAtMs,
    targetDateISO: computed.targetDateISO,
  };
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

function inferRunDateFromSiblingPaidTx(
  accountId: string,
  fundedAtMs: number,
  transactions: BillingTransaction[]
): string | null {
  let matchedRunISO: string | null = null;
  for (const tx of transactions) {
    if (tx.accountId !== accountId || tx.status !== 'Paid') continue;
    const ms = extractMsFromId(tx.id, /^tx-paid-[ytc]-(\d{13})/);
    if (!ms || Math.abs(ms - fundedAtMs) > 10_000) continue;
    if (tx.id.startsWith('tx-paid-y-') || tx.id.startsWith('tx-paid-c-')) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(tx.dateISO)) {
        return tx.dateISO;
      }
    }
    if (tx.id.startsWith('tx-paid-t-') && /^\d{4}-\d{2}-\d{2}$/.test(tx.dateISO)) {
      matchedRunISO = tx.dateISO;
    }
  }
  return matchedRunISO;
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
  let latestFundDateISO: string | null = null;
  for (const tx of transactions) {
    if (tx.accountId !== account.id || tx.status !== 'Funded') continue;
    const ms = extractMsFromId(tx.id, /^tx-fund-(\d{13})/);
    if (ms && ms > latestFundMs) {
      latestFundMs = ms;
      latestFundDateISO = /^\d{4}-\d{2}-\d{2}$/.test(tx.dateISO) ? tx.dateISO : null;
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

  // Pick the best runDateISO (yesterday vs today vs custom)
  let effectiveRunISO: string | undefined;
  if (savedMs >= latestFundMs && saved?.runDateISO && /^\d{4}-\d{2}-\d{2}$/.test(saved.runDateISO)) {
    effectiveRunISO = saved.runDateISO;
  } else {
    const siblingISO = inferRunDateFromSiblingPaidTx(account.id, fundedAtMs, transactions);
    effectiveRunISO = siblingISO || latestFundDateISO || toLocalDateISO(fundedAtMs);
  }

  const { runDateISO, dueAtMs, targetDateISO } = computeAutoSettleDueAt(
    fundedAtMs,
    effectiveRunISO
  );
  const settlementTxId = `tx-autosettle-${safeSlug(account.id)}-${Math.floor(fundedAtMs / 1000)}`;

  // Idempotency guard: never settle the same funded cycle twice (even across devices)
  if (transactions.some((t) => t.id === settlementTxId)) {
    return null;
  }

  return {
    accountId: account.id,
    remainingAmount,
    fundedAtMs,
    runDateISO,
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
  const tomorrowISO = addDaysToISO(todayISO, 1);

  if (targetDateISO === todayISO) {
    return `Remaining balance will auto-pay to active ads by ${timeText} today.`;
  }
  if (targetDateISO === tomorrowISO) {
    return `Remaining balance will auto-pay to active ads by ${timeText} tomorrow.`;
  }
  const dateLabel = due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Remaining balance will auto-pay to active ads by ${timeText} (${dateLabel}).`;
}
