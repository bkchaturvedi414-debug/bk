import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Clock, Upload } from 'lucide-react';
import type {
  Campaign,
  CampaignMetricSnapshot,
  CampaignStatus,
  CurrencyCode,
  DateFilterKey,
} from '../types/ads';
import { getDateRangeOptions } from '../utils/format';
import { formatMoney } from '../utils/format';
import { getLocalDateISO } from '../utils/dateMetrics';
import { saveMediaBlobToServerAndIDB } from '../utils/durableStorage';
import {
  captureFrameFromVideoElement,
  captureThumbnailAndDuration,
  getPlayableMediaUrl,
  isFirefoxAndroidBrowser,
} from '../utils/mediaThumbnail';
import { BottomSheet } from './BottomSheet';

interface CampaignFormSheetProps {
  open: boolean;
  mode: 'create' | 'edit';
  currency: CurrencyCode;
  accountName: string;
  activeDateFilter?: DateFilterKey;
  initialCampaign?: Campaign | null;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    objective: string;
    resultLabel: string;
    dailyBudget: number;
    status: CampaignStatus;
    adSetName: string;
    adName: string;
    pageName: string;
    primaryText: string;
    destinationUrl: string;
    ctaLabel: string;
    startDateISO?: string;
    startTime?: string;
    targetDateKey?: DateFilterKey;
    initialMetrics?: CampaignMetricSnapshot;
    deductSpendFromFunds?: boolean;
    adRunAmount?: number;
    runScheduleMode?: 'split' | 'today_only' | 'yesterday_only' | 'custom';
    splitIntoFourAdSets?: boolean;
    todaySharePct?: number;
    customMediaDataUrl?: string;
    customThumbnailDataUrl?: string;
    durationSeconds?: number;
    mediaFilename?: string;
    mediaRefId?: string;
  }) => void;
  onSaveEdit: (campaignId: string, updater: (prev: Campaign) => Campaign) => void;
  onEnsureMediaLoaded?: (campaign: Campaign) => Promise<void>;
}

function toIsoDate(readable: string): string {
  const parsed = new Date(readable);
  if (Number.isNaN(parsed.getTime())) return '2026-12-08';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDateFromISO(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '8 December 2026';
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatShortDateFromISO(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '08 December 2026';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function toTime24(raw?: string): string {
  if (!raw) return '10:00';
  const trimmed = raw.trim();
  const match24 = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (match24) {
    return `${match24[1].padStart(2, '0')}:${match24[2]}`;
  }
  const match12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmed);
  if (match12) {
    let h = Number(match12[1]);
    const m = match12[2];
    const period = match12[3].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  }
  return '10:00';
}

function formatTime12(hhmm?: string): string {
  if (!hhmm) return '10:00 AM';
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h24 = Number(match[1]);
  const m = match[2];
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${m} ${period}`;
}

export const CampaignFormSheet: React.FC<CampaignFormSheetProps> = ({
  open,
  mode,
  currency,
  accountName,
  activeDateFilter = 'today',
  initialCampaign,
  onClose,
  onCreate,
  onSaveEdit,
  onEnsureMediaLoaded,
}) => {
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('Engagement');
  const [resultLabel, setResultLabel] = useState('Website Subscribes');
  const [status, setStatus] = useState<CampaignStatus>('Active');
  const [dailyBudget, setDailyBudget] = useState('7400');
  const [adSetName, setAdSetName] = useState('');
  const [adName, setAdName] = useState('New Engagement Ad');
  const [pageName, setPageName] = useState('');
  const [primaryText, setPrimaryText] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('https://t.me/+ve2XhWVOu3Y1M2Nl');
  const [ctaLabel, setCtaLabel] = useState('Learn more');
  const [optimizationGoal, setOptimizationGoal] = useState(
    'Maximise number of website subscriptions'
  );
  const [startDateISO, setStartDateISO] = useState('2026-12-08');
  const [startTime, setStartTime] = useState('10:00');
  const [targetDateKey, setTargetDateKey] = useState<DateFilterKey>('today');
  const [resultsCount, setResultsCount] = useState('0');
  const [amountSpent, setAmountSpent] = useState('0');
  const [reachCount, setReachCount] = useState('0');
  const [impressionsCount, setImpressionsCount] = useState('0');
  const [linkClicksCount, setLinkClicksCount] = useState('0');
  const [deductSpendFromFunds, setDeductSpendFromFunds] = useState(true);
  const [adRunAmount, setAdRunAmount] = useState('15400');
  const [runScheduleMode, setRunScheduleMode] = useState<'split' | 'today_only' | 'yesterday_only' | 'custom'>('split');
  const [todaySharePct, setTodaySharePct] = useState('2.5');
  const [splitIntoFourAdSets, setSplitIntoFourAdSets] = useState(true);
  const [customMediaDataUrl, setCustomMediaDataUrl] = useState<string | undefined>(undefined);
  const [customThumbnailDataUrl, setCustomThumbnailDataUrl] = useState<string | undefined>(undefined);
  const [capturedDurationSec, setCapturedDurationSec] = useState<number | undefined>(undefined);
  const [mediaFilename, setMediaFilename] = useState<string | undefined>(undefined);
  const [mediaRefId, setMediaRefId] = useState<string | undefined>(undefined);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const initialCampaignRef = useRef(initialCampaign);
  initialCampaignRef.current = initialCampaign;
  const onEnsureMediaLoadedRef = useRef(onEnsureMediaLoaded);
  onEnsureMediaLoadedRef.current = onEnsureMediaLoaded;

  useEffect(() => {
    if (open && customMediaDataUrl) return;
    const v = previewVideoRef.current;
    if (v) {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        // Ignore video teardown errors
      }
    }
  }, [open, customMediaDataUrl]);

  useEffect(() => {
    if (!open) return;
    const currentCampaign = initialCampaignRef.current;
    setIsProcessingMedia(false);
    if (mode === 'edit' && currentCampaign) {
      setName(currentCampaign.name);
      setObjective(currentCampaign.objective);
      setResultLabel(currentCampaign.resultLabel);
      setStatus(currentCampaign.status);
      setDailyBudget(String(currentCampaign.dailyBudget));
      setAdSetName(currentCampaign.adSetName);
      setAdName(currentCampaign.creative.adName);
      setPageName(currentCampaign.creative.pageName);
      setPrimaryText(currentCampaign.creative.primaryText);
      setDestinationUrl(currentCampaign.creative.destinationUrl);
      setCtaLabel(currentCampaign.creative.ctaLabel);
      setOptimizationGoal(currentCampaign.optimizationGoal);
      setStartDateISO(toIsoDate(currentCampaign.startDate));
      setStartTime(toTime24(currentCampaign.startTime));
      setCustomMediaDataUrl(currentCampaign.creative.customMediaDataUrl);
      setCustomThumbnailDataUrl(currentCampaign.creative.customThumbnailDataUrl);
      setCapturedDurationSec(currentCampaign.creative.durationSeconds);
      setMediaFilename(currentCampaign.creative.mediaFilename);
      setMediaRefId(currentCampaign.creative.mediaRefId);
      if (
        !currentCampaign.creative.customMediaDataUrl &&
        currentCampaign.creative.mediaRefId &&
        onEnsureMediaLoadedRef.current
      ) {
        void onEnsureMediaLoadedRef.current(currentCampaign);
      }
    } else {
      const yestIso = getLocalDateISO(-1);
      const nowTime = new Date().toTimeString().slice(0, 5);
      const initialRunMode: 'split' | 'today_only' | 'yesterday_only' | 'custom' = 'split';
      setName('');
      setObjective('Engagement');
      setResultLabel('Website Subscribes');
      setStatus('Active');
      setDailyBudget('2500');
      setAdSetName('');
      setAdName('New Engagement Ad');
      setPageName(accountName.toLowerCase().replace(/\s+/g, '.'));
      setPrimaryText('');
      setDestinationUrl('https://t.me/+');
      setCtaLabel('Learn more');
      setOptimizationGoal('Maximise number of website subscriptions');
      setStartDateISO(yestIso);
      setStartTime(nowTime);
      setTargetDateKey('yesterday');
      setResultsCount('0');
      setAmountSpent('0');
      setReachCount('0');
      setImpressionsCount('0');
      setLinkClicksCount('0');
      setDeductSpendFromFunds(true);
      setAdRunAmount('15400');
      setRunScheduleMode(initialRunMode);
      setTodaySharePct('2');
      setSplitIntoFourAdSets(true);
      setCustomMediaDataUrl(undefined);
      setCustomThumbnailDataUrl(undefined);
      setCapturedDurationSec(undefined);
      setMediaFilename(undefined);
      setMediaRefId(undefined);
    }
  }, [open, mode, initialCampaign?.id, accountName, activeDateFilter]);

  useEffect(() => {
    if (!open || mode !== 'edit' || !initialCampaign) return;
    if (
      mediaRefId &&
      initialCampaign.creative.mediaRefId &&
      mediaRefId !== initialCampaign.creative.mediaRefId
    ) {
      return;
    }
    if (!customMediaDataUrl && initialCampaign.creative.customMediaDataUrl) {
      setCustomMediaDataUrl(initialCampaign.creative.customMediaDataUrl);
    }
    if (!customThumbnailDataUrl && initialCampaign.creative.customThumbnailDataUrl) {
      setCustomThumbnailDataUrl(initialCampaign.creative.customThumbnailDataUrl);
    }
    if (!capturedDurationSec && initialCampaign.creative.durationSeconds) {
      setCapturedDurationSec(initialCampaign.creative.durationSeconds);
    }
  }, [
    open,
    mode,
    mediaRefId,
    customMediaDataUrl,
    customThumbnailDataUrl,
    capturedDurationSec,
    initialCampaign,
  ]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const nextMediaRefId = `media-${Date.now()}`;
    setMediaFilename(file.name);
    setMediaRefId(nextMediaRefId);
    setCustomThumbnailDataUrl(undefined);
    setCapturedDurationSec(undefined);
    setIsProcessingMedia(true);

    const isVideoFile = file.type.startsWith('video/');
    const objectUrl =
      isVideoFile && !isFirefoxAndroidBrowser() ? URL.createObjectURL(file) : undefined;

    const thumbPromise = objectUrl
      ? captureThumbnailAndDuration(objectUrl, nextMediaRefId).finally(() => {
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
          const serverRes = await saveMediaBlobToServerAndIDB(nextMediaRefId, dataUrl);
          const finalMediaUrl = serverRes?.optimizedDataUrl || dataUrl;
          setCustomMediaDataUrl(finalMediaUrl);

          const bestThumb = serverRes?.thumbnailDataUrl || captured.thumbnailDataUrl;
          const bestDuration = serverRes?.durationSeconds || captured.durationSeconds;
          if (bestDuration) {
            setCapturedDurationSec(bestDuration);
          }

          if (bestThumb) {
            setCustomThumbnailDataUrl(bestThumb);
          } else if (!isFirefoxAndroidBrowser()) {
            const fallbackCap = await captureThumbnailAndDuration(finalMediaUrl, nextMediaRefId);
            if (fallbackCap.thumbnailDataUrl) {
              setCustomThumbnailDataUrl(fallbackCap.thumbnailDataUrl);
            }
            if (fallbackCap.durationSeconds && !bestDuration) {
              setCapturedDurationSec(fallbackCap.durationSeconds);
            }
          }
        }
      } finally {
        setIsProcessingMedia(false);
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const budget = Math.max(1, Number(dailyBudget) || 100);
    if (mode === 'create') {
      const parsedResults = Math.max(0, Number(resultsCount) || 0);
      const parsedSpent = Math.max(0, Number(amountSpent) || 0);
      const parsedReach = Math.max(0, Number(reachCount) || 0);
      const parsedImpr = Math.max(0, Number(impressionsCount) || 0);
      const parsedClicks = Math.max(0, Number(linkClicksCount) || 0);

      const effectiveStartISO =
        (runScheduleMode === 'split' || runScheduleMode === 'yesterday_only') &&
        startDateISO === getLocalDateISO(0)
          ? getLocalDateISO(-1)
          : startDateISO;

      onCreate({
        name,
        objective,
        resultLabel,
        dailyBudget: budget,
        status,
        adSetName: adSetName || name,
        adName,
        pageName,
        primaryText,
        destinationUrl,
        ctaLabel,
        startDateISO: effectiveStartISO,
        startTime,
        targetDateKey: runScheduleMode === 'custom' ? 'maximum' : targetDateKey,
        initialMetrics: {
          results: parsedResults,
          amountSpent: parsedSpent,
          reach: parsedReach,
          impressions: parsedImpr,
          linkClicks: parsedClicks,
        },
        deductSpendFromFunds,
        adRunAmount: Math.max(0, Number(adRunAmount) || 0),
        runScheduleMode,
        splitIntoFourAdSets,
        todaySharePct: Math.min(5, Math.max(0.5, Number(todaySharePct) || 2)),
        customMediaDataUrl,
        customThumbnailDataUrl,
        durationSeconds: capturedDurationSec,
        mediaFilename,
        mediaRefId,
      });
    } else if (initialCampaign) {
      const readableStart = formatReadableDateFromISO(startDateISO);
      const shortStart = formatShortDateFromISO(startDateISO);
      onSaveEdit(initialCampaign.id, (prev) => {
        const mediaReplaced = customMediaDataUrl !== prev.creative.customMediaDataUrl;
        return {
          ...prev,
          name: name.trim() || prev.name,
          objective,
          resultLabel,
          status,
          dailyBudget: budget,
          startDate: readableStart,
          startTime: startTime || prev.startTime,
          adSetStartDate: shortStart,
          optimizationGoal,
          adSetName: adSetName.trim() || prev.adSetName,
          creative: {
            ...prev.creative,
            adName: adName.trim() || prev.creative.adName,
            pageName: pageName.trim() || prev.creative.pageName,
            pageHandle: pageName.trim() || prev.creative.pageHandle,
            primaryText: primaryText.trim(),
            destinationUrl: destinationUrl.trim() || prev.creative.destinationUrl,
            ctaLabel,
            customMediaDataUrl,
            customThumbnailDataUrl,
            durationSeconds: capturedDurationSec || prev.creative.durationSeconds,
            mediaFilename: mediaFilename || prev.creative.mediaFilename,
            mediaRefId: mediaReplaced
              ? customMediaDataUrl
                ? mediaRefId || `media-${Date.now()}`
                : undefined
              : prev.creative.mediaRefId,
            mediaType: customMediaDataUrl?.startsWith('data:image')
              ? 'Image'
              : customMediaDataUrl
                ? 'Video'
                : prev.creative.mediaType,
            creativeVariant: customMediaDataUrl ? 'studio_blue' : prev.creative.creativeVariant,
          },
        };
      });
    }
    onClose();
  };

  const isUploadedVideo = customMediaDataUrl?.startsWith('data:video');

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'Create & Run Ad' : 'Edit campaign & setup'}
    >
      <form onSubmit={handleSubmit} className="px-5 py-2 space-y-3.5">
        <div>
          <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
            Campaign name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. 9k club"
            className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">Objective</label>
            <select
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="w-full h-10 px-2.5 rounded-lg border border-[#ccd0d5] text-[14px] bg-white"
            >
              <option value="Engagement">Engagement</option>
              <option value="Traffic">Traffic</option>
              <option value="Leads">Leads</option>
              <option value="Sales">Sales</option>
              <option value="Awareness">Awareness</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CampaignStatus)}
              className="w-full h-10 px-2.5 rounded-lg border border-[#ccd0d5] text-[14px] bg-white"
            >
              <option value="Active">Active</option>
              <option value="Paused">Paused</option>
              <option value="Draft">Draft</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
              Daily budget ({currency})
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={dailyBudget}
              onChange={(e) => setDailyBudget(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px] tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
              Result label
            </label>
            <input
              type="text"
              value={resultLabel}
              onChange={(e) => setResultLabel(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
            />
          </div>
        </div>

        {/* Schedule Date & Time */}
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="flex items-center gap-1 text-[12px] font-semibold text-[#65676b] mb-1">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Start date</span>
            </label>
            <input
              type="date"
              value={startDateISO}
              onChange={(e) => {
                const nextDate = e.target.value;
                setStartDateISO(nextDate);
                if (
                  mode === 'create' &&
                  nextDate &&
                  nextDate !== getLocalDateISO(0) &&
                  nextDate !== getLocalDateISO(-1)
                ) {
                  setRunScheduleMode('custom');
                  setTargetDateKey('maximum');
                }
              }}
              className="w-full min-w-0 h-10 px-2.5 rounded-lg border border-[#ccd0d5] text-[13px] bg-white tabular-nums"
            />
          </div>
          <div className="min-w-0">
            <label className="flex items-center gap-1 text-[12px] font-semibold text-[#65676b] mb-1">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Start time</span>
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full min-w-0 h-10 px-2.5 rounded-lg border border-[#ccd0d5] text-[13px] bg-white tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
              Ad set name
            </label>
            <input
              type="text"
              value={adSetName}
              onChange={(e) => setAdSetName(e.target.value)}
              placeholder="Ad set name"
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">Ad name</label>
            <input
              type="text"
              value={adName}
              onChange={(e) => setAdName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
              Facebook Page name
            </label>
            <input
              type="text"
              value={pageName}
              onChange={(e) => setPageName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
              CTA button
            </label>
            <select
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              className="w-full h-10 px-2.5 rounded-lg border border-[#ccd0d5] text-[14px] bg-white"
            >
              <option value="Learn more">Learn more</option>
              <option value="Sign up">Sign up</option>
              <option value="Shop now">Shop now</option>
              <option value="Subscribe">Subscribe</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
            Promotion / Destination link
          </label>
          <input
            type="url"
            value={destinationUrl}
            onChange={(e) => setDestinationUrl(e.target.value)}
            placeholder="https://t.me/..."
            className="w-full h-10 px-3 rounded-lg border border-[#ccd0d5] text-[14px]"
          />
        </div>

        <div>
          <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
            Primary ad text
          </label>
          <textarea
            rows={2}
            value={primaryText}
            onChange={(e) => setPrimaryText(e.target.value)}
            placeholder="Optional ad copy shown in Mobile Feed preview"
            className="w-full p-2.5 rounded-lg border border-[#ccd0d5] text-[13px]"
          />
        </div>

        {/* Upload Photo or Video */}
        <div>
          <label className="block text-[12px] font-semibold text-[#65676b] mb-1">
            Photo or Video creative
          </label>
          <div className="flex items-center gap-2">
            <label className="flex-1 h-10 px-3 rounded-lg border border-dashed border-[#8a8d91] bg-[#f7f8fa] flex items-center justify-center gap-2 text-[13px] font-medium text-[#1c1e21] cursor-pointer">
              <Upload className="w-4 h-4 text-[#65676b]" />
              <span>{customMediaDataUrl ? 'Replace photo / video' : 'Upload photo or video'}</span>
              <input
                type="file"
                accept="image/*,video/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {customMediaDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setCustomMediaDataUrl(undefined);
                  setCustomThumbnailDataUrl(undefined);
                  setCapturedDurationSec(undefined);
                  setMediaFilename(undefined);
                  setMediaRefId(undefined);
                }}
                className="h-10 px-3 rounded-lg border border-[#ccd0d5] text-[12px] font-semibold text-[#65676b]"
              >
                Clear
              </button>
            )}
          </div>
          {(customMediaDataUrl || customThumbnailDataUrl) && (
            <div className="mt-2 rounded-lg overflow-hidden border border-[#dce1e7] max-h-36 bg-black flex items-center justify-center">
              {isUploadedVideo && customMediaDataUrl ? (
                <video
                  ref={previewVideoRef}
                  src={getPlayableMediaUrl(customMediaDataUrl)}
                  poster={customThumbnailDataUrl}
                  preload="metadata"
                  playsInline
                  muted
                  controls
                  onLoadedData={(e) => {
                    const v = e.currentTarget;
                    if (!capturedDurationSec && Number.isFinite(v.duration) && v.duration > 0) {
                      setCapturedDurationSec(Math.max(1, Math.round(v.duration)));
                    }
                    if (
                      !customThumbnailDataUrl &&
                      !isFirefoxAndroidBrowser() &&
                      Number.isFinite(v.duration) &&
                      v.duration > 0.35
                    ) {
                      try {
                        v.currentTime = Math.min(0.6, v.duration * 0.2);
                      } catch {
                        // Ignore seek error
                      }
                    }
                  }}
                  onSeeked={(e) => {
                    if (customThumbnailDataUrl) return;
                    const v = e.currentTarget;
                    void captureFrameFromVideoElement(v, mediaRefId).then((res) => {
                      if (res?.dataUrl && !res.isBlack) {
                        setCustomThumbnailDataUrl(res.dataUrl);
                      }
                    });
                  }}
                  className="max-h-36 w-full object-contain"
                />
              ) : (
                <img
                  src={customMediaDataUrl || customThumbnailDataUrl}
                  alt="Preview"
                  className="max-h-36 w-full object-contain"
                />
              )}
            </div>
          )}
        </div>

        {/* Auto Ad Run: 4 Ad Sets + Funded -> Paid (18% GST) + Yesterday / Today Control */}
        {mode === 'create' && (
          <div className="p-3.5 rounded-xl bg-[#f4f7fc] border border-[#dce4f0] space-y-3">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[12.5px] font-semibold text-[#1c1e21]">
                Create 4 Ad Sets (like reference)
              </span>
              <input
                type="checkbox"
                checked={splitIntoFourAdSets}
                onChange={(e) => setSplitIntoFourAdSets(e.target.checked)}
                className="w-4 h-4 accent-[#1877f2]"
              />
            </label>

            <div>
              <label className="block text-[11px] font-medium text-[#65676b] mb-1">
                Run in Date (Auto moves to next day &amp; Maximum)
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-white border border-[#dce4f0]">
                {(
                  [
                    { key: 'today_only', label: 'Today' },
                    { key: 'split', label: 'Yesterday (+2%)' },
                    { key: 'yesterday_only', label: 'Yesterday 100%' },
                    { key: 'custom', label: 'Custom Date & Time' },
                  ] as const
                ).map((item) => {
                  const active = runScheduleMode === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setRunScheduleMode(item.key);
                        if (item.key === 'today_only') {
                          setTargetDateKey('today');
                          setStartDateISO(getLocalDateISO(0));
                        } else if (item.key === 'custom') {
                          setTargetDateKey('maximum');
                          if (!startDateISO) {
                            setStartDateISO(getLocalDateISO(-2));
                          }
                        } else {
                          setTargetDateKey('yesterday');
                          setStartDateISO(getLocalDateISO(-1));
                        }
                      }}
                      className={`h-8 px-1.5 rounded-md text-[11.5px] font-medium transition-colors truncate ${
                        active
                          ? 'bg-[#e3effd] text-[#1464d6]'
                          : 'text-[#4b4f56] hover:bg-[#f4f6f9]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {runScheduleMode === 'custom' && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div className="min-w-0">
                    <label className="block text-[10.5px] font-medium text-[#65676b] mb-0.5">
                      Custom date
                    </label>
                    <input
                      type="date"
                      value={startDateISO}
                      onChange={(e) => setStartDateISO(e.target.value)}
                      required
                      className="w-full min-w-0 h-9 px-2 rounded-lg border border-[#b6d4fe] bg-white text-[12.5px] tabular-nums"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10.5px] font-medium text-[#65676b] mb-0.5">
                      Custom time
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full min-w-0 h-9 px-2 rounded-lg border border-[#b6d4fe] bg-white text-[12.5px] tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className={runScheduleMode === 'split' ? 'grid grid-cols-2 gap-2.5' : ''}>
              <div className="min-w-0">
                <label className="block text-[11px] font-medium text-[#65676b] mb-0.5 truncate">
                  Fund &amp; Run Amount ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adRunAmount}
                  onChange={(e) => setAdRunAmount(e.target.value)}
                  placeholder="e.g. 15400"
                  className="w-full h-9 px-2.5 rounded-lg border border-[#b6d4fe] bg-white text-[13px] font-medium tabular-nums"
                />
              </div>
              {runScheduleMode === 'split' && (
                <div className="min-w-0">
                  <label className="block text-[11px] font-medium text-[#65676b] mb-0.5 truncate">
                    Today spend share (%)
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    max="5"
                    step="0.1"
                    value={todaySharePct}
                    onChange={(e) => setTodaySharePct(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#ccd0d5] bg-white text-[13px] tabular-nums"
                  />
                </div>
              )}
            </div>

            {Number(adRunAmount) > 0 ? (
              (() => {
                const runVal = Number(adRunAmount) || 0;
                const totalBill = Math.round(runVal * 0.985 * 100) / 100;
                const isCustom = runScheduleMode === 'custom';
                const customDateLabel = formatShortDateFromISO(startDateISO || getLocalDateISO(-2));
                const customTimeLabel = formatTime12(startTime);
                const tPct =
                  runScheduleMode === 'today_only'
                    ? 1
                    : runScheduleMode === 'yesterday_only' || isCustom
                      ? 0
                      : Math.min(5, Math.max(0.5, Number(todaySharePct) || 2)) / 100;
                const tPaid = Math.round(totalBill * tPct * 100) / 100;
                const yPaid = Math.round((totalBill - tPaid) * 100) / 100;
                const ySpendShown = yPaid > 0 ? Math.round((yPaid / 1.18) * 100) / 100 : 0;
                const yGst = Math.round((yPaid - ySpendShown) * 100) / 100;
                const tGst = Math.round((tPaid - tPaid / 1.18) * 100) / 100;
                const maxSpendShown = Math.round((ySpendShown + tPaid) * 100) / 100;
                return (
                  <div className="p-2.5 rounded-lg bg-white border border-[#dce4f0] text-[11.5px] space-y-1 text-[#4b4f56] tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span>
                        1. Funded (
                        {runScheduleMode === 'today_only'
                          ? 'Today'
                          : isCustom
                            ? `${customDateLabel}, ${customTimeLabel}`
                            : 'Yesterday'}
                        ):
                      </span>
                      <span className="font-semibold text-[#147a47] shrink-0">
                        +{formatMoney(runVal, currency)}
                      </span>
                    </div>
                    {yPaid > 0 && (
                      <>
                        <div className="flex justify-between gap-2">
                          <span>
                            2. Paid{' '}
                            {isCustom
                              ? `${customDateLabel} (100%)`
                              : `Yesterday (${runScheduleMode === 'yesterday_only' ? '100%' : `${(100 - tPct * 100).toFixed(0)}%`})`}
                            :
                          </span>
                          <span className="font-semibold text-[#1c1e21] shrink-0">
                            {formatMoney(yPaid, currency)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[11px] text-[#65676b]">
                          <span>Minus 18% GST Tax:</span>
                          <span>-{formatMoney(yGst, currency)}</span>
                        </div>
                        <div className="flex justify-between text-[11px] text-[#1464d6]">
                          <span>
                            {isCustom
                              ? 'Spend Show (after 18% tax):'
                              : 'Yesterday Show (after 18% tax):'}
                          </span>
                          <span className="font-semibold">{formatMoney(ySpendShown, currency)}</span>
                        </div>
                      </>
                    )}
                    {tPaid > 0 && (
                      <div className="flex justify-between gap-2">
                        <span>
                          {yPaid > 0 ? '3.' : '2.'} Paid Today (
                          {runScheduleMode === 'today_only'
                            ? '100%'
                            : `${(tPct * 100).toFixed(1)}%`}
                          , GST {formatMoney(tGst, currency)}):
                        </span>
                        <span className="font-semibold text-[#1c1e21] shrink-0">
                          {formatMoney(tPaid, currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1 border-t border-[#eef0f3]">
                      <span>Maximum Spend (Total):</span>
                      <span className="font-semibold text-[#1464d6]">
                        {formatMoney(maxSpendShown, currency)}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#65676b] pt-0.5">
                      {runScheduleMode === 'today_only'
                        ? 'Today & Maximum me dikhega; kal automatically Yesterday & Maximum me shift hoga.'
                        : isCustom
                          ? `${customDateLabel} (${customTimeLabel}) par record hoga aur Maximum me show hoga (Today/Yesterday me sirf wahi date hone par dikhega).`
                          : runScheduleMode === 'yesterday_only'
                            ? 'Yesterday Paid se 18% tax kat kar baki spend Yesterday & Maximum me show hoga.'
                            : 'Paid amount 98% Yesterday aur 2% Today me split hoga; Yesterday spend 18% tax kat kar show hoga.'}
                    </p>
                  </div>
                );
              })()
            ) : (
              <>
                <div className="space-y-1 pt-1 border-t border-[#dce4f0]">
                  <label className="block text-[12px] font-medium text-[#1c1e21]">
                    Manual Single-Date Metrics (when Run Amount is 0)
                  </label>
                  {runScheduleMode === 'custom' ? (
                    <div className="w-full min-h-9 px-2.5 py-2 rounded-lg border border-[#b6d4fe] bg-white text-[12px] font-medium text-[#1464d6]">
                      Custom Date: {formatShortDateFromISO(startDateISO || getLocalDateISO(-2))} ·{' '}
                      {formatTime12(startTime)} (shows in Maximum)
                    </div>
                  ) : (
                    <select
                      value={targetDateKey}
                      onChange={(e) => setTargetDateKey(e.target.value as DateFilterKey)}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#b6d4fe] bg-white text-[13px] font-medium text-[#1464d6]"
                    >
                      {getDateRangeOptions().map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label} ({opt.rangeText})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-[#65676b] mb-0.5 truncate">
                      Results ({resultLabel})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={resultsCount}
                      onChange={(e) => setResultsCount(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#ccd0d5] bg-white text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-[#65676b] mb-0.5 truncate">
                      Amount spent ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={amountSpent}
                      onChange={(e) => setAmountSpent(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#ccd0d5] bg-white text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-[#65676b] mb-0.5">Reach</label>
                    <input
                      type="number"
                      min="0"
                      value={reachCount}
                      onChange={(e) => setReachCount(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#ccd0d5] bg-white text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-[#65676b] mb-0.5">
                      Impressions
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={impressionsCount}
                      onChange={(e) => setImpressionsCount(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#ccd0d5] bg-white text-[13px] tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 items-center">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-[#65676b] mb-0.5">
                      Link clicks
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={linkClicksCount}
                      onChange={(e) => setLinkClicksCount(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#ccd0d5] bg-white text-[13px] tabular-nums"
                    />
                  </div>
                  <label className="flex items-start gap-2 pt-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deductSpendFromFunds}
                      onChange={(e) => setDeductSpendFromFunds(e.target.checked)}
                      className="mt-0.5 accent-[#1877f2]"
                    />
                    <span className="text-[11px] text-[#4b4f56] leading-tight">
                      Deduct spend &amp; log Paid bill
                    </span>
                  </label>
                </div>
              </>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isProcessingMedia}
          className="w-full h-11 rounded-xl bg-[#1877f2] hover:bg-[#166fe5] disabled:opacity-60 text-white font-semibold text-[14px]"
        >
          {isProcessingMedia
            ? 'Processing video...'
            : mode === 'create'
              ? 'Run & Publish campaign'
              : 'Save changes'}
        </button>
      </form>
    </BottomSheet>
  );
};
