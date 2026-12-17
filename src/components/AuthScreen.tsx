import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Cloud, CloudOff, LogIn, RefreshCw, UserPlus } from 'lucide-react';
import type { AdAccount, CurrencyCode } from '../types/ads';
import { MetaSwirlLogo } from './MetaIcons';

interface CloudUserInfo {
  uid: string;
  email: string;
  displayName: string;
}

interface AuthScreenProps {
  savedAccounts: AdAccount[];
  cloudUser: CloudUserInfo | null;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  cloudError: string | null;
  onConnectGoogle: () => Promise<{ ok: true } | { ok: false; error: string }>;
  onDisconnectGoogle: () => Promise<void>;
  onLoginByUsername: (
    username: string
  ) => { ok: true; account: AdAccount } | { ok: false; error: string };
  onCreateAccount: (input: {
    username: string;
    name: string;
    currency: CurrencyCode;
    availableFunds: number;
    businessName: string;
    billingAddress: string;
  }) => { ok: true; account: AdAccount } | { ok: false; error: string };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  savedAccounts,
  cloudUser,
  cloudSyncStatus,
  cloudError,
  onConnectGoogle,
  onDisconnectGoogle,
  onLoginByUsername,
  onCreateAccount,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [usernameInput, setUsernameInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('INR');
  const [newFunds, setNewFunds] = useState('1000');
  const [newBiz, setNewBiz] = useState('');
  const [newAddress, setNewAddress] = useState('UP');

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = onLoginByUsername(usernameInput);
    if (!res.ok) {
      setErrorMsg(res.error);
    }
  };

  const handleSignup = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = onCreateAccount({
      username: newUsername,
      name: newName,
      currency: newCurrency,
      availableFunds: Math.max(0, Number(newFunds) || 0),
      businessName: newBiz,
      billingAddress: newAddress,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto px-5 py-6 justify-between no-scrollbar">
      <div className="space-y-6 my-auto">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div
            style={{ background: 'linear-gradient(145deg, #ffffff 0%, #f6f7fb 100%)' }}
            className="w-[64px] h-[64px] rounded-full border border-[#e2e4ec] shadow-[0_6px_18px_rgba(16,24,40,0.14),0_2px_6px_rgba(16,24,40,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)] flex items-center justify-center mb-3"
          >
            <MetaSwirlLogo size={39} />
          </div>
          <h1 className="text-[21px] font-medium text-[#1c1e21]">Ads Manager</h1>
          <p className="text-[13px] text-[#65676b] mt-1">
            {mode === 'login'
              ? 'Enter your username to open your saved ad account'
              : 'Create a new account with its own unique ID & billing'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-[10px] bg-white/80 border border-[#dce1e7]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-[8px] text-[13.5px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
              mode === 'login' ? 'bg-[#e3effd] text-[#1464d6]' : 'text-[#65676b]'
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>Login</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-[8px] text-[13.5px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
              mode === 'signup' ? 'bg-[#e3effd] text-[#1464d6]' : 'text-[#65676b]'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Create account</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-[10px] bg-[#fee4e2] border border-[#fecdca] text-[#b42318] text-[13px]">
            {errorMsg}
          </div>
        )}

        {mode === 'login' ? (
          <form
            onSubmit={handleLogin}
            className="bg-white rounded-[12px] border border-black/[0.05] p-4 shadow-[0_1px_4px_rgba(16,24,40,0.08)] space-y-4"
          >
            <div>
              <label className="block text-[12.5px] font-medium text-[#4b4f56] mb-1.5">
                Username or Ad Account ID
              </label>
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="e.g. asthetic"
                autoCapitalize="none"
                autoCorrect="off"
                className="w-full h-11 px-3.5 rounded-[8px] border border-[#ccd0d5] text-[15px] text-[#1c1e21] focus:outline-none focus:border-[#1877f2]"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-[8px] bg-[#1877f2] hover:bg-[#166fe5] text-white font-medium text-[15px] flex items-center justify-center gap-2 transition-colors"
            >
              <span>Log in to account</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {savedAccounts.length > 0 && (
              <div className="pt-2 border-t border-[#eef0f3]">
                <div className="text-[11.5px] font-medium text-[#65676b] mb-2">
                  Saved usernames ({savedAccounts.length}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        onLoginByUsername(acc.username);
                      }}
                      className="px-3 py-1.5 rounded-[8px] bg-[#f4f7fc] hover:bg-[#e3effd] border border-[#dce4f0] text-[12.5px] text-[#1c1e21] flex items-center gap-1.5"
                    >
                      <span className="font-medium">@{acc.username}</span>
                      <span className="text-[#65676b] text-[11px] tabular-nums">
                        · {acc.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        ) : (
          <form
            onSubmit={handleSignup}
            className="bg-white rounded-[12px] border border-black/[0.05] p-4 shadow-[0_1px_4px_rgba(16,24,40,0.08)] space-y-3"
          >
            <div>
              <label className="block text-[12px] font-medium text-[#4b4f56] mb-1">
                Username (used to login anytime)
              </label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="e.g. rohit_ads"
                autoCapitalize="none"
                autoCorrect="off"
                className="w-full h-10 px-3 rounded-[8px] border border-[#ccd0d5] text-[14px] focus:outline-none focus:border-[#1877f2]"
                required
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#4b4f56] mb-1">
                Ad account display name
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Rohit Studio"
                className="w-full h-10 px-3 rounded-[8px] border border-[#ccd0d5] text-[14px] focus:outline-none focus:border-[#1877f2]"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[12px] font-medium text-[#4b4f56] mb-1">Currency</label>
                <select
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                  className="w-full h-10 px-3 rounded-[8px] border border-[#ccd0d5] text-[14px] bg-white"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[12px] font-medium text-[#4b4f56] mb-1 truncate">
                  Starting funds
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newFunds}
                  onChange={(e) => setNewFunds(e.target.value)}
                  className="w-full h-10 px-3 rounded-[8px] border border-[#ccd0d5] text-[14px] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[12px] font-medium text-[#4b4f56] mb-1 truncate">
                  Business name
                </label>
                <input
                  type="text"
                  value={newBiz}
                  onChange={(e) => setNewBiz(e.target.value)}
                  placeholder="Optional"
                  className="w-full h-10 px-3 rounded-[8px] border border-[#ccd0d5] text-[14px]"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[12px] font-medium text-[#4b4f56] mb-1 truncate">
                  Billing state
                </label>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="e.g. UP"
                  className="w-full h-10 px-3 rounded-[8px] border border-[#ccd0d5] text-[14px]"
                />
              </div>
            </div>

            <p className="text-[11.5px] text-[#65676b]">
              A new unique 13-digit Ad Account ID and separate Transaction IDs are generated automatically.
            </p>

            <button
              type="submit"
              className="w-full h-11 rounded-[8px] bg-[#106840] hover:bg-[#0d5836] text-white font-medium text-[14.5px]"
            >
              Create account &amp; enter
            </button>
          </form>
        )}

        {/* Permanent Cloud Save Card */}
        <div className="bg-white rounded-[12px] border border-black/[0.05] p-3.5 shadow-[0_1px_4px_rgba(16,24,40,0.06)] space-y-2.5">
          {cloudUser ? (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#e6f4ea] text-[#147a47] flex items-center justify-center shrink-0">
                  {cloudSyncStatus === 'syncing' ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[#1c1e21] truncate">
                    Cloud Backup On
                  </div>
                  <div className="text-[11px] text-[#65676b] truncate">
                    {cloudUser.email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void onDisconnectGoogle();
                }}
                className="px-2.5 py-1.5 rounded-[7px] bg-[#f4f6f9] hover:bg-[#e8ecf2] text-[#4b4f56] text-[11.5px] font-medium shrink-0 flex items-center gap-1"
              >
                <CloudOff className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#e7f3ff] text-[#1464d6] flex items-center justify-center shrink-0 mt-0.5">
                  <Cloud className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[#1c1e21]">
                    Permanent Cloud Save
                  </div>
                  <p className="text-[11px] text-[#65676b] leading-snug">
                    Connect Google once so all your usernames, campaigns &amp; billing stay saved forever across browsers &amp; months.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={connectingGoogle}
                onClick={async () => {
                  setConnectingGoogle(true);
                  setErrorMsg(null);
                  const res = await onConnectGoogle();
                  setConnectingGoogle(false);
                  if (!res.ok) {
                    setErrorMsg(res.error);
                  }
                }}
                className="w-full h-9.5 rounded-[8px] bg-[#f4f7fc] hover:bg-[#e3effd] border border-[#d0def2] text-[#1464d6] text-[13px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <Cloud className="w-4 h-4" />
                <span>{connectingGoogle ? 'Connecting...' : 'Connect Google Cloud Save'}</span>
              </button>
            </div>
          )}

          {cloudError && (
            <p className="text-[11px] text-[#b42318] leading-snug">{cloudError}</p>
          )}
        </div>
      </div>
    </div>
  );
};
