import React, { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { AdAccount, BillingTransaction, DataSourceState } from '../types/ads';
import { formatCompactNumber, formatMoney } from '../utils/format';
import { BottomSheet } from './BottomSheet';

interface TransactionDetailScreenProps {
  account: AdAccount;
  transaction: BillingTransaction;
  dataSource: DataSourceState;
  onBack: () => void;
}

export const TransactionDetailScreen: React.FC<TransactionDetailScreenProps> = ({
  account,
  transaction,
  dataSource,
  onBack,
}) => {
  const [supportOpen, setSupportOpen] = useState(false);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);

  const handleDownloadStatement = () => {
    const modeLabel =
      dataSource.mode === 'live_meta_api' && !transaction.isLocalTestEntry
        ? 'Connected Meta Marketing API Record'
        : 'Editable Test Workspace Record (Not an Official Tax Invoice)';

    const lines = [
      'ADS MANAGER - BILLING STATEMENT',
      `Record Source: ${modeLabel}`,
      '----------------------------------------',
      `Ad Account: ${account.name} (${transaction.accountId})`,
      `Transaction ID: ${transaction.transactionId}`,
      `Date: ${transaction.displayDateFull}`,
      `Status: ${transaction.status}`,
      `Billing Reason: ${transaction.billingReason}`,
      `Payment Method: ${transaction.paymentMethod}`,
      `Product Type: ${transaction.productType}`,
      `Subtotal: ${formatMoney(transaction.subtotal, account.currency)}`,
      `Tax: ${formatMoney(transaction.tax, account.currency)}`,
      `Total Amount: ${formatMoney(transaction.amount, account.currency)}`,
      `Billing Address: ${transaction.billingAddress}`,
    ];

    if (transaction.campaigns && transaction.campaigns.length > 0) {
      lines.push('----------------------------------------');
      lines.push(`Campaigns (${transaction.campaignDateRange || ''}):`);
      for (const c of transaction.campaigns) {
        lines.push(
          `  - ${c.campaignName}: ${formatMoney(c.amount, account.currency)} (${formatCompactNumber(
            c.impressions
          )} Impressions)`
        );
      }
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `statement-${transaction.accountId}-${transaction.dateISO}-${transaction.status.toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setDownloadToast('Statement downloaded');
    setTimeout(() => setDownloadToast(null), 2200);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#1a2831] text-white relative animate-[slideInRight_340ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Crisp White Header matching Screenshots 6 & 7 */}
      <header className="shrink-0 h-[3.1875rem] px-[0.75rem] bg-white text-[#1c1e21] flex items-center justify-between border-b border-[#e4e6eb]">
        <div className="flex items-center gap-[0.75rem]">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to payment activity"
            className="w-[2.25rem] h-[2.25rem] -ml-1 rounded-full flex items-center justify-center hover:bg-black/5"
          >
            <ChevronLeft className="w-[1.375rem] h-[1.375rem] stroke-[1.9]" />
          </button>
          <h1 className="text-[1.0625rem] font-medium tracking-tight">Transaction details</h1>
        </div>

        <button
          type="button"
          onClick={handleDownloadStatement}
          className="px-[0.5rem] py-[0.375rem] text-[0.75rem] font-medium tracking-wider uppercase text-[#1c1e21] hover:bg-black/5 rounded-md"
        >
          DOWNLOAD
        </button>
      </header>

      {/* Dark Teal Body matching reference video */}
      <div className="flex-1 overflow-y-auto px-[1rem] py-[1.5rem] space-y-[1.25rem] no-scrollbar">
        {/* Centered Amount, Date, Status */}
        <div className="text-center pb-[0.5rem]">
          <div className="text-[1.875rem] font-medium text-white tabular-nums tracking-tight leading-none">
            {formatMoney(transaction.amount, account.currency)}
          </div>
          <div className="text-[0.8125rem] text-[#9eb2bc] mt-[0.5rem]">{transaction.displayDateFull}</div>
          <div className="text-[1.125rem] font-bold text-white mt-[0.5rem]">{transaction.status}</div>
        </div>

        {/* Billing reason */}
        <div className="pt-1">
          <h2 className="text-[15px] font-medium text-white">Billing reason</h2>
          <p className="text-[14px] text-[#d5e0e5] mt-1">{transaction.billingReason}</p>
        </div>

        {/* Summary */}
        <div className="border-t border-[#253742] pt-4">
          <h2 className="text-[15px] font-medium text-white mb-3">Summary</h2>
          <div className="space-y-2.5 text-[14px]">
            <div className="flex items-center justify-between">
              <span className="text-[#9eb2bc]">Subtotal</span>
              <span className="text-white tabular-nums font-normal">
                {formatMoney(transaction.subtotal, account.currency)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9eb2bc]">Tax</span>
              <span className="text-white tabular-nums font-normal">
                {formatMoney(transaction.tax, account.currency)}
              </span>
            </div>
            <div className="border-t border-[#253742] pt-2.5 flex items-center justify-between">
              <span className="text-[#9eb2bc]">Total amount</span>
              <span className="text-white tabular-nums font-medium">
                {formatMoney(transaction.amount, account.currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Payment Info */}
        <div className="border-t border-[#253742] pt-[1rem]">
          <h2 className="text-[0.9375rem] font-bold text-white mb-[0.75rem]">Payment Info</h2>
          <div className="space-y-[0.75rem] text-[0.875rem]">
            <div className="flex items-center justify-between gap-[1rem]">
              <span className="text-[#9eb2bc] shrink-0">Payment method</span>
              <span className="text-white font-medium text-right">{transaction.paymentMethod}</span>
            </div>
            <div className="flex items-center justify-between gap-[0.5rem]">
              <span className="text-[#9eb2bc] shrink-0 leading-tight text-[0.8125rem]">
                Transaction<br />ID
              </span>
              <span className="text-white font-normal tabular-nums text-right text-[0.71875rem] tracking-[-0.02em] whitespace-nowrap">
                {transaction.transactionId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#9eb2bc] shrink-0">Ad account</span>
              <span className="text-white font-medium tabular-nums text-right">
                {transaction.accountId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#9eb2bc] shrink-0">Product type</span>
              <span className="text-white font-medium text-right">{transaction.productType}</span>
            </div>
          </div>
        </div>

        {/* Campaigns Breakdown (Screenshot 7) */}
        {transaction.campaigns && transaction.campaigns.length > 0 && (
          <div className="border-t border-[#253742] pt-4">
            <h2 className="text-[15px] font-medium text-white">Campaigns</h2>
            {transaction.campaignDateRange && (
              <p className="text-[13px] text-[#9eb2bc] mt-1 mb-3">
                {transaction.campaignDateRange}
              </p>
            )}
            <div className="space-y-3">
              {transaction.campaigns.map((camp, idx) => (
                <div key={idx} className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[14px] font-medium text-white">{camp.campaignName}</div>
                    <div className="text-[13px] text-[#9eb2bc] tabular-nums mt-0.5">
                      {camp.impressions} Impressions
                    </div>
                  </div>
                  <div className="text-[14px] font-medium text-white tabular-nums">
                    {formatMoney(camp.amount, account.currency)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Billing address */}
        <div className="border-t border-[#253742] pt-4">
          <h2 className="text-[15px] font-medium text-white">Billing address</h2>
          <p className="text-[14px] font-medium text-white mt-2">{transaction.billingAddress}</p>
        </div>

        {/* Get payment support */}
        <div className="pt-2 pb-4">
          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            className="w-full h-10 rounded-[4px] border border-[#4c626d] hover:bg-white/5 text-white text-[14px] font-medium transition-colors"
          >
            Get payment support
          </button>
        </div>
      </div>

      {downloadToast && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold shadow-lg z-30">
          {downloadToast}
        </div>
      )}

      {/* Payment Support Sheet */}
      <BottomSheet
        open={supportOpen}
        onClose={() => setSupportOpen(false)}
        title="Payment support"
        dark
      >
        <div className="px-5 py-2 space-y-3 text-[13px]">
          <div className="p-3.5 rounded-lg bg-[#132229] border border-[#2f4550] space-y-1.5">
            <div className="text-[#9eb2bc]">Account reference</div>
            <div className="font-semibold text-white tabular-nums">
              {account.name} ({transaction.accountId})
            </div>
            <div className="text-[#9eb2bc] pt-1">Transaction reference</div>
            <div className="font-semibold text-white tabular-nums break-all">
              {transaction.transactionId}
            </div>
          </div>
          <p className="text-[#c3d3db] leading-relaxed">
            For billing inquiries on prepaid balances or GST tax invoices, verify your GST number in
            Billing &amp; payments and retain the downloaded statement reference.
          </p>
          <button
            type="button"
            onClick={() => {
              setSupportOpen(false);
              handleDownloadStatement();
            }}
            className="w-full h-10 rounded-lg bg-[#1877f2] text-white font-semibold text-[14px]"
          >
            Download statement copy
          </button>
        </div>
      </BottomSheet>
    </div>
  );
};
