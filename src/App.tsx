import { useEffect, useState } from 'react';
import { AdPreviewScreen } from './components/AdPreviewScreen';
import {
  ALL_STATUS_NOTIF_ICONS,
  AndroidShell,
  DEFAULT_SIM_NETWORK_PREFS,
  DEFAULT_STATUS_NOTIF_ICONS,
  useDeviceBattery,
  useDeviceNetwork,
  type BatteryIconStyle,
  type DataSpeedMode,
  type NetworkMode,
  type SimNetworkPrefs,
  type StatusNotifIconId,
} from './components/AndroidShell';
import { AuthScreen } from './components/AuthScreen';
import { BillingScreen } from './components/BillingScreen';
import { BottomSheet } from './components/BottomSheet';
import { CampaignDetailScreen } from './components/CampaignDetailScreen';
import { CampaignFormSheet } from './components/CampaignFormSheet';
import { DashboardScreen, type BottomNavStyle } from './components/DashboardScreen';
import { EditAdCreativeScreen } from './components/EditAdCreativeScreen';
import { EditSetupScreen } from './components/EditSetupScreen';
import { PaymentActivityScreen } from './components/PaymentActivityScreen';
import { SelectAccountScreen } from './components/SelectAccountScreen';
import { TransactionDetailScreen } from './components/TransactionDetailScreen';
import { useAdsStore } from './store/useAdsStore';
import type { Campaign, DashboardTab, ScreenRoute } from './types/ads';

const HIDE_BARS_STORAGE_KEY = 'meta_ads_hide_bars_v2';
const BATTERY_STYLE_STORAGE_KEY = 'meta_ads_battery_style_v1';
const BATTERY_MANUAL_STORAGE_KEY = 'meta_ads_battery_manual_v1';
const STATUS_NOTIFS_STORAGE_KEY = 'meta_ads_status_notifs_v1';
const SIM_NETWORK_STORAGE_KEY = 'meta_ads_sim_network_v1';
const BOTTOM_NAV_STYLE_STORAGE_KEY = 'meta_ads_bottom_nav_style_by_acc_v1';
const VALID_STATUS_NOTIF_IDS = new Set<string>(ALL_STATUS_NOTIF_ICONS.map((item) => item.id));
const VALID_NETWORK_MODES = new Set<string>(['auto', '5G', '4G+', '4G', '3G', 'wifi']);
const VALID_SPEED_MODES = new Set<string>(['off', 'traffic', 'link']);

export default function App() {
  const store = useAdsStore();
  const liveBattery = useDeviceBattery();
  const [routeStack, setRouteStack] = useState<ScreenRoute[]>([{ name: 'dashboard' }]);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('home');
  const [recentsOpen, setRecentsOpen] = useState(false);

  const [hideSimulatedBars, setHideSimulatedBars] = useState<boolean>(() => {
    try {
      localStorage.removeItem('meta_ads_hide_simulated_bars');
      return localStorage.getItem(HIDE_BARS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(false);
  const [manualFullscreen, setManualFullscreen] = useState<boolean>(false);
  const [isTopLevelAndroidBrowser, setIsTopLevelAndroidBrowser] = useState<boolean>(false);

  const [batteryStyle, setBatteryStyle] = useState<BatteryIconStyle>(() => {
    try {
      const saved = localStorage.getItem(BATTERY_STYLE_STORAGE_KEY);
      if (
        saved === 'classic' ||
        saved === 'vertical' ||
        saved === 'ios_pill' ||
        saved === 'miui_inside'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage read errors
    }
    return 'classic';
  });

  const [bottomNavStyleByAccount, setBottomNavStyleByAccount] = useState<
    Record<string, BottomNavStyle>
  >(() => {
    try {
      const raw = localStorage.getItem(BOTTOM_NAV_STYLE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          const clean: Record<string, BottomNavStyle> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (
              v === 'classic_3' ||
              v === 'gauge_3' ||
              v === 'classic_4_dot' ||
              v === 'gauge_4'
            ) {
              clean[k] = v;
            }
          }
          return clean;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return {};
  });

  const [manualBattery, setManualBattery] = useState<{ pct: number; charging: boolean } | null>(() => {
    try {
      const raw = localStorage.getItem(BATTERY_MANUAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { pct?: unknown; charging?: unknown };
        if (parsed && typeof parsed.pct === 'number' && Number.isFinite(parsed.pct)) {
          return {
            pct: Math.max(1, Math.min(100, Math.round(parsed.pct))),
            charging: Boolean(parsed.charging),
          };
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return null;
  });

  const [statusNotifPrefs, setStatusNotifPrefs] = useState<{
    icons: StatusNotifIconId[];
    showDot: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem(STATUS_NOTIFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { icons?: unknown; showDot?: unknown };
        if (parsed && Array.isArray(parsed.icons)) {
          const seen = new Set<StatusNotifIconId>();
          const clean: StatusNotifIconId[] = [];
          for (const entry of parsed.icons) {
            if (typeof entry === 'string' && VALID_STATUS_NOTIF_IDS.has(entry)) {
              const id = entry as StatusNotifIconId;
              if (!seen.has(id)) {
                seen.add(id);
                clean.push(id);
              }
            }
          }
          return {
            icons: clean,
            showDot: typeof parsed.showDot === 'boolean' ? parsed.showDot : true,
          };
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return { icons: DEFAULT_STATUS_NOTIF_ICONS, showDot: true };
  });

  const [simNetworkPrefs, setSimNetworkPrefs] = useState<SimNetworkPrefs>(() => {
    try {
      const raw = localStorage.getItem(SIM_NETWORK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<keyof SimNetworkPrefs, unknown>>;
        if (parsed && typeof parsed === 'object') {
          return {
            simCount: parsed.simCount === 1 ? 1 : 2,
            simLabel: typeof parsed.simLabel === 'string' ? parsed.simLabel.slice(0, 10) : '',
            networkMode:
              typeof parsed.networkMode === 'string' && VALID_NETWORK_MODES.has(parsed.networkMode)
                ? (parsed.networkMode as NetworkMode)
                : 'auto',
            showVoLTE: Boolean(parsed.showVoLTE),
            speedMode:
              typeof parsed.speedMode === 'string' && VALID_SPEED_MODES.has(parsed.speedMode)
                ? (parsed.speedMode as DataSpeedMode)
                : 'traffic',
          };
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_SIM_NETWORK_PREFS;
  });

  const liveNetwork = useDeviceNetwork(simNetworkPrefs.speedMode === 'traffic');

  useEffect(() => {
    try {
      localStorage.setItem(HIDE_BARS_STORAGE_KEY, String(hideSimulatedBars));
    } catch {
      // Ignore storage write errors
    }
  }, [hideSimulatedBars]);

  useEffect(() => {
    try {
      localStorage.setItem(BATTERY_STYLE_STORAGE_KEY, batteryStyle);
    } catch {
      // Ignore storage write errors
    }
  }, [batteryStyle]);

  useEffect(() => {
    try {
      if (manualBattery === null) {
        localStorage.removeItem(BATTERY_MANUAL_STORAGE_KEY);
      } else {
        localStorage.setItem(BATTERY_MANUAL_STORAGE_KEY, JSON.stringify(manualBattery));
      }
    } catch {
      // Ignore storage write errors
    }
  }, [manualBattery]);

  useEffect(() => {
    try {
      localStorage.setItem(STATUS_NOTIFS_STORAGE_KEY, JSON.stringify(statusNotifPrefs));
    } catch {
      // Ignore storage write errors
    }
  }, [statusNotifPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(SIM_NETWORK_STORAGE_KEY, JSON.stringify(simNetworkPrefs));
    } catch {
      // Ignore storage write errors
    }
  }, [simNetworkPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(BOTTOM_NAV_STYLE_STORAGE_KEY, JSON.stringify(bottomNavStyleByAccount));
    } catch {
      // Ignore storage write errors
    }
  }, [bottomNavStyleByAccount]);

  useEffect(() => {
    const checkFs = () => {
      const displayFs =
        typeof window.matchMedia === 'function' &&
        (window.matchMedia('(display-mode: fullscreen)').matches ||
          window.matchMedia('(display-mode: standalone)').matches);
      const nativeFs = Boolean(document.fullscreenElement);
      const viewportFull =
        window.innerWidth <= 540 &&
        window.screen?.height > 500 &&
        window.innerHeight >= window.screen.height - 48;
      setIsBrowserFullscreen(nativeFs || displayFs || viewportFull);

      let inIframe = false;
      try {
        inIframe = window.self !== window.top;
      } catch {
        inIframe = true;
      }
      const isAndroidUA = /Android/i.test(navigator.userAgent);
      setIsTopLevelAndroidBrowser(isAndroidUA && !inIframe && window.innerWidth <= 540);
    };
    checkFs();
    document.addEventListener('fullscreenchange', checkFs);
    window.addEventListener('resize', checkFs);
    return () => {
      document.removeEventListener('fullscreenchange', checkFs);
      window.removeEventListener('resize', checkFs);
    };
  }, []);

  const isFullscreenActive = isBrowserFullscreen || manualFullscreen;
  const showAndroidSystemBars =
    !hideSimulatedBars && (isFullscreenActive || !isTopLevelAndroidBrowser);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && !manualFullscreen) {
        setHideSimulatedBars(false);
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        } else {
          setManualFullscreen(true);
        }
      } else {
        setManualFullscreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      }
    } catch {
      // Fallback if iframe blocks native Fullscreen API
      setHideSimulatedBars(false);
      setManualFullscreen((v) => !v);
    }
  };

  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    campaign: Campaign | null;
  }>({ open: false, mode: 'create', campaign: null });

  const currentRoute = routeStack[routeStack.length - 1] || { name: 'dashboard' };

  const navigateTo = (next: ScreenRoute) => {
    setRouteStack((prev) => [...prev, next]);
  };

  const goBack = () => {
    if (formState.open) {
      setFormState((s) => ({ ...s, open: false }));
      return;
    }
    if (recentsOpen) {
      setRecentsOpen(false);
      return;
    }
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const goHome = () => {
    setFormState((s) => ({ ...s, open: false }));
    setRecentsOpen(false);
    setDashboardTab('home');
    setRouteStack([{ name: 'dashboard' }]);
  };

  const handleLogout = () => {
    setFormState({ open: false, mode: 'create', campaign: null });
    setRecentsOpen(false);
    setDashboardTab('home');
    setRouteStack([{ name: 'dashboard' }]);
    store.logoutAccount();
  };

  const isDarkBillingRoute =
    store.isAuthenticated &&
    (currentRoute.name === 'billing' ||
      currentRoute.name === 'payment_activity' ||
      currentRoute.name === 'transaction_detail');

  const renderDashboard = () => (
    <DashboardScreen
      account={store.currentAccount}
      campaigns={store.filteredCampaigns}
      allAccountCampaignsCount={store.accountCampaigns.length}
      activeCampaignsCount={store.activeCampaignsCount}
      totalAmountSpent={store.totalAmountSpentForDate}
      unreadNotificationsCount={store.getUnreadBadgeCount(store.currentAccount.id)}
      dateFilter={store.dateFilter}
      statusFilter={store.statusFilter}
      sortField={store.sortField}
      isRefreshing={store.isRefreshing}
      dataSource={store.dataSource}
      activeTab={dashboardTab}
      isFullscreen={isFullscreenActive}
      hideSimulatedBars={hideSimulatedBars}
      showAndroidSystemBars={showAndroidSystemBars}
      batteryStyle={batteryStyle}
      onChangeBatteryStyle={setBatteryStyle}
      liveBattery={liveBattery}
      manualBattery={manualBattery}
      onChangeManualBattery={setManualBattery}
      statusNotifIcons={statusNotifPrefs.icons}
      onChangeStatusNotifIcons={(icons) =>
        setStatusNotifPrefs((prev) => ({ ...prev, icons }))
      }
      showNotifMoreDot={statusNotifPrefs.showDot}
      onChangeShowNotifMoreDot={(showDot) =>
        setStatusNotifPrefs((prev) => ({ ...prev, showDot }))
      }
      liveNetwork={liveNetwork}
      simNetworkPrefs={simNetworkPrefs}
      onChangeSimNetworkPrefs={setSimNetworkPrefs}
      bottomNavStyle={bottomNavStyleByAccount[store.currentAccount.id] || 'classic_3'}
      onChangeBottomNavStyle={(nextStyle) => {
        const accId = store.currentAccount.id;
        setBottomNavStyleByAccount((prev) => ({ ...prev, [accId]: nextStyle }));
      }}
      cloudUser={store.cloudUser}
      cloudSyncStatus={store.cloudSyncStatus}
      cloudError={store.cloudError}
      onConnectGoogle={store.connectGoogleCloud}
      onDisconnectGoogle={store.disconnectGoogleCloud}
      onRetryCloudSync={store.retryCloudSync}
      onChangeTab={setDashboardTab}
      onChangeDateFilter={store.setDateFilter}
      onChangeStatusFilter={store.setStatusFilter}
      onChangeSortField={store.setSortField}
      onOpenSelectAccount={() => navigateTo({ name: 'select_account' })}
      onOpenCampaignDetail={(id) => navigateTo({ name: 'campaign_detail', campaignId: id })}
      onOpenCreateCampaign={() => setFormState({ open: true, mode: 'create', campaign: null })}
      onOpenEditCampaign={(c) => setFormState({ open: true, mode: 'edit', campaign: c })}
      onDuplicateCampaign={(id) => {
        store.duplicateCampaign(id);
      }}
      onToggleCampaignStatus={(id) => {
        void store.toggleCampaignStatus(id);
      }}
      onDeleteCampaign={(id) => {
        store.deleteCampaign(id);
      }}
      onOpenBilling={() => navigateTo({ name: 'billing', accountId: store.currentAccount.id })}
      onAddFunds={store.addFunds}
      autoSettleLabel={store.getAccountAutoSettleLabel(store.currentAccount.id)}
      onPayRemainingBalance={store.payRemainingBalance}
      onRefresh={() => {
        void store.refreshData();
      }}
      onMarkNotificationsRead={() => store.markNotificationsRead(store.currentAccount.id)}
      onResetWorkspace={store.resetTestWorkspace}
      onToggleFullscreen={() => {
        void toggleFullscreen();
      }}
      onToggleHideBars={() => setHideSimulatedBars((v) => !v)}
      onLogout={handleLogout}
      onEnsureMediaLoaded={store.ensureCampaignMediaLoaded}
    />
  );

  const renderScreen = () => {
    if (!store.isAuthenticated) {
      return (
        <AuthScreen
          savedAccounts={store.accounts}
          cloudUser={store.cloudUser}
          cloudSyncStatus={store.cloudSyncStatus}
          cloudError={store.cloudError}
          onConnectGoogle={store.connectGoogleCloud}
          onDisconnectGoogle={store.disconnectGoogleCloud}
          onLoginByUsername={(username) => {
            const res = store.loginByUsername(username);
            if (res.ok) {
              setDashboardTab('home');
              setRouteStack([{ name: 'dashboard' }]);
            }
            return res;
          }}
          onCreateAccount={(input) => {
            const res = store.createAccount(input);
            if (res.ok) {
              setDashboardTab('home');
              setRouteStack([{ name: 'dashboard' }]);
            }
            return res;
          }}
        />
      );
    }

    if (currentRoute.name === 'select_account') {
      return (
        <SelectAccountScreen
          currentAccount={store.currentAccount}
          campaigns={store.campaigns}
          onClose={goBack}
          onOpenBillingForAccount={(accountId) => {
            store.selectAccount(accountId);
            navigateTo({ name: 'billing', accountId });
          }}
          onLogout={handleLogout}
          onCreateAccount={store.createAccount}
          onRenameAccountId={(oldId, newId) => {
            const res = store.renameAccountId(oldId, newId);
            if (res.ok) {
              setRouteStack((prev) =>
                prev.map((r) =>
                  'accountId' in r && r.accountId === oldId ? { ...r, accountId: res.newId } : r
                )
              );
            }
            return res;
          }}
        />
      );
    }

    if (currentRoute.name === 'campaign_detail') {
      const campaign = store.campaigns.find((c) => c.id === currentRoute.campaignId);
      if (!campaign) {
        return renderDashboard();
      }

      const detailAccount =
        store.accounts.find((a) => a.id === campaign.accountId) || store.currentAccount;

      return (
        <CampaignDetailScreen
          account={detailAccount}
          campaign={campaign}
          initialDateFilter={store.dateFilter}
          onBack={goBack}
          onOpenEditCampaign={(c) => setFormState({ open: true, mode: 'edit', campaign: c })}
          onOpenEditSetup={(c) => navigateTo({ name: 'edit_setup', campaignId: c.id })}
          onDuplicateCampaign={(id) => {
            const copy = store.duplicateCampaign(id);
            if (copy) {
              navigateTo({ name: 'campaign_detail', campaignId: copy.id });
            }
          }}
          onToggleCampaignStatus={(id) => {
            void store.toggleCampaignStatus(id);
          }}
          onDeleteCampaign={(id) => {
            store.deleteCampaign(id);
            goHome();
          }}
          onUpdateCampaign={store.updateCampaign}
          onOpenEditAdCreative={(id) => navigateTo({ name: 'edit_ad_creative', campaignId: id })}
          onOpenAdPreview={(id) => navigateTo({ name: 'ad_preview', campaignId: id })}
          onEnsureMediaLoaded={store.ensureCampaignMediaLoaded}
          onUploadMedia={store.uploadMediaToCloud}
          cloudUserUid={store.cloudUser?.uid || null}
        />
      );
    }

    if (currentRoute.name === 'edit_setup') {
      const campaign = store.campaigns.find((c) => c.id === currentRoute.campaignId);
      if (campaign) {
        const setupAccount =
          store.accounts.find((a) => a.id === campaign.accountId) || store.currentAccount;
        return (
          <EditSetupScreen
            account={setupAccount}
            campaign={campaign}
            onBack={goBack}
            onUpdateCampaign={store.updateCampaign}
            onOpenEditAdCreative={(id) => navigateTo({ name: 'edit_ad_creative', campaignId: id })}
            onUploadMedia={store.uploadMediaToCloud}
            cloudUserUid={store.cloudUser?.uid || null}
          />
        );
      }
    }

    if (currentRoute.name === 'edit_ad_creative') {
      const campaign = store.campaigns.find((c) => c.id === currentRoute.campaignId);
      if (campaign) {
        return (
          <EditAdCreativeScreen
            campaign={campaign}
            onBack={goBack}
            onPreviewAd={() => navigateTo({ name: 'ad_preview', campaignId: campaign.id })}
            onPublish={(patch) => {
              store.updateCampaign(campaign.id, (prev) => ({
                ...prev,
                creative: {
                  ...prev.creative,
                  headline: patch.headline,
                  primaryText: patch.primaryText,
                  destinationUrl: patch.destinationUrl,
                  ctaLabel: patch.ctaLabel,
                  aiDisclosure: patch.aiDisclosure,
                  websiteOptions: patch.websiteOptions,
                },
              }));
              goBack();
            }}
          />
        );
      }
    }

    if (currentRoute.name === 'ad_preview') {
      const campaign = store.campaigns.find((c) => c.id === currentRoute.campaignId);
      if (campaign) {
        return (
          <AdPreviewScreen
            campaign={campaign}
            cloudUserUid={store.cloudUser?.uid || null}
            cloudAuthReady={store.cloudAuthReady}
            onBack={goBack}
            onToggleLike={store.toggleAdLike}
            onEnsureMediaLoaded={store.ensureCampaignMediaLoaded}
          />
        );
      }
    }

    if (currentRoute.name === 'billing') {
      const targetAcc =
        store.accounts.find((a) => a.id === currentRoute.accountId) || store.currentAccount;
      return (
        <BillingScreen
          account={targetAcc}
          onBack={goBack}
          onOpenPaymentActivity={() =>
            navigateTo({ name: 'payment_activity', accountId: targetAcc.id })
          }
          onAddFunds={store.addFunds}
          onAddPaymentMethod={store.addPaymentMethod}
          onRemovePaymentMethod={store.removePaymentMethod}
          onDismissTaxBanner={store.dismissTaxBanner}
          onVerifyTaxInfo={store.verifyTaxInfo}
          onUpdateBusinessInfo={store.updateBusinessInfo}
        />
      );
    }

    if (currentRoute.name === 'payment_activity') {
      const targetAcc =
        store.accounts.find((a) => a.id === currentRoute.accountId) || store.currentAccount;
      const accTransactions = store.transactions.filter((t) => t.accountId === targetAcc.id);
      return (
        <PaymentActivityScreen
          account={targetAcc}
          transactions={accTransactions}
          onBack={goBack}
          onSelectTransaction={(txId) =>
            navigateTo({
              name: 'transaction_detail',
              accountId: targetAcc.id,
              transactionId: txId,
            })
          }
        />
      );
    }

    if (currentRoute.name === 'transaction_detail') {
      const targetAcc =
        store.accounts.find((a) => a.id === currentRoute.accountId) || store.currentAccount;
      const tx = store.transactions.find((t) => t.id === currentRoute.transactionId);
      if (tx) {
        return (
          <TransactionDetailScreen
            account={targetAcc}
            transaction={tx}
            dataSource={store.dataSource}
            onBack={goBack}
          />
        );
      }
    }

    return renderDashboard();
  };

  return (
    <AndroidShell
      isDarkTheme={isDarkBillingRoute}
      showTopStatusBar={showAndroidSystemBars}
      showBottomNavBar={showAndroidSystemBars}
      batteryStyle={batteryStyle}
      batteryPct={
        liveBattery.supported && manualBattery === null
          ? liveBattery.pct
          : (manualBattery?.pct ?? liveBattery.pct)
      }
      batteryCharging={
        liveBattery.supported && manualBattery === null
          ? liveBattery.charging
          : (manualBattery?.charging ?? liveBattery.charging)
      }
      statusNotifIcons={statusNotifPrefs.icons}
      showNotifMoreDot={statusNotifPrefs.showDot}
      liveNetwork={liveNetwork}
      simNetworkPrefs={simNetworkPrefs}
      onPressRecents={() => setRecentsOpen((v) => !v)}
      onPressHome={goHome}
      onPressBack={goBack}
    >
      {renderScreen()}

      {/* Create / Edit Campaign Sheet */}
      {store.isAuthenticated && (
        <CampaignFormSheet
          open={formState.open}
          mode={formState.mode}
          currency={store.currentAccount.currency}
          accountName={store.currentAccount.name}
          activeDateFilter={store.dateFilter}
          initialCampaign={
            formState.campaign
              ? store.campaigns.find((c) => c.id === formState.campaign?.id) || formState.campaign
              : null
          }
          onClose={() => setFormState((s) => ({ ...s, open: false }))}
          onCreate={(input) => {
            const created = store.createCampaign(input);
            if (input.adRunAmount && input.adRunAmount > 0) {
              store.setDateFilter(
                input.runScheduleMode === 'today_only'
                  ? 'today'
                  : input.runScheduleMode === 'custom'
                    ? 'maximum'
                    : 'yesterday'
              );
              goHome();
            } else {
              if (input.runScheduleMode === 'custom') {
                store.setDateFilter('maximum');
              } else if (input.targetDateKey) {
                store.setDateFilter(input.targetDateKey);
              }
              if (input.splitIntoFourAdSets !== false) {
                goHome();
              } else {
                navigateTo({ name: 'campaign_detail', campaignId: created.id });
              }
            }
          }}
          onSaveEdit={store.updateCampaign}
          onEnsureMediaLoaded={store.ensureCampaignMediaLoaded}
          onUploadMedia={store.uploadMediaToCloud}
          cloudUserUid={store.cloudUser?.uid || null}
        />
      )}

      {/* Android Recents Quick Switcher */}
      <BottomSheet
        open={recentsOpen}
        onClose={() => setRecentsOpen(false)}
        title="App Navigation"
        dark={isDarkBillingRoute}
      >
        <div className="px-4 py-2 space-y-2">
          {store.isAuthenticated && (
            <>
              <button
                type="button"
                onClick={() => {
                  setRecentsOpen(false);
                  goHome();
                }}
                className={`w-full px-4 py-3 rounded-xl text-left font-semibold text-[14px] ${
                  isDarkBillingRoute ? 'bg-[#233740] text-white' : 'bg-[#f4f6f9] text-[#1c1e21]'
                }`}
              >
                Ads Manager Dashboard ({store.currentAccount.name})
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecentsOpen(false);
                  navigateTo({ name: 'select_account' });
                }}
                className={`w-full px-4 py-3 rounded-xl text-left font-semibold text-[14px] ${
                  isDarkBillingRoute ? 'bg-[#233740] text-white' : 'bg-[#f4f6f9] text-[#1c1e21]'
                }`}
              >
                Account Details &amp; New Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecentsOpen(false);
                  navigateTo({ name: 'billing', accountId: store.currentAccount.id });
                }}
                className={`w-full px-4 py-3 rounded-xl text-left font-semibold text-[14px] ${
                  isDarkBillingRoute ? 'bg-[#233740] text-white' : 'bg-[#f4f6f9] text-[#1c1e21]'
                }`}
              >
                Billing &amp; Payments
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecentsOpen(false);
                  navigateTo({ name: 'payment_activity', accountId: store.currentAccount.id });
                }}
                className={`w-full px-4 py-3 rounded-xl text-left font-semibold text-[14px] ${
                  isDarkBillingRoute ? 'bg-[#233740] text-white' : 'bg-[#f4f6f9] text-[#1c1e21]'
                }`}
              >
                Payment Activity
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setRecentsOpen(false);
              void toggleFullscreen();
            }}
            className={`w-full px-4 py-3 rounded-xl text-left font-semibold text-[14px] ${
              isDarkBillingRoute ? 'bg-[#233740] text-white' : 'bg-[#e7f3ff] text-[#1464d6]'
            }`}
          >
            {isFullscreenActive
              ? 'Exit Full Screen Mode'
              : 'Enter Full Screen Mode'}
          </button>

          {store.isAuthenticated && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full px-4 py-3 rounded-xl text-left font-semibold text-[14px] bg-[#fee4e2]/80 text-[#b42318]"
            >
              Log out (@{store.currentAccount.username})
            </button>
          )}
        </div>
      </BottomSheet>
    </AndroidShell>
  );
}
