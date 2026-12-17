import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AdAccount, BillingTransaction } from '../types/ads';
import { formatMoney } from '../utils/format';

interface PaymentActivityScreenProps {
  account: AdAccount;
  transactions: BillingTransaction[];
  onBack: () => void;
  onSelectTransaction: (transactionId: string) => void;
}

export const PaymentActivityScreen: React.FC<PaymentActivityScreenProps> = ({
  account,
  transactions,
  onBack,
  onSelectTransaction,
}) => {
  const [skeletonLoading, setSkeletonLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setSkeletonLoading(false), 650);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#1a2831] text-white animate-[slideInRight_340ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Crisp White Header matching Video 00:19 */}
      <header className="shrink-0 h-[3.1875rem] px-[0.75rem] bg-white text-[#1c1e21] flex items-center gap-[0.75rem] border-b border-[#e4e6eb]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to billing"
          className="w-[2.25rem] h-[2.25rem] -ml-1 rounded-full flex items-center justify-center hover:bg-black/5"
        >
          <ChevronLeft className="w-[1.375rem] h-[1.375rem] stroke-[1.9]" />
        </button>
        <h1 className="text-[1.0625rem] font-medium tracking-tight">Payment activity</h1>
      </header>

      {/* Chronological Transaction List matching reference video */}
      {skeletonLoading ? (
        <div className="flex-1 px-[1rem] py-[1.25rem] space-y-[0.875rem]">
          <div className="h-[7px] w-[60%] rounded-full bg-[#3d4d57] animate-pulse" />
          <div className="h-[7px] w-[34%] rounded-full bg-[#3d4d57] animate-pulse" />
          <div className="h-[7px] w-[46%] rounded-full bg-[#3d4d57] animate-pulse" />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-[1rem] no-scrollbar animate-[fadeIn_240ms_ease-out]">
          {transactions.length === 0 ? (
            <div className="py-[3rem] text-center text-[0.875rem] text-[#9eb2bc]">
              No transactions recorded for {account.name}.
            </div>
          ) : (
            transactions.map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onSelectTransaction(tx.id)}
                className="w-full py-[0.9375rem] border-b border-[#253742] flex items-center justify-between text-left hover:bg-white/[0.02] active:bg-white/[0.04] transition-colors"
              >
                <div>
                  <div className="text-[0.9375rem] font-medium text-white leading-snug">
                    {tx.displayDateShort}
                  </div>
                  <div className="text-[0.8125rem] text-[#9eb2bc] mt-[0.125rem]">{tx.status}</div>
                </div>

                <div className="flex items-center gap-[0.5rem] shrink-0">
                  <span className="text-[0.9375rem] font-medium text-[#e1ebef] tabular-nums">
                    {formatMoney(tx.amount, account.currency)}
                  </span>
                  <ChevronRight className="w-[1rem] h-[1rem] text-[#9eb2bc]" />
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
