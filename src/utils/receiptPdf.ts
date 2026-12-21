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
 * Converts any full month name (e.g. "December 18, 2026" or "18 December 2026")
 * into the short Meta receipt format ("18 Dec, 2026").
 */
export function abbreviateMonthNames(input: string): string {
  if (!input) return '';
  let out = input.trim();
  // "December 18, 2026" -> "18 Dec, 2026"
  out = out.replace(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{4})\b/gi,
    (_match, mon: string, day: string, year: string) => {
      const key = mon.toLowerCase();
      const shortMon =
        FULL_TO_SHORT_MONTH[key] || (key === 'sept' ? 'Sep' : mon.slice(0, 3));
      return `${Number(day)} ${shortMon}, ${year}`;
    }
  );
  // Any remaining standalone full month names (e.g. "18 December 2026") -> "18 Dec, 2026"
  out = out.replace(
    /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/gi,
    (_match, day: string, mon: string, year: string) => {
      const shortMon = FULL_TO_SHORT_MONTH[mon.toLowerCase()] || mon.slice(0, 3);
      return `${Number(day)} ${shortMon}, ${year}`;
    }
  );
  out = out.replace(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
    (mon: string) => FULL_TO_SHORT_MONTH[mon.toLowerCase()] || mon.slice(0, 3)
  );
  return out;
}

/**
 * Formats an ISO date string (YYYY-MM-DD) with a 12-hour clock time matching
 * the Meta receipt format: "18 Dec, 2026, 12:43 PM".
 */
export function formatReceiptDateTime(dateISO: string, fallbackDisplay?: string): string {
  const now = new Date();
  let hours = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const timePart = `${hours}:${minutes} ${ampm}`;

  // Preserve time if fallbackDisplay already includes AM/PM, always using short month (e.g. Dec)
  if (fallbackDisplay && /\b\d{1,2}:\d{2}\s*(AM|PM)\b/i.test(fallbackDisplay)) {
    return abbreviateMonthNames(fallbackDisplay);
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateISO || '').trim());
  if (m) {
    const year = m[1];
    const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
    const day = Number(m[3]);
    return `${day} ${SHORT_MONTHS[monthIdx]}, ${year}, ${timePart}`;
  }

  return fallbackDisplay
    ? `${abbreviateMonthNames(fallbackDisplay)}, ${timePart}`
    : `${now.getDate()} ${SHORT_MONTHS[now.getMonth()]}, ${now.getFullYear()}, ${timePart}`;
}

/**
 * Renders the crisp Meta blue infinity loop SVG path onto a high-DPI canvas
 * so jsPDF embeds a razor-sharp logo matching the real receipt PDF.
 */
async function renderMetaInfinityPng(): Promise<string> {
  if (typeof document === 'undefined') return '';
  const width = 432;
  const height = 288;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const svgMarkup = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 216 144">
      <defs>
        <linearGradient id="ml-back" x1="15%" y1="15%" x2="85%" y2="85%">
          <stop offset="0%" stop-color="#0064e0"/>
          <stop offset="55%" stop-color="#0073ee"/>
          <stop offset="100%" stop-color="#0064e1"/>
        </linearGradient>
        <linearGradient id="ml-arch" x1="0%" y1="80%" x2="100%" y2="20%">
          <stop offset="0%" stop-color="#0064e1"/>
          <stop offset="50%" stop-color="#0082fb"/>
          <stop offset="100%" stop-color="#0064e0"/>
        </linearGradient>
        <linearGradient id="ml-front" x1="20%" y1="85%" x2="80%" y2="15%">
          <stop offset="0%" stop-color="#0064e1"/>
          <stop offset="45%" stop-color="#0082fb"/>
          <stop offset="100%" stop-color="#0073ee"/>
        </linearGradient>
      </defs>
      <!-- Full continuous back loop & diagonal (top-left to bottom-right) -->
      <path
        d="M 52 125 C 26 125, 18 106, 18 82 C 18 46, 36 20, 61 20 C 82 20, 96 42, 118 82 C 134 111, 146 125, 164 125 C 190 125, 198 106, 198 82 C 198 46, 180 20, 155 20"
        fill="none"
        stroke="url(#ml-back)"
        stroke-width="23"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <!-- Soft depth shadow right under the crossing -->
      <path
        d="M 94 90 C 102 76, 108 66, 116 52"
        fill="none"
        stroke="#00419e"
        stroke-opacity="0.22"
        stroke-width="25"
        stroke-linecap="round"
      />
      <!-- Front crossing ribbon (bottom-left to top-right) -->
      <path
        d="M 52 125 C 72 125, 86 105, 108 66 C 128 32, 140 20, 155 20"
        fill="none"
        stroke="url(#ml-front)"
        stroke-width="23"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <!-- Subtle highlight on left curve so ribbon feels rounded -->
      <path
        d="M 18 82 C 18 46, 36 20, 61 20"
        fill="none"
        stroke="url(#ml-arch)"
        stroke-width="23"
        stroke-linecap="round"
      />
    </svg>
  `.trim();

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
  const marginX = 18;
  const rightX = pageW - marginX;

  // Clean white background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Header: "Receipt for {accountName}"
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12.2);
  doc.setTextColor(28, 30, 33);
  doc.text(`Receipt for ${data.accountName.trim() || 'Ad Account'}`, marginX, 20.5);

  // Sub-header row left: "Account ID: {accountId}"
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(55, 59, 64);
  doc.text(`Account ID: ${data.accountId.trim()}`, marginX, 34);

  // Sub-header row right: Meta infinity logo + wordmark aligned cleanly
  const logoPng = await renderMetaInfinityPng();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(14.5);
  doc.setTextColor(28, 30, 33);
  const metaWord = 'Meta';
  const metaTextW = doc.getTextWidth(metaWord);
  doc.text(metaWord, rightX - metaTextW, 35);
  if (logoPng) {
    doc.addImage(logoPng, 'PNG', rightX - metaTextW - 9.0, 29.5, 8.1, 5.4);
  }

  // First divider line
  doc.setDrawColor(214, 217, 222);
  doc.setLineWidth(0.32);
  doc.line(marginX, 39, rightX, 39);

  // Left column metadata blocks
  const drawMetaField = (label: string, value: string, y: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(55, 59, 64);
    doc.text(label, marginX, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(28, 30, 33);
    doc.text(value, marginX, y + 3.8);
  };

  drawMetaField('Document Date', abbreviateMonthNames(data.documentDate), 53.5);
  drawMetaField('Payment method', data.paymentMethod.trim() || 'Manual payment', 66.5);
  drawMetaField('Transaction ID', data.transactionId.trim(), 79.5);
  drawMetaField('Product Type', data.productType.trim() || 'Meta ads', 92.5);

  // Right column summary block
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(28, 30, 33);
  doc.text(data.status.trim() || 'Funded', rightX, 61.5, { align: 'right' });

  const formattedAmt = normalizeReceiptAmount(data.amount);
  const curCode = (data.currency || 'INR').trim().toUpperCase();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(21);
  doc.setTextColor(28, 30, 33);
  doc.text(`${formattedAmt} ${curCode}`, rightX, 71.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(55, 59, 64);
  doc.text(data.reason.trim() || 'No reason available.', rightX, 81, { align: 'right' });

  // Second divider line
  doc.setDrawColor(214, 217, 222);
  doc.setLineWidth(0.32);
  doc.line(marginX, 108, rightX, 108);

  // Bottom-left legal entity footer matching screenshot verbatim
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(138, 141, 145);
  const footerLines = [
    'Facebook India Online Services Pvt. Ltd.',
    'DLF Atria Block N, Jacaranda Marg',
    'DLF City Phase II, Gurugram \u2013 122002 Haryana',
    'India',
    'GSTIN : 06AABCF5150G1ZZ',
    'PAN : AABCF5150G',
  ];
  let fy = pageH - 36;
  for (const line of footerLines) {
    doc.text(line, marginX, fy);
    fy += 3.9;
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
