import type { Campaign, CampaignMetricSnapshot, DateFilterKey } from '../types/ads';

export const DAY_KEY_PREFIX = 'day:';

export const EMPTY_METRIC_SNAPSHOT: CampaignMetricSnapshot = {
  results: 0,
  amountSpent: 0,
  reach: 0,
  impressions: 0,
  linkClicks: 0,
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function getLocalDateISO(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addMetricSnapshots(
  a: CampaignMetricSnapshot,
  b: CampaignMetricSnapshot
): CampaignMetricSnapshot {
  return {
    results: (Number(a.results) || 0) + (Number(b.results) || 0),
    amountSpent: round2((Number(a.amountSpent) || 0) + (Number(b.amountSpent) || 0)),
    reach: (Number(a.reach) || 0) + (Number(b.reach) || 0),
    impressions: (Number(a.impressions) || 0) + (Number(b.impressions) || 0),
    linkClicks: (Number(a.linkClicks) || 0) + (Number(b.linkClicks) || 0),
  };
}

export function hasDayBuckets(metricsByDate: Record<string, CampaignMetricSnapshot>): boolean {
  return Object.keys(metricsByDate || {}).some((k) => k.startsWith(DAY_KEY_PREFIX));
}

function getDateRangeBounds(now = new Date()) {
  const todayIso = getLocalDateISO(0);
  const yesterdayIso = getLocalDateISO(-1);
  const sevenAgoIso = getLocalDateISO(-7);
  const thirtyAgoIso = getLocalDateISO(-30);

  const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
  const weekStartIso = getLocalDateISO(-dayOfWeek);
  const monthStartIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  return {
    todayIso,
    yesterdayIso,
    sevenAgoIso,
    thirtyAgoIso,
    weekStartIso,
    monthStartIso,
  };
}

export function resolveMetricsFromDayBuckets(
  metricsByDate: Record<string, CampaignMetricSnapshot>,
  dateFilter: DateFilterKey
): CampaignMetricSnapshot {
  const { todayIso, yesterdayIso, sevenAgoIso, thirtyAgoIso, weekStartIso, monthStartIso } =
    getDateRangeBounds();

  if (dateFilter === 'today') {
    return metricsByDate[`${DAY_KEY_PREFIX}${todayIso}`] || { ...EMPTY_METRIC_SNAPSHOT };
  }
  if (dateFilter === 'yesterday') {
    return metricsByDate[`${DAY_KEY_PREFIX}${yesterdayIso}`] || { ...EMPTY_METRIC_SNAPSHOT };
  }

  let acc: CampaignMetricSnapshot = { ...EMPTY_METRIC_SNAPSHOT };

  for (const [key, snap] of Object.entries(metricsByDate)) {
    if (!key.startsWith(DAY_KEY_PREFIX) || !snap) continue;
    const rawDate = key.slice(DAY_KEY_PREFIX.length);

    if (dateFilter === 'maximum') {
      acc = addMetricSnapshots(acc, snap);
      continue;
    }

    // Only YYYY-MM-DD dated entries contribute to rolling calendar windows
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) continue;

    if (dateFilter === 'last_7_days' && rawDate >= sevenAgoIso && rawDate <= todayIso) {
      acc = addMetricSnapshots(acc, snap);
    } else if (dateFilter === 'last_30_days' && rawDate >= thirtyAgoIso && rawDate <= todayIso) {
      acc = addMetricSnapshots(acc, snap);
    } else if (dateFilter === 'this_week' && rawDate >= weekStartIso && rawDate <= todayIso) {
      acc = addMetricSnapshots(acc, snap);
    } else if (dateFilter === 'this_month' && rawDate >= monthStartIso && rawDate <= todayIso) {
      acc = addMetricSnapshots(acc, snap);
    }
  }

  return acc;
}

export function getCampaignMetricsForDate(
  campaign: Campaign,
  dateFilter: DateFilterKey
): CampaignMetricSnapshot {
  const map = campaign.metricsByDate as Record<string, CampaignMetricSnapshot>;
  if (!map) return { ...EMPTY_METRIC_SNAPSHOT };
  if (hasDayBuckets(map)) {
    return resolveMetricsFromDayBuckets(map, dateFilter);
  }
  return map[dateFilter] || { ...EMPTY_METRIC_SNAPSHOT };
}

export function buildMetricsByDateFromDaily(
  dailyBuckets: Record<string, CampaignMetricSnapshot>
): Campaign['metricsByDate'] {
  const cleanedDaily: Record<string, CampaignMetricSnapshot> = {};
  for (const [k, v] of Object.entries(dailyBuckets)) {
    if (!v) continue;
    const key = k.startsWith(DAY_KEY_PREFIX) ? k : `${DAY_KEY_PREFIX}${k}`;
    cleanedDaily[key] = {
      results: Math.max(0, Math.round(Number(v.results) || 0)),
      amountSpent: Math.max(0, round2(Number(v.amountSpent) || 0)),
      reach: Math.max(0, Math.round(Number(v.reach) || 0)),
      impressions: Math.max(0, Math.round(Number(v.impressions) || 0)),
      linkClicks: Math.max(0, Math.round(Number(v.linkClicks) || 0)),
    };
  }

  return {
    ...cleanedDaily,
    today: resolveMetricsFromDayBuckets(cleanedDaily, 'today'),
    yesterday: resolveMetricsFromDayBuckets(cleanedDaily, 'yesterday'),
    last_7_days: resolveMetricsFromDayBuckets(cleanedDaily, 'last_7_days'),
    last_30_days: resolveMetricsFromDayBuckets(cleanedDaily, 'last_30_days'),
    this_week: resolveMetricsFromDayBuckets(cleanedDaily, 'this_week'),
    this_month: resolveMetricsFromDayBuckets(cleanedDaily, 'this_month'),
    maximum: resolveMetricsFromDayBuckets(cleanedDaily, 'maximum'),
  };
}

export function upsertDayMetricInMetricsMap(
  prevMetricsByDate: Record<string, CampaignMetricSnapshot>,
  targetDateKey: DateFilterKey,
  updatedSnap: CampaignMetricSnapshot
): Campaign['metricsByDate'] {
  const todayIso = getLocalDateISO(0);
  const yestIso = getLocalDateISO(-1);

  const daily: Record<string, CampaignMetricSnapshot> = {};
  if (hasDayBuckets(prevMetricsByDate)) {
    for (const [k, v] of Object.entries(prevMetricsByDate)) {
      if (k.startsWith(DAY_KEY_PREFIX) && v) {
        daily[k] = { ...v };
      }
    }
  } else {
    // Migrate legacy snapshot cleanly without losing historical maximum total
    const prevT = prevMetricsByDate.today || EMPTY_METRIC_SNAPSHOT;
    const prevY = prevMetricsByDate.yesterday || EMPTY_METRIC_SNAPSHOT;
    const prevMax = prevMetricsByDate.maximum || EMPTY_METRIC_SNAPSHOT;
    daily[`${DAY_KEY_PREFIX}${todayIso}`] = { ...prevT };
    daily[`${DAY_KEY_PREFIX}${yestIso}`] = { ...prevY };
    const olderResults = Math.max(0, prevMax.results - prevT.results - prevY.results);
    const olderSpent = Math.max(0, round2(prevMax.amountSpent - prevT.amountSpent - prevY.amountSpent));
    const olderReach = Math.max(0, prevMax.reach - prevT.reach - prevY.reach);
    const olderImpr = Math.max(0, prevMax.impressions - prevT.impressions - prevY.impressions);
    const olderClicks = Math.max(0, prevMax.linkClicks - prevT.linkClicks - prevY.linkClicks);
    if (olderResults + olderSpent + olderReach + olderImpr + olderClicks > 0) {
      daily[`${DAY_KEY_PREFIX}older`] = {
        results: olderResults,
        amountSpent: olderSpent,
        reach: olderReach,
        impressions: olderImpr,
        linkClicks: olderClicks,
      };
    }
  }

  if (targetDateKey === 'today') {
    daily[`${DAY_KEY_PREFIX}${todayIso}`] = { ...updatedSnap };
  } else if (targetDateKey === 'yesterday') {
    daily[`${DAY_KEY_PREFIX}${yestIso}`] = { ...updatedSnap };
  } else if (targetDateKey === 'maximum') {
    let datedTotal: CampaignMetricSnapshot = { ...EMPTY_METRIC_SNAPSHOT };
    const olderKey = `${DAY_KEY_PREFIX}older`;
    for (const [k, v] of Object.entries(daily)) {
      if (k !== olderKey && v) {
        datedTotal = addMetricSnapshots(datedTotal, v);
      }
    }
    daily[olderKey] = {
      results: Math.max(0, updatedSnap.results - datedTotal.results),
      amountSpent: Math.max(0, round2(updatedSnap.amountSpent - datedTotal.amountSpent)),
      reach: Math.max(0, updatedSnap.reach - datedTotal.reach),
      impressions: Math.max(0, updatedSnap.impressions - datedTotal.impressions),
      linkClicks: Math.max(0, updatedSnap.linkClicks - datedTotal.linkClicks),
    };
  } else {
    daily[`${DAY_KEY_PREFIX}${todayIso}`] =
      daily[`${DAY_KEY_PREFIX}${todayIso}`] || { ...EMPTY_METRIC_SNAPSHOT };
  }

  const rebuilt = buildMetricsByDateFromDaily(daily);
  if (targetDateKey !== 'today' && targetDateKey !== 'yesterday' && targetDateKey !== 'maximum') {
    rebuilt[targetDateKey] = { ...updatedSnap };
  }
  return rebuilt;
}
