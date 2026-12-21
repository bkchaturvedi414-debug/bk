import React, { useState } from 'react';
import { ArrowLeft, Download, Pencil, Share2 } from 'lucide-react';
import {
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

const MetaWordmarkSvg: React.FC = () => (
  <div className="flex items-center gap-[3.5px] select-none">
    <svg
      viewBox="0 0 216 144"
      className="w-[14px] h-[9.5px] shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rcpt-ml-back" x1="15%" y1="15%" x2="85%" y2="85%">
          <stop offset="0%" stopColor="#0064e0" />
          <stop offset="55%" stopColor="#0073ee" />
          <stop offset="100%" stopColor="#0064e1" />
        </linearGradient>
        <linearGradient id="rcpt-ml-arch" x1="0%" y1="80%" x2="100%" y2="20%">
          <stop offset="0%" stopColor="#0064e1" />
          <stop offset="50%" stopColor="#0082fb" />
          <stop offset="100%" stopColor="#0064e0" />
        </linearGradient>
        <linearGradient id="rcpt-ml-front" x1="20%" y1="85%" x2="80%" y2="15%">
          <stop offset="0%" stopColor="#0064e1" />
          <stop offset="45%" stopColor="#0082fb" />
          <stop offset="100%" stopColor="#0073ee" />
        </linearGradient>
      </defs>
      <path
        d="M 52 125 C 26 125, 18 106, 18 82 C 18 46, 36 20, 61 20 C 82 20, 96 42, 118 82 C 134 111, 146 125, 164 125 C 190 125, 198 106, 198 82 C 198 46, 180 20, 155 20"
        fill="none"
        stroke="url(#rcpt-ml-back)"
        strokeWidth="23"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 94 90 C 102 76, 108 66, 116 52"
        fill="none"
        stroke="#00419e"
        strokeOpacity="0.22"
        strokeWidth="25"
        strokeLinecap="round"
      />
      <path
        d="M 52 125 C 72 125, 86 105, 108 66 C 128 32, 140 20, 155 20"
        fill="none"
        stroke="url(#rcpt-ml-front)"
        strokeWidth="23"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 18 82 C 18 46, 36 20, 61 20"
        fill="none"
        stroke="url(#rcpt-ml-arch)"
        strokeWidth="23"
        strokeLinecap="round"
      />
    </svg>
    <span className="text-[11px] font-medium tracking-[-0.015em] text-[#1c1e21] leading-none">
      Meta
    </span>
  </div>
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
          className="w-full max-w-[420px] aspect-[210/297] bg-white text-[#1c1e21] flex flex-col justify-between shadow-2xl select-text"
          style={{ padding: '7.2% 8.5% 9.2%' }}
        >
          {/* Upper Content */}
          <div>
            {/* Receipt Title */}
            <div className="text-[11px] font-normal text-[#1c1e21] leading-tight">
              Receipt for {data.accountName}
            </div>

            {/* Account ID + Meta Logo Row */}
            <div className="mt-[14px] pb-[7px] border-b border-[#d6d9de] flex items-end justify-between gap-2">
              <div className="text-[6.8px] text-[#373b40] leading-none pb-[1px] tabular-nums">
                Account ID: {data.accountId}
              </div>
              <MetaWordmarkSvg />
            </div>

            {/* Two-Column Metadata & Amount Row */}
            <div className="pt-[16px] pb-[18px] border-b border-[#d6d9de] flex items-start justify-between gap-3">
              {/* Left Column */}
              <div className="space-y-[9px] min-w-0">
                <div>
                  <div className="text-[6.5px] text-[#373b40] leading-[1.25]">
                    Document Date
                  </div>
                  <div className="text-[6.8px] font-bold text-[#1c1e21] leading-[1.3]">
                    {abbreviateMonthNames(data.documentDate)}
                  </div>
                </div>

                <div>
                  <div className="text-[6.5px] text-[#373b40] leading-[1.25]">
                    Payment method
                  </div>
                  <div className="text-[6.8px] font-bold text-[#1c1e21] leading-[1.3]">
                    {data.paymentMethod}
                  </div>
                </div>

                <div>
                  <div className="text-[6.5px] text-[#373b40] leading-[1.25]">
                    Transaction ID
                  </div>
                  <div className="text-[6.8px] font-bold text-[#1c1e21] leading-[1.3] tabular-nums break-all">
                    {data.transactionId}
                  </div>
                </div>

                <div>
                  <div className="text-[6.5px] text-[#373b40] leading-[1.25]">
                    Product Type
                  </div>
                  <div className="text-[6.8px] font-bold text-[#1c1e21] leading-[1.3]">
                    {data.productType}
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="text-right shrink-0 pt-[14px]">
                <div className="text-[8.5px] font-normal text-[#1c1e21] leading-tight">
                  {data.status}
                </div>
                <div className="text-[17.5px] font-normal text-[#1c1e21] leading-[1.15] mt-[3px] tabular-nums tracking-[-0.015em] whitespace-nowrap">
                  {formattedAmount} {displayCurrency}
                </div>
                <div className="text-[6.5px] text-[#373b40] leading-[1.25] mt-[7px]">
                  {data.reason}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom-Left Legal Footer matching screenshot verbatim */}
          <div className="text-[6.4px] text-[#8a8d91] leading-[1.48]">
            <div>Facebook India Online Services Pvt. Ltd.</div>
            <div>DLF Atria Block N, Jacaranda Marg</div>
            <div>DLF City Phase II, Gurugram – 122002 Haryana</div>
            <div>India</div>
            <div>GSTIN : 06AABCF5150G1ZZ</div>
            <div>PAN : AABCF5150G</div>
          </div>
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
              placeholder="18 Dec, 2026, 12:43 PM"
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
