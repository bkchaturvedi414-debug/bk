import type { Campaign } from '../types/ads';

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeSeededRng(seed: string): () => number {
  let state = hashString(seed) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundToCleanBudget(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 500;
  if (val >= 1000) return Math.max(100, Math.round(val / 50) * 50);
  if (val >= 200) return Math.max(100, Math.round(val / 25) * 25);
  return Math.max(50, Math.round(val / 10) * 10);
}

function budgetStep(val: number): number {
  if (val >= 1000) return 50;
  if (val >= 200) return 25;
  return 10;
}

export function pickUniqueDailyBudget(
  desired: number,
  usedBudgets: Set<number>,
  seed: string
): number {
  const rng = makeSeededRng(seed);
  const base = roundToCleanBudget(desired > 0 ? desired : 1500);
  const step = budgetStep(base);

  if (!usedBudgets.has(base)) {
    usedBudgets.add(base);
    return base;
  }

  // First try deterministic clean offsets within ±22% so each account stays near its intended spend tier
  for (let attempt = 0; attempt < 40; attempt++) {
    const spread = Math.max(step * 2, base * 0.22);
    const delta = (rng() * 2 - 1) * spread;
    const candidate = roundToCleanBudget(Math.max(100, base + delta));
    if (!usedBudgets.has(candidate)) {
      usedBudgets.add(candidate);
      return candidate;
    }
  }

  // Deterministic outward spiral fallback guarantees strict uniqueness
  for (let k = 1; k < 500; k++) {
    const up = roundToCleanBudget(base + k * step);
    if (!usedBudgets.has(up)) {
      usedBudgets.add(up);
      return up;
    }
    const down = roundToCleanBudget(base - k * step);
    if (down >= 100 && !usedBudgets.has(down)) {
      usedBudgets.add(down);
      return down;
    }
  }

  const fallback = base + usedBudgets.size * step;
  usedBudgets.add(fallback);
  return fallback;
}

export function generateUniqueAdSetBudgets(
  baseBudget: number,
  count: number,
  usedBudgets: Set<number>,
  seed: string
): number[] {
  const rng = makeSeededRng(seed);
  const safeBase = Math.max(200, Number(baseBudget) || 2500);

  if (count <= 1) {
    return [pickUniqueDailyBudget(safeBase, usedBudgets, `${seed}:single`)];
  }

  // Distinct realistic Meta ad set tiers (high, mid-high, mid, low) with per-account jitter
  const tierRanges: Array<[number, number]> =
    count === 4
      ? [
          [0.72, 0.94],
          [1.02, 1.32],
          [0.36, 0.58],
          [0.16, 0.31],
        ]
      : Array.from({ length: count }, (_, i) => {
          const center = Math.max(0.2, 1.15 - i * (0.85 / Math.max(1, count - 1)));
          return [center * 0.88, center * 1.12];
        });

  return tierRanges.map(([lo, hi], idx) => {
    const mult = lo + rng() * (hi - lo);
    const target = Math.max(150, safeBase * mult);
    return pickUniqueDailyBudget(target, usedBudgets, `${seed}:set:${idx}`);
  });
}

export function pickUniqueLikesCount(usedLikes: Set<number>, seed: string): number {
  const rng = makeSeededRng(seed);
  for (let attempt = 0; attempt < 80; attempt++) {
    // Weighted natural Meta engagement distribution between 14 and 486
    const roll = rng();
    let candidate: number;
    if (roll < 0.35) {
      candidate = 14 + Math.floor(rng() * 48); // 14–61
    } else if (roll < 0.78) {
      candidate = 62 + Math.floor(rng() * 145); // 62–206
    } else {
      candidate = 207 + Math.floor(rng() * 280); // 207–486
    }
    if (!usedLikes.has(candidate)) {
      usedLikes.add(candidate);
      return candidate;
    }
  }

  for (let n = 14; n < 2000; n++) {
    if (!usedLikes.has(n)) {
      usedLikes.add(n);
      return n;
    }
  }

  const fallback = 500 + usedLikes.size;
  usedLikes.add(fallback);
  return fallback;
}

export function diversifyDuplicateBudgetsAndLikes(campaigns: Campaign[]): {
  campaigns: Campaign[];
  changed: Campaign[];
} {
  const usedBudgets = new Set<number>();
  const usedLikes = new Set<number>();
  const changed: Campaign[] = [];

  const nextCampaigns = campaigns.map((camp, idx) => {
    const currentBudget = Math.round(Number(camp.dailyBudget) || 0);
    const currentLikes = Math.round(Number(camp.creative?.likesCount) || 0);
    const seedBase = `${camp.accountId}:${camp.id}:${idx}`;

    let nextBudget = currentBudget;
    let budgetChanged = false;
    if (currentBudget <= 0 || usedBudgets.has(currentBudget)) {
      nextBudget = pickUniqueDailyBudget(
        currentBudget > 0 ? currentBudget : 1800,
        usedBudgets,
        `${seedBase}:budget`
      );
      budgetChanged = nextBudget !== currentBudget;
    } else {
      usedBudgets.add(currentBudget);
    }

    let nextLikes = currentLikes;
    let likesChanged = false;
    // Diversify the old hardcoded default (likesCount <= 3) and any duplicates across accounts
    if (currentLikes <= 3 || usedLikes.has(currentLikes)) {
      nextLikes = pickUniqueLikesCount(usedLikes, `${seedBase}:likes`);
      likesChanged = nextLikes !== currentLikes;
    } else {
      usedLikes.add(currentLikes);
    }

    if (!budgetChanged && !likesChanged) {
      return camp;
    }

    const updated: Campaign = {
      ...camp,
      dailyBudget: nextBudget,
      creative: {
        ...camp.creative,
        likesCount: nextLikes,
      },
    };
    changed.push(updated);
    return updated;
  });

  return { campaigns: nextCampaigns, changed };
}
