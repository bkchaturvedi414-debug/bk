import React, { useEffect, useRef, useState } from 'react';
import { LogOut, Plus, Search, Settings, X } from 'lucide-react';
import type { AdAccount, Campaign, CurrencyCode } from '../types/ads';
import { BottomSheet } from './BottomSheet';
import { CardOutlineIcon, FloatingSwirlButton } from './MetaIcons';

interface SelectAccountScreenProps {
  currentAccount: AdAccount;
  campaigns: Campaign[];
  onClose: () => void;
  onOpenBillingForAccount: (accountId: string) => void;
  onLogout: () => void;
  onCreateAccount: (input: {
    username: string;
    name: string;
    currency: CurrencyCode;
    availableFunds: number;
    businessName: string;
    billingAddress: string;
  }) => { ok: true; account: AdAccount } | { ok: false; error: string };
  onRenameAccountId?: (
    oldId: string,
    newId: string
  ) => { ok: true; newId: string } | { ok: false; error: string };
}

export const SelectAccountScreen: React.FC<SelectAccountScreenProps> = ({
  currentAccount,
  campaigns,
  onClose,
  onOpenBillingForAccount,
  onLogout,
  onCreateAccount,
  onRenameAccountId,
}) => {
  const [query, setQuery] = useState('');
  const [loadingSpinner, setLoadingSpinner] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [idEditOpen, setIdEditOpen] = useState(false);
  const [idDraft, setIdDraft] = useState('');
  const [idEditError, setIdEditError] = useState<string | null>(null);
  const idTapCountRef = useRef(0);
  const idTapTimerRef = useRef<number | null>(null);
  const idPressTimerRef = useRef<number | null>(null);

  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('INR');
  const [newFunds, setNewFunds] = useState('1000');
  const [newBiz, setNewBiz] = useState('');
  const [newAddress, setNewAddress] = useState('UP');

  // Smooth Meta circular spinner matching reference video
  useEffect(() => {
    const t = setTimeout(() => setLoadingSpinner(false), 800);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    return () => {
      if (idTapTimerRef.current) window.clearTimeout(idTapTimerRef.current);
      if (idPressTimerRef.current) window.clearTimeout(idPressTimerRef.current);
    };
  }, []);

  const resetIdEditor = () => {
    setIdEditOpen(false);
    setIdEditError(null);
    idTapCountRef.current = 0;
    if (idTapTimerRef.current) {
      window.clearTimeout(idTapTimerRef.current);
      idTapTimerRef.current = null;
    }
    if (idPressTimerRef.current) {
      window.clearTimeout(idPressTimerRef.current);
      idPressTimerRef.current = null;
    }
  };

  const openHiddenIdEditor = () => {
    if (!onRenameAccountId || idEditOpen) return;
    idTapCountRef.current = 0;
    setIdDraft(currentAccount.id);
    setIdEditError(null);
    setIdEditOpen(true);
  };

  const handleSecretIdTap = () => {
    if (!onRenameAccountId || idEditOpen) return;
    idTapCountRef.current += 1;
    if (idTapTimerRef.current) window.clearTimeout(idTapTimerRef.current);
    if (idTapCountRef.current >= 3) {
      openHiddenIdEditor();
      return;
    }
    idTapTimerRef.current = window.setTimeout(() => {
      idTapCountRef.current = 0;
    }, 1400);
  };

  const handleSecretIdPressStart = () => {
    if (!onRenameAccountId || idEditOpen) return;
    if (idPressTimerRef.current) window.clearTimeout(idPressTimerRef.current);
    idPressTimerRef.current = window.setTimeout(() => {
      openHiddenIdEditor();
    }, 700);
  };

  const handleSecretIdPressEnd = () => {
    if (idPressTimerRef.current) {
      window.clearTimeout(idPressTimerRef.current);
      idPressTimerRef.current = null;
    }
  };

  const handleSaveAccountId = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRenameAccountId) return;
    setIdEditError(null);
    const res = onRenameAccountId(currentAccount.id, idDraft);
    if (!res.ok) {
      setIdEditError(res.error);
      return;
    }
    resetIdEditor();
  };

  // Only show the single currently logged-in account
  const q = query.trim().toLowerCase();
  const matchesQuery =
    !q ||
    currentAccount.name.toLowerCase().includes(q) ||
    currentAccount.username.toLowerCase().includes(q) ||
    currentAccount.id.includes(q);

  const activeCount = campaigns.filter(
    (c) => c.accountId === currentAccount.id && c.status === 'Active'
  ).length;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!newName.trim() || !newUsername.trim()) return;
    const res = onCreateAccount({
      username: newUsername,
      name: newName,
      currency: newCurrency,
      availableFunds: Number(newFunds) || 0,
      businessName: newBiz,
      billingAddress: newAddress,
    });
    if (!res.ok) {
      setCreateError(res.error);
      return;
    }
    setNewUsername('');
    setNewName('');
    setNewBiz('');
    setNewAddress('UP');
    setCreateOpen(false);
    onClose();
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white text-[#1c1e21] relative animate-[slideInRight_340ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Top Bar matching reference video */}
      <header className="shrink-0 h-[3.125rem] px-[0.75rem] flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account selector"
          className="w-[2.25rem] h-[2.25rem] rounded-full flex items-center justify-center hover:bg-black/5"
        >
          <X className="w-[1.25rem] h-[1.25rem] stroke-[1.8]" />
        </button>

        <h1 className="text-[1.125rem] font-medium tracking-tight">Select account</h1>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Account settings"
          className="w-[2.25rem] h-[2.25rem] rounded-full flex items-center justify-center hover:bg-black/5"
        >
          <Settings className="w-[1.25rem] h-[1.25rem] stroke-[1.8]" />
        </button>
      </header>

      {/* Search Accounts Pill Input */}
      <div className="px-[1rem] pb-[0.75rem]">
        <div className="h-[2.625rem] rounded-full border border-[#d0d5dd] bg-white px-[0.875rem] flex items-center gap-[0.625rem] focus-within:border-[#1877f2]">
          <Search className="w-[1rem] h-[1rem] text-[#65676b] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search accounts"
            className="w-full text-[0.9375rem] text-[#1c1e21] placeholder:text-[#65676b] focus:outline-none bg-transparent"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="text-[#65676b]"
            >
              <X className="w-[1rem] h-[1rem]" />
            </button>
          )}
        </div>
      </div>

      {/* Single Active Account View (ek hi account ek baar me) */}
      <div className="flex-1 overflow-y-auto pb-[5rem] no-scrollbar">
        {!matchesQuery ? (
          <div className="py-[2.5rem] text-center text-[0.875rem] text-[#65676b]">
            No accounts match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="mx-[0.875rem] px-[0.875rem] py-[0.875rem] bg-[#e7effd] rounded-[2px]">
            <button type="button" onClick={onClose} className="w-full text-left">
              <div className="pl-[1.75rem]">
                <div className="text-[0.9375rem] font-medium text-[#1c1e21] leading-snug">
                  {currentAccount.name}
                </div>
                <div className="text-[0.875rem] text-[#4b4f56] tabular-nums mt-[0.125rem]">
                  {currentAccount.id} · {currentAccount.currency}
                </div>
              </div>

              <div className="flex items-center gap-[0.625rem] mt-[0.375rem]">
                <div className="w-[1.125rem] h-[1.125rem] rounded-full border-2 border-[#1c1e21] flex items-center justify-center shrink-0">
                  <div className="w-[0.625rem] h-[0.625rem] rounded-full bg-[#1c1e21]" />
                </div>

                <div className="flex items-center gap-[0.375rem] text-[0.78125rem] text-[#65676b] bg-white px-[0.5rem] py-[0.125rem] rounded-[3px] border border-black/[0.04]">
                  <span
                    className={`w-[0.375rem] h-[0.375rem] rounded-full ${
                      activeCount > 0 ? 'bg-[#198754]' : 'bg-[#8a8d91]'
                    }`}
                  />
                  <span className="tabular-nums">
                    {activeCount} active {activeCount === 1 ? 'campaign' : 'campaigns'}
                  </span>
                </div>
              </div>
            </button>

            <div className="pl-[1.75rem] mt-[0.75rem]">
              <button
                type="button"
                onClick={() => onOpenBillingForAccount(currentAccount.id)}
                className="w-full h-[2.4375rem] rounded-[3px] bg-white hover:bg-[#f8f9fa] border border-[#dce1e7] flex items-center justify-center gap-[0.5rem] text-[0.875rem] font-medium text-[#1c1e21] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors"
              >
                <CardOutlineIcon className="w-[1.0625rem] h-[1.0625rem] text-[#4b4f56]" />
                <span>Billing &amp; payments</span>
              </button>
            </div>
          </div>
        )}

        {/* Loading indicator matching reference video */}
        <div
          className={`py-[2rem] flex justify-center transition-opacity duration-200 ${
            loadingSpinner ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          aria-hidden={!loadingSpinner}
        >
          <div
            className={`w-[1.375rem] h-[1.375rem] rounded-full border-[2px] border-[#e4e6eb] border-t-[#1868db] ${
              loadingSpinner ? 'animate-spin' : ''
            }`}
          />
        </div>
      </div>

      {/* Floating Swirl Button */}
      <FloatingSwirlButton
        onClick={() => setSettingsOpen(true)}
        ariaLabel="Account summary and options"
        positionClass="right-3.5 bottom-4"
      />

      {/* Account Settings / Login-Logout Sheet */}
      <BottomSheet
        open={settingsOpen}
        onClose={() => {
          resetIdEditor();
          setSettingsOpen(false);
        }}
        title="Account & Login"
      >
        <div className="px-4 py-2 space-y-2.5">
          <div className="p-3.5 rounded-xl bg-[#f4f7fc] text-[13px] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#1c1e21]">{currentAccount.name}</span>
              <span className="text-[12px] font-medium text-[#1877f2]">
                @{currentAccount.username}
              </span>
            </div>
            <div
              onClick={handleSecretIdTap}
              onPointerDown={handleSecretIdPressStart}
              onPointerUp={handleSecretIdPressEnd}
              onPointerLeave={handleSecretIdPressEnd}
              onPointerCancel={handleSecretIdPressEnd}
              className="text-[#65676b] tabular-nums select-none"
            >
              Account ID: {currentAccount.id} · {currentAccount.currency}
            </div>
            {idEditOpen && (
              <form
                onSubmit={handleSaveAccountId}
                className="pt-2 mt-1.5 border-t border-[#dce4f0] space-y-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={idDraft}
                  onChange={(e) => {
                    setIdDraft(e.target.value.replace(/[^\d\s]/g, ''));
                    if (idEditError) setIdEditError(null);
                  }}
                  placeholder="Enter new Account ID"
                  autoFocus
                  className="w-full h-9 px-2.5 rounded-lg border border-[#b6d4fe] bg-white text-[13px] text-[#1c1e21] tabular-nums"
                />
                {idEditError && (
                  <div className="text-[11.5px] text-[#b42318]">{idEditError}</div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 h-8 rounded-lg bg-[#1877f2] text-white text-[12.5px] font-medium"
                  >
                    Save ID
                  </button>
                  <button
                    type="button"
                    onClick={resetIdEditor}
                    className="h-8 px-3 rounded-lg border border-[#ccd0d5] bg-white text-[#4b4f56] text-[12.5px] font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              resetIdEditor();
              setSettingsOpen(false);
              onOpenBillingForAccount(currentAccount.id);
            }}
            className="w-full h-11 px-4 rounded-xl bg-[#f4f6f9] text-[#1c1e21] text-[14px] font-medium flex items-center gap-2.5"
          >
            <CardOutlineIcon className="w-4 h-4 text-[#4b4f56]" />
            <span>Open Billing &amp; payments</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetIdEditor();
              setSettingsOpen(false);
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="w-full h-11 px-4 rounded-xl bg-[#e7f3ff] text-[#1877f2] text-[14px] font-medium flex items-center gap-2.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create new account</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetIdEditor();
              setSettingsOpen(false);
              onLogout();
            }}
            className="w-full h-11 px-4 rounded-xl bg-[#fee4e2]/70 text-[#b42318] text-[14px] font-medium flex items-center gap-2.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Log out / Login with username</span>
          </button>
        </div>
      </BottomSheet>

      {/* Create New Account Sheet */}
      <BottomSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create new account"
      >
        <form onSubmit={handleCreateSubmit} className="px-5 py-2 space-y-3">
          {createError && (
            <div className="p-2.5 rounded-lg bg-[#fee4e2] text-[#b42318] text-[12px]">
              {createError}
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-[#65676b] mb-1">
              Username (for login later)
            </label>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="e.g. studio_north"
              autoCapitalize="none"
              autoCorrect="off"
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
              required
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#65676b] mb-1">
              Account name
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Studio North"
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#65676b] mb-1">Currency</label>
              <select
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] bg-white"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#65676b] mb-1">
                Initial balance
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={newFunds}
                onChange={(e) => setNewFunds(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#65676b] mb-1">
                Business name
              </label>
              <input
                type="text"
                value={newBiz}
                onChange={(e) => setNewBiz(e.target.value)}
                placeholder="Optional"
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#65676b] mb-1">
                Billing state
              </label>
              <input
                type="text"
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                placeholder="e.g. UP"
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
              />
            </div>
          </div>
          <p className="text-[11.5px] text-[#65676b]">
            Generates a brand-new unique Account ID &amp; separate Transaction IDs. Your old account stays saved under its username.
          </p>
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px]"
          >
            Create ad account
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
