import type { CurrencyCode, DateFilterKey, DateRangeOption } from '../types/ads';

const fmtDayMonth = (d: Date) =>
  d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

export function getDateRangeOptions(nowDate = new Date()): DateRangeOption[] {
  const yestDate = new Date(nowDate.getTime() - 86400000);
  const sevenDaysAgo = new Date(nowDate.getTime() - 7 * 86400000);
  const thirtyDaysAgo = new Date(nowDate.getTime() - 30 * 86400000);
  const weekStart = new Date(nowDate.getTime() - ((nowDate.getDay() + 6) % 7) * 86400000);
  const monthStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1);
  const maxEndLabel = nowDate.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return [
    { key: 'maximum', label: 'Maximum', rangeText: `12 Aug 2023 - ${maxEndLabel}` },
    { key: 'today', label: 'Today', rangeText: fmtDayMonth(nowDate) },
    { key: 'yesterday', label: 'Yesterday', rangeText: fmtDayMonth(yestDate) },
    {
      key: 'last_7_days',
      label: 'Last 7 days',
      rangeText: `${fmtDayMonth(sevenDaysAgo)} - ${fmtDayMonth(nowDate)}`,
    },
    {
      key: 'last_30_days',
      label: 'Last 30 days',
      rangeText: `${fmtDayMonth(thirtyDaysAgo)} - ${fmtDayMonth(nowDate)}`,
    },
    {
      key: 'this_week',
      label: 'This week',
      rangeText: `${fmtDayMonth(weekStart)} - ${fmtDayMonth(nowDate)}`,
    },
    {
      key: 'this_month',
      label: 'This month',
      rangeText: `${fmtDayMonth(monthStart)} - ${fmtDayMonth(nowDate)}`,
    },
  ];
}

export const DATE_RANGE_OPTIONS: DateRangeOption[] = getDateRangeOptions();

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export function getCurrencySymbol(currency: CurrencyCode): string {
  return CURRENCY_SYMBOLS[currency] || '₹';
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'INR',
  options?: { spaceAfterSymbol?: boolean; decimals?: number }
): string {
  const symbol = getCurrencySymbol(currency);
  const decimals = options?.decimals ?? 2;
  const formatted = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
  return options?.spaceAfterSymbol ? `${symbol} ${formatted}` : `${symbol}${formatted}`;
}

export function formatCompactNumber(num: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(num));
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function computeCostPerResult(spent: number, results: number): number {
  if (results <= 0) return 0;
  return spent / results;
}

export function getDateOption(key: DateFilterKey): DateRangeOption {
  const options = getDateRangeOptions();
  return options.find((opt) => opt.key === key) || options[1];
}
