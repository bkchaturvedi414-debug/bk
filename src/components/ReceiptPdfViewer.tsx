import React, { useState } from 'react';
import { ArrowLeft, Download, Pencil, Share2 } from 'lucide-react';
import {
  META_LOCKUP_PATHS,
  META_LOCKUP_VIEWBOX,
  abbreviateMonthNames,
  generateMetaReceiptPdfBlob,
  normalizeReceiptAmount,
  triggerBlobDownload,
  type ReceiptPdfData,
} from '../utils/receiptPdf';
import { BottomSheet } from './BottomSheet';

interface ReceiptPdfViewerProps {
  initialData: ReceiptPdfData;
  onClose: () => void;
}

const mm = (v: number): string => `${((v / 210) * 100).toFixed(4)}cqw`;
const pt = (v: number): string => `${(((v * 0.35278) / 210) * 100).toFixed(4)}cqw`;
const baselineTop = (baselineMm: number, fontPt: number): string =>
  `${(((baselineMm - fontPt * 0.35278 * 0.855) / 210) * 100).toFixed(4)}cqw`;

const MetaLockupSvg: React.FC = () => (
  <svg
    viewBox={META_LOCKUP_VIEWBOX}
    className="block select-none"
    style={{ width: mm(20.03), height: mm(4.47) }}
    aria-label="Meta"
  >
    <defs>
      <linearGradient id="rcpt-ml-back" x1="10%" y1="78%" x2="90%" y2="22%">
        <stop offset="0%" stopColor="#0b62d6" />
        <stop offset="48%" stopColor="#0064e0" />
        <stop offset="100%" stopColor="#1473e6" />
      </linearGradient>
      <linearGradient id="rcpt-ml-front" x1="14%" y1="88%" x2="86%" y2="12%">
        <stop offset="0%" stopColor="#0a66e0" />
        <stop offset="42%" stopColor="#1b7ef3" />
        <stop offset="78%" stopColor="#2f89f7" />
        <stop offset="100%" stopColor="#1570e2" />
      </linearGradient>
      <linearGradient id="rcpt-ml-arch" x1="0%" y1="90%" x2="100%" y2="15%">
        <stop offset="0%" stopColor="#0a66e0" />
        <stop offset="55%" stopColor="#2c86f4" />
        <stop offset="100%" stopColor="#116ee2" />
      </linearGradient>
    </defs>
    <path
      d={META_LOCKUP_PATHS.backLoop}
      fill="none"
      stroke="url(#rcpt-ml-back)"
      strokeWidth="3.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d={META_LOCKUP_PATHS.crossingShadow}
      fill="none"
      stroke="#003f9e"
      strokeOpacity="0.2"
      strokeWidth="4.1"
      strokeLinecap="round"
    />
    <path
      d={META_LOCKUP_PATHS.frontRibbon}
      fill="none"
      stroke="url(#rcpt-ml-front)"
      strokeWidth="3.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d={META_LOCKUP_PATHS.leftArch}
      fill="none"
      stroke="url(#rcpt-ml-arch)"
      strokeWidth="3.85"
      strokeLinecap="round"
    />
    <g fill="#1b2a33">
      <path d={META_LOCKUP_PATHS.letterM} />
      <path fillRule="evenodd" d={META_LOCKUP_PATHS.letterE} />
      <path d={META_LOCKUP_PATHS.letterT} />
      <path fillRule="evenodd" d={META_LOCKUP_PATHS.letterA} />
    </g>
  </svg>
);

export const ReceiptPdfViewer: React.FC<ReceiptPdfViewerProps> = ({
  initialData,
  onClose,
}) => {
  const [data, setData] = useState<ReceiptPdfData>(initialData);
  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState<ReceiptPdfData>(initialData);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const handleDownloadPdf = async () => {
    if (busy) return;
    setBusy('download');
    try {
      const pdfBlob = await generateMetaReceiptPdfBlob(data);
      triggerBlobDownload(pdfBlob, data.filename);
      showToast('PDF downloaded');
    } catch {
      showToast('Could not generate PDF');
    } finally {
      setBusy(null);
    }
  };

  const handleSharePdf = async () => {
    if (busy) return;
    setBusy('share');
    try {
      const pdfBlob = await generateMetaReceiptPdfBlob(data);
      const pdfFile = new File([pdfBlob], data.filename, { type: 'application/pdf' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [pdfFile] }) &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          files: [pdfFile],
          title: `Receipt for ${data.accountName}`,
        });
      } else {
        triggerBlobDownload(pdfBlob, data.filename);
        showToast('PDF saved to download');
      }
    } catch (err) {
      // Ignore user cancelling the native share sheet
      if (!(err instanceof Error && err.name === 'AbortError')) {
        showToast('Could not share PDF');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleOpenEdit = () => {
    setDraft(data);
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedAmt = normalizeReceiptAmount(draft.amount);
    setData({
      ...draft,
      accountName: draft.accountName.trim() || initialData.accountName,
      accountId: draft.accountId.trim() || initialData.accountId,
      documentDate: abbreviateMonthNames(draft.documentDate.trim() || initialData.documentDate),
      paymentMethod: draft.paymentMethod.trim() || 'Manual payment',
      transactionId: draft.transactionId.trim() || initialData.transactionId,
      productType: draft.productType.trim() || 'Meta ads',
      status: draft.status.trim() || 'Funded',
      amount: cleanedAmt,
      currency: (draft.currency.trim() || 'INR').toUpperCase(),
      reason: draft.reason.trim() || 'No reason available.',
    });
    setEditOpen(false);
    showToast('Receipt updated');
  };

  const formattedAmount = normalizeReceiptAmount(data.amount);
  const displayCurrency = (data.currency || 'INR').toUpperCase();

  return (
    <div className="absolute inset-0 z-50 bg-black flex flex-col animate-[fadeIn_180ms_ease-out]">
      {/* Dark PDF Viewer Header matching user's screenshot */}
      <header className="shrink-0 h-[56px] px-2 bg-black text-white flex items-center gap-1">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close PDF preview"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 shrink-0"
        >
          <ArrowLeft className="w-[22px] h-[22px] stroke-[2]" />
        </button>

        <div className="flex-1 min-w-0 text-[16px] font-medium truncate pr-2">
          {data.filename}
        </div>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleSharePdf()}
          aria-label="Share PDF receipt"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 disabled:opacity-50 shrink-0"
        >
          <Share2 className="w-[20px] h-[20px] stroke-[1.9]" />
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleDownloadPdf()}
          aria-label="Download PDF receipt"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 disabled:opacity-50 shrink-0"
        >
          <Download className="w-[20px] h-[20px] stroke-[1.9]" />
        </button>
      </header>

      {/* Scrollable Black Surround with Exact A4 White Receipt Page */}
      <div className="flex-1 overflow-y-auto bg-black flex items-center justify-center py-6 px-0 no-scrollbar">
        <div
          className="relative w-full max-w-[420px] aspect-[210/297] bg-white text-[#1d2129] shadow-2xl select-text overflow-hidden font-[Arial,Helvetica,sans-serif]"
          style={{ containerType: 'inline-size' }}
        >
          {/* Header: Receipt for {accountName} */}
          <div
            className="absolute font-normal whitespace-nowrap text-[#1d2129]"
            style={{
              left: mm(17.7),
              top: baselineTop(19.85, 11.5),
              fontSize: pt(11.5),
              lineHeight: 1,
            }}
          >
            Receipt for {data.accountName}
          </div>

          {/* Account ID */}
          <div
            className="absolute font-normal whitespace-nowrap text-[#272b32]"
            style={{
              left: mm(17.7),
              top: baselineTop(23.75, 6.9),
              fontSize: pt(6.9),
              lineHeight: 1,
            }}
          >
            Account ID: {data.accountId}
          </div>

          {/* Right Meta infinity logo + wordmark lockup */}
          <div
            className="absolute"
            style={{
              right: mm(17.7),
              top: mm(20.23),
            }}
          >
            <MetaLockupSvg />
          </div>

          {/* Divider 1 */}
          <div
            className="absolute bg-[#dcdee1]"
            style={{
              left: mm(17.7),
              right: mm(17.7),
              top: mm(26.85),
              height: mm(0.26),
            }}
          />

          {/* Left metadata fields */}
          {[
            { label: 'Document Date', value: abbreviateMonthNames(data.documentDate), y: 40.46 },
            { label: 'Payment method', value: data.paymentMethod, y: 51.35 },
            { label: 'Transaction ID', value: data.transactionId, y: 62.05 },
            { label: 'Product Type', value: data.productType, y: 72.75 },
          ].map((field) => (
            <React.Fragment key={field.label}>
              <div
                className="absolute font-normal text-[#2b2e36]"
                style={{
                  left: mm(17.7),
                  top: baselineTop(field.y, 6.9),
                  fontSize: pt(6.9),
                  lineHeight: 1,
                }}
              >
                {field.label}
              </div>
              <div
                className="absolute font-bold text-[#1d2129] break-all"
                style={{
                  left: mm(17.7),
                  maxWidth: mm(112),
                  top: baselineTop(field.y + 3.5, 6.9),
                  fontSize: pt(6.9),
                  lineHeight: 1,
                }}
              >
                {field.value}
              </div>
            </React.Fragment>
          ))}

          {/* Right column: Status, Amount, Reason */}
          <div
            className="absolute text-right font-normal whitespace-nowrap text-[#1d2129]"
            style={{
              right: mm(17.7),
              top: baselineTop(50.38, 11.5),
              fontSize: pt(11.5),
              lineHeight: 1,
            }}
          >
            {data.status}
          </div>

          <div
            className="absolute text-right font-normal whitespace-nowrap text-[#1d2129]"
            style={{
              right: mm(17.7),
              top: baselineTop(61.46, 22.3),
              fontSize: pt(22.3),
              lineHeight: 1,
            }}
          >
            {formattedAmount} {displayCurrency}
          </div>

          <div
            className="absolute text-right font-normal whitespace-nowrap text-[#2b2e36]"
            style={{
              right: mm(17.7),
              top: baselineTop(67.88, 6.9),
              fontSize: pt(6.9),
              lineHeight: 1,
            }}
          >
            {data.reason}
          </div>

          {/* Divider 2 */}
          <div
            className="absolute bg-[#c5c8ce]"
            style={{
              left: mm(17.7),
              right: mm(17.7),
              top: mm(87.75),
              height: mm(0.26),
            }}
          />

          {/* Bottom-Left Legal Footer matching screenshot verbatim */}
          {[
            'Facebook India Online Services Pvt. Ltd.',
            'DLF Atria Block N, Jacaranda Marg',
            'DLF City Phase II, Gurugram – 122002 Haryana',
            'India',
            'GSTIN : 06AABCF5150G1ZZ',
            'PAN : AABCF5150G',
          ].map((line, idx) => (
            <div
              key={line}
              className="absolute font-normal whitespace-nowrap text-[#9599a9]"
              style={{
                left: mm(17.7),
                top: baselineTop(262.75 + idx * 3.5, 6.9),
                fontSize: pt(6.9),
                lineHeight: 1,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      </div>

      {/* Floating Green Edit Button matching screenshot */}
      <button
        type="button"
        onClick={handleOpenEdit}
        aria-label="Edit receipt details"
        className="absolute right-5 bottom-6 w-[52px] h-[52px] rounded-[16px] bg-[#90ee3f] hover:bg-[#82df33] active:scale-95 text-[#142307] shadow-xl flex items-center justify-center transition-transform z-20"
      >
        <Pencil className="w-5 h-5 stroke-[2.2]" />
      </button>

      {toast && (
        <div className="absolute bottom-7 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold shadow-lg z-30">
          {toast}
        </div>
      )}

      {/* Edit Receipt Fields BottomSheet */}
      <BottomSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit PDF receipt details"
      >
        <form onSubmit={handleSaveEdit} className="px-5 py-2 space-y-3 max-h-[68vh] overflow-y-auto">
          <div className="space-y-1">
            <label className="block text-[12.5px] font-medium text-[#4b4f56]">Account Name</label>
            <input
              type="text"
              value={draft.accountName}
              onChange={(e) => setDraft((d) => ({ ...d, accountName: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12.5px] font-medium text-[#4b4f56]">Account ID</label>
            <input
              type="text"
              value={draft.accountId}
              onChange={(e) => setDraft((d) => ({ ...d, accountId: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px] tabular-nums"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12.5px] font-medium text-[#4b4f56]">
              Document Date &amp; Time
            </label>
            <input
              type="text"
              value={draft.documentDate}
              onChange={(e) => setDraft((d) => ({ ...d, documentDate: e.target.value }))}
              placeholder="Dec 29, 2026, 7:43 PM"
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12.5px] font-medium text-[#4b4f56]">Transaction ID</label>
            <input
              type="text"
              value={draft.transactionId}
              onChange={(e) => setDraft((d) => ({ ...d, transactionId: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[13.5px] tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[12.5px] font-medium text-[#4b4f56]">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.amount}
                onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px] tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[12.5px] font-medium text-[#4b4f56]">Currency</label>
              <input
                type="text"
                value={draft.currency}
                onChange={(e) => setDraft((d) => ({ ...d, currency: e.target.value.toUpperCase() }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px] uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[12.5px] font-medium text-[#4b4f56]">Status</label>
              <select
                value={draft.status}
                onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
                className="w-full h-10 px-2.5 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px] bg-white"
              >
                <option value="Funded">Funded</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[12.5px] font-medium text-[#4b4f56]">Product Type</label>
              <input
                type="text"
                value={draft.productType}
                onChange={(e) => setDraft((d) => ({ ...d, productType: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[12.5px] font-medium text-[#4b4f56]">Payment Method</label>
            <input
              type="text"
              value={draft.paymentMethod}
              onChange={(e) => setDraft((d) => ({ ...d, paymentMethod: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12.5px] font-medium text-[#4b4f56]">Reason Text</label>
            <input
              type="text"
              value={draft.reason}
              onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 pb-1">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="h-10 rounded-lg border border-[#ccd0d5] text-[#1c1e21] text-[14px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#1868db] text-white text-[14px] font-medium"
            >
              Apply to PDF
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
