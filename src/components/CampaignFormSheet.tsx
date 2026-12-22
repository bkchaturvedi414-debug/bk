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
import {
  markMediaDataUrlSavedInIDB,
  MAX_CLOUD_MEDIA_FILE_BYTES,
  MAX_LOCAL_MEDIA_FILE_BYTES,
  saveRawBlobToIDB,
} from '../utils/durableStorage';
import {
  blobToDataUrl,
  captureFrameFromVideoElement,
  captureThumbnailAndDuration,
  detectFileMediaKind,
  getCachedPlayableMediaUrl,
  normalizeMediaDataUrl,
  registerPlayableMediaUrl,
  registerTrackedObjectUrl,
  resolvePlayableMediaUrlAsync,
} from '../utils/mediaThumbnail';
import { compressVideoIfNeeded } from '../utils/videoCompressor';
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
    mediaType?: 'Image' | 'Video';
  }) => void;
  onSaveEdit: (campaignId: string, updater: (prev: Campaign) => Campaign) => void;
  onEnsureMediaLoaded?: (campaign: Campaign) => Promise<boolean>;
  onUploadMedia?: (
    mediaId: string,
    dataUrl: string,
    onProgress?: (pct: number) => void,
    options?: { isFresh?: boolean }
  ) => Promise<{ ok: true; localOnly?: boolean } | { ok: false; error: string }>;
  cloudUserUid?: string | null;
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
  onUploadMedia,
  cloudUserUid = null,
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
  const [mediaKind, setMediaKind] = useState<'video' | 'image' | undefined>(undefined);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [pendingRetryUpload, setPendingRetryUpload] = useState<{
    mediaId: string;
    dataUrl: string;
  } | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const submitAreaRef = useRef<HTMLDivElement | null>(null);
  const filePickSeqRef = useRef(0);
  const mediaFreshlyPickedRef = useRef(false);
  const savedCampaignDoneRef = useRef(false);
  const backgroundedUploadRef = useRef(false);
  const initialCampaignRef = useRef(initialCampaign);
  initialCampaignRef.current = initialCampaign;
  const onEnsureMediaLoadedRef = useRef(onEnsureMediaLoaded);
  onEnsureMediaLoadedRef.current = onEnsureMediaLoaded;

  const [resolvedPreviewVideoUrl, setResolvedPreviewVideoUrl] = useState<string | undefined>(
    undefined
  );

  useEffect(() => {
    if (!open || !customMediaDataUrl) {
      setResolvedPreviewVideoUrl(undefined);
      return;
    }
    const isVideoUrl =
      mediaKind === 'video' || customMediaDataUrl.startsWith('data:video');
    if (!isVideoUrl) {
      setResolvedPreviewVideoUrl(undefined);
      return;
    }
    const cached = getCachedPlayableMediaUrl(customMediaDataUrl, true);
    if (cached) {
      setResolvedPreviewVideoUrl(cached);
      return;
    }
    let cancelled = false;
    void resolvePlayableMediaUrlAsync(customMediaDataUrl, true).then((url) => {
      if (!cancelled && url) {
        setResolvedPreviewVideoUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, customMediaDataUrl, mediaKind]);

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
    setIsUploadingMedia(false);
    setUploadPct(0);
    setMediaError(null);
    setMediaNotice(null);
    setPendingRetryUpload(null);
    mediaFreshlyPickedRef.current = false;
    savedCampaignDoneRef.current = false;
    backgroundedUploadRef.current = false;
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
      setMediaKind(currentCampaign.creative.mediaType === 'Image' ? 'image' : 'video');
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
      setMediaKind(undefined);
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
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    const pickSeq = ++filePickSeqRef.current;
    setMediaError(null);
    setMediaNotice(null);
    setPendingRetryUpload(null);
    setIsProcessingMedia(true);

    void (async () => {
      try {
        const kind = await detectFileMediaKind(file);
        if (pickSeq !== filePickSeqRef.current) return;

        if (kind === 'unknown') {
          setMediaError('Please select a valid photo (JPG, PNG, WebP) or video (MP4, MOV, WebM).');
          return;
        }

        const isVideoFile = kind === 'video';
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);

        if (file.size > MAX_LOCAL_MEDIA_FILE_BYTES) {
          setMediaError(
            `Ye file ${sizeMb} MB ki hai. 60 MB se chhoti file chunein (sabhi phones me sync ke liye 22 MB se chhoti).`
          );
          return;
        }

        const nextMediaRefId = `media-${Date.now()}`;
        let workingBlob: Blob =
          file.type && file.type !== 'application/octet-stream'
            ? file
            : new Blob([file], { type: isVideoFile ? 'video/mp4' : 'image/jpeg' });
        let previewUrl = registerTrackedObjectUrl(URL.createObjectURL(workingBlob));
        let preCapturedThumb: string | undefined;
        let preCapturedDur: number | undefined;

        setMediaFilename(file.name || (isVideoFile ? 'video.mp4' : 'photo.jpg'));
        setMediaRefId(nextMediaRefId);
        setMediaKind(kind);
        setCustomThumbnailDataUrl(undefined);
        setCapturedDurationSec(undefined);
        setCustomMediaDataUrl(previewUrl);
        mediaFreshlyPickedRef.current = true;

        // Auto-shrink larger videos so they upload fast, stay saved forever, and never crash Firefox Android
        if (isVideoFile && workingBlob.size > 21.5 * 1024 * 1024) {
          setMediaNotice(`Video compress ho raha hai (${sizeMb} MB → chhota size)...`);
          const comp = await compressVideoIfNeeded(workingBlob, nextMediaRefId, (pct) => {
            if (pickSeq === filePickSeqRef.current) {
              setMediaNotice(
                `Video compress ho raha hai (${sizeMb} MB → chhota size)... ${pct}%`
              );
            }
          });
          if (pickSeq !== filePickSeqRef.current) return;
          if (comp.thumbnailDataUrl) {
            preCapturedThumb = comp.thumbnailDataUrl;
            setCustomThumbnailDataUrl(comp.thumbnailDataUrl);
          }
          if (comp.durationSeconds) {
            preCapturedDur = comp.durationSeconds;
            setCapturedDurationSec(comp.durationSeconds);
          }
          if (comp.compressed) {
            workingBlob = comp.blob;
            previewUrl = registerTrackedObjectUrl(URL.createObjectURL(workingBlob));
            setCustomMediaDataUrl(previewUrl);
            const newMb = (comp.finalBytes / (1024 * 1024)).toFixed(1);
            setMediaNotice(`Video ready: ${sizeMb} MB → ${newMb} MB (safe & fast sync)`);
          } else {
            setMediaNotice(null);
          }
        }

        const effectiveBytes = workingBlob.size;
        const effectiveMb = (effectiveBytes / (1024 * 1024)).toFixed(1);

        const saveBlobPromise = saveRawBlobToIDB(nextMediaRefId, workingBlob);
        const thumbPromise = preCapturedThumb
          ? Promise.resolve({
              thumbnailDataUrl: preCapturedThumb,
              durationSeconds: preCapturedDur,
            })
          : captureThumbnailAndDuration(previewUrl, nextMediaRefId, !isVideoFile).catch(() => ({
              thumbnailDataUrl: undefined,
              durationSeconds: preCapturedDur,
            }));

        if (effectiveBytes > MAX_CLOUD_MEDIA_FILE_BYTES) {
          const [savedOk, captured] = await Promise.all([saveBlobPromise, thumbPromise]);
          if (pickSeq !== filePickSeqRef.current) return;
          if (captured.durationSeconds) setCapturedDurationSec(captured.durationSeconds);
          if (captured.thumbnailDataUrl) setCustomThumbnailDataUrl(captured.thumbnailDataUrl);
          if (!savedOk) {
            setMediaError('Phone ki storage full lag rahi hai — video save nahi ho paya.');
            return;
          }
          setMediaNotice(
            `Ye file ${effectiveMb} MB ki hai — sirf is phone par save hogi. Doosre phones me sync karne ke liye 22 MB se chhota video chunein.`
          );
          return;
        }

        const dataUrlPromise = blobToDataUrl(workingBlob, 18000);
        const [savedOk, rawDataUrl, captured] = await Promise.all([
          saveBlobPromise,
          dataUrlPromise,
          thumbPromise,
        ]);
        if (pickSeq !== filePickSeqRef.current) return;

        if (captured.durationSeconds) setCapturedDurationSec(captured.durationSeconds);
        if (captured.thumbnailDataUrl) setCustomThumbnailDataUrl(captured.thumbnailDataUrl);

        if (rawDataUrl) {
          const finalMediaUrl = normalizeMediaDataUrl(rawDataUrl, isVideoFile);
          registerPlayableMediaUrl(finalMediaUrl, previewUrl);
          if (savedOk) {
            markMediaDataUrlSavedInIDB(nextMediaRefId, finalMediaUrl.length);
          }
          setCustomMediaDataUrl(finalMediaUrl);
        } else if (savedOk) {
          setMediaNotice(
            'Video is phone par save ho gaya (low memory ki wajah se cloud sync abhi skip hua).'
          );
        } else {
          setMediaError('Selected file read nahi ho payi. Kripya dobara try karein.');
        }
      } catch {
        if (pickSeq === filePickSeqRef.current) {
          setMediaError('Selected file read nahi ho payi. Kripya dobara try karein.');
        }
      } finally {
        if (pickSeq === filePickSeqRef.current) {
          setIsProcessingMedia(false);
        }
        try {
          inputEl.value = '';
        } catch {
          // Ignore input reset error
        }
      }
    })();
  };

  const runCloudUpload = async (mediaId: string, dataUrl: string, isFresh: boolean) => {
    if (!onUploadMedia) {
      onClose();
      return;
    }
    const uploadSeq = ++filePickSeqRef.current;
    backgroundedUploadRef.current = false;
    setMediaError(null);
    setPendingRetryUpload({ mediaId, dataUrl });
    setIsUploadingMedia(true);
    setUploadPct((prev) => (isFresh ? 2 : Math.max(2, prev)));

    const res = await onUploadMedia(
      mediaId,
      dataUrl,
      (pct) => {
        if (!backgroundedUploadRef.current && uploadSeq === filePickSeqRef.current) {
          setUploadPct(pct);
        }
      },
      { isFresh }
    ).catch((err) => ({
      ok: false as const,
      error: err instanceof Error ? err.message : 'Cloud upload fail ho gaya.',
    }));

    if (backgroundedUploadRef.current || uploadSeq !== filePickSeqRef.current) return;
    setIsUploadingMedia(false);

    if (res.ok) {
      setPendingRetryUpload(null);
      onClose();
    } else {
      setMediaError(res.error);
      window.setTimeout(() => {
        submitAreaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessingMedia || isUploadingMedia) return;
    setMediaError(null);

    if (savedCampaignDoneRef.current && pendingRetryUpload) {
      await runCloudUpload(pendingRetryUpload.mediaId, pendingRetryUpload.dataUrl, false);
      return;
    }

    const finalMediaRefId = customMediaDataUrl
      ? mediaRefId || initialCampaign?.creative.mediaRefId || `media-${Date.now()}`
      : mediaRefId;

    const resolvedMediaType: 'Image' | 'Video' | undefined = customMediaDataUrl
      ? mediaKind === 'image' || customMediaDataUrl.startsWith('data:image')
        ? 'Image'
        : 'Video'
      : undefined;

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
        mediaRefId: finalMediaRefId,
        mediaType: resolvedMediaType,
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
                ? finalMediaRefId || `media-${Date.now()}`
                : undefined
              : prev.creative.mediaRefId,
            mediaType: resolvedMediaType || prev.creative.mediaType,
            creativeVariant: customMediaDataUrl ? 'studio_blue' : prev.creative.creativeVariant,
          },
        };
      });
    }
    savedCampaignDoneRef.current = true;

    if (
      customMediaDataUrl &&
      customMediaDataUrl.startsWith('data:') &&
      finalMediaRefId &&
      cloudUserUid &&
      onUploadMedia
    ) {
      const isFresh = mediaFreshlyPickedRef.current;
      mediaFreshlyPickedRef.current = false;
      await runCloudUpload(finalMediaRefId, customMediaDataUrl, isFresh);
      return;
    }

    onClose();
  };

  const isUploadedVideo = Boolean(
    customMediaDataUrl &&
      (mediaKind === 'video' || customMediaDataUrl.startsWith('data:video'))
  );

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (isUploadingMedia) {
          backgroundedUploadRef.current = true;
        }
        onClose();
      }}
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
            <label className="relative flex-1 h-10 px-3 rounded-lg border border-dashed border-[#8a8d91] bg-[#f7f8fa] flex items-center justify-center gap-2 text-[13px] font-medium text-[#1c1e21] cursor-pointer">
              <Upload className="w-4 h-4 text-[#65676b]" />
              <span>{customMediaDataUrl ? 'Replace photo / video' : 'Upload photo or video'}</span>
              <input
                type="file"
                accept="video/*,image/*,.mp4,.mov,.webm,.m4v,.3gp,.mkv,.jpg,.jpeg,.png,.webp"
                onClick={(ev) => {
                  ev.currentTarget.value = '';
                }}
                onChange={handleFileChange}
                disabled={isUploadingMedia || Boolean(pendingRetryUpload)}
                className="sr-only"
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
                  setMediaKind(undefined);
                  setMediaError(null);
                  setMediaNotice(null);
                  setPendingRetryUpload(null);
                  mediaFreshlyPickedRef.current = false;
                }}
                className="h-10 px-3 rounded-lg border border-[#ccd0d5] text-[12px] font-semibold text-[#65676b]"
              >
                Clear
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[#65676b]">
            Up to 22 MB syncs across all phones (22–60 MB saves on this phone only).
          </p>
          {mediaNotice && !mediaError && (
            <p className="mt-1.5 text-[11.5px] font-medium text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-lg px-2.5 py-1.5">
              {mediaNotice}
            </p>
          )}
          {mediaError && (
            <p className="mt-1.5 text-[11.5px] font-medium text-[#b42318] bg-[#fef3f2] border border-[#fecdca] rounded-lg px-2.5 py-1.5">
              {mediaError}
            </p>
          )}
          {(customMediaDataUrl || customThumbnailDataUrl) && (
            <div className="mt-2 rounded-lg overflow-hidden border border-[#dce1e7] max-h-36 bg-black flex items-center justify-center">
              {isUploadedVideo && customMediaDataUrl ? (
                resolvedPreviewVideoUrl ? (
                <video
                  key={resolvedPreviewVideoUrl}
                  ref={previewVideoRef}
                  src={resolvedPreviewVideoUrl}
                  poster={customThumbnailDataUrl}
                  preload="auto"
                  playsInline
                  muted
                  controls
                  onLoadedData={(e) => {
                    const v = e.currentTarget;
                    if (!capturedDurationSec && Number.isFinite(v.duration) && v.duration > 0) {
                      setCapturedDurationSec(Math.max(1, Math.round(v.duration)));
                    }
                    if (!customThumbnailDataUrl && v.videoWidth > 0 && v.videoHeight > 0) {
                      void captureFrameFromVideoElement(v, mediaRefId).then((res) => {
                        if (res?.dataUrl && !res.isBlack) {
                          setCustomThumbnailDataUrl(res.dataUrl);
                        } else if (Number.isFinite(v.duration) && v.duration > 0.35) {
                          try {
                            v.currentTime = Math.min(0.6, v.duration * 0.2);
                          } catch {
                            // Ignore seek error
                          }
                        }
                      });
                    }
                  }}
                  onCanPlay={(e) => {
                    if (customThumbnailDataUrl) return;
                    const v = e.currentTarget;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      void captureFrameFromVideoElement(v, mediaRefId).then((res) => {
                        if (res?.dataUrl && !res.isBlack) {
                          setCustomThumbnailDataUrl(res.dataUrl);
                        }
                      });
                    }
                  }}
                  onTimeUpdate={() => {
                    // Frame capture runs on loadedData/canPlay/seeked to keep playback smooth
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
                    src={customThumbnailDataUrl || undefined}
                    alt="Loading preview"
                    className="max-h-36 w-full object-contain"
                  />
                )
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

        <div ref={submitAreaRef} className="space-y-2">
          {mediaError && (
            <p className="text-[12px] font-medium text-[#b42318] bg-[#fef3f2] border border-[#fecdca] rounded-lg px-3 py-2">
              {mediaError}
            </p>
          )}
          <button
            type="submit"
            disabled={isProcessingMedia || isUploadingMedia}
            className="w-full h-11 rounded-xl bg-[#1877f2] hover:bg-[#166fe5] disabled:opacity-65 text-white font-semibold text-[14px]"
          >
            {isUploadingMedia
              ? `Uploading to cloud... ${uploadPct}%`
              : isProcessingMedia
                ? 'Preparing video...'
                : savedCampaignDoneRef.current && pendingRetryUpload
                  ? 'Retry cloud upload'
                  : mode === 'create'
                    ? 'Run & Publish campaign'
                    : 'Save changes'}
          </button>
          {isUploadingMedia && (
            <>
              <div className="w-full h-1.5 rounded-full bg-[#dce4f0] overflow-hidden">
                <div
                  className="w-full h-full bg-[#1877f2] origin-left transition-transform duration-200"
                  style={{ transform: `scaleX(${Math.max(0.04, uploadPct / 100)})` }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  backgroundedUploadRef.current = true;
                  onClose();
                }}
                className="w-full h-9 rounded-lg border border-[#ccd0d5] bg-white text-[12.5px] font-medium text-[#4b4f56]"
              >
                Sync in background
              </button>
            </>
          )}
          {!isUploadingMedia && savedCampaignDoneRef.current && pendingRetryUpload && (
            <button
              type="button"
              onClick={() => {
                setPendingRetryUpload(null);
                onClose();
              }}
              className="w-full h-9 rounded-lg border border-[#ccd0d5] bg-white text-[12.5px] font-medium text-[#4b4f56]"
            >
              Done (keep on this phone)
            </button>
          )}
        </div>
      </form>
    </BottomSheet>
  );
};
