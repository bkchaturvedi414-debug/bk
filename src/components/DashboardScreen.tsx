import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronRight,
  Cloud,
  CloudOff,
  HelpCircle,
  LayoutList,
  Lightbulb,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Copy,
  Edit3,
  ExternalLink,
  X,
} from 'lucide-react';
import type {
  AdAccount,
  Campaign,
  DashboardTab,
  DataSourceState,
  DateFilterKey,
  SortField,
  StatusFilterKey,
} from '../types/ads';
import {
  computeCostPerResult,
  formatMoney,
  getCurrencySymbol,
  getDateOption,
  getDateRangeOptions,
} from '../utils/format';
import { getCampaignMetricsForDate, getLocalDateISO } from '../utils/dateMetrics';

function formatShortDateFromISO(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
import { AdCreativeVisual } from './AdCreativeVisual';
import {
  ALL_STATUS_NOTIF_ICONS,
  StatusBatteryIcon,
  StatusNotifGlyph,
  StatusSignalBars,
  formatSpeedParts,
  type BatteryIconStyle,
  type DataSpeedMode,
  type DeviceBatteryState,
  type DeviceNetworkState,
  type NetworkMode,
  type SimCount,
  type SimNetworkPrefs,
  type StatusNotifIconId,
} from './AndroidShell';
import { BottomSheet } from './BottomSheet';
import { FloatingSwirlButton, MetaHomeIcon, OpportunityGaugeNavIcon } from './MetaIcons';

export type BottomNavStyle = 'classic_3' | 'gauge_3' | 'classic_4_dot' | 'gauge_4';

interface DashboardScreenProps {
  account: AdAccount;
  campaigns: Campaign[];
  allAccountCampaignsCount: number;
  activeCampaignsCount: number;
  totalAmountSpent: number;
  unreadNotificationsCount: number;
  dateFilter: DateFilterKey;
  statusFilter: StatusFilterKey;
  sortField: SortField;
  isRefreshing: boolean;
  dataSource: DataSourceState;
  activeTab: DashboardTab;
  isFullscreen: boolean;
  hideSimulatedBars: boolean;
  showAndroidSystemBars: boolean;
  batteryStyle: BatteryIconStyle;
  onChangeBatteryStyle: (style: BatteryIconStyle) => void;
  liveBattery: DeviceBatteryState;
  manualBattery: { pct: number; charging: boolean } | null;
  onChangeManualBattery: (next: { pct: number; charging: boolean } | null) => void;
  statusNotifIcons: StatusNotifIconId[];
  onChangeStatusNotifIcons: (icons: StatusNotifIconId[]) => void;
  showNotifMoreDot: boolean;
  onChangeShowNotifMoreDot: (show: boolean) => void;
  liveNetwork: DeviceNetworkState;
  simNetworkPrefs: SimNetworkPrefs;
  onChangeSimNetworkPrefs: (next: SimNetworkPrefs) => void;
  bottomNavStyle: BottomNavStyle;
  onChangeBottomNavStyle: (style: BottomNavStyle) => void;
  cloudUser: { uid: string; email: string; displayName: string } | null;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  cloudError: string | null;
  onConnectGoogle: () => Promise<{ ok: true } | { ok: false; error: string }>;
  onDisconnectGoogle: () => Promise<void>;
  onRetryCloudSync?: () => Promise<void>;
  onChangeTab: (tab: DashboardTab) => void;
  onChangeDateFilter: (key: DateFilterKey) => void;
  onChangeStatusFilter: (key: StatusFilterKey) => void;
  onChangeSortField: (sort: SortField) => void;
  onOpenSelectAccount: () => void;
  onOpenCampaignDetail: (campaignId: string) => void;
  onOpenCreateCampaign: () => void;
  onOpenEditCampaign: (campaign: Campaign) => void;
  onDuplicateCampaign: (campaignId: string) => void;
  onToggleCampaignStatus: (campaignId: string) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onOpenBilling: () => void;
  onAddFunds?: (accountId: string, amount: number, methodLabel: string) => void;
  autoSettleLabel?: string | null;
  onPayRemainingBalance?: (
    accountId: string,
    targetDateISO: string,
    amount?: number
  ) => unknown;
  onRefresh: () => void;
  onMarkNotificationsRead: () => void;
  onResetWorkspace: () => void;
  onToggleFullscreen: () => void;
  onToggleHideBars: () => void;
  onLogout: () => void;
  onEnsureMediaLoaded?: (campaign: Campaign) => Promise<boolean>;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  account,
  campaigns,
  allAccountCampaignsCount,
  activeCampaignsCount,
  totalAmountSpent,
  unreadNotificationsCount,
  dateFilter,
  statusFilter,
  sortField,
  isRefreshing,
  dataSource,
  activeTab,
  isFullscreen,
  hideSimulatedBars,
  showAndroidSystemBars,
  batteryStyle,
  onChangeBatteryStyle,
  liveBattery,
  manualBattery,
  onChangeManualBattery,
  statusNotifIcons,
  onChangeStatusNotifIcons,
  showNotifMoreDot,
  onChangeShowNotifMoreDot,
  liveNetwork,
  simNetworkPrefs,
  onChangeSimNetworkPrefs,
  bottomNavStyle,
  onChangeBottomNavStyle,
  cloudUser,
  cloudSyncStatus,
  cloudError,
  onConnectGoogle,
  onDisconnectGoogle,
  onRetryCloudSync,
  onChangeTab,
  onChangeDateFilter,
  onChangeStatusFilter,
  onChangeSortField,
  onOpenSelectAccount,
  onOpenCampaignDetail,
  onOpenCreateCampaign,
  onOpenEditCampaign,
  onDuplicateCampaign,
  onToggleCampaignStatus,
  onDeleteCampaign,
  onOpenBilling,
  onAddFunds,
  autoSettleLabel = null,
  onPayRemainingBalance,
  onRefresh,
  onMarkNotificationsRead,
  onResetWorkspace,
  onToggleFullscreen,
  onToggleHideBars,
  onLogout,
  onEnsureMediaLoaded,
}) => {
  const attemptedMediaRefsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!onEnsureMediaLoaded) return;
    const missing = campaigns.filter(
      (c) =>
        (c.creative?.mediaType === 'Video' ||
          c.creative?.creativeVariant === 'studio_blue') &&
        !c.creative?.customThumbnailDataUrl &&
        !c.creative?.customMediaDataUrl &&
        Boolean(c.creative?.mediaRefId || c.creative?.creativeVariant === 'studio_blue')
    );
    if (missing.length === 0) return;

    const uniqueToLoad: Campaign[] = [];
    const seen = new Set<string>();
    for (const c of missing) {
      const key = `${cloudUser?.uid || 'local'}:${c.creative?.mediaRefId || c.id}`;
      if (attemptedMediaRefsRef.current.has(key) || seen.has(key)) continue;
      seen.add(key);
      attemptedMediaRefsRef.current.add(key);
      uniqueToLoad.push(c);
    }
    if (uniqueToLoad.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const c of uniqueToLoad) {
        if (cancelled) return;
        await onEnsureMediaLoaded(c).catch(() => false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [campaigns, cloudUser?.uid, onEnsureMediaLoaded]);

  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [notifSheetOpen, setNotifSheetOpen] = useState(false);
  const [analyseSheetOpen, setAnalyseSheetOpen] = useState(false);
  const [menuCampaign, setMenuCampaign] = useState<Campaign | null>(null);
  const [confirmDeleteCampaign, setConfirmDeleteCampaign] = useState<Campaign | null>(null);
  const [addFundsSheetOpen, setAddFundsSheetOpen] = useState(false);
  const [quickFundsAmount, setQuickFundsAmount] = useState('1000');
  const [quickFundsMethod, setQuickFundsMethod] = useState('Manual payment');
  const [payRemainingOpen, setPayRemainingOpen] = useState(false);
  const [payDateMode, setPayDateMode] = useState<'yesterday' | 'today' | 'custom'>('today');
  const [payCustomDateISO, setPayCustomDateISO] = useState(() => getLocalDateISO(0));
  const [payAmount, setPayAmount] = useState('');
  const [settingsToast, setSettingsToast] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [compactView, setCompactView] = useState(false);
  const [overviewHidden, setOverviewHidden] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if ((scrollContainerRef.current?.scrollTop ?? 0) <= 0 && !isRefreshing) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    if ((scrollContainerRef.current?.scrollTop ?? 0) > 0) {
      touchStartYRef.current = null;
      setIsPulling(false);
      setPullDistance(0);
      return;
    }
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 6) {
      setIsPulling(true);
      setPullDistance(Math.min(86, delta * 0.52));
    } else if (delta < -4) {
      touchStartYRef.current = null;
      setIsPulling(false);
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 48 && !isRefreshing) {
      onRefresh();
    }
    touchStartYRef.current = null;
    setIsPulling(false);
    setPullDistance(0);
  };

  const q = searchQuery.trim().toLowerCase();
  const visibleCampaigns = q
    ? campaigns.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.objective.toLowerCase().includes(q) ||
          c.creative.adName.toLowerCase().includes(q)
      )
    : campaigns;

  const selectedDateOption = getDateOption(dateFilter);
  const currency = account.currency;
  const isOutOfFunds = (Number(account.availableFunds) || 0) <= 0;

  const totalResults = campaigns.reduce(
    (sum, c) => sum + getCampaignMetricsForDate(c, dateFilter).results,
    0
  );
  const totalImpressions = campaigns.reduce(
    (sum, c) => sum + getCampaignMetricsForDate(c, dateFilter).impressions,
    0
  );
  const totalReach = campaigns.reduce(
    (sum, c) => sum + getCampaignMetricsForDate(c, dateFilter).reach,
    0
  );

  // SVG arc for Opportunity score (0-100)
  const scorePct = Math.max(0, Math.min(100, account.opportunityScore));
  const arcRadius = 15;
  const arcCircumference = 2 * Math.PI * arcRadius * 0.78;
  const arcOffset = arcCircumference * (1 - scorePct / 100);

  const spinnerProgress = isRefreshing ? 1 : Math.min(1, Math.max(0, (pullDistance - 8) / 40));
  const spinnerY = isRefreshing ? 12 : Math.min(54, pullDistance * 0.85) - 40;
  const spinnerScale = isRefreshing ? 1 : 0.72 + 0.28 * spinnerProgress;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-transparent">
      {/* Top App Bar matching Meta Ads Manager screenshot */}
      <header className="shrink-0 px-[1rem] pt-[0.5625rem] pb-[0.75rem] flex items-center justify-between gap-[0.5rem]">
        <div className="flex items-center gap-[0.6875rem] min-w-0">
          <button
            type="button"
            onClick={() => {
              setIsScrolled(false);
              onChangeTab('settings');
            }}
            aria-label="Workspace and API settings"
            className="w-[2.875rem] h-[2.875rem] shrink-0 rounded-full bg-white border border-black/[0.04] shadow-[0_1px_4px_rgba(20,40,60,0.06)] flex items-center justify-center text-[#14191f] active:bg-black/5 transition-colors"
          >
            <Settings className="w-[1.3125rem] h-[1.3125rem] stroke-[1.9]" />
          </button>

          <button
            type="button"
            onClick={onOpenSelectAccount}
            className="flex flex-col items-start min-w-0 text-left py-[0.0625rem] rounded-[6px] active:bg-black/5 px-[0.1875rem] -ml-[0.0625rem] transition-colors"
          >
            <div className="flex items-center gap-[0.5625rem] max-w-full">
              <span className="text-[1.4375rem] font-semibold text-[#141d24] tracking-[-0.015em] truncate leading-[1.15]">
                {account.name}
              </span>
              <svg viewBox="0 0 10 6.5" fill="#141d24" aria-hidden="true" className="w-[0.625rem] h-[0.4375rem] shrink-0 mt-[0.125rem]">
                <path d="M0 0h10L5 6.5z" />
              </svg>
            </div>
            <div className="flex items-center gap-[0.375rem] text-[0.8125rem] text-[#5c6870] leading-[1.2] mt-[0.1875rem]">
              <span
                className={`w-[0.4375rem] h-[0.4375rem] rounded-full shrink-0 ${
                  isOutOfFunds
                    ? 'bg-[#c92a2a]'
                    : activeCampaignsCount > 0
                      ? 'bg-[#00865c]'
                      : 'bg-[#8a949c]'
                }`}
              />
              <span className="truncate tabular-nums font-normal">
                {isOutOfFunds
                  ? 'Spend limit reached'
                  : `${activeCampaignsCount} active ${activeCampaignsCount === 1 ? 'campaign' : 'campaigns'}`}
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-[0.625rem] shrink-0">
          <button
            type="button"
            onClick={() => setNotifSheetOpen(true)}
            aria-label="Notifications"
            className="relative w-[2.5rem] h-[2.5rem] rounded-full hover:bg-black/5 flex items-center justify-center text-[#14191f]"
          >
            <Bell className="w-[1.5rem] h-[1.5rem] stroke-[1.9]" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-[0.0625rem] -right-[0.0625rem] min-w-[1.25rem] h-[1.125rem] px-[0.25rem] rounded-full bg-[#d91a2a] text-white text-[0.6875rem] font-bold flex items-center justify-center tabular-nums leading-none">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCreateCampaign}
            aria-label="Create campaign"
            className="w-[2.875rem] h-[2.875rem] rounded-full bg-[#006b4e] hover:bg-[#005c43] active:scale-95 text-white flex items-center justify-center shadow-[0_2px_6px_rgba(0,107,78,0.28)] transition-transform"
          >
            <Plus className="w-[1.375rem] h-[1.375rem] stroke-[2.2]" />
          </button>
        </div>
      </header>

      {/* Main Content Area by Bottom Tab */}
      {activeTab === 'home' && (
        <>
          {/* Filter Row */}
          <div
            className={`shrink-0 px-[1rem] pb-[0.9375rem] flex items-center gap-[0.5625rem] border-b transition-colors ${
              isScrolled ? 'border-black/[0.06]' : 'border-transparent'
            }`}
          >
            <button
              type="button"
              onClick={() => setSortSheetOpen(true)}
              aria-label="Sort and filter campaigns"
              className={`h-[2.625rem] w-[2.75rem] shrink-0 rounded-[3px] flex items-center justify-center border transition-colors ${
                sortField !== 'default'
                  ? 'bg-[#e1edf7] border-[#cde0f0] text-[#0a78be]'
                  : 'bg-[#f8f9fb] border-[#e2e7ee] text-[#14191f] shadow-[0_1px_2px_rgba(16,40,60,0.04)] active:bg-[#eef2f6]'
              }`}
            >
              <svg viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className="w-[0.9375rem] h-[0.8125rem]">
                <line x1="1.5" y1="2.5" x2="14.5" y2="2.5" />
                <line x1="3.8" y1="7" x2="12.2" y2="7" />
                <line x1="6" y1="11.5" x2="10" y2="11.5" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setDateSheetOpen(true)}
              className="h-[2.625rem] min-w-[7rem] px-[1.125rem] rounded-[3px] bg-[#e1edf7] border border-[#d6e6f3] text-[#0a78be] text-[1rem] font-semibold flex items-center justify-center gap-[0.6875rem] whitespace-nowrap shrink-0 active:bg-[#d2e4f3] transition-colors"
            >
              <span>{selectedDateOption.label}</span>
              <svg viewBox="0 0 10 6.5" fill="currentColor" aria-hidden="true" className="w-[0.5625rem] h-[0.375rem] shrink-0">
                <path d="M0 0h10L5 6.5z" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setStatusSheetOpen(true)}
              className={`h-[2.625rem] min-w-[6.75rem] px-[1.125rem] rounded-[3px] text-[1rem] font-medium flex items-center justify-center gap-[0.6875rem] whitespace-nowrap shrink-0 border transition-colors ${
                statusFilter !== 'all'
                  ? 'bg-[#e1edf7] border-[#d6e6f3] text-[#0a78be] font-semibold active:bg-[#d2e4f3]'
                  : 'bg-[#f8f9fb] border-[#e2e7ee] text-[#14191f] shadow-[0_1px_2px_rgba(16,40,60,0.04)] active:bg-[#eef2f6]'
              }`}
            >
              <span>
                {statusFilter === 'all' ? 'Status' : statusFilter === 'Paused' ? 'Off' : statusFilter}
              </span>
              <svg viewBox="0 0 10 6.5" fill="currentColor" aria-hidden="true" className="w-[0.5625rem] h-[0.375rem] shrink-0">
                <path d="M0 0h10L5 6.5z" />
              </svg>
            </button>
          </div>

          {/* Scrollable Body with Floating Android SwipeRefreshLayout Spinner */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div
              className={`pointer-events-none absolute top-0 left-1/2 z-20 will-change-transform ${
                isPulling ? '' : 'transition-[transform,opacity] duration-200 ease-out'
              }`}
              style={{
                transform: `translate3d(-50%, ${spinnerY}px, 0) scale(${spinnerScale})`,
                opacity: spinnerProgress,
              }}
              aria-hidden={spinnerProgress <= 0}
            >
              <div className="w-[2.25rem] h-[2.25rem] rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.18)] border border-black/[0.04] flex items-center justify-center">
                <div
                  className={`w-[1.125rem] h-[1.125rem] rounded-full border-[2.2px] border-[#e4e6eb] border-t-[#1868db] ${
                    isRefreshing ? 'animate-spin' : ''
                  }`}
                  style={
                    !isRefreshing
                      ? { transform: `rotate(${Math.round(pullDistance * 4.2)}deg)` }
                      : undefined
                  }
                />
              </div>
            </div>

            <div
              ref={scrollContainerRef}
              onScroll={(e) => {
                const next = e.currentTarget.scrollTop > 2;
                if (next !== isScrolled) setIsScrolled(next);
              }}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
              className="flex-1 overflow-y-auto overscroll-y-contain px-[0.9375rem] pt-[0.0625rem] pb-[5.5rem] space-y-[0.9375rem] no-scrollbar"
            >
              {/* Out-of-Funds Warning Banner matching Meta Ads Manager screenshot */}
              {/* Account overview Header Row */}
              <div className="pt-[0.25rem] pb-[0.125rem] flex items-center justify-between">
                <h2 className="text-[1.375rem] font-semibold text-[#141d24] tracking-[-0.015em] leading-[1.15]">
                  Account overview
                </h2>
                <button
                  type="button"
                  onClick={() => setOverviewHidden((v) => !v)}
                  className="flex items-center gap-[0.375rem] text-[0.9375rem] font-medium text-[#141d24] px-[0.25rem] py-[0.125rem] rounded-[6px] active:bg-black/5"
                >
                  <span>{overviewHidden ? 'Show' : 'Hide'}</span>
                  <svg
                    viewBox="0 0 10 6.5"
                    fill="currentColor"
                    aria-hidden="true"
                    className={`w-[0.5625rem] h-[0.375rem] transition-transform ${
                      overviewHidden ? 'rotate-180' : ''
                    }`}
                  >
                    <path d="M0 6.5h10L5 0z" />
                  </svg>
                </button>
              </div>

              {!overviewHidden && (
                <>
                  {/* Out-of-Funds Warning Banner matching Meta Ads Manager */}
                  {isOutOfFunds && (
                    <div className="bg-white rounded-[4px] px-[1.125rem] py-[1.0625rem] shadow-[0_2px_10px_rgba(24,52,72,0.06),0_0_1px_rgba(24,52,72,0.05)]">
                      <div className="flex flex-col items-start">
                        <div className="mb-[0.625rem]">
                          <AlertTriangle className="w-[1.25rem] h-[1.25rem] fill-[#e5484d] text-[#e5484d] stroke-white stroke-[1.6]" />
                        </div>
                        <h3 className="text-[1.0625rem] font-bold text-[#14191f] leading-[1.25]">
                          Add funds to start advertising again
                        </h3>
                        <p className="text-[0.875rem] text-[#55616a] leading-[1.4] mt-[0.25rem]">
                          Your ads are not delivering because you&apos;re out of available funds. Add
                          funds to your account to resume your ads.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            if (onAddFunds) {
                              setQuickFundsMethod(
                                account.paymentMethods[0]?.label || 'Manual payment'
                              );
                              setQuickFundsAmount('1000');
                              setAddFundsSheetOpen(true);
                            } else {
                              onOpenBilling();
                            }
                          }}
                          className="mt-[0.875rem] w-full h-[2.625rem] rounded-[4px] bg-[#1877f2] hover:bg-[#166fe5] active:bg-[#1464d6] text-white text-[0.9375rem] font-semibold transition-colors"
                        >
                          Add funds
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Summary Card 1: Total amount spent + Spending limit */}
                  <div className="bg-white rounded-[4px] px-[1.125rem] py-[1.125rem] min-h-[6.875rem] shadow-[0_2px_10px_rgba(24,52,72,0.06),0_0_1px_rgba(24,52,72,0.05)] grid grid-cols-[1fr_1.12fr] gap-[0.625rem] items-start">
                    <div className="min-w-0 flex flex-col justify-start">
                      <div className="text-[0.875rem] text-[#5c6870] font-normal leading-[1.2]">
                        Total amount spent
                      </div>
                      <div className="text-[1.375rem] font-semibold text-[#141d24] tabular-nums mt-[0.7rem] leading-[1.1] tracking-[0em] truncate">
                        {formatMoney(totalAmountSpent, currency, { spaceAfterSymbol: true })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onOpenBilling}
                      className="min-w-0 text-left group flex flex-col justify-start"
                    >
                      <div className="flex items-center justify-between text-[0.875rem] text-[#5c6870] font-normal leading-[1.2]">
                        <span className="truncate">Spending limit</span>
                        <ChevronRight className="w-[1rem] h-[1rem] text-[#141d24] stroke-[2.1] shrink-0" />
                      </div>
                      {isOutOfFunds ? (
                        <div className="text-[0.875rem] font-semibold text-[#a31621] leading-[1.3] mt-[0.5rem]">
                          Account spending limit reached
                        </div>
                      ) : (
                        <div
                          className={`text-[0.875rem] font-semibold tabular-nums leading-[1.25] mt-[0.5rem] tracking-[0em] truncate ${
                            account.availableFunds < 2000 ? 'text-[#a31621]' : 'text-[#141d24]'
                          }`}
                        >
                          {formatMoney(account.availableFunds, currency, { spaceAfterSymbol: true })} remaining
                        </div>
                      )}
                    </button>
                  </div>

                  {/* Summary Card 2: Opportunity score */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsScrolled(false);
                      onChangeTab('opportunity');
                    }}
                    className="w-full bg-white rounded-[4px] px-[1.125rem] py-[1rem] shadow-[0_2px_10px_rgba(24,52,72,0.06),0_0_1px_rgba(24,52,72,0.05)] text-left"
                  >
                    <div className="flex items-center justify-between mb-[0.75rem]">
                      <span className="text-[0.875rem] text-[#5c6870] font-normal leading-[1.2]">Opportunity score</span>
                      <ChevronRight className="w-[1rem] h-[1rem] text-[#141d24] stroke-[2.2] shrink-0" />
                    </div>
                    <div className="flex items-center justify-between gap-[0.75rem]">
                      <div className="flex items-center gap-[0.6875rem] min-w-0">
                        <svg viewBox="0 0 38 38" className="w-[2.375rem] h-[2.375rem] shrink-0">
                          <circle
                            cx="19"
                            cy="19"
                            r={arcRadius}
                            fill="none"
                            stroke="#e4edf4"
                            strokeWidth="5.5"
                            strokeDasharray={`${arcCircumference} 100`}
                            strokeLinecap="round"
                            transform="rotate(130 19 19)"
                          />
                          <circle
                            cx="19"
                            cy="19"
                            r={arcRadius}
                            fill="none"
                            stroke="#0a78be"
                            strokeWidth="5.5"
                            strokeDasharray={`${arcCircumference} 100`}
                            strokeDashoffset={arcOffset}
                            strokeLinecap="round"
                            transform="rotate(130 19 19)"
                          />
                        </svg>
                        <div className="flex items-baseline gap-[0.375rem] min-w-0">
                          <span className="text-[1.4375rem] font-semibold text-[#141d24] tabular-nums leading-none tracking-[-0.005em]">
                            {account.opportunityScore}
                          </span>
                          <span className="text-[0.875rem] text-[#5c6870]">points</span>
                        </div>
                      </div>

                      <div className="flex items-baseline gap-[0.375rem] shrink-0">
                        <span className="text-[1.4375rem] font-semibold text-[#141d24] tabular-nums leading-none tracking-[-0.005em]">
                          {account.recommendationsCount}
                        </span>
                        <span className="text-[0.875rem] text-[#5c6870] whitespace-nowrap">recommendations</span>
                      </div>
                    </div>
                  </button>
                </>
              )}

              {/* Campaigns Section Header Row */}
              <div className="pt-[0.375rem] pb-0 flex items-center justify-between">
                <h2 className="text-[1.375rem] font-semibold text-[#141d24] tracking-[-0.015em] leading-[1.15]">
                  Campaigns
                </h2>
                <div className="flex items-center gap-[0.75rem] -mr-[0.25rem]">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen((prev) => {
                        const next = !prev;
                        if (!next) setSearchQuery('');
                        return next;
                      });
                      setTimeout(() => {
                        searchInputRef.current?.focus();
                      }, 60);
                    }}
                    aria-label="Search campaigns"
                    className={`w-[1.875rem] h-[1.75rem] rounded-full flex items-center justify-center transition-colors ${
                      searchOpen ? 'bg-[#e4f3fe] text-[#0f64be]' : 'text-[#141d24] hover:bg-black/5'
                    }`}
                  >
                    <Search className="w-[1.3125rem] h-[1.3125rem] stroke-[1.85]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompactView((v) => !v)}
                    aria-label="Toggle campaign layout"
                    className={`w-[1.875rem] h-[1.75rem] rounded-full flex items-center justify-center transition-colors ${
                      compactView ? 'bg-[#e4f3fe] text-[#0f64be]' : 'text-[#141d24] hover:bg-black/5'
                    }`}
                  >
                    {compactView ? (
                      <LayoutList className="w-[1.3125rem] h-[1.3125rem] stroke-[1.85]" />
                    ) : (
                      <svg
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        aria-hidden="true"
                        className="w-[1.3125rem] h-[1.3125rem]"
                      >
                        <rect x="2.5" y="3.5" width="15" height="13" rx="1.6" />
                        <line x1="2.5" y1="8" x2="17.5" y2="8" />
                        <line x1="2.5" y1="12.2" x2="17.5" y2="12.2" />
                        <line x1="7.5" y1="3.5" x2="7.5" y2="16.5" />
                        <line x1="12.5" y1="3.5" x2="12.5" y2="16.5" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {searchOpen && (
                <div className="h-[2.375rem] rounded-[1.5px] bg-white border border-[#d8dadf] px-[0.75rem] flex items-center gap-[0.5rem] shadow-[0_1px_2px_rgba(0,0,0,0.06)] animate-[fadeIn_160ms_ease-out]">
                  <Search className="w-[1rem] h-[1rem] text-[#5c6870] shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search campaigns by name or ad..."
                    className="w-full text-[0.875rem] text-[#141d24] placeholder:text-[#8a8d91] focus:outline-none bg-transparent"
                    autoFocus
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-[#5c6870]"
                      aria-label="Clear campaign search"
                    >
                      <X className="w-[1rem] h-[1rem]" />
                    </button>
                  )}
                </div>
              )}

              {/* Campaign Cards */}
              {visibleCampaigns.length === 0 ? (
                <div className="bg-white rounded-[4px] p-[1.5rem] text-center shadow-[0_2px_10px_rgba(24,52,72,0.06),0_0_1px_rgba(24,52,72,0.05)]">
                  <p className="text-[0.9375rem] font-medium text-[#141d24] mb-[0.25rem]">
                    {allAccountCampaignsCount === 0 ? 'No campaigns in this account' : 'No matching campaigns'}
                  </p>
                  <p className="text-[0.8125rem] text-[#5c6870] mb-[1rem]">
                    {allAccountCampaignsCount === 0
                      ? 'Create your first campaign using the green + button above.'
                      : 'Try clearing your search or Status filter.'}
                  </p>
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="px-[1rem] py-[0.5rem] rounded-[1.5px] bg-[#e4f3fe] text-[#0f64be] text-[0.8125rem] font-semibold"
                    >
                      Clear search
                    </button>
                  ) : statusFilter !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => onChangeStatusFilter('all')}
                      className="px-[1rem] py-[0.5rem] rounded-[1.5px] bg-[#e4f3fe] text-[#0f64be] text-[0.8125rem] font-semibold"
                    >
                      Show all campaigns
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenCreateCampaign}
                      className="px-[1rem] py-[0.5rem] rounded-[1.5px] bg-[#005a45] text-white text-[0.8125rem] font-semibold"
                    >
                      Create campaign
                    </button>
                  )}
                </div>
              ) : (
                visibleCampaigns.map((campaign) => {
                  const snap = getCampaignMetricsForDate(campaign, dateFilter);
                  const cpr = computeCostPerResult(snap.amountSpent, snap.results);
                  const isActive = campaign.status === 'Active';

                  return (
                    <div
                      key={campaign.id}
                      className={`bg-white rounded-[4px] shadow-[0_2px_10px_rgba(24,52,72,0.06),0_0_1px_rgba(24,52,72,0.05)] transition-colors ${
                        compactView ? 'px-[1rem] py-[0.75rem]' : 'px-[1.125rem] pt-[1.125rem] pb-[1.0625rem]'
                      }`}
                    >
                      {/* Card Header Row */}
                      <div className="flex items-start justify-between gap-[0.5rem] mb-[1rem]">
                        <button
                          type="button"
                          onClick={() => onOpenCampaignDetail(campaign.id)}
                          className="flex items-center gap-[0.75rem] min-w-0 flex-1 text-left"
                        >
                          <div className="relative w-[2.875rem] h-[2.875rem] shrink-0">
                            <div className="w-[2.875rem] h-[2.875rem] rounded-[5px] overflow-hidden border border-black/[0.06]">
                              <AdCreativeVisual creative={campaign.creative} size="thumb" />
                            </div>
                            <span
                              className={`absolute -bottom-[0.125rem] -right-[0.125rem] w-[0.75rem] h-[0.75rem] rounded-full border-[2px] border-white ${
                                isActive && !isOutOfFunds ? 'bg-[#00865c]' : 'bg-[#aeb7bf]'
                              }`}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="text-[1.0625rem] font-medium text-[#141d24] truncate leading-[1.25] tracking-[0em]">
                              {campaign.name}
                            </div>
                            <div className="flex items-center gap-[0.3125rem] text-[0.84375rem] leading-[1.25] mt-[0.1875rem]">
                              {isActive && isOutOfFunds ? (
                                <>
                                  <span className="font-normal text-[#5c6870]">Not delivering</span>
                                  <span className="text-[#5c6870]">•</span>
                                  <span className="text-[#5c6870] truncate">{campaign.objective}</span>
                                </>
                              ) : (
                                <>
                                  <span
                                    className={`font-medium ${
                                      isActive ? 'text-[#006b4e]' : 'text-[#5c6870]'
                                    }`}
                                  >
                                    {campaign.status === 'Paused' ? 'Off' : campaign.status}
                                  </span>
                                  <span className="text-[#5c6870]">•</span>
                                  <span className="text-[#5c6870] truncate">{campaign.objective}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setMenuCampaign(campaign)}
                          aria-label={`Actions for ${campaign.name}`}
                          className="w-[1.875rem] h-[1.875rem] -mr-[0.375rem] -mt-[0.25rem] flex items-center justify-center rounded-full text-[#3c4043] hover:bg-black/5 shrink-0"
                        >
                          <MoreVertical className="w-[1.125rem] h-[1.125rem]" />
                        </button>
                      </div>

                      {/* 3-column metrics row with vertical dividers */}
                      <button
                        type="button"
                        onClick={() => onOpenCampaignDetail(campaign.id)}
                        className="w-full grid grid-cols-[0.92fr_1.04fr_1.04fr] text-left"
                      >
                        <div className="pr-[0.5rem] border-r border-[#dce2e6] min-w-0">
                          <div className="text-[1.0625rem] font-semibold text-[#141d24] tabular-nums leading-[1.2] tracking-[0em] whitespace-nowrap">
                            {snap.results}
                          </div>
                          <div className="text-[0.84375rem] text-[#5c6870] leading-[1.28] mt-[0.25rem]">
                            {campaign.resultLabel}
                          </div>
                        </div>

                        <div className="px-[0.75rem] border-r border-[#dce2e6] min-w-0">
                          <div className="text-[1.0625rem] font-semibold text-[#141d24] tabular-nums leading-[1.2] tracking-[0em] whitespace-nowrap">
                            {snap.results > 0 ? formatMoney(cpr, currency) : '--'}
                          </div>
                          <div className="text-[0.84375rem] text-[#5c6870] leading-[1.28] mt-[0.25rem] whitespace-nowrap">
                            Cost per result
                          </div>
                        </div>

                        <div className="pl-[0.75rem] min-w-0">
                          <div className="text-[1.0625rem] font-semibold text-[#141d24] tabular-nums leading-[1.2] tracking-[0em] whitespace-nowrap">
                            {formatMoney(snap.amountSpent, currency)}
                          </div>
                          <div className="text-[0.84375rem] text-[#5c6870] leading-[1.28] mt-[0.25rem] whitespace-nowrap">Spent</div>
                        </div>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Floating Analyse Button */}
          <FloatingSwirlButton
            onClick={() => setAnalyseSheetOpen(true)}
            ariaLabel="Analyse campaign results"
            positionClass="right-[0.9375rem] bottom-[4.75rem]"
          />
        </>
      )}

      {/* Opportunity Tab */}
      {activeTab === 'opportunity' && (
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-3.5 pb-20 space-y-2.5 no-scrollbar">
          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04]">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-[16px] font-medium text-[#1c1e21]">Opportunity score</h2>
                <p className="text-[12px] text-[#65676b]">
                  {account.name} ({account.id})
                </p>
              </div>
              <span className="text-[22px] font-bold text-[#1877f2] tabular-nums">
                {account.opportunityScore} / 100
              </span>
            </div>
            <p className="text-[13px] text-[#4b4f56] leading-relaxed">
              {account.recommendationsCount === 0
                ? 'Your active campaigns are configured with Advantage+ delivery, clear conversion objectives, and active budget pacing. No pending recommendations.'
                : `There are ${account.recommendationsCount} optimisation suggestions ready to review for ${account.name}.`}
            </p>
          </div>

          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04] space-y-3">
            <h3 className="text-[14px] font-medium text-[#1c1e21]">Account Performance Snapshot</h3>
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="p-3 rounded-[4px] bg-[#f4f6fa]">
                <div className="text-[#65676b] text-[12px]">Selected range</div>
                <div className="font-medium text-[#1c1e21] mt-0.5">{selectedDateOption.label}</div>
              </div>
              <div className="p-3 rounded-[4px] bg-[#f4f6fa]">
                <div className="text-[#65676b] text-[12px]">Total Results</div>
                <div className="font-bold text-[#1c1e21] tabular-nums mt-0.5">{totalResults}</div>
              </div>
              <div className="p-3 rounded-[4px] bg-[#f4f6fa]">
                <div className="text-[#65676b] text-[12px]">Total Reach</div>
                <div className="font-bold text-[#1c1e21] tabular-nums mt-0.5">
                  {totalReach.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-[4px] bg-[#f4f6fa]">
                <div className="text-[#65676b] text-[12px]">Total Impressions</div>
                <div className="font-bold text-[#1c1e21] tabular-nums mt-0.5">
                  {totalImpressions.toLocaleString()}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenBilling}
              className="w-full h-10 rounded-[4px] bg-[#1877f2] text-white text-[13px] font-medium flex items-center justify-center gap-2"
            >
              <span>Open Billing & Payments</span>
              <ExternalLink className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Settings / Display / Account Session Tab */}
      {activeTab === 'settings' && (
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-3.5 pb-20 space-y-2.5 no-scrollbar">
          {/* Account Session Card */}
          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04] space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-medium text-[#1c1e21]">Account Session</h2>
                <p className="text-[12px] text-[#65676b]">
                  @{account.username} · {account.name} ({account.id})
                </p>
              </div>
              <span className="text-[11.5px] font-medium text-[#147a47]">
                Signed in
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenSelectAccount}
                className="h-10 px-3 rounded-[4px] bg-[#f4f6f9] hover:bg-[#ebeff4] text-[#1c1e21] text-[13px] font-medium"
              >
                New / Account details
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="h-10 px-3 rounded-[4px] bg-[#fee4e2]/80 hover:bg-[#fee4e2] text-[#b42318] text-[13px] font-medium flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span>Log out</span>
              </button>
            </div>
          </div>

          {/* Remaining Balance & Auto-Pay Controls (moved from Billing into Settings) */}
          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04] space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-medium text-[#1c1e21]">Remaining balance</h3>
                <p className="text-[12px] text-[#65676b] mt-0.5 leading-snug">
                  {account.availableFunds > 0
                    ? autoSettleLabel ||
                      'Manually pay remaining funds on Yesterday, Today, or any custom date.'
                    : 'No remaining funds available to settle right now.'}
                </p>
              </div>
              <span className="text-[15px] font-bold text-[#1c1e21] tabular-nums shrink-0">
                {formatMoney(account.availableFunds, currency, { spaceAfterSymbol: true })}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              {onPayRemainingBalance && (
                <button
                  type="button"
                  disabled={account.availableFunds <= 0}
                  onClick={() => {
                    setPayDateMode('today');
                    setPayCustomDateISO(getLocalDateISO(0));
                    setPayAmount(account.availableFunds.toFixed(2));
                    setPayRemainingOpen(true);
                  }}
                  className="h-10 px-3 rounded-[4px] bg-[#1877f2] hover:bg-[#166fe5] disabled:bg-[#c9ced6] disabled:text-[#65676b] text-white text-[13px] font-medium transition-colors"
                >
                  Pay remaining
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (onAddFunds) {
                    setQuickFundsMethod(account.paymentMethods[0]?.label || 'Manual payment');
                    setQuickFundsAmount('1000');
                    setAddFundsSheetOpen(true);
                  } else {
                    onOpenBilling();
                  }
                }}
                className={`h-10 px-3 rounded-[4px] bg-[#f4f6f9] hover:bg-[#ebeff4] text-[#1c1e21] text-[13px] font-medium ${
                  onPayRemainingBalance ? '' : 'col-span-2'
                }`}
              >
                Add funds
              </button>
            </div>
            {settingsToast && (
              <p className="text-[12px] font-medium text-[#147a47] pt-0.5">{settingsToast}</p>
            )}
          </div>

          {/* Full Screen System Controls */}
          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04] space-y-2.5">
            <h3 className="text-[14px] font-medium text-[#1c1e21]">Display &amp; Full Screen</h3>
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="w-full h-11 px-3.5 rounded-[4px] bg-[#e7f3ff] hover:bg-[#d8ebff] text-[#1877f2] text-[13px] font-medium flex items-center justify-between"
            >
              <span className="flex items-center gap-2">
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                <span>{isFullscreen ? 'Exit Full Screen Mode' : 'Enter Full Screen Mode'}</span>
              </span>
              <span className="text-[11px] uppercase">{isFullscreen ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleHideBars}
              className="w-full h-11 px-3.5 rounded-[4px] bg-[#f4f6f9] hover:bg-[#ebeff4] text-[#1c1e21] text-[13px] font-medium flex items-center justify-between"
            >
              <span className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#4b4f56]" />
                <span>{hideSimulatedBars ? 'Show Android Status/Nav Bars' : 'Hide Android Status/Nav Bars'}</span>
              </span>
              <span className="text-[11px] text-[#65676b] uppercase">
                {hideSimulatedBars ? 'HIDDEN' : 'SHOWN'}
              </span>
            </button>
          </div>

          {/* Bottom Icons Picker (4 presets matching Account settings) */}
          <div className="bg-white rounded-[12px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.06)] border border-[#e4e6eb] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-[#1c1e21]">Bottom icons</h3>
              <span className="text-[12.5px] text-[#65676b]">This account</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'classic_3', label: 'Home, Bulb, Help' },
                  { id: 'gauge_3', label: 'Home, Score, Help' },
                  { id: 'classic_4_dot', label: 'Home, Bulb dot, Search, Menu' },
                  { id: 'gauge_4', label: 'Home, Score, Search, Menu' },
                ] as { id: BottomNavStyle; label: string }[]
              ).map((opt) => {
                const selected = bottomNavStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={opt.label}
                    aria-pressed={selected}
                    onClick={() => onChangeBottomNavStyle(opt.id)}
                    className={`h-[3.25rem] px-2 rounded-[10px] border flex items-center justify-center transition-colors ${
                      opt.id === 'classic_3' || opt.id === 'gauge_3' ? 'gap-3.5' : 'gap-2.5'
                    } ${
                      selected
                        ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                        : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                    }`}
                  >
                    <MetaHomeIcon active className="w-[19px] h-[19px] shrink-0" />
                    {opt.id === 'classic_3' && (
                      <>
                        <Lightbulb className="w-[19px] h-[19px] stroke-[1.8] shrink-0" />
                        <HelpCircle className="w-[19px] h-[19px] stroke-[1.8] shrink-0" />
                      </>
                    )}
                    {opt.id === 'gauge_3' && (
                      <>
                        <OpportunityGaugeNavIcon score={100} active={selected} className="w-[24px] h-[24px] shrink-0" />
                        <HelpCircle className="w-[19px] h-[19px] stroke-[1.8] shrink-0" />
                      </>
                    )}
                    {opt.id === 'classic_4_dot' && (
                      <>
                        <span className="relative inline-flex shrink-0">
                          <Lightbulb className="w-[19px] h-[19px] stroke-[1.8]" />
                          <span className="absolute -top-0.5 -right-0.5 w-[7px] h-[7px] rounded-full bg-[#e41e3f] ring-[1.5px] ring-white" />
                        </span>
                        <Search className="w-[18px] h-[18px] stroke-[1.9] shrink-0" />
                        <Menu className="w-[19px] h-[19px] stroke-[1.9] shrink-0" />
                      </>
                    )}
                    {opt.id === 'gauge_4' && (
                      <>
                        <OpportunityGaugeNavIcon score={100} active={selected} className="w-[24px] h-[24px] shrink-0" />
                        <Search className="w-[18px] h-[18px] stroke-[1.9] shrink-0" />
                        <Menu className="w-[19px] h-[19px] stroke-[1.9] shrink-0" />
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Battery Icon Style Picker */}
          {(() => {
            const effectiveBatteryPct =
              liveBattery.supported && manualBattery === null
                ? liveBattery.pct
                : (manualBattery?.pct ?? liveBattery.pct);
            const effectiveBatteryCharging =
              liveBattery.supported && manualBattery === null
                ? liveBattery.charging
                : (manualBattery?.charging ?? liveBattery.charging);
            const showManualControls =
              manualBattery !== null || (liveBattery.checked && !liveBattery.supported);

            return (
              <div className="bg-white rounded-[12px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.06)] border border-[#e4e6eb] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-[#1c1e21]">Battery icon</h3>
                  <span className="text-[12.5px] text-[#65676b]">Status bar</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'classic', label: 'Classic' },
                      { id: 'vertical', label: 'Samsung' },
                      { id: 'ios_pill', label: 'Pill' },
                      { id: 'miui_inside', label: 'Inside %' },
                    ] as { id: BatteryIconStyle; label: string }[]
                  ).map((opt) => {
                    const selected = batteryStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-label={`${opt.label} battery icon`}
                        aria-pressed={selected}
                        onClick={() => onChangeBatteryStyle(opt.id)}
                        className={`h-[3.5rem] px-3 rounded-[10px] border flex flex-col items-center justify-center gap-1 transition-colors ${
                          selected
                            ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#1c1e21]'
                            : 'border-[#d8dce2] bg-white text-[#1c1e21] hover:bg-[#f7f8fa]'
                        }`}
                      >
                        <StatusBatteryIcon
                          pct={effectiveBatteryPct}
                          charging={effectiveBatteryCharging}
                          styleVariant={opt.id}
                          size="preview"
                        />
                        <span
                          className={`text-[11px] font-medium leading-none ${
                            selected ? 'text-[#0064e0]' : 'text-[#65676b]'
                          }`}
                        >
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2.5 border-t border-[#eceef2] space-y-2">
                  {liveBattery.supported && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] text-[#4b4f56] tabular-nums">
                        Device battery: <strong className="font-semibold text-[#1c1e21]">{liveBattery.pct}%</strong>
                        {liveBattery.charging ? ' · Charging' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (manualBattery === null) {
                            onChangeManualBattery({
                              pct: liveBattery.pct,
                              charging: liveBattery.charging,
                            });
                          } else {
                            onChangeManualBattery(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-[6px] border border-[#d8dce2] bg-[#f7f8fa] text-[12px] font-medium text-[#1c1e21] active:bg-[#ebedf0]"
                      >
                        {manualBattery === null ? 'Custom' : 'Use Auto'}
                      </button>
                    </div>
                  )}

                  {showManualControls && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={1}
                          max={100}
                          value={effectiveBatteryPct}
                          aria-label="Battery percentage"
                          onChange={(e) =>
                            onChangeManualBattery({
                              pct: Number(e.target.value),
                              charging: effectiveBatteryCharging,
                            })
                          }
                          className="flex-1 accent-[#1877f2] h-1.5 cursor-pointer"
                        />
                        <span className="w-10 text-right text-[13px] font-semibold text-[#1c1e21] tabular-nums">
                          {effectiveBatteryPct}%
                        </span>
                        <label className="flex items-center gap-1.5 text-[12px] font-medium text-[#4b4f56] select-none cursor-pointer">
                          <input
                            type="checkbox"
                            checked={effectiveBatteryCharging}
                            onChange={(e) =>
                              onChangeManualBattery({
                                pct: effectiveBatteryPct,
                                charging: e.target.checked,
                              })
                            }
                            className="w-3.5 h-3.5 accent-[#1877f2] rounded"
                          />
                          <span>Charging</span>
                        </label>
                      </div>
                      {!liveBattery.supported && (
                        <p className="text-[11.5px] text-[#65676b] leading-snug">
                          Ye browser direct battery nahi deta — yahan se apni phone battery % match kar lein (Chrome me auto sync hota hai).
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {!showAndroidSystemBars && (
                  <p className="text-[11.5px] text-[#65676b]">
                    Phone browser me upar wala status bar dekhne ke liye upar se Enter Full Screen Mode on karein.
                  </p>
                )}
              </div>
            );
          })()}

          {/* SIM & Live Data Speed Card */}
          {(() => {
            const liveSpeedDisplay = formatSpeedParts(
              simNetworkPrefs.speedMode === 'off' ? 'traffic' : simNetworkPrefs.speedMode,
              liveNetwork
            );
            const detectedLabel = !liveNetwork.online
              ? 'Offline'
              : liveNetwork.connectionApiSupported
                ? liveNetwork.isWifi
                  ? 'Wi-Fi'
                  : liveNetwork.networkLabel
                : 'Online';

            return (
              <div className="bg-white rounded-[12px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.06)] border border-[#e4e6eb] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-[#1c1e21]">SIM &amp; Data speed</h3>
                  <span className="text-[12.5px] text-[#65676b]">Status bar</span>
                </div>

                {/* Data Speed Mode */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px] text-[#4b4f56]">
                    <span className="font-medium">Data speed</span>
                    <span className="tabular-nums text-[#65676b]">
                      {detectedLabel}
                      {liveNetwork.online && liveSpeedDisplay
                        ? ` · ${liveSpeedDisplay.value} ${liveSpeedDisplay.unit}`
                        : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'off', label: 'Off' },
                        { id: 'traffic', label: 'Live KB/s' },
                        { id: 'link', label: 'Link Mb/s' },
                      ] as { id: DataSpeedMode; label: string }[]
                    ).map((opt) => {
                      const active = simNetworkPrefs.speedMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChangeSimNetworkPrefs({ ...simNetworkPrefs, speedMode: opt.id })
                          }
                          className={`h-9 px-2 rounded-[8px] border text-[12.5px] font-medium transition-colors ${
                            active
                              ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                              : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SIM Slots + VoLTE */}
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2] as SimCount[]).map((count) => {
                    const active = simNetworkPrefs.simCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onChangeSimNetworkPrefs({ ...simNetworkPrefs, simCount: count })
                        }
                        className={`h-11 px-2 rounded-[8px] border flex flex-col items-center justify-center gap-1 transition-colors ${
                          active
                            ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                            : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                        }`}
                      >
                        <StatusSignalBars
                          simCount={count}
                          bars={liveNetwork.signalBars}
                          offline={!liveNetwork.online}
                          size="preview"
                        />
                        <span className="text-[11px] font-medium leading-none">{count} SIM</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={simNetworkPrefs.showVoLTE}
                    onClick={() =>
                      onChangeSimNetworkPrefs({
                        ...simNetworkPrefs,
                        showVoLTE: !simNetworkPrefs.showVoLTE,
                      })
                    }
                    className={`h-11 px-2 rounded-[8px] border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                      simNetworkPrefs.showVoLTE
                        ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                        : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                    }`}
                  >
                    <span className="text-[11px] font-extrabold leading-none tracking-tight">
                      VoLTE
                    </span>
                    <span className="text-[10.5px] font-medium leading-none">
                      {simNetworkPrefs.showVoLTE ? 'On' : 'Off'}
                    </span>
                  </button>
                </div>

                {/* Network Type */}
                <div className="space-y-1.5">
                  <span className="text-[12px] font-medium text-[#4b4f56]">Network</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: '5G', label: '5G' },
                        { id: '4G+', label: '4G+' },
                        { id: '4G', label: '4G' },
                        { id: '3G', label: '3G' },
                        { id: 'wifi', label: 'Wi-Fi' },
                      ] as { id: NetworkMode; label: string }[]
                    ).map((opt) => {
                      const active = simNetworkPrefs.networkMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChangeSimNetworkPrefs({ ...simNetworkPrefs, networkMode: opt.id })
                          }
                          className={`h-8 px-2 rounded-[8px] border text-[12px] font-medium transition-colors ${
                            active
                              ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                              : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional SIM Carrier Name */}
                <div className="space-y-1.5">
                  <span className="text-[12px] font-medium text-[#4b4f56]">SIM name (optional)</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(['', 'Jio', 'Airtel', 'Vi', 'BSNL'] as string[]).map((preset) => {
                      const active = simNetworkPrefs.simLabel === preset;
                      return (
                        <button
                          key={preset || 'off'}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChangeSimNetworkPrefs({ ...simNetworkPrefs, simLabel: preset })
                          }
                          className={`h-8 px-1 rounded-[7px] border text-[11.5px] font-medium truncate transition-colors ${
                            active
                              ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                              : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                          }`}
                        >
                          {preset || 'Off'}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    maxLength={10}
                    value={simNetworkPrefs.simLabel}
                    onChange={(e) =>
                      onChangeSimNetworkPrefs({
                        ...simNetworkPrefs,
                        simLabel: e.target.value.slice(0, 10),
                      })
                    }
                    placeholder="Ya custom naam likhein (e.g. Jio 5G)"
                    aria-label="Custom SIM name"
                    className="w-full h-9 px-3 rounded-[8px] border border-[#d8dce2] bg-[#f7f8fa] text-[12.5px] text-[#1c1e21] placeholder:text-[#8a8d91] focus:outline-none focus:border-[#1877f2] focus:bg-white"
                  />
                </div>

                <p className="text-[11.5px] text-[#65676b] leading-snug">
                  {liveNetwork.connectionApiSupported
                    ? 'Network, signal aur speed aapke phone ke live connection se chalti hai. Browser SIM card ka naam/count ya dusre apps ka data read nahi karta — wo yahan se set karein.'
                    : 'Online/offline aur app ka live traffic auto chalta hai. Ye browser 4G/5G ya link speed direct nahi deta — upar se match karein (Chrome me auto sync hota hai).'}
                </p>
              </div>
            );
          })()}

          {/* Message / Notification Icons Picker */}
          <div className="bg-white rounded-[12px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.06)] border border-[#e4e6eb] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-[#1c1e21]">Message icons</h3>
              <span className="text-[12.5px] text-[#65676b]">Status bar</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {ALL_STATUS_NOTIF_ICONS.map((opt) => {
                const active = statusNotifIcons.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={`${opt.label} notification icon`}
                    aria-pressed={active}
                    onClick={() => {
                      if (active) {
                        onChangeStatusNotifIcons(statusNotifIcons.filter((id) => id !== opt.id));
                      } else {
                        onChangeStatusNotifIcons([...statusNotifIcons, opt.id]);
                      }
                    }}
                    className={`h-[3.375rem] px-1 rounded-[10px] border flex flex-col items-center justify-center gap-1 transition-colors ${
                      active
                        ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                        : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                    }`}
                  >
                    <StatusNotifGlyph id={opt.id} className="w-[16px] h-[16px] shrink-0" />
                    <span className="text-[10.5px] font-medium leading-none truncate max-w-full">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="More notifications dot"
                aria-pressed={showNotifMoreDot}
                onClick={() => onChangeShowNotifMoreDot(!showNotifMoreDot)}
                className={`h-[3.375rem] px-1 rounded-[10px] border flex flex-col items-center justify-center gap-1 transition-colors ${
                  showNotifMoreDot
                    ? 'border-[#1877f2] border-[1.5px] bg-[#edf5ff] text-[#0064e0]'
                    : 'border-[#d8dce2] bg-white text-[#4b4f56] hover:bg-[#f7f8fa]'
                }`}
              >
                <span className="h-[16px] flex items-center justify-center">
                  <span className="w-[5px] h-[5px] rounded-full bg-current" />
                </span>
                <span className="text-[10.5px] font-medium leading-none">More •</span>
              </button>
            </div>
            {statusNotifIcons.length > 4 && (
              <p className="text-[11.5px] text-[#65676b]">
                Upar max 4 icons dikhte hain, baaki ke liye • dot aayega.
              </p>
            )}
          </div>

          {/* Cloud Backup Card */}
          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[14px] font-medium text-[#1c1e21]">Permanent Cloud Backup</h3>
                <p className="text-[12px] text-[#65676b] truncate">
                  {cloudUser
                    ? `Synced to ${cloudUser.email}`
                    : 'Save usernames & campaigns permanently in Google Cloud'}
                </p>
              </div>
              {cloudUser && (
                <button
                  type="button"
                  onClick={() => {
                    if (onRetryCloudSync && cloudSyncStatus !== 'syncing') {
                      void onRetryCloudSync();
                    }
                  }}
                  disabled={cloudSyncStatus === 'syncing'}
                  className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium shrink-0 transition-opacity active:opacity-75 ${
                    cloudSyncStatus === 'error'
                      ? 'bg-[#fee4e2] text-[#b42318]'
                      : cloudSyncStatus === 'syncing'
                        ? 'bg-[#e7f3ff] text-[#1877f2]'
                        : 'bg-[#e6f4ea] text-[#147a47]'
                  }`}
                >
                  {cloudSyncStatus === 'syncing'
                    ? 'Syncing'
                    : cloudSyncStatus === 'error'
                      ? 'Retry'
                      : 'Saved'}
                </button>
              )}
            </div>

            {cloudUser ? (
              <button
                type="button"
                onClick={() => {
                  void onDisconnectGoogle();
                }}
                className="w-full h-10 px-3.5 rounded-[4px] bg-[#f4f6f9] hover:bg-[#ebeff4] text-[#4b4f56] text-[13px] font-medium flex items-center justify-center gap-2"
              >
                <CloudOff className="w-4 h-4" />
                <span>Disconnect Google Cloud Save</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void onConnectGoogle();
                }}
                className="w-full h-10 px-3.5 rounded-[4px] bg-[#1877f2] hover:bg-[#1666d1] text-white text-[13px] font-medium flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4" />
                <span>Connect Google Cloud Save</span>
              </button>
            )}

            {cloudError && (
              <p className="text-[11.5px] text-[#b42318]">{cloudError}</p>
            )}
          </div>

          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04]">
            <h2 className="text-[16px] font-medium text-[#1c1e21] mb-1">Data Source &amp; Workspace</h2>
            <p className="text-[12px] text-[#65676b] mb-3">
              Metrics and accounts are durably persisted across reloads in local storage, server backup, and optional Cloud Save.
            </p>
            <div className="p-3 rounded-[4px] bg-[#f4f7fc] border border-[#dce4f0] space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-[#65676b]">Active Mode</span>
                <span className="font-medium text-[#1c1e21]">
                  {dataSource.mode === 'live_meta_api'
                    ? `Meta Marketing API (${dataSource.graphVersion})`
                    : 'Editable Test Workspace'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#65676b]">Selected Account</span>
                <span className="font-medium text-[#1c1e21] tabular-nums">
                  {account.name} ({account.id})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#65676b]">Durable Persistence</span>
                <span className="font-medium text-[#147a47]">
                  {cloudUser ? 'Cloud + Local Active' : 'Local Backup Active'}
                </span>
              </div>
            </div>
            {dataSource.syncError && (
              <p className="mt-2 text-[12px] text-[#b42318]">{dataSource.syncError}</p>
            )}
          </div>

          <div className="bg-white rounded-[4px] p-4 shadow-[0_1px_2.5px_rgba(0,0,0,0.08)] border border-black/[0.04] space-y-2.5">
            <h3 className="text-[14px] font-medium text-[#1c1e21]">Quick Actions</h3>
            <button
              type="button"
              onClick={onOpenBilling}
              className="w-full h-11 px-3.5 rounded-[4px] bg-[#f4f6f9] hover:bg-[#ebeff4] text-[#1c1e21] text-[13px] font-medium flex items-center justify-between"
            >
              <span>Billing and payments</span>
              <ChevronRight className="w-4 h-4 text-[#65676b]" />
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="w-full h-11 px-3.5 rounded-[4px] bg-[#e7f3ff] hover:bg-[#d8ebff] text-[#1877f2] text-[13px] font-medium flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync / Refresh Data</span>
            </button>
            <button
              type="button"
              onClick={onResetWorkspace}
              className="w-full h-11 px-3.5 rounded-[4px] border border-[#dce1e7] text-[#65676b] hover:text-[#1c1e21] text-[13px] font-medium flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Editable Test Workspace</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Tab Bar (4 selectable Meta Ads Manager styles, slightly larger crisp icons) */}
      <nav
        className={`shrink-0 h-[3.75rem] bg-white border-t border-[#efefef] grid items-center ${
          bottomNavStyle === 'classic_4_dot' || bottomNavStyle === 'gauge_4'
            ? 'grid-cols-4'
            : 'grid-cols-3'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setSearchOpen(false);
            setSearchQuery('');
            onChangeTab('home');
          }}
          aria-label="Campaigns home"
          className={`h-full flex items-center justify-center ${
            activeTab === 'home' && !searchOpen ? 'text-[#1c1e21]' : 'text-[#65676b]'
          }`}
        >
          <MetaHomeIcon
            active={activeTab === 'home' && !searchOpen}
            className="w-[1.5rem] h-[1.5rem]"
          />
        </button>

        <button
          type="button"
          onClick={() => {
            setIsScrolled(false);
            setSearchOpen(false);
            onChangeTab('opportunity');
          }}
          aria-label="Opportunity score"
          className={`h-full flex items-center justify-center ${
            activeTab === 'opportunity' ? 'text-[#1877f2]' : 'text-[#3c4043]'
          }`}
        >
          {bottomNavStyle === 'gauge_3' || bottomNavStyle === 'gauge_4' ? (
            <OpportunityGaugeNavIcon
              score={account.opportunityScore}
              active={activeTab === 'opportunity'}
              className="w-[1.9375rem] h-[1.9375rem]"
            />
          ) : (
            <span className="relative inline-flex items-center justify-center">
              <Lightbulb className="w-[1.5625rem] h-[1.5625rem] stroke-[1.8]" />
              {bottomNavStyle === 'classic_4_dot' && (
                <span className="absolute -top-[0.125rem] -right-[0.125rem] w-[0.5625rem] h-[0.5625rem] rounded-full bg-[#e41e3f] ring-[1.5px] ring-white" />
              )}
            </span>
          )}
        </button>

        {(bottomNavStyle === 'classic_4_dot' || bottomNavStyle === 'gauge_4') && (
          <button
            type="button"
            onClick={() => {
              const shouldOpen = activeTab !== 'home' || !searchOpen;
              onChangeTab('home');
              setSearchOpen(shouldOpen);
              if (!shouldOpen) {
                setSearchQuery('');
              } else {
                setTimeout(() => {
                  searchInputRef.current?.focus();
                  searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 70);
              }
            }}
            aria-label="Search campaigns"
            className={`h-full flex items-center justify-center ${
              activeTab === 'home' && searchOpen ? 'text-[#1877f2]' : 'text-[#3c4043]'
            }`}
          >
            <Search className="w-[1.5rem] h-[1.5rem] stroke-[1.9]" />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setIsScrolled(false);
            setSearchOpen(false);
            onChangeTab('settings');
          }}
          aria-label={
            bottomNavStyle === 'classic_4_dot' || bottomNavStyle === 'gauge_4'
              ? 'Menu and settings'
              : 'Help and settings'
          }
          className={`h-full flex items-center justify-center ${
            activeTab === 'settings' ? 'text-[#1877f2]' : 'text-[#3c4043]'
          }`}
        >
          {bottomNavStyle === 'classic_4_dot' || bottomNavStyle === 'gauge_4' ? (
            <Menu className="w-[1.5625rem] h-[1.5625rem] stroke-[1.9]" />
          ) : (
            <HelpCircle className="w-[1.5625rem] h-[1.5625rem] stroke-[1.8]" />
          )}
        </button>
      </nav>

      {/* Date Filter Bottom Sheet matching Video frame_004 (bg-[#e6f2fd]) */}
      <BottomSheet open={dateSheetOpen} onClose={() => setDateSheetOpen(false)} title="Filter by date">
        <div>
          {getDateRangeOptions().map((opt) => {
            const isSelected = dateFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  onChangeDateFilter(opt.key);
                  setDateSheetOpen(false);
                }}
                className={`w-full px-[1.25rem] h-[3.625rem] flex items-center justify-between text-left transition-colors ${
                  isSelected ? 'bg-[#e6f2fd]' : 'hover:bg-black/[0.02]'
                }`}
              >
                <div>
                  <div className="text-[0.96875rem] font-medium text-[#1c1e21] leading-[1.25]">{opt.label}</div>
                  <div className="text-[0.78125rem] text-[#65676b] mt-[0.125rem] tabular-nums leading-[1.2]">{opt.rangeText}</div>
                </div>
                <div
                  className={`w-[1.25rem] h-[1.25rem] rounded-full border-2 flex items-center justify-center shrink-0 ${
                    isSelected ? 'border-[#1c1e21]' : 'border-[#9aa0a6]'
                  }`}
                >
                  {isSelected && <div className="w-[0.625rem] h-[0.625rem] rounded-full bg-[#1c1e21]" />}
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Status Filter Bottom Sheet */}
      <BottomSheet open={statusSheetOpen} onClose={() => setStatusSheetOpen(false)} title="Filter by status">
        <div className="px-4 py-2 space-y-1">
          {(
            [
              { key: 'all', label: 'All campaigns' },
              { key: 'Active', label: 'Active' },
              { key: 'Paused', label: 'Off' },
              { key: 'Draft', label: 'Draft' },
              { key: 'Completed', label: 'Completed' },
            ] as { key: StatusFilterKey; label: string }[]
          ).map((item) => {
            const active = statusFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onChangeStatusFilter(item.key);
                  setStatusSheetOpen(false);
                }}
                className={`w-full px-4 py-3 rounded-xl flex items-center justify-between text-[15px] font-medium ${
                  active ? 'bg-[#e7f3ff] text-[#1877f2]' : 'text-[#1c1e21] hover:bg-black/[0.03]'
                }`}
              >
                <span>{item.label}</span>
                {active && <Check className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Sort & Filter Sheet */}
      <BottomSheet open={sortSheetOpen} onClose={() => setSortSheetOpen(false)} title="Sort campaigns">
        <div className="px-4 py-2 space-y-1">
          {(
            [
              { key: 'default', label: 'Default order' },
              { key: 'spent_desc', label: 'Amount spent (High to Low)' },
              { key: 'results_desc', label: 'Results (High to Low)' },
              { key: 'cpr_asc', label: 'Cost per result (Low to High)' },
              { key: 'name_asc', label: 'Campaign name (A–Z)' },
            ] as { key: SortField; label: string }[]
          ).map((item) => {
            const active = sortField === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onChangeSortField(item.key);
                  setSortSheetOpen(false);
                }}
                className={`w-full px-4 py-3 rounded-xl flex items-center justify-between text-[15px] font-medium ${
                  active ? 'bg-[#e7f3ff] text-[#1877f2]' : 'text-[#1c1e21] hover:bg-black/[0.03]'
                }`}
              >
                <span>{item.label}</span>
                {active && <Check className="w-4 h-4" />}
              </button>
            );
          })}
          <div className="pt-2 mt-2 border-t border-black/[0.06]">
            <button
              type="button"
              onClick={() => {
                onRefresh();
                setSortSheetOpen(false);
              }}
              className="w-full px-4 py-3 rounded-xl flex items-center justify-center gap-2 text-[14px] font-semibold bg-[#f4f6f9] text-[#1877f2]"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh campaign data</span>
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Notifications Sheet */}
      <BottomSheet open={notifSheetOpen} onClose={() => setNotifSheetOpen(false)} title="Notifications">
        <div className="px-4 py-2 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] text-[#65676b]">
              {unreadNotificationsCount} unread alerts on {account.name}
            </span>
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={onMarkNotificationsRead}
                className="text-[12px] font-semibold text-[#1877f2]"
              >
                Mark all read
              </button>
            )}
          </div>
          {account.notifications.length === 0 ? (
            <p className="text-center text-[13px] text-[#65676b] py-6">No notifications yet.</p>
          ) : (
            account.notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3 rounded-xl border ${
                  n.unread ? 'bg-[#e7f3ff]/60 border-[#cfe2ff]' : 'bg-[#f7f8fa] border-[#e4e6eb]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-[#1c1e21]">{n.title}</span>
                  <span className="text-[11px] text-[#65676b] shrink-0">{n.timeAgo}</span>
                </div>
                <p className="text-[12px] text-[#4b4f56] mt-1 leading-relaxed">{n.body}</p>
              </div>
            ))
          )}
        </div>
      </BottomSheet>

      {/* Analyse Breakdown Sheet */}
      <BottomSheet
        open={analyseSheetOpen}
        onClose={() => setAnalyseSheetOpen(false)}
        title={`Performance Summary (${selectedDateOption.label})`}
      >
        <div className="px-4 py-2 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-[#f4f7fc]">
              <div className="text-[11px] text-[#65676b]">Amount Spent</div>
              <div className="text-[17px] font-bold tabular-nums text-[#1c1e21]">
                {formatMoney(totalAmountSpent, currency)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#f4f7fc]">
              <div className="text-[11px] text-[#65676b]">Total Results</div>
              <div className="text-[17px] font-bold tabular-nums text-[#1c1e21]">{totalResults}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#f4f7fc]">
              <div className="text-[11px] text-[#65676b]">Avg Cost per Result</div>
              <div className="text-[17px] font-bold tabular-nums text-[#1c1e21]">
                {formatMoney(computeCostPerResult(totalAmountSpent, totalResults), currency)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#f4f7fc]">
              <div className="text-[11px] text-[#65676b]">Impressions</div>
              <div className="text-[17px] font-bold tabular-nums text-[#1c1e21]">
                {totalImpressions.toLocaleString()}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-[#65676b] px-1">
            Data source: {dataSource.mode === 'live_meta_api' ? 'Connected Meta Marketing API' : 'Editable Test Workspace'}.
          </p>
        </div>
      </BottomSheet>

      {/* Campaign Quick Action Menu (⋮) */}
      <BottomSheet
        open={Boolean(menuCampaign)}
        onClose={() => setMenuCampaign(null)}
        title={menuCampaign?.name}
      >
        {menuCampaign && (
          <div className="px-4 py-1 space-y-1">
            <button
              type="button"
              onClick={() => {
                const id = menuCampaign.id;
                setMenuCampaign(null);
                onOpenCampaignDetail(id);
              }}
              className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#65676b]" />
              <span>View campaign details</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = menuCampaign;
                setMenuCampaign(null);
                onOpenEditCampaign(target);
              }}
              className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
            >
              <Edit3 className="w-4 h-4 text-[#65676b]" />
              <span>Edit campaign</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const id = menuCampaign.id;
                setMenuCampaign(null);
                onToggleCampaignStatus(id);
              }}
              className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
            >
              {menuCampaign.status === 'Active' ? (
                <>
                  <Pause className="w-4 h-4 text-[#65676b]" />
                  <span>Turn off campaign</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 text-[#147a47]" />
                  <span>Turn on campaign</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                const id = menuCampaign.id;
                setMenuCampaign(null);
                onDuplicateCampaign(id);
              }}
              className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
            >
              <Copy className="w-4 h-4 text-[#65676b]" />
              <span>Duplicate campaign</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = menuCampaign;
                setMenuCampaign(null);
                setConfirmDeleteCampaign(target);
              }}
              className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium text-[#d92d20] hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete campaign</span>
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Delete Confirmation Sheet */}
      <BottomSheet
        open={Boolean(confirmDeleteCampaign)}
        onClose={() => setConfirmDeleteCampaign(null)}
        title="Delete campaign?"
      >
        {confirmDeleteCampaign && (
          <div className="px-5 py-2 space-y-4">
            <p className="text-[14px] text-[#4b4f56] leading-relaxed">
              Are you sure you want to permanently delete <strong className="text-[#1c1e21]">{confirmDeleteCampaign.name}</strong>? This removes it permanently from this device and your Google Cloud workspace.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteCampaign(null)}
                className="h-11 rounded-xl border border-[#dce1e7] font-semibold text-[14px] text-[#1c1e21]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDeleteCampaign.id;
                  setConfirmDeleteCampaign(null);
                  onDeleteCampaign(id);
                }}
                className="h-11 rounded-xl bg-[#d92d20] text-white font-semibold text-[14px]"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Quick Add Funds Sheet (from Dashboard out-of-funds card) */}
      <BottomSheet
        open={addFundsSheetOpen}
        onClose={() => setAddFundsSheetOpen(false)}
        title="Add funds"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const num = Number(quickFundsAmount);
            if (!onAddFunds || !Number.isFinite(num) || num <= 0) return;
            onAddFunds(account.id, num, quickFundsMethod);
            setAddFundsSheetOpen(false);
          }}
          className="px-5 py-2 space-y-4"
        >
          <p className="text-[13px] text-[#4b4f56] leading-snug">
            Add prepaid funds to <strong>{account.name}</strong> to resume delivering your ads and
            record a <strong>Funded</strong> entry in Billing.
          </p>
          <div>
            <label className="block text-[13px] font-semibold text-[#1c1e21] mb-1.5">
              Amount ({account.currency})
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#65676b] font-bold">
                {getCurrencySymbol(account.currency)}
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                value={quickFundsAmount}
                onChange={(e) => setQuickFundsAmount(e.target.value)}
                className="w-full h-11 pl-8 pr-3 rounded-lg bg-[#f5f6f8] border border-[#dce1e7] text-[#1c1e21] text-[16px] font-bold tabular-nums focus:outline-none focus:border-[#1877f2]"
                required
              />
            </div>
            <div className="flex gap-2 mt-2">
              {['500', '1000', '5000', '15400'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQuickFundsAmount(preset)}
                  className="px-2.5 py-1 rounded-md bg-[#eef2f6] text-[12px] font-semibold text-[#1c1e21] hover:bg-[#e1e7ee] tabular-nums"
                >
                  +{getCurrencySymbol(account.currency)}
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[#1c1e21] mb-1.5">
              Payment method
            </label>
            <select
              value={quickFundsMethod}
              onChange={(e) => setQuickFundsMethod(e.target.value)}
              className="w-full h-11 px-3 rounded-lg bg-[#f5f6f8] border border-[#dce1e7] text-[#1c1e21] text-[14px]"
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

      {/* Pay Remaining Balance Sheet (opened from Settings tab) */}
      <BottomSheet
        open={payRemainingOpen}
        onClose={() => setPayRemainingOpen(false)}
        title="Pay remaining balance"
      >
        {(() => {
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
          const shortPayDate = formatShortDateFromISO(resolvedPayDateISO);

          return (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onPayRemainingBalance || parsedPayAmount <= 0) return;
                onPayRemainingBalance(account.id, resolvedPayDateISO, parsedPayAmount);
                setPayRemainingOpen(false);
                setSettingsToast(
                  `Paid ${formatMoney(parsedPayAmount, currency)} on ${shortPayDate} (recorded in Billing)`
                );
                window.setTimeout(() => setSettingsToast(null), 3200);
              }}
              className="px-5 py-2 space-y-4"
            >
              <p className="text-[13px] text-[#4b4f56] leading-snug">
                Moves prepaid balance into ad spend on your chosen date and records a{' '}
                <strong>Paid</strong> bill in Billing &rarr; Payment activity.
              </p>

              <div>
                <label className="block text-[13px] font-semibold text-[#1c1e21] mb-1.5">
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
                          : 'bg-[#f5f6f8] border-[#dce1e7] text-[#1c1e21] hover:bg-[#ebedf0]'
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
                    className="mt-2.5 w-full h-11 px-3 rounded-lg bg-[#f5f6f8] border border-[#dce1e7] text-[#1c1e21] text-[14px] focus:outline-none focus:border-[#1877f2]"
                    required
                  />
                )}
                <p className="text-[12px] text-[#65676b] mt-1.5">
                  Selected date: <strong className="text-[#1c1e21]">{shortPayDate}</strong>
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[13px] font-semibold text-[#1c1e21]">
                    Amount to pay ({currency})
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmount(account.availableFunds.toFixed(2))}
                    className="text-[12px] font-semibold text-[#1877f2] hover:underline"
                  >
                    Full ({formatMoney(account.availableFunds, currency)})
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#65676b] font-bold">
                    {getCurrencySymbol(currency)}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={account.availableFunds}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full h-11 pl-8 pr-3 rounded-lg bg-[#f5f6f8] border border-[#dce1e7] text-[#1c1e21] text-[16px] font-bold tabular-nums focus:outline-none focus:border-[#1877f2]"
                    required
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[#f5f6f8] border border-[#e4e6eb] px-3.5 py-2.5 space-y-1 text-[12px]">
                <div className="flex items-center justify-between text-[#65676b]">
                  <span>Ad spend (excl. GST)</span>
                  <span className="tabular-nums text-[#1c1e21] font-medium">
                    {formatMoney(paySubtotal, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#65676b]">
                  <span>GST (18%)</span>
                  <span className="tabular-nums text-[#1c1e21] font-medium">
                    {formatMoney(payTax, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-[#dcdfe5] text-[#1c1e21] font-semibold">
                  <span>Total Paid</span>
                  <span className="tabular-nums">
                    {formatMoney(parsedPayAmount, currency)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={parsedPayAmount <= 0}
                className="w-full h-11 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] disabled:opacity-50 text-white font-semibold text-[14px]"
              >
                Pay {formatMoney(parsedPayAmount, currency)} on {shortPayDate}
              </button>
            </form>
          );
        })()}
      </BottomSheet>
    </div>
  );
};
