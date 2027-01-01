import { jsPDF } from 'jspdf';

export interface ReceiptPdfData {
  accountName: string;
  accountId: string;
  documentDate: string;
  paymentMethod: string;
  transactionId: string;
  productType: string;
  status: string;
  amount: string;
  currency: string;
  reason: string;
  filename: string;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const FULL_TO_SHORT_MONTH: Record<string, string> = {
  january: 'Jan',
  february: 'Feb',
  march: 'Mar',
  april: 'Apr',
  may: 'May',
  june: 'Jun',
  july: 'Jul',
  august: 'Aug',
  september: 'Sep',
  october: 'Oct',
  november: 'Nov',
  december: 'Dec',
};

/**
 * Converts date strings (e.g. "18 December 2026", "December 18, 2026", or "18 Dec, 2026, 7:43 PM")
 * into the exact Meta receipt format: "Dec 29, 2026, 7:43 PM".
 */
export function abbreviateMonthNames(input: string): string {
  if (!input) return '';
  let out = input.trim();
  const toShortMon = (mon: string): string => {
    const key = mon.toLowerCase();
    return FULL_TO_SHORT_MONTH[key] || (key === 'sept' ? 'Sep' : mon.slice(0, 3));
  };
  // "29 December 2026" / "29 Dec, 2026" -> "Dec 29, 2026"
  out = out.replace(
    /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec),?\s+(\d{4})\b/gi,
    (_match, day: string, mon: string, year: string) =>
      `${toShortMon(mon)} ${Number(day)}, ${year}`
  );
  // "December 29, 2026" / "Dec 29 2026" -> "Dec 29, 2026"
  out = out.replace(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{4})\b/gi,
    (_match, mon: string, day: string, year: string) =>
      `${toShortMon(mon)} ${Number(day)}, ${year}`
  );
  out = out.replace(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
    (mon: string) => toShortMon(mon)
  );
  return out;
}

/**
 * Formats an ISO date string (YYYY-MM-DD) with a 12-hour clock time matching
 * the Meta receipt format: "Dec 29, 2026, 7:43 PM".
 */
export function formatReceiptDateTime(dateISO: string, fallbackDisplay?: string): string {
  const now = new Date();
  let hours = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const timePart = `${hours}:${minutes} ${ampm}`;

  // Preserve time if fallbackDisplay already includes AM/PM, normalized to "Mon D, YYYY, H:MM PM"
  if (fallbackDisplay && /\b\d{1,2}:\d{2}\s*(AM|PM)\b/i.test(fallbackDisplay)) {
    return abbreviateMonthNames(fallbackDisplay);
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  if (m) {
    const year = m[1];
    const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
    const day = Number(m[3]);
    return `${SHORT_MONTHS[monthIdx]} ${day}, ${year}, ${timePart}`;
  }

  return fallbackDisplay
    ? `${abbreviateMonthNames(fallbackDisplay)}, ${timePart}`
    : `${SHORT_MONTHS[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}, ${timePart}`;
}

/**
 * Shared exact pixel-measured Meta infinity icon + geometric "Meta" wordmark SVG.
 * Matched against the real Meta receipt PDF (logo 6.03x4.28mm, gap 1.36mm, wordmark 12.64x4.08mm, #1b2a33).
 */
export const META_LOCKUP_VIEWBOX = '0 0 103 23';

export const META_LOCKUP_PATHS = {
  backLoop:
    'M 7.1 20.1 C 3.4 20.1, 2.1 16.5, 2.4 12.3 C 2.7 6.8, 5.2 2.8, 8.9 2.8 C 12.0 2.8, 13.7 6.0, 16.7 12.1 C 19.2 17.2, 20.9 20.1, 24.1 20.1 C 27.7 20.1, 29.0 16.5, 28.7 12.3 C 28.4 6.8, 25.9 2.8, 22.3 2.8',
  crossingShadow: 'M 13.7 14.3 C 14.9 12.0, 15.9 9.9, 17.1 7.7',
  frontRibbon:
    'M 7.1 20.1 C 10.4 20.1, 12.3 16.7, 15.4 10.6 C 17.9 5.6, 19.7 2.8, 22.3 2.8',
  leftArch: 'M 2.4 12.3 C 2.7 6.8, 5.2 2.8, 8.9 2.8',
  letterM:
    'M 38.0 1.9 L 41.3 1.9 L 47.9 13.2 L 54.5 1.9 L 57.8 1.9 L 57.8 21.6 L 55.0 21.6 L 55.0 6.7 L 48.9 17.1 L 46.9 17.1 L 40.8 6.7 L 40.8 21.6 L 38.0 21.6 Z',
  letterE:
    'M 68.3 6.8 C 72.6 6.8, 75.2 9.7, 75.2 14.3 L 75.2 15.0 L 63.8 15.0 C 64.1 17.9, 66.0 19.7, 68.8 19.7 C 70.7 19.7, 72.2 18.9, 73.1 17.8 L 74.7 19.4 C 73.3 21.0, 71.2 22.0, 68.6 22.0 C 64.1 22.0, 61.0 18.8, 61.0 14.4 C 61.0 9.9, 64.0 6.8, 68.3 6.8 Z M 63.9 12.9 L 72.4 12.9 C 72.1 10.6, 70.5 9.0, 68.3 9.0 C 66.0 9.0, 64.3 10.6, 63.9 12.9 Z',
  letterT:
    'M 79.2 2.8 L 81.9 2.8 L 81.9 7.1 L 87.0 7.1 L 87.0 9.4 L 81.9 9.4 L 81.9 17.0 C 81.9 18.8, 82.7 19.6, 84.5 19.6 C 85.5 19.6, 86.3 19.4, 86.9 19.1 L 86.9 21.4 C 86.1 21.8, 85.1 22.0, 83.9 22.0 C 80.7 22.0, 79.2 20.3, 79.2 17.1 L 79.2 9.4 L 76.9 9.4 L 76.9 7.1 L 79.2 7.1 Z',
  letterA:
    'M 95.5 6.8 C 97.8 6.8, 99.5 7.8, 100.4 9.3 L 100.4 7.1 L 103.0 7.1 L 103.0 21.6 L 100.4 21.6 L 100.4 19.4 C 99.5 21.0, 97.7 22.0, 95.3 22.0 C 91.3 22.0, 88.5 18.8, 88.5 14.4 C 88.5 10.0, 91.3 6.8, 95.5 6.8 Z M 95.9 9.2 C 93.1 9.2, 91.3 11.4, 91.3 14.4 C 91.3 17.4, 93.1 19.6, 95.9 19.6 C 98.6 19.6, 100.5 17.4, 100.5 14.4 C 100.5 11.4, 98.6 9.2, 95.9 9.2 Z',
} as const;

const META_LOCKUP_SVG_INNER = `
  <defs>
    <linearGradient id="ml-back" x1="10%" y1="78%" x2="90%" y2="22%">
      <stop offset="0%" stop-color="#0b62d6"/>
      <stop offset="48%" stop-color="#0064e0"/>
      <stop offset="100%" stop-color="#1473e6"/>
    </linearGradient>
    <linearGradient id="ml-front" x1="14%" y1="88%" x2="86%" y2="12%">
      <stop offset="0%" stop-color="#0a66e0"/>
      <stop offset="42%" stop-color="#1b7ef3"/>
      <stop offset="78%" stop-color="#2f89f7"/>
      <stop offset="100%" stop-color="#1570e2"/>
    </linearGradient>
    <linearGradient id="ml-arch" x1="0%" y1="90%" x2="100%" y2="15%">
      <stop offset="0%" stop-color="#0a66e0"/>
      <stop offset="55%" stop-color="#2c86f4"/>
      <stop offset="100%" stop-color="#116ee2"/>
    </linearGradient>
  </defs>
  <path d="${META_LOCKUP_PATHS.backLoop}" fill="none" stroke="url(#ml-back)" stroke-width="3.85" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${META_LOCKUP_PATHS.crossingShadow}" fill="none" stroke="#003f9e" stroke-opacity="0.2" stroke-width="4.1" stroke-linecap="round"/>
  <path d="${META_LOCKUP_PATHS.frontRibbon}" fill="none" stroke="url(#ml-front)" stroke-width="3.85" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${META_LOCKUP_PATHS.leftArch}" fill="none" stroke="url(#ml-arch)" stroke-width="3.85" stroke-linecap="round"/>
  <g fill="#1b2a33">
    <path d="${META_LOCKUP_PATHS.letterM}"/>
    <path fill-rule="evenodd" d="${META_LOCKUP_PATHS.letterE}"/>
    <path d="${META_LOCKUP_PATHS.letterT}"/>
    <path fill-rule="evenodd" d="${META_LOCKUP_PATHS.letterA}"/>
  </g>
`.trim();

/**
 * Renders the crisp Meta infinity logo + exact "Meta" wordmark SVG onto a high-DPI canvas
 * so jsPDF embeds a razor-sharp lockup identical to the in-app viewer and real receipt PDF.
 */
async function renderMetaLockupPng(): Promise<string> {
  if (typeof document === 'undefined') return '';
  const width = 824;
  const height = 184;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${META_LOCKUP_VIEWBOX}">${META_LOCKUP_SVG_INNER}</svg>`;

  const img = new Image();
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  await new Promise<void>((resolve) => {
    img.onload = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = dataUrl;
  });

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function normalizeReceiptAmount(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(2);
}

/**
 * Generates an exact A4 Meta billing receipt PDF matching the reference screenshot.
 */
export async function generateMetaReceiptPdfBlob(data: ReceiptPdfData): Promise<Blob> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 17.7;
  const rightX = pageW - marginX;

  // Clean white background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Header: "Receipt for {accountName}" (exact measured 11.5pt, #1d2129, baseline 19.85mm)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11.5);
  doc.setTextColor(29, 33, 41);
  doc.text(`Receipt for ${data.accountName.trim() || 'Ad Account'}`, marginX, 19.85);

  // Sub-header row left: "Account ID: {accountId}" (exact measured 6.9pt, #272b32, baseline 23.75mm)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(39, 43, 50);
  doc.text(`Account ID: ${data.accountId.trim()}`, marginX, 23.75);

  // Sub-header row right: exact Meta infinity logo + wordmark lockup (20.03 x 4.47 mm, flush right)
  const lockupPng = await renderMetaLockupPng();
  if (lockupPng) {
    doc.addImage(lockupPng, 'PNG', rightX - 20.03, 20.23, 20.03, 4.47);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15.5);
    doc.setTextColor(27, 42, 51);
    doc.text('Meta', rightX, 24.5, { align: 'right' });
  }

  // First divider line (exact measured y = 26.85 mm, #dcdee1)
  doc.setDrawColor(220, 222, 225);
  doc.setLineWidth(0.26);
  doc.line(marginX, 26.85, rightX, 26.85);

  // Left column metadata blocks (exact pixel-measured baselines & colors)
  const drawMetaField = (label: string, value: string, y: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(43, 46, 54);
    doc.text(label, marginX, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(29, 33, 41);
    doc.text(value, marginX, y + 3.5);
  };

  drawMetaField('Document Date', abbreviateMonthNames(data.documentDate), 40.46);
  drawMetaField('Payment method', data.paymentMethod.trim() || 'Manual payment', 51.35);
  drawMetaField('Transaction ID', data.transactionId.trim(), 62.05);
  drawMetaField('Product Type', data.productType.trim() || 'Meta ads', 72.75);

  // Right column summary block (exact pixel-measured sizes & baselines)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11.5);
  doc.setTextColor(29, 33, 41);
  doc.text(data.status.trim() || 'Funded', rightX, 50.38, { align: 'right' });

  const formattedAmt = normalizeReceiptAmount(data.amount);
  const curCode = (data.currency || 'INR').trim().toUpperCase();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(22.3);
  doc.setTextColor(29, 33, 41);
  doc.text(`${formattedAmt} ${curCode}`, rightX, 61.46, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(43, 46, 54);
  doc.text(data.reason.trim() || 'No reason available.', rightX, 67.88, { align: 'right' });

  // Second divider line (exact measured y = 87.75 mm, #c5c8ce)
  doc.setDrawColor(197, 200, 206);
  doc.setLineWidth(0.26);
  doc.line(marginX, 87.75, rightX, 87.75);

  // Bottom-left legal entity footer (exact measured 262.75..280.25 mm, #9599a9)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(149, 153, 169);
  const footerLines = [
    'Facebook India Online Services Pvt. Ltd.',
    'DLF Atria Block N, Jacaranda Marg',
    'DLF City Phase II, Gurugram \u2013 122002 Haryana',
    'India',
    'GSTIN : 06AABCF5150G1ZZ',
    'PAN : AABCF5150G',
  ];
  let fy = 262.75;
  for (const line of footerLines) {
    doc.text(line, marginX, fy);
    fy += 3.5;
  }

  return doc.output('blob');
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }, 1500);
}
