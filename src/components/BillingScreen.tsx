import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import type { AdAccount, PaymentMethod } from '../types/ads';
import { formatMoney, getCurrencySymbol } from '../utils/format';
import { getLocalDateISO } from '../utils/dateMetrics';
import { BottomSheet } from './BottomSheet';

function formatShortDateFromISO(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

interface BillingScreenProps {
  account: AdAccount;
  autoSettleLabel?: string | null;
  onBack: () => void;
  onOpenPaymentActivity: () => void;
  onAddFunds: (accountId: string, amount: number, methodLabel: string) => void;
  onPayRemainingBalance?: (
    accountId: string,
    targetDateISO: string,
    amount?: number
  ) => unknown;
  onAddPaymentMethod: (accountId: string, method: Omit<PaymentMethod, 'id' | 'addedAt'>) => void;
  onRemovePaymentMethod: (accountId: string, methodId: string) => void;
  onDismissTaxBanner: (accountId: string) => void;
  onVerifyTaxInfo: (accountId: string, gstNumber: string) => void;
  onUpdateBusinessInfo: (
    accountId: string,
    info: { businessName: string; billingAddress: string; cityState: string; country: string }
  ) => void;
}

export const BillingScreen: React.FC<BillingScreenProps> = ({
  account,
  autoSettleLabel = null,
  onBack,
  onOpenPaymentActivity,
  onAddFunds,
  onPayRemainingBalance,
  onAddPaymentMethod,
  onRemovePaymentMethod,
  onDismissTaxBanner,
  onVerifyTaxInfo,
  onUpdateBusinessInfo,
}) => {
  const [addFundsOpen, setAddFundsOpen] = useState(false);
  const [fundsAmount, setFundsAmount] = useState('1000');
  const [fundsMethod, setFundsMethod] = useState(
    account.paymentMethods[0]?.label || 'Manual payment'
  );

  const [paySheetOpen, setPaySheetOpen] = useState(false);
  const [payDateMode, setPayDateMode] = useState<'yesterday' | 'today' | 'custom'>('today');
  const [payCustomDateISO, setPayCustomDateISO] = useState(() => getLocalDateISO(0));
  const [payAmount, setPayAmount] = useState(() =>
    account.availableFunds > 0 ? account.availableFunds.toFixed(2) : ''
  );

  const [addMethodOpen, setAddMethodOpen] = useState(false);
  const [methodType, setMethodType] = useState<'UPI' | 'Card' | 'NetBanking'>('UPI');
  const [methodLabel, setMethodLabel] = useState('');
  const [methodDetails, setMethodDetails] = useState('');

  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [gstDraft, setGstDraft] = useState(account.gstNumber);

  const [businessModalOpen, setBusinessModalOpen] = useState(false);
  const [bizDraft, setBizDraft] = useState({
    businessName: account.businessName,
    billingAddress: account.billingAddress,
    cityState: account.cityState,
    country: account.country,
  });

  const [skeletonLoading, setSkeletonLoading] = useState(true);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const sym = getCurrencySymbol(account.currency);

  useEffect(() => {
    const t = setTimeout(() => setSkeletonLoading(false), 650);
    return () => clearTimeout(t);
  }, []);

  const notify = (msg: string) => {
    setFeedbackToast(msg);
    setTimeout(() => setFeedbackToast(null), 2400);
  };

  const handleAddFundsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(fundsAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    onAddFunds(account.id, num, fundsMethod);
    setAddFundsOpen(false);
    notify(`Added ${formatMoney(num, account.currency)} (Funded)`);
  };

  const resolvedPayDateISO =
    payDateMode === 'yesterday'
      ? getLocalDateISO(-1)
      : payDateMode === 'today'
        ? getLocalDateISO(0)
        : payCustomDateISO || getLocalDateISO(0);

  const parsedPayAmount = Math.min(
    account.availableFunds,
    Math.max(0, Number(payAmount) || 0)
  );
  const paySubtotal = Math.round((parsedPayAmount / 1.18) * 100) / 100;
  const payTax = Math.round((parsedPayAmount - paySubtotal) * 100) / 100;

  const handlePayRemainingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onPayRemainingBalance || parsedPayAmount <= 0) return;
    onPayRemainingBalance(account.id, resolvedPayDateISO, parsedPayAmount);
    setPaySheetOpen(false);
    notify(
      `Paid ${formatMoney(parsedPayAmount, account.currency)} (${formatShortDateFromISO(resolvedPayDateISO)})`
    );
  };

  const handleAddMethodSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!methodLabel.trim()) return;
    onAddPaymentMethod(account.id, {
      type: methodType,
      label: methodLabel.trim(),
      details: methodDetails.trim() || `${methodType} payment method`,
      isPrimary: account.paymentMethods.length === 0,
    });
    setMethodLabel('');
    setMethodDetails('');
    setAddMethodOpen(false);
    notify('Payment method saved');
  };

  const handleTaxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gstDraft.trim()) return;
    onVerifyTaxInfo(account.id, gstDraft);
    setTaxModalOpen(false);
    notify('Tax information saved');
  };

  const handleBusinessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateBusinessInfo(account.id, bizDraft);
    setBusinessModalOpen(false);
    notify('Business info updated');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#1a2831] text-white relative animate-[slideInRight_340ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Crisp White Header matching reference video */}
      <header className="shrink-0 h-[3.1875rem] px-[0.75rem] bg-white text-[#1c1e21] flex items-center gap-[0.75rem] border-b border-[#e4e6eb]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-[2.25rem] h-[2.25rem] -ml-1 rounded-full flex items-center justify-center hover:bg-black/5"
        >
          <ChevronLeft className="w-[1.375rem] h-[1.375rem] stroke-[1.9]" />
        </button>
        <h1 className="text-[1.0625rem] font-medium tracking-tight">Billing and payments</h1>
      </header>

      {/* Brief Shimmer Skeleton matching reference video */}
      {skeletonLoading ? (
        <div className="flex-1 px-[1rem] py-[1.25rem] space-y-[0.875rem]">
          <div className="h-[7px] w-[78%] rounded-full bg-[#3d4d57] animate-pulse" />
          <div className="h-[7px] w-[30%] rounded-full bg-[#3d4d57] animate-pulse" />
          <div className="h-[7px] w-[42%] rounded-full bg-[#3d4d57] animate-pulse" />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-[1rem] py-[1rem] space-y-[1.25rem] no-scrollbar animate-[fadeIn_240ms_ease-out]">
        {/* Verify Tax Info Banner */}
        {!account.taxBannerDismissed && !account.taxVerified && (
          <div className="bg-[#2b3a43] rounded-[2px] p-[1rem] relative">
            <button
              type="button"
              onClick={() => onDismissTaxBanner(account.id)}
              aria-label="Dismiss tax verification banner"
              className="absolute top-[0.625rem] right-[0.625rem] w-[2rem] h-[2rem] rounded-full flex items-center justify-center text-[#b7c8d0] hover:bg-white/10"
            >
              <X className="w-[1rem] h-[1rem]" />
            </button>
            <h2 className="text-[0.96875rem] font-bold text-white pr-[2rem]">Verify your tax info</h2>
            <p className="text-[0.8125rem] text-[#c3d3db] mt-[0.25rem] leading-snug">
              Submit your GST Number to confirm that you&apos;re a registered taxpayer. We need this
              info to comply with local tax regulations.
            </p>
            <button
              type="button"
              onClick={() => {
                setGstDraft(account.gstNumber);
                setTaxModalOpen(true);
              }}
              className="mt-[0.875rem] w-full h-[2.5rem] rounded-[3px] bg-[#1676f4] hover:bg-[#156be0] text-white text-[0.90625rem] font-medium transition-colors"
            >
              Verify tax info
            </button>
          </div>
        )}

        {/* Your account */}
        <div className="border-t border-[#253742] pt-[1rem]">
          <h2 className="text-[1rem] font-bold text-white">Your account</h2>
          <p className="text-[0.875rem] text-[#9eb2bc] mt-[0.25rem] tabular-nums">
            {account.name} ({account.id})
          </p>
        </div>

        {/* Available funds */}
        <div className="border-t border-[#253742] pt-[1rem]">
          <h2 className="text-[1rem] font-bold text-white">Available funds</h2>
          <p className="text-[0.8125rem] text-[#9eb2bc] mt-[0.25rem] leading-snug">
            We&apos;ll deduct funds about once a day when you run ads. If funds run out, your ads
            will be paused.
          </p>

          <button
            type="button"
            onClick={onOpenPaymentActivity}
            className="w-full py-[0.75rem] flex items-center justify-between text-left"
          >
            <span className="text-[1.4375rem] font-bold text-white tabular-nums">
              {formatMoney(account.availableFunds, account.currency, { spaceAfterSymbol: true })}
            </span>
            <ChevronRight className="w-[1.25rem] h-[1.25rem] text-[#9eb2bc]" />
          </button>

          {autoSettleLabel && account.availableFunds > 0 && (
            <p className="text-[0.75rem] text-[#9eb2bc] mb-[0.625rem] leading-snug">
              {autoSettleLabel}
            </p>
          )}

          {account.availableFunds > 0 && onPayRemainingBalance ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPayDateMode('today');
                  setPayCustomDateISO(getLocalDateISO(0));
                  setPayAmount(account.availableFunds.toFixed(2));
                  setPaySheetOpen(true);
                }}
                className="w-full h-[2.5rem] rounded-[3px] bg-[#1676f4] hover:bg-[#156be0] text-white text-[0.875rem] font-medium transition-colors"
              >
                Pay remaining
              </button>
              <button
                type="button"
                onClick={() => {
                  setFundsMethod(account.paymentMethods[0]?.label || 'Manual payment');
                  setAddFundsOpen(true);
                }}
                className="w-full h-[2.5rem] rounded-[3px] border border-[#4c626d] hover:bg-white/5 text-white text-[0.875rem] font-medium transition-colors"
              >
                Add funds
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFundsMethod(account.paymentMethods[0]?.label || 'Manual payment');
                setAddFundsOpen(true);
              }}
              className="w-full h-[2.5rem] rounded-[3px] border border-[#4c626d] hover:bg-white/5 text-white text-[0.875rem] font-medium transition-colors"
            >
              Add funds
            </button>
          )}
        </div>

        {/* Payment methods */}
        <div className="border-t border-[#253742] pt-4">
          <h2 className="text-[1rem] font-bold text-white">Payment methods</h2>
          {account.paymentMethods.length === 0 ? (
            <p className="text-[0.875rem] text-[#9eb2bc] mt-1.5 mb-3.5">
              You haven&apos;t added any payment methods.
            </p>
          ) : (
            <div className="mt-2.5 mb-3.5 space-y-2">
              {account.paymentMethods.map((pm) => (
                <div
                  key={pm.id}
                  className="p-3 rounded-[4px] bg-[#2a3b45] border border-[#3a4f5b] flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-[0.875rem] font-medium text-white">
                      {pm.label}
                      {pm.isPrimary && (
                        <span className="ml-2 text-[0.6875rem] font-medium text-[#60a5fa]">Primary</span>
                      )}
                    </div>
                    <div className="text-[0.75rem] text-[#9eb2bc] mt-0.5">
                      {pm.type} · {pm.details}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemovePaymentMethod(account.id, pm.id)}
                    aria-label={`Remove ${pm.label}`}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#9eb2bc] hover:text-white hover:bg-white/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setAddMethodOpen(true)}
            className="w-full h-[2.5rem] rounded-[3px] border border-[#4c626d] hover:bg-white/5 text-white text-[0.875rem] font-medium transition-colors"
          >
            Add payment method
          </button>
        </div>

        {/* Payment activity */}
        <button
          type="button"
          onClick={onOpenPaymentActivity}
          className="w-full border-t border-[#253742] pt-4 pb-1 flex items-center justify-between text-left"
        >
          <div>
            <h2 className="text-[1rem] font-bold text-white">Payment activity</h2>
            <p className="text-[0.8125rem] text-[#9eb2bc] mt-0.5">
              Statements, recent and pending charges
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#9eb2bc] shrink-0" />
        </button>

        {/* Business info */}
        <button
          type="button"
          onClick={() => {
            setBizDraft({
              businessName: account.businessName,
              billingAddress: account.billingAddress,
              cityState: account.cityState,
              country: account.country,
            });
            setBusinessModalOpen(true);
          }}
          className="w-full border-t border-[#253742] pt-4 pb-1 flex items-center justify-between text-left"
        >
          <div>
            <h2 className="text-[1rem] font-bold text-white">Business info</h2>
            <p className="text-[0.8125rem] text-[#9eb2bc] mt-0.5">
              {account.businessName} · {account.billingAddress}
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#9eb2bc] shrink-0" />
        </button>

        {/* Tax info */}
        <button
          type="button"
          onClick={() => {
            setGstDraft(account.gstNumber);
            setTaxModalOpen(true);
          }}
          className="w-full border-t border-[#253742] pt-4 pb-4 flex items-center justify-between text-left"
        >
          <div>
            <h2 className="text-[1rem] font-bold text-white">Tax info</h2>
            <p className="text-[0.8125rem] text-[#9eb2bc] mt-0.5 tabular-nums">
              {account.taxVerified
                ? `GST Number: ${account.gstNumber}`
                : 'Add GST or taxpayer registration number'}
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#9eb2bc] shrink-0" />
        </button>
      </div>
      )}

      {feedbackToast && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold shadow-lg z-30 whitespace-nowrap">
          {feedbackToast}
        </div>
      )}

      {/* Add Funds Sheet */}
      <BottomSheet open={addFundsOpen} onClose={() => setAddFundsOpen(false)} title="Add funds" dark>
        <form onSubmit={handleAddFundsSubmit} className="px-5 py-2 space-y-4">
          <p className="text-[12px] text-[#9eb2bc]">
            Adds prepaid funds to <strong>{account.name}</strong> and records a separate{' '}
            <strong>Funded</strong> entry in Payment activity.
          </p>
          <div>
            <label className="block text-[13px] font-semibold text-white mb-1.5">
              Amount ({account.currency})
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9eb2bc] font-bold">
                {sym}
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                value={fundsAmount}
                onChange={(e) => setFundsAmount(e.target.value)}
                className="w-full h-11 pl-8 pr-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[16px] font-bold tabular-nums focus:outline-none focus:border-[#1877f2]"
                required
              />
            </div>
            <div className="flex gap-2 mt-2">
              {['500', '1000', '5000', '15400'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFundsAmount(preset)}
                  className="px-2.5 py-1 rounded-md bg-[#243943] text-[12px] font-semibold text-[#cbd5db] hover:bg-[#2d4652] tabular-nums"
                >
                  +{sym}{preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-white mb-1.5">
              Payment method
            </label>
            <select
              value={fundsMethod}
              onChange={(e) => setFundsMethod(e.target.value)}
              className="w-full h-11 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
            >
              <option value="Manual payment">Manual payment</option>
              <option value="UPI">UPI</option>
              <option value="NetBanking">NetBanking</option>
              {account.paymentMethods.map((pm) => (
                <option key={pm.id} value={pm.label}>
                  {pm.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] text-white font-semibold text-[14px]"
          >
            Add funds
          </button>
        </form>
      </BottomSheet>

      {/* Pay Remaining Balance Sheet */}
      <BottomSheet
        open={paySheetOpen}
        onClose={() => setPaySheetOpen(false)}
        title="Pay remaining balance"
        dark
      >
        <form onSubmit={handlePayRemainingSubmit} className="px-5 py-2 space-y-4">
          <p className="text-[12px] text-[#9eb2bc] leading-snug">
            Moves prepaid balance into ad spend on your chosen date and records a{' '}
            <strong>Paid</strong> bill in Payment activity.
          </p>

          <div>
            <label className="block text-[13px] font-semibold text-white mb-1.5">
              Select payment date
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'yesterday', label: 'Yesterday' },
                  { id: 'today', label: 'Today' },
                  { id: 'custom', label: 'Custom date' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPayDateMode(opt.id);
                    if (opt.id === 'custom' && !payCustomDateISO) {
                      setPayCustomDateISO(getLocalDateISO(0));
                    }
                  }}
                  className={`h-10 rounded-lg text-[12.5px] font-semibold border transition-colors ${
                    payDateMode === opt.id
                      ? 'bg-[#1877f2] border-[#1877f2] text-white'
                      : 'bg-[#132229] border-[#3a515c] text-[#cbd5db] hover:bg-[#1d323b]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {payDateMode === 'custom' && (
              <input
                type="date"
                value={payCustomDateISO}
                onChange={(e) => setPayCustomDateISO(e.target.value)}
                className="mt-2.5 w-full h-11 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px] focus:outline-none focus:border-[#1877f2]"
                required
              />
            )}
            <p className="text-[11.5px] text-[#9eb2bc] mt-1.5">
              Selected date:{' '}
              <strong className="text-white">{formatShortDateFromISO(resolvedPayDateISO)}</strong>
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[13px] font-semibold text-white">
                Amount to pay ({account.currency})
              </label>
              <button
                type="button"
                onClick={() => setPayAmount(account.availableFunds.toFixed(2))}
                className="text-[11.5px] font-semibold text-[#60a5fa] hover:underline"
              >
                Full ({formatMoney(account.availableFunds, account.currency)})
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9eb2bc] font-bold">
                {sym}
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={account.availableFunds}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full h-11 pl-8 pr-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[16px] font-bold tabular-nums focus:outline-none focus:border-[#1877f2]"
                required
              />
            </div>
          </div>

          <div className="rounded-lg bg-[#132229] border border-[#2d444f] px-3.5 py-2.5 space-y-1 text-[12px]">
            <div className="flex items-center justify-between text-[#9eb2bc]">
              <span>Ad spend (excl. GST)</span>
              <span className="tabular-nums text-white font-medium">
                {formatMoney(paySubtotal, account.currency)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#9eb2bc]">
              <span>GST (18%)</span>
              <span className="tabular-nums text-white font-medium">
                {formatMoney(payTax, account.currency)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-[#263a44] text-white font-semibold">
              <span>Total Paid</span>
              <span className="tabular-nums">
                {formatMoney(parsedPayAmount, account.currency)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={parsedPayAmount <= 0}
            className="w-full h-11 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] disabled:opacity-50 text-white font-semibold text-[14px]"
          >
            Pay {formatMoney(parsedPayAmount, account.currency)} on{' '}
            {formatShortDateFromISO(resolvedPayDateISO)}
          </button>
        </form>
      </BottomSheet>

      {/* Add Payment Method Sheet */}
      <BottomSheet
        open={addMethodOpen}
        onClose={() => setAddMethodOpen(false)}
        title="Add payment method"
        dark
      >
        <form onSubmit={handleAddMethodSubmit} className="px-5 py-2 space-y-3.5">
          <div>
            <label className="block text-[12px] text-[#9eb2bc] mb-1">Method type</label>
            <div className="grid grid-cols-3 gap-2">
              {(['UPI', 'Card', 'NetBanking'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMethodType(t)}
                  className={`h-9 rounded-lg text-[13px] font-semibold border ${
                    methodType === t
                      ? 'bg-[#1877f2] border-[#1877f2] text-white'
                      : 'bg-[#132229] border-[#3a515c] text-[#cbd5db]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[12px] text-[#9eb2bc] mb-1">
              {methodType === 'UPI'
                ? 'UPI ID'
                : methodType === 'Card'
                  ? 'Card label (e.g. Visa •••• 1234)'
                  : 'Bank name'}
            </label>
            <input
              type="text"
              value={methodLabel}
              onChange={(e) => setMethodLabel(e.target.value)}
              placeholder={
                methodType === 'UPI'
                  ? 'name@okaxis'
                  : methodType === 'Card'
                    ? 'HDFC Visa •••• 4421'
                    : 'State Bank of India'
              }
              className="w-full h-10 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
              required
            />
          </div>
          <div>
            <label className="block text-[12px] text-[#9eb2bc] mb-1">Details (optional)</label>
            <input
              type="text"
              value={methodDetails}
              onChange={(e) => setMethodDetails(e.target.value)}
              placeholder={methodType === 'Card' ? 'Expires 10/2029' : 'Instant verification'}
              className="w-full h-10 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-lg bg-[#1877f2] text-white font-semibold text-[14px]"
          >
            Save payment method
          </button>
        </form>
      </BottomSheet>

      {/* Tax Info Sheet */}
      <BottomSheet
        open={taxModalOpen}
        onClose={() => setTaxModalOpen(false)}
        title="Tax information"
        dark
      >
        <form onSubmit={handleTaxSubmit} className="px-5 py-2 space-y-3.5">
          <div>
            <label className="block text-[12px] text-[#9eb2bc] mb-1">
              GST / Tax Registration Number
            </label>
            <input
              type="text"
              value={gstDraft}
              onChange={(e) => setGstDraft(e.target.value)}
              placeholder="e.g. 09AABCU9603R1ZM"
              className="w-full h-11 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px] uppercase tabular-nums"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-lg bg-[#1877f2] text-white font-semibold text-[14px]"
          >
            Save tax info
          </button>
        </form>
      </BottomSheet>

      {/* Business Info Sheet */}
      <BottomSheet
        open={businessModalOpen}
        onClose={() => setBusinessModalOpen(false)}
        title="Business information"
        dark
      >
        <form onSubmit={handleBusinessSubmit} className="px-5 py-2 space-y-3">
          <div>
            <label className="block text-[12px] text-[#9eb2bc] mb-1">Business name</label>
            <input
              type="text"
              value={bizDraft.businessName}
              onChange={(e) => setBizDraft((d) => ({ ...d, businessName: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
              required
            />
          </div>
          <div>
            <label className="block text-[12px] text-[#9eb2bc] mb-1">Billing address</label>
            <input
              type="text"
              value={bizDraft.billingAddress}
              onChange={(e) => setBizDraft((d) => ({ ...d, billingAddress: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] text-[#9eb2bc] mb-1">City / State</label>
              <input
                type="text"
                value={bizDraft.cityState}
                onChange={(e) => setBizDraft((d) => ({ ...d, cityState: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#9eb2bc] mb-1">Country</label>
              <input
                type="text"
                value={bizDraft.country}
                onChange={(e) => setBizDraft((d) => ({ ...d, country: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#132229] border border-[#3a515c] text-white text-[14px]"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-lg bg-[#1877f2] text-white font-semibold text-[14px]"
          >
            Save business info
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
