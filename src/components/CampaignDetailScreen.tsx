import React, { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Copy,
  Edit3,
  MoreVertical,
  Pencil,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import type { AdAccount, Campaign, DateFilterKey } from '../types/ads';
import {
  computeCostPerResult,
  formatMoney,
  getCurrencySymbol,
  getDateOption,
  getDateRangeOptions,
} from '../utils/format';
import { getCampaignMetricsForDate, upsertDayMetricInMetricsMap } from '../utils/dateMetrics';
import { captureThumbnailAndDuration } from '../utils/mediaThumbnail';
import { AdCreativeVisual } from './AdCreativeVisual';
import { BottomSheet } from './BottomSheet';
import {
  AdFrameOutlineIcon,
  AudienceOutlineIcon,
  CardOutlineIcon,
  CreativeEditOutlineIcon,
  FloatingSwirlButton,
  MetaCalendarGridIcon,
  MetaSwirlLogo,
  PlacementsOutlineIcon,
  VideoFilmOutlineIcon,
} from './MetaIcons';

interface CampaignDetailScreenProps {
  account: AdAccount;
  campaign: Campaign;
  initialDateFilter: DateFilterKey;
  onBack: () => void;
  onOpenEditCampaign: (campaign: Campaign) => void;
  onDuplicateCampaign: (campaignId: string) => void;
  onToggleCampaignStatus: (campaignId: string) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onUpdateCampaign: (campaignId: string, updater: (prev: Campaign) => Campaign) => void;
  onOpenEditAdCreative: (campaignId: string) => void;
  onOpenAdPreview: (campaignId: string) => void;
  onEnsureMediaLoaded?: (campaign: Campaign) => Promise<void>;
}

export const CampaignDetailScreen: React.FC<CampaignDetailScreenProps> = ({
  account,
  campaign,
  initialDateFilter,
  onBack,
  onOpenEditCampaign,
  onDuplicateCampaign,
  onToggleCampaignStatus,
  onDeleteCampaign,
  onUpdateCampaign,
  onOpenEditAdCreative,
  onOpenAdPreview,
  onEnsureMediaLoaded,
}) => {
  useEffect(() => {
    if (
      campaign.creative.mediaType === 'Video' &&
      !campaign.creative.customMediaDataUrl &&
      campaign.creative.mediaRefId &&
      onEnsureMediaLoaded
    ) {
      void onEnsureMediaLoaded(campaign);
    }
  }, [
    campaign,
    campaign.creative.customMediaDataUrl,
    campaign.creative.mediaRefId,
    campaign.creative.mediaType,
    onEnsureMediaLoaded,
  ]);
  const [localDateFilter, setLocalDateFilter] = useState<DateFilterKey>(initialDateFilter);
  const [resultsExpanded, setResultsExpanded] = useState(false);
  const [setupExpanded, setSetupExpanded] = useState(false);

  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [adSetMenuOpen, setAdSetMenuOpen] = useState(false);
  const [adMenuOpen, setAdMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [analyseSheetOpen, setAnalyseSheetOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(campaign.dailyBudget));
  const [adNameModalOpen, setAdNameModalOpen] = useState(false);
  const [adNameDraft, setAdNameDraft] = useState(campaign.creative.adName);
  const [audienceModalOpen, setAudienceModalOpen] = useState(false);
  const [audienceDraft, setAudienceDraft] = useState(campaign.audienceSummary);
  const [placementsModalOpen, setPlacementsModalOpen] = useState(false);
  const [placementsDraft, setPlacementsDraft] = useState(campaign.placements);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [isUpdatingMedia, setIsUpdatingMedia] = useState(false);
  const [metricsModalOpen, setMetricsModalOpen] = useState(false);
  const [modalDateKey, setModalDateKey] = useState<DateFilterKey>(initialDateFilter);

  const snap = getCampaignMetricsForDate(campaign, localDateFilter);
  const cpr = computeCostPerResult(snap.amountSpent, snap.results);
  const frequency = snap.reach > 0 ? snap.impressions / snap.reach : 0;
  const cpm = snap.impressions > 0 ? (snap.amountSpent / snap.impressions) * 1000 : 0;
  const ctr = snap.impressions > 0 ? (snap.linkClicks / snap.impressions) * 100 : 0;
  const cpc = snap.linkClicks > 0 ? snap.amountSpent / snap.linkClicks : 0;

  const isActive = campaign.status === 'Active';
  const currency = account.currency;
  const sym = getCurrencySymbol(currency);

  const [metricsDraft, setMetricsDraft] = useState({
    results: String(snap.results),
    amountSpent: String(snap.amountSpent),
    reach: String(snap.reach),
    impressions: String(snap.impressions),
    linkClicks: String(snap.linkClicks),
  });

  const openMetricsEditor = (forDateKey: DateFilterKey = localDateFilter) => {
    const targetSnap = getCampaignMetricsForDate(campaign, forDateKey);
    setModalDateKey(forDateKey);
    setMetricsDraft({
      results: String(targetSnap.results),
      amountSpent: String(targetSnap.amountSpent),
      reach: String(targetSnap.reach),
      impressions: String(targetSnap.impressions),
      linkClicks: String(targetSnap.linkClicks),
    });
    setMetricsModalOpen(true);
  };

  const handleModalDateChange = (nextKey: DateFilterKey) => {
    const targetSnap = getCampaignMetricsForDate(campaign, nextKey);
    setModalDateKey(nextKey);
    setMetricsDraft({
      results: String(targetSnap.results),
      amountSpent: String(targetSnap.amountSpent),
      reach: String(targetSnap.reach),
      impressions: String(targetSnap.impressions),
      linkClicks: String(targetSnap.linkClicks),
    });
  };

  const saveMetricsEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedSnap = {
      results: Math.max(0, Number(metricsDraft.results) || 0),
      amountSpent: Math.max(0, Number(metricsDraft.amountSpent) || 0),
      reach: Math.max(0, Number(metricsDraft.reach) || 0),
      impressions: Math.max(0, Number(metricsDraft.impressions) || 0),
      linkClicks: Math.max(0, Number(metricsDraft.linkClicks) || 0),
    };

    onUpdateCampaign(campaign.id, (prev) => ({
      ...prev,
      metricsByDate: upsertDayMetricInMetricsMap(prev.metricsByDate, modalDateKey, updatedSnap),
    }));
    setLocalDateFilter(modalDateKey);
    setMetricsModalOpen(false);
  };

  const saveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(budgetDraft);
    if (!Number.isFinite(val) || val <= 0) return;
    onUpdateCampaign(campaign.id, (prev) => ({ ...prev, dailyBudget: val }));
    setBudgetModalOpen(false);
  };

  const handleReplaceMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUpdatingMedia(true);

    const isVideoFile = file.type.startsWith('video/');
    const objectUrl = isVideoFile ? URL.createObjectURL(file) : undefined;

    const thumbPromise = objectUrl
      ? captureThumbnailAndDuration(objectUrl)
          .catch(() => ({ thumbnailDataUrl: undefined, durationSeconds: undefined }))
          .finally(() => {
            URL.revokeObjectURL(objectUrl);
          })
      : Promise.resolve<{ thumbnailDataUrl?: string; durationSeconds?: number }>({});

    const readerPromise = new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(file);
    });

    void Promise.all([readerPromise, thumbPromise]).then(async ([dataUrl, captured]) => {
      try {
        if (dataUrl) {
          let thumbUrl = captured.thumbnailDataUrl;
          let durSec = captured.durationSeconds;
          if (!thumbUrl) {
            const fallback = await captureThumbnailAndDuration(dataUrl).catch(() => ({
              thumbnailDataUrl: undefined,
              durationSeconds: undefined,
            }));
            thumbUrl = fallback.thumbnailDataUrl;
            durSec = durSec || fallback.durationSeconds;
          }
          const isImg = dataUrl.startsWith('data:image');
          const nextRefId = `media-${Date.now()}`;
          onUpdateCampaign(campaign.id, (prev) => ({
            ...prev,
            creative: {
              ...prev.creative,
              customMediaDataUrl: dataUrl,
              customThumbnailDataUrl: thumbUrl,
              durationSeconds: durSec || prev.creative.durationSeconds,
              mediaFilename: file.name,
              mediaRefId: nextRefId,
              mediaType: isImg ? 'Image' : 'Video',
              creativeVariant: 'studio_blue',
            },
          }));
        }
      } finally {
        setIsUpdatingMedia(false);
        setMediaModalOpen(false);
      }
    });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 relative bg-transparent animate-[slideInRight_300ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Top Header matching Screenshot 5 */}
      <header className="shrink-0 px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to campaigns"
            className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-[#1c1e21] hover:bg-black/5 shrink-0"
          >
            <ChevronLeft className="w-[22px] h-[22px] stroke-[1.9]" />
          </button>

          <div className="relative w-9 h-9 shrink-0">
            <div className="w-9 h-9 rounded-[6px] overflow-hidden border border-black/10">
              <AdCreativeVisual creative={campaign.creative} size="thumb" />
            </div>
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-[11px] h-[11px] rounded-full border-[2px] border-white ${
                isActive ? 'bg-[#198754]' : 'bg-[#8a8d91]'
              }`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] font-medium text-[#1c1e21] truncate leading-tight">
              {campaign.name}
            </h1>
            <div className="flex items-center gap-1.5 text-[12.5px] leading-tight mt-0.5">
              <span className={`font-normal ${isActive ? 'text-[#167d4b]' : 'text-[#65676b]'}`}>
                {campaign.status}
              </span>
              <span className="text-[#65676b] truncate">{campaign.objective}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Meta Android Blue Switch matching reference screenshot */}
          <button
            type="button"
            role="switch"
            aria-checked={isActive}
            aria-label={isActive ? 'Pause campaign' : 'Activate campaign'}
            onClick={() => onToggleCampaignStatus(campaign.id)}
            className={`relative w-[42px] h-[24px] rounded-full transition-colors duration-200 flex items-center ${
              isActive ? 'bg-[#cfe1fb]' : 'bg-[#d8dadf]'
            }`}
          >
            <span
              className={`w-[24px] h-[24px] rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.18)] block transition-all duration-200 ${
                isActive ? 'translate-x-[18px] bg-[#1868db]' : 'translate-x-0 bg-[#8a8d91]'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Campaign options"
            className="w-9 h-9 -mr-1 rounded-full flex items-center justify-center text-[#1c1e21] hover:bg-black/5"
          >
            <MoreVertical className="w-[18px] h-[18px]" />
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3.5 pb-16 space-y-4 no-scrollbar">
        {/* Edit & Duplicate Action Buttons */}
        <div className="grid grid-cols-2 gap-[0.625rem] pt-[0.125rem]">
          <button
            type="button"
            onClick={() => onOpenEditCampaign(campaign)}
            className="h-[2.75rem] bg-white rounded-[3px] shadow-[0_1.5px_3px_rgba(0,0,0,0.10),0_0.5px_1px_rgba(0,0,0,0.06)] flex items-center justify-center gap-[0.5rem] text-[0.90625rem] font-medium text-[#1c1e21] active:bg-[#f5f6f7]"
          >
            <Pencil className="w-[0.9375rem] h-[0.9375rem] text-[#4b4f56] stroke-[1.8]" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => onDuplicateCampaign(campaign.id)}
            className="h-[2.75rem] bg-white rounded-[3px] shadow-[0_1.5px_3px_rgba(0,0,0,0.10),0_0.5px_1px_rgba(0,0,0,0.06)] flex items-center justify-center gap-[0.5rem] text-[0.90625rem] font-medium text-[#1c1e21] active:bg-[#f5f6f7]"
          >
            <Copy className="w-[0.9375rem] h-[0.9375rem] text-[#4b4f56] stroke-[1.8]" />
            <span>Duplicate</span>
          </button>
        </div>

        {/* Results Section */}
        <section>
          <div className="flex items-center justify-between mb-[0.5rem] pt-[0.125rem]">
            <h2 className="text-[1.125rem] font-bold text-[#1c1e21]">Results</h2>
            <button
              type="button"
              onClick={() => setAnalyseSheetOpen(true)}
              className="flex items-center gap-[0.375rem] text-[0.90625rem] font-normal text-[#1868db]"
            >
              <MetaSwirlLogo size={17} animate={false} />
              <span>Analyse</span>
            </button>
          </div>

          <div className="bg-white rounded-[3px] shadow-[0_1.5px_3px_rgba(0,0,0,0.10),0_0.5px_1px_rgba(0,0,0,0.06)] overflow-hidden">
            {/* Date Filter Tabs inside Results Card */}
            <div className="px-3 py-2.5 border-b border-[#f0f2f5] flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setDateSheetOpen(true)}
                aria-label="Choose custom date preset"
                className="w-[34px] h-[34px] rounded-[4px] bg-white border border-[#dcdfe4] text-[#1c1e21] flex items-center justify-center shrink-0"
              >
                <MetaCalendarGridIcon className="w-[17px] h-[17px]" />
              </button>

              {(['maximum', 'today', 'yesterday'] as DateFilterKey[]).map((key) => {
                const isSelected = localDateFilter === key;
                const opt = getDateOption(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLocalDateFilter(key)}
                    className={`h-[34px] px-3.5 rounded-[4px] text-[14px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[#dfefff] text-[#1464d6]'
                        : 'text-[#1c1e21] hover:bg-[#f0f2f5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              {localDateFilter !== 'maximum' &&
                localDateFilter !== 'today' &&
                localDateFilter !== 'yesterday' && (
                  <button
                    type="button"
                    onClick={() => setDateSheetOpen(true)}
                    className="h-[34px] px-3.5 rounded-[4px] text-[13.5px] font-medium whitespace-nowrap shrink-0 bg-[#dfefff] text-[#1464d6] border border-[#cde0fc]/70"
                  >
                    {getDateOption(localDateFilter).label}
                  </button>
                )}
            </div>

            {/* 3-Column Primary Metrics with hairline vertical dividers */}
            <div className="px-[0.875rem] pt-[0.875rem] pb-[0.5rem] grid grid-cols-[0.92fr_1.04fr_1.04fr]">
              <div className="pr-[0.5rem] border-r border-[#e8eaed] min-w-0">
                <div className="text-[0.9375rem] font-bold text-[#1c1e21] tabular-nums leading-tight">
                  {snap.results}
                </div>
                <div className="text-[0.71875rem] text-[#65676b] leading-[1.25] mt-[0.25rem]">
                  {campaign.resultLabel}
                </div>
              </div>

              <div className="px-[0.6875rem] border-r border-[#e8eaed] min-w-0">
                <div className="text-[0.9375rem] font-bold text-[#1c1e21] tabular-nums leading-tight whitespace-nowrap">
                  {snap.results > 0 ? formatMoney(cpr, currency) : `${sym}0.00`}
                </div>
                <div className="text-[0.71875rem] text-[#65676b] leading-[1.25] mt-[0.25rem]">Cost per result</div>
              </div>

              <div className="pl-[0.6875rem] min-w-0">
                <div className="text-[0.9375rem] font-bold text-[#1c1e21] tabular-nums leading-tight whitespace-nowrap">
                  {formatMoney(snap.amountSpent, currency)}
                </div>
                <div className="text-[0.71875rem] text-[#65676b] leading-[1.25] mt-[0.25rem]">Amount spent</div>
              </div>
            </div>

            {/* Daily budget inline edit link */}
            <div className="px-3.5 py-2 border-b border-[#eef0f3] flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(campaign.dailyBudget));
                  setBudgetModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-normal text-[#1877f2]"
              >
                <span className="tabular-nums">
                  {formatMoney(campaign.dailyBudget, currency, { spaceAfterSymbol: true })} daily budget
                </span>
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Reach & Impressions Row */}
            <div className="px-3.5 py-2.5 grid grid-cols-2 border-b border-[#eef0f3]">
              <div className="pr-3 border-r border-[#eef0f3]">
                <div className="text-[16px] font-medium text-[#050505] tabular-nums leading-tight">
                  {snap.reach}
                </div>
                <div className="text-[11.5px] text-[#65676b] mt-0.5">Reach</div>
              </div>
              <div className="pl-3.5">
                <div className="text-[16px] font-medium text-[#050505] tabular-nums leading-tight">
                  {snap.impressions}
                </div>
                <div className="text-[11.5px] text-[#65676b] mt-0.5">Impressions</div>
              </div>
            </div>

            {/* Expanded Metrics when Show more is active */}
            {resultsExpanded && (
              <div className="px-3.5 py-3 bg-[#f9fafc] border-b border-[#eef0f3] grid grid-cols-2 gap-y-3 gap-x-4 text-[13px]">
                <div>
                  <div className="font-medium text-[#1c1e21] tabular-nums">{frequency.toFixed(2)}</div>
                  <div className="text-[11px] text-[#65676b]">Frequency</div>
                </div>
                <div>
                  <div className="font-medium text-[#1c1e21] tabular-nums">
                    {formatMoney(cpm, currency)}
                  </div>
                  <div className="text-[11px] text-[#65676b]">CPM (cost per 1,000 impr.)</div>
                </div>
                <div>
                  <div className="font-medium text-[#1c1e21] tabular-nums">
                    {snap.linkClicks.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-[#65676b]">Link clicks</div>
                </div>
                <div>
                  <div className="font-medium text-[#1c1e21] tabular-nums">{ctr.toFixed(2)}%</div>
                  <div className="text-[11px] text-[#65676b]">CTR (all)</div>
                </div>
                <div>
                  <div className="font-medium text-[#1c1e21] tabular-nums">
                    {formatMoney(cpc, currency)}
                  </div>
                  <div className="text-[11px] text-[#65676b]">CPC (cost per link click)</div>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => openMetricsEditor(localDateFilter)}
                    className="text-[12px] font-medium text-[#1877f2] underline"
                  >
                    Run / Edit date metrics
                  </button>
                </div>
              </div>
            )}

            {/* Show more / Show less toggle */}
            <button
              type="button"
              onClick={() => setResultsExpanded((v) => !v)}
              className="w-full py-2.5 flex items-center justify-center gap-1.5 text-[14px] font-medium text-[#1c1e21] hover:bg-black/[0.02]"
            >
              {resultsExpanded ? (
                <>
                  <ChevronUp className="w-4 h-4 stroke-[2]" />
                  <span>Show less</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4 stroke-[2]" />
                  <span>Show more</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Setup Section */}
        <section>
          <div className="flex items-center justify-between mb-[0.5rem] pt-[0.25rem]">
            <h2 className="text-[1.125rem] font-bold text-[#1c1e21]">Setup</h2>
            <button
              type="button"
              onClick={() => onOpenEditCampaign(campaign)}
              className="text-[0.90625rem] font-normal text-[#1868db]"
            >
              Edit setup
            </button>
          </div>

          <div className="bg-white rounded-[3px] shadow-[0_1.5px_3px_rgba(0,0,0,0.10),0_0.5px_1px_rgba(0,0,0,0.06)] overflow-hidden">
            {/* Budget and schedule row */}
            <div className="p-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
              <CardOutlineIcon className="w-[18px] h-[18px] text-[#4b4f56] shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-normal text-[#1c1e21]">Budget and schedule</div>
                <div className="mt-1 space-y-0.5 text-[12px] text-[#65676b] leading-relaxed">
                  <div>
                    {campaign.startDate}-{campaign.endDate || 'ongoing'}
                  </div>
                  <div className="tabular-nums">
                    {formatMoney(campaign.dailyBudget, currency, { spaceAfterSymbol: true })} {currency} per day
                  </div>
                  <div>Ad delivery optimised for {campaign.optimizationGoal}</div>
                  <div>You will be charged per {campaign.billingEvent}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(campaign.dailyBudget));
                  setBudgetModalOpen(true);
                }}
                aria-label="Edit budget and schedule"
                className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
              >
                <Pencil className="w-4 h-4 stroke-[1.7]" />
              </button>
            </div>

            {/* Ad name row */}
            <div className="p-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
              <AdFrameOutlineIcon className="w-[18px] h-[18px] text-[#4b4f56] shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-normal text-[#1c1e21]">Ad name</div>
                <div className="text-[12.5px] text-[#65676b] mt-0.5 truncate">
                  {campaign.creative.adName}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdNameDraft(campaign.creative.adName);
                  setAdNameModalOpen(true);
                }}
                aria-label="Edit ad name"
                className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
              >
                <Pencil className="w-4 h-4 stroke-[1.7]" />
              </button>
            </div>

            {/* Expanded Setup rows matching Meta Ads Manager (Audience, Placements, Ad creative, Video) */}
            {setupExpanded && (
              <>
                {/* Audience row */}
                <div className="p-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
                  <AudienceOutlineIcon className="w-[18px] h-[18px] text-[#4b4f56] shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-normal text-[#1c1e21]">Audience</div>
                    <div className="mt-0.5 space-y-0.5 text-[12.5px] text-[#65676b] leading-[1.35]">
                      {campaign.audienceSummary
                        .split('·')
                        .map((part) => part.trim())
                        .filter(Boolean)
                        .map((line, idx) => (
                          <div key={idx}>{line}</div>
                        ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAudienceDraft(campaign.audienceSummary);
                      setAudienceModalOpen(true);
                    }}
                    aria-label="Edit audience"
                    className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
                  >
                    <Pencil className="w-4 h-4 stroke-[1.7]" />
                  </button>
                </div>

                {/* Placements row */}
                <div className="p-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
                  <PlacementsOutlineIcon className="w-[18px] h-[18px] text-[#4b4f56] shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-normal text-[#1c1e21]">Placements</div>
                    <div className="text-[12.5px] text-[#65676b] mt-0.5 leading-[1.35]">
                      {campaign.placements}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPlacementsDraft(campaign.placements);
                      setPlacementsModalOpen(true);
                    }}
                    aria-label="Edit placements"
                    className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
                  >
                    <Pencil className="w-4 h-4 stroke-[1.7]" />
                  </button>
                </div>

                {/* Ad creative row */}
                <div className="p-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
                  <CreativeEditOutlineIcon className="w-[18px] h-[18px] text-[#4b4f56] shrink-0 mt-0.5" />
                  <button
                    type="button"
                    onClick={() => onOpenEditAdCreative(campaign.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="text-[15px] font-normal text-[#1c1e21]">Ad creative</div>
                    <div className="text-[12.5px] text-[#65676b] mt-0.5 truncate">
                      {campaign.creative.headline ||
                        campaign.creative.primaryText ||
                        campaign.creative.adName}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEditAdCreative(campaign.id)}
                    aria-label="Edit ad creative"
                    className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
                  >
                    <Pencil className="w-4 h-4 stroke-[1.7]" />
                  </button>
                </div>

                {/* Video / Photo row */}
                <div className="p-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
                  <VideoFilmOutlineIcon className="w-[18px] h-[18px] text-[#4b4f56] shrink-0 mt-0.5" />
                  <button
                    type="button"
                    onClick={() => setMediaModalOpen(true)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="text-[15px] font-normal text-[#1c1e21]">
                      {campaign.creative.mediaType === 'Image' ? 'Photo' : 'Video'}
                    </div>
                    <div className="text-[12.5px] text-[#65676b] mt-0.5 truncate">
                      {campaign.creative.mediaFilename ||
                        (campaign.creative.mediaType === 'Image'
                          ? 'creative-image.jpg'
                          : 'ads-setup-copy.mp4')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaModalOpen(true)}
                    aria-label="Edit video or photo"
                    className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
                  >
                    <Pencil className="w-4 h-4 stroke-[1.7]" />
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setSetupExpanded((v) => !v)}
              className="w-full py-2.5 flex items-center justify-center gap-1.5 text-[14px] font-medium text-[#1c1e21] hover:bg-black/[0.02]"
            >
              {setupExpanded ? (
                <>
                  <ChevronUp className="w-4 h-4 stroke-[2]" />
                  <span>Show less</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4 stroke-[2]" />
                  <span>Show more</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Ad set Section */}
        <section>
          <h2 className="text-[1.125rem] font-bold text-[#1c1e21] mb-[0.5rem] pt-[0.25rem]">Ad set</h2>
          <div className="bg-white rounded-[3px] p-[0.9375rem] shadow-[0_2px_4px_rgba(0,0,0,0.12),0_0.5px_1.5px_rgba(0,0,0,0.08)] flex items-center justify-between gap-[0.5rem]">
            <div>
              <div className="flex items-center gap-[0.375rem] text-[0.75rem]">
                <span
                  className={`w-[0.5rem] h-[0.5rem] rounded-full ${
                    campaign.adSetStatus === 'Active' ? 'bg-[#198754]' : 'bg-[#8a8d91]'
                  }`}
                />
                <span
                  className={`font-normal ${
                    campaign.adSetStatus === 'Active' ? 'text-[#167d4b]' : 'text-[#65676b]'
                  }`}
                >
                  {campaign.adSetStatus}
                </span>
              </div>
              <div className="text-[0.96875rem] font-normal text-[#1c1e21] mt-[0.125rem]">
                {campaign.adSetName}
              </div>
              <div className="text-[0.78125rem] text-[#65676b] mt-[0.125rem]">
                {campaign.adSetStartDate}-ongoing
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAdSetMenuOpen(true)}
              aria-label="Ad set options"
              className="w-[2.25rem] h-[2.25rem] -mr-[0.375rem] rounded-full flex items-center justify-center text-[#5f6368] hover:bg-black/5"
            >
              <MoreVertical className="w-[1.125rem] h-[1.125rem]" />
            </button>
          </div>
        </section>

        {/* Ad Section */}
        <section>
          <h2 className="text-[1.125rem] font-bold text-[#1c1e21] mb-[0.5rem] pt-[0.25rem]">Ad</h2>
          <div className="bg-white rounded-[3px] p-[0.9375rem] shadow-[0_2px_4px_rgba(0,0,0,0.12),0_0.5px_1.5px_rgba(0,0,0,0.08)] space-y-[0.75rem]">
            <div className="flex items-center justify-between gap-[0.75rem]">
              <div className="flex items-center gap-[0.75rem] min-w-0">
                <div className="w-[3.25rem] h-[3.25rem] rounded-[3px] overflow-hidden border border-black/10 shrink-0">
                  <AdCreativeVisual creative={campaign.creative} size="thumb" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-[0.375rem] text-[0.75rem]">
                    <span
                      className={`w-[0.5rem] h-[0.5rem] rounded-full ${
                        isActive ? 'bg-[#198754]' : 'bg-[#8a8d91]'
                      }`}
                    />
                    <span className={`font-normal ${isActive ? 'text-[#167d4b]' : 'text-[#65676b]'}`}>
                      {campaign.status}
                    </span>
                  </div>
                  <div className="text-[0.96875rem] font-normal text-[#1c1e21] truncate mt-[0.125rem]">
                    {campaign.creative.adName}
                  </div>
                  <div className="text-[0.78125rem] text-[#65676b]">{campaign.creative.mediaType}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAdMenuOpen(true)}
                aria-label="Ad options"
                className="w-[2.25rem] h-[2.25rem] -mr-[0.375rem] rounded-full flex items-center justify-center text-[#5f6368] hover:bg-black/5 shrink-0"
              >
                <MoreVertical className="w-[1.125rem] h-[1.125rem]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onOpenAdPreview(campaign.id)}
              className="w-full h-[2.5rem] rounded-[3px] bg-[#ebedf0] hover:bg-[#e1e4e8] text-[#1c1e21] text-[0.90625rem] font-medium flex items-center justify-center gap-[0.5rem] transition-colors"
            >
              <AdFrameOutlineIcon className="w-[1rem] h-[1rem] text-[#4b4f56]" />
              <span>Preview ad</span>
            </button>
          </div>
        </section>
      </div>

      {/* Floating Analyse Button */}
      <FloatingSwirlButton
        onClick={() => setAnalyseSheetOpen(true)}
        ariaLabel="Analyse campaign results"
        positionClass="right-3 bottom-4"
      />

      {/* Date Filter Sheet */}
      <BottomSheet open={dateSheetOpen} onClose={() => setDateSheetOpen(false)} title="Filter by date">
        <div className="divide-y divide-black/[0.04]">
          {getDateRangeOptions().map((opt) => {
            const isSelected = localDateFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setLocalDateFilter(opt.key);
                  setDateSheetOpen(false);
                }}
                className={`w-full px-5 py-3 flex items-center justify-between text-left ${
                  isSelected ? 'bg-[#e6f2fd]' : 'hover:bg-black/[0.02]'
                }`}
              >
                <div>
                  <div className="text-[15.5px] font-medium text-[#1c1e21]">{opt.label}</div>
                  <div className="text-[12.5px] text-[#65676b] mt-0.5 tabular-nums">{opt.rangeText}</div>
                </div>
                <div
                  className={`w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center ${
                    isSelected ? 'border-[#1c1e21]' : 'border-[#9aa0a6]'
                  }`}
                >
                  {isSelected && <div className="w-[10px] h-[10px] rounded-full bg-[#1c1e21]" />}
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Campaign Menu Sheet */}
      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title={campaign.name}>
        <div className="px-4 py-1 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenEditCampaign(campaign);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            <Edit3 className="w-4 h-4 text-[#65676b]" />
            <span>Edit campaign setup</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openMetricsEditor(localDateFilter);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            <Calendar className="w-4 h-4 text-[#65676b]" />
            <span>Run / Edit date metrics</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onDuplicateCampaign(campaign.id);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            <Copy className="w-4 h-4 text-[#65676b]" />
            <span>Duplicate campaign</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setConfirmDeleteOpen(true);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium text-[#d92d20] hover:bg-red-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete campaign</span>
          </button>
        </div>
      </BottomSheet>

      {/* Ad Set Menu */}
      <BottomSheet open={adSetMenuOpen} onClose={() => setAdSetMenuOpen(false)} title={campaign.adSetName}>
        <div className="px-4 py-1 space-y-1">
          <button
            type="button"
            onClick={() => {
              onUpdateCampaign(campaign.id, (prev) => ({
                ...prev,
                adSetStatus: prev.adSetStatus === 'Active' ? 'Paused' : 'Active',
              }));
              setAdSetMenuOpen(false);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            {campaign.adSetStatus === 'Active' ? (
              <>
                <Pause className="w-4 h-4 text-[#65676b]" />
                <span>Pause ad set</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 text-[#147a47]" />
                <span>Resume ad set</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setAdSetMenuOpen(false);
              onOpenEditCampaign(campaign);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            <Edit3 className="w-4 h-4 text-[#65676b]" />
            <span>Edit ad set details</span>
          </button>
        </div>
      </BottomSheet>

      {/* Ad Menu */}
      <BottomSheet open={adMenuOpen} onClose={() => setAdMenuOpen(false)} title={campaign.creative.adName}>
        <div className="px-4 py-1 space-y-1">
          <button
            type="button"
            onClick={() => {
              setAdMenuOpen(false);
              onOpenAdPreview(campaign.id);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            <AdFrameOutlineIcon className="w-4 h-4 text-[#65676b]" />
            <span>Preview ad</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdMenuOpen(false);
              onOpenEditCampaign(campaign);
            }}
            className="w-full px-4 py-3 rounded-xl flex items-center gap-3 text-[15px] font-medium hover:bg-black/[0.04]"
          >
            <Edit3 className="w-4 h-4 text-[#65676b]" />
            <span>Edit ad &amp; upload creative</span>
          </button>
        </div>
      </BottomSheet>

      {/* Delete Confirmation */}
      <BottomSheet open={confirmDeleteOpen} onClose={() => setConfirmDeleteOpen(false)} title="Delete campaign?">
        <div className="px-5 py-2 space-y-4">
          <p className="text-[14px] text-[#4b4f56]">
            Deleting <strong className="text-[#1c1e21]">{campaign.name}</strong> permanently removes this campaign and its ad set from the account.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="h-11 rounded-xl border border-[#dce1e7] font-medium text-[14px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteOpen(false);
                onDeleteCampaign(campaign.id);
              }}
              className="h-11 rounded-xl bg-[#d92d20] text-white font-medium text-[14px]"
            >
              Delete
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Quick Daily Budget Editor */}
      <BottomSheet open={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} title="Edit daily budget">
        <form onSubmit={saveBudget} className="px-5 py-2 space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-[#1c1e21] mb-1.5">
              Daily budget ({currency})
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              value={budgetDraft}
              onChange={(e) => setBudgetDraft(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#ccd0d5] text-[15px] font-medium tabular-nums focus:outline-none focus:border-[#1877f2]"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px]"
          >
            Save budget
          </button>
        </form>
      </BottomSheet>

      {/* Editable Test Metrics Modal with Date Switcher */}
      <BottomSheet
        open={metricsModalOpen}
        onClose={() => setMetricsModalOpen(false)}
        title={`Run / Edit Date Data (${getDateOption(modalDateKey).label})`}
      >
        <form onSubmit={saveMetricsEditor} className="px-5 py-2 space-y-3">
          <div>
            <label className="block text-[12px] font-medium text-[#65676b] mb-1">
              Choose Date Filter to Record / Display
            </label>
            <select
              value={modalDateKey}
              onChange={(e) => handleModalDateChange(e.target.value as DateFilterKey)}
              className="w-full h-10 px-3 rounded-lg border border-[#b6d4fe] bg-[#f4f7fc] text-[14px] font-medium text-[#1464d6]"
            >
              {getDateRangeOptions().map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label} ({opt.rangeText})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-[12px] font-medium text-[#65676b] mb-1 truncate">
                {campaign.resultLabel}
              </label>
              <input
                type="number"
                min="0"
                value={metricsDraft.results}
                onChange={(e) => setMetricsDraft((d) => ({ ...d, results: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[12px] font-medium text-[#65676b] mb-1 truncate">
                Amount spent ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={metricsDraft.amountSpent}
                onChange={(e) => setMetricsDraft((d) => ({ ...d, amountSpent: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[12px] font-medium text-[#65676b] mb-1">Reach</label>
              <input
                type="number"
                min="0"
                value={metricsDraft.reach}
                onChange={(e) => setMetricsDraft((d) => ({ ...d, reach: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[12px] font-medium text-[#65676b] mb-1">Impressions</label>
              <input
                type="number"
                min="0"
                value={metricsDraft.impressions}
                onChange={(e) => setMetricsDraft((d) => ({ ...d, impressions: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#65676b] mb-1">Link clicks</label>
            <input
              type="number"
              min="0"
              value={metricsDraft.linkClicks}
              onChange={(e) => setMetricsDraft((d) => ({ ...d, linkClicks: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
            />
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px]"
          >
            Save &amp; show {getDateOption(modalDateKey).label} data
          </button>
        </form>
      </BottomSheet>

      {/* Analyse Performance Sheet */}
      <BottomSheet
        open={analyseSheetOpen}
        onClose={() => setAnalyseSheetOpen(false)}
        title={`Analyse: ${campaign.name}`}
      >
        <div className="px-5 py-2 space-y-3 text-[13px]">
          <div className="p-3.5 rounded-xl bg-[#f4f7fc] space-y-1.5">
            <div className="flex justify-between">
              <span className="text-[#65676b]">Date window</span>
              <span className="font-medium text-[#1c1e21]">{getDateOption(localDateFilter).label}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#65676b]">Cost per result</span>
              <span className="font-medium tabular-nums text-[#1c1e21]">
                {snap.results > 0 ? formatMoney(cpr, currency) : `${sym}0.00`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#65676b]">Budget pacing</span>
              <span className="font-medium tabular-nums text-[#1c1e21]">
                {campaign.dailyBudget > 0
                  ? `${Math.min(100, Math.round((snap.amountSpent / campaign.dailyBudget) * 100))}% of daily budget`
                  : 'N/A'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#65676b]">CTR (all)</span>
              <span className="font-medium tabular-nums text-[#1c1e21]">{ctr.toFixed(2)}%</span>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Edit Ad Name Sheet */}
      <BottomSheet
        open={adNameModalOpen}
        onClose={() => setAdNameModalOpen(false)}
        title="Edit ad name"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = adNameDraft.trim();
            if (!clean) return;
            onUpdateCampaign(campaign.id, (prev) => ({
              ...prev,
              creative: { ...prev.creative, adName: clean },
            }));
            setAdNameModalOpen(false);
          }}
          className="px-5 py-2 space-y-4"
        >
          <div>
            <label className="block text-[13px] font-medium text-[#1c1e21] mb-1.5">Ad name</label>
            <input
              type="text"
              value={adNameDraft}
              onChange={(e) => setAdNameDraft(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#ccd0d5] text-[15px] focus:outline-none focus:border-[#1877f2]"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px]"
          >
            Save ad name
          </button>
        </form>
      </BottomSheet>

      {/* Edit Audience Sheet */}
      <BottomSheet
        open={audienceModalOpen}
        onClose={() => setAudienceModalOpen(false)}
        title="Edit audience"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = audienceDraft.trim();
            if (!clean) return;
            onUpdateCampaign(campaign.id, (prev) => ({
              ...prev,
              audienceSummary: clean,
            }));
            setAudienceModalOpen(false);
          }}
          className="px-5 py-2 space-y-4"
        >
          <div>
            <label className="block text-[13px] font-medium text-[#1c1e21] mb-1.5">
              Audience details (separate lines with ·)
            </label>
            <textarea
              rows={3}
              value={audienceDraft}
              onChange={(e) => setAudienceDraft(e.target.value)}
              placeholder="India · Men, ages 18+ · Detailed targeting expanded"
              className="w-full p-3 rounded-xl border border-[#ccd0d5] text-[14px] focus:outline-none focus:border-[#1877f2]"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px]"
          >
            Save audience
          </button>
        </form>
      </BottomSheet>

      {/* Edit Placements Sheet */}
      <BottomSheet
        open={placementsModalOpen}
        onClose={() => setPlacementsModalOpen(false)}
        title="Edit placements"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = placementsDraft.trim();
            if (!clean) return;
            onUpdateCampaign(campaign.id, (prev) => ({
              ...prev,
              placements: clean,
            }));
            setPlacementsModalOpen(false);
          }}
          className="px-5 py-2 space-y-4"
        >
          <div>
            <label className="block text-[13px] font-medium text-[#1c1e21] mb-1.5">
              Placements
            </label>
            <input
              type="text"
              value={placementsDraft}
              onChange={(e) => setPlacementsDraft(e.target.value)}
              placeholder="Advantage+ placements"
              className="w-full h-11 px-3.5 rounded-xl border border-[#ccd0d5] text-[14px] focus:outline-none focus:border-[#1877f2]"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px]"
          >
            Save placements
          </button>
        </form>
      </BottomSheet>

      {/* Replace Video / Photo Sheet */}
      <BottomSheet
        open={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        title={campaign.creative.mediaType === 'Image' ? 'Ad photo' : 'Ad video'}
      >
        <div className="px-5 py-2 space-y-4">
          <div className="p-3 rounded-xl bg-[#f4f6f9] border border-[#dce1e7] flex items-center gap-3">
            <div className="w-12 h-12 rounded-lg overflow-hidden border border-black/10 shrink-0">
              <AdCreativeVisual creative={campaign.creative} size="thumb" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium text-[#1c1e21] truncate">
                {campaign.creative.mediaFilename ||
                  (campaign.creative.mediaType === 'Image'
                    ? 'creative-image.jpg'
                    : 'ads-setup-copy.mp4')}
              </div>
              <div className="text-[12px] text-[#65676b] mt-0.5">
                {campaign.creative.mediaType}
              </div>
            </div>
          </div>

          <label className="w-full h-11 rounded-xl bg-[#1877f2] text-white font-medium text-[14px] flex items-center justify-center cursor-pointer">
            <span>
              {isUpdatingMedia ? 'Processing media...' : 'Replace video or photo'}
            </span>
            <input
              type="file"
              accept="image/*,video/*"
              onChange={handleReplaceMediaFile}
              disabled={isUpdatingMedia}
              className="hidden"
            />
          </label>
        </div>
      </BottomSheet>
    </div>
  );
};
