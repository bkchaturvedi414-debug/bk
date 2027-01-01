import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Folder,
  Globe,
  Pencil,
  Play,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AdAccount, Campaign } from '../types/ads';
import {
  markMediaDataUrlSavedInIDB,
  MAX_CLOUD_MEDIA_FILE_BYTES,
  MAX_LOCAL_MEDIA_FILE_BYTES,
  saveRawBlobToIDB,
} from '../utils/durableStorage';
import { formatMoney, getCurrencySymbol } from '../utils/format';
import {
  blobToDataUrl,
  captureThumbnailAndDuration,
  detectFileMediaKind,
  normalizeMediaDataUrl,
  registerPlayableMediaUrl,
  registerTrackedObjectUrl,
} from '../utils/mediaThumbnail';
import { compressVideoIfNeeded } from '../utils/videoCompressor';
import { AdCreativeVisual } from './AdCreativeVisual';
import { BottomSheet } from './BottomSheet';
import {
  AudienceOutlineIcon,
  CardOutlineIcon,
  CreativeEditOutlineIcon,
  FloatingSwirlButton,
  PlacementsOutlineIcon,
  VideoFilmOutlineIcon,
} from './MetaIcons';

interface EditSetupScreenProps {
  account: AdAccount;
  campaign: Campaign;
  onBack: () => void;
  onUpdateCampaign: (campaignId: string, updater: (prev: Campaign) => Campaign) => void;
  onOpenEditAdCreative: (campaignId: string) => void;
  onUploadMedia?: (
    mediaId: string,
    dataUrl: string,
    onProgress?: (pct: number) => void,
    options?: { isFresh?: boolean }
  ) => Promise<{ ok: true; localOnly?: boolean } | { ok: false; error: string }>;
  cloudUserUid?: string | null;
}

export const EditSetupScreen: React.FC<EditSetupScreenProps> = ({
  account,
  campaign,
  onBack,
  onUpdateCampaign,
  onOpenEditAdCreative,
  onUploadMedia,
  cloudUserUid = null,
}) => {
  const { currency } = account;
  const currencySymbol = getCurrencySymbol(currency);

  const [campaignMoreOpen, setCampaignMoreOpen] = useState(false);
  const [adSetMoreOpen, setAdSetMoreOpen] = useState(false);
  const [setupSummaryOpen, setSetupSummaryOpen] = useState(false);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(campaign.dailyBudget));

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [startDateDraft, setStartDateDraft] = useState(campaign.startDate);
  const [endDateDraft, setEndDateDraft] = useState(campaign.endDate || '');

  const [audienceModalOpen, setAudienceModalOpen] = useState(false);
  const [audienceDraft, setAudienceDraft] = useState(campaign.audienceSummary);

  const [placementsModalOpen, setPlacementsModalOpen] = useState(false);
  const [placementsDraft, setPlacementsDraft] = useState(campaign.placements);

  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [isUpdatingMedia, setIsUpdatingMedia] = useState(false);
  const [mediaUploadNotice, setMediaUploadNotice] = useState<string | null>(null);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewMuted, setPreviewMuted] = useState(false);
  const [previewBuffering, setPreviewBuffering] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaPickSeqRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!mediaModalOpen) {
      previewVideoRef.current?.pause();
      setPreviewPlaying(false);
      setPreviewBuffering(false);
      setPreviewError(null);
    }
  }, [mediaModalOpen]);

  useEffect(() => {
    setBudgetDraft(String(campaign.dailyBudget));
    setStartDateDraft(campaign.startDate);
    setEndDateDraft(campaign.endDate || '');
    setAudienceDraft(campaign.audienceSummary);
    setPlacementsDraft(campaign.placements);
  }, [campaign]);

  const audienceLines = campaign.audienceSummary
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean);

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(budgetDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onUpdateCampaign(campaign.id, (prev) => ({
      ...prev,
      dailyBudget: Math.round(parsed * 100) / 100,
    }));
    setBudgetModalOpen(false);
  };

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const nextStart = startDateDraft.trim() || campaign.startDate;
    const nextEnd = endDateDraft.trim() || null;
    onUpdateCampaign(campaign.id, (prev) => ({
      ...prev,
      startDate: nextStart,
      adSetStartDate: nextStart,
      endDate: nextEnd,
    }));
    setScheduleModalOpen(false);
  };

  const handleSaveAudience = (e: React.FormEvent) => {
    e.preventDefault();
    const next = audienceDraft.trim();
    if (!next) return;
    onUpdateCampaign(campaign.id, (prev) => ({
      ...prev,
      audienceSummary: next,
    }));
    setAudienceModalOpen(false);
  };

  const handleSavePlacements = (e: React.FormEvent) => {
    e.preventDefault();
    const next = placementsDraft.trim();
    if (!next) return;
    onUpdateCampaign(campaign.id, (prev) => ({
      ...prev,
      placements: next,
    }));
    setPlacementsModalOpen(false);
  };

  const handleMediaFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const pickSeq = ++mediaPickSeqRef.current;
    setMediaUploadError(null);
    setMediaUploadNotice(null);
    setIsUpdatingMedia(true);

    try {
      const kind = await detectFileMediaKind(file);
      if (pickSeq !== mediaPickSeqRef.current) return;
      if (kind === 'unknown') {
        setMediaUploadError('Unsupported file. Please choose an MP4/MOV/WebM video or JPG/PNG photo.');
        setIsUpdatingMedia(false);
        return;
      }

      const isVideoFile = kind === 'video';
      const isImg = !isVideoFile;
      if (file.size > MAX_LOCAL_MEDIA_FILE_BYTES) {
        setMediaUploadError('File is too large for phone storage (max 250 MB).');
        setIsUpdatingMedia(false);
        return;
      }

      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      const nextRefId = `media-${Date.now()}`;
      let workingBlob: Blob =
        file.type && file.type !== 'application/octet-stream'
          ? file
          : new Blob([file], { type: isVideoFile ? 'video/mp4' : 'image/jpeg' });
      let previewUrl = registerTrackedObjectUrl(URL.createObjectURL(workingBlob));
      const safeName = file.name || (isVideoFile ? 'video.mp4' : 'photo.jpg');
      let preCapturedThumb: string | undefined;
      let preCapturedDur: number | undefined;

      if (isVideoFile && workingBlob.size > 21.5 * 1024 * 1024) {
        setMediaUploadNotice(`Video optimize ho raha hai (${sizeMb} MB)...`);
        const comp = await compressVideoIfNeeded(workingBlob, nextRefId, (pct) => {
          if (pickSeq === mediaPickSeqRef.current) {
            setMediaUploadNotice(`Video optimize ho raha hai (${sizeMb} MB)... ${pct}%`);
          }
        });
        if (pickSeq !== mediaPickSeqRef.current) return;
        if (comp.thumbnailDataUrl) preCapturedThumb = comp.thumbnailDataUrl;
        if (comp.durationSeconds) preCapturedDur = comp.durationSeconds;
        if (comp.compressed) {
          workingBlob = comp.blob;
          previewUrl = registerTrackedObjectUrl(URL.createObjectURL(workingBlob));
          const newMb = (comp.finalBytes / (1024 * 1024)).toFixed(1);
          setMediaUploadNotice(`Video ready: ${sizeMb} MB → ${newMb} MB`);
        } else {
          setMediaUploadNotice(null);
        }
      }

      const saveBlobPromise = saveRawBlobToIDB(nextRefId, workingBlob);
      const thumbPromise = preCapturedThumb
        ? Promise.resolve({
            thumbnailDataUrl: preCapturedThumb,
            durationSeconds: preCapturedDur,
          })
        : captureThumbnailAndDuration(previewUrl, nextRefId, isImg).catch(() => ({
            thumbnailDataUrl: undefined,
            durationSeconds: preCapturedDur,
          }));

      const [savedOk, captured] = await Promise.all([saveBlobPromise, thumbPromise]);
      if (pickSeq !== mediaPickSeqRef.current) return;

      if (!savedOk) {
        setMediaUploadError('Phone ki storage full lag rahi hai — media save nahi ho paya.');
        setIsUpdatingMedia(false);
        return;
      }

      onUpdateCampaign(campaign.id, (prev) => ({
        ...prev,
        creative: {
          ...prev.creative,
          mediaType: isVideoFile ? 'Video' : 'Image',
          customMediaDataUrl: previewUrl,
          customThumbnailDataUrl: captured.thumbnailDataUrl,
          mediaRefId: nextRefId,
          mediaFilename: safeName,
          durationSeconds: captured.durationSeconds || prev.creative.durationSeconds,
        },
      }));

      if (workingBlob.size <= MAX_CLOUD_MEDIA_FILE_BYTES && onUploadMedia && cloudUserUid) {
        const rawDataUrl = await blobToDataUrl(workingBlob);
        if (rawDataUrl && pickSeq === mediaPickSeqRef.current) {
          const normalized = normalizeMediaDataUrl(rawDataUrl, isVideoFile);
          registerPlayableMediaUrl(normalized, previewUrl);
          void markMediaDataUrlSavedInIDB(nextRefId, workingBlob.size);
          setMediaUploadNotice('Cloud par sync ho raha hai...');
          const res = await onUploadMedia(
            nextRefId,
            normalized,
            (pct) => {
              if (pickSeq === mediaPickSeqRef.current) {
                setMediaUploadNotice(`Cloud par sync ho raha hai... ${pct}%`);
              }
            },
            { isFresh: true }
          );
          if (pickSeq === mediaPickSeqRef.current) {
            if (res.ok && !res.localOnly) {
              setMediaUploadNotice('Video saved & synced to cloud');
            } else {
              setMediaUploadNotice('Saved safely on this phone');
            }
          }
        }
      } else {
        setMediaUploadNotice('Saved safely on this phone');
      }

      setIsUpdatingMedia(false);
    } catch {
      if (pickSeq === mediaPickSeqRef.current) {
        setMediaUploadError('Could not load selected media. Please try another file.');
        setIsUpdatingMedia(false);
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#f0f2f5] relative animate-[slideInRight_260ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Top White Header matching reference video 0:04–0:09 */}
      <header className="shrink-0 bg-white px-2.5 py-2.5 flex items-center gap-2.5 border-b border-[#e4e6eb]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to campaign details"
          className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-[#1c1e21] hover:bg-black/5 shrink-0"
        >
          <ChevronLeft className="w-[22px] h-[22px] stroke-[2]" />
        </button>

        <div className="w-[38px] h-[38px] rounded-[6px] overflow-hidden border border-black/10 shrink-0">
          <AdCreativeVisual creative={campaign.creative} size="thumb" />
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-[16.5px] font-semibold text-[#1c1e21] leading-tight truncate">
            {campaign.name}
          </h1>
          <div className="flex items-center gap-1.5 text-[12.5px] text-[#4b4f56] mt-0.5">
            <Folder className="w-[13px] h-[13px] shrink-0 text-[#4b4f56]" />
            <span>Campaign</span>
          </div>
        </div>
      </header>

      {/* Scrollable Campaign / Ad set / Ad setup cards */}
      <div className="flex-1 overflow-y-auto no-scrollbar pb-20">
        {/* CAMPAIGN Section */}
        <section className="bg-white mt-2.5 border-y border-[#e4e6eb]">
          <div className="px-4 pt-3.5 pb-1.5">
            <h2 className="text-[17px] font-bold text-[#1c1e21]">Campaign</h2>
          </div>

          {/* Budget row */}
          <div className="px-4 py-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
            <CardOutlineIcon className="w-[19px] h-[19px] text-[#4b4f56] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[15.5px] font-normal text-[#1c1e21]">Budget</div>
              <div className="text-[13px] text-[#65676b] mt-0.5 leading-snug tabular-nums">
                {formatMoney(campaign.dailyBudget, currency, { spaceAfterSymbol: true })} {currency}{' '}
                per day, Highest volume
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setBudgetDraft(String(campaign.dailyBudget));
                setBudgetModalOpen(true);
              }}
              aria-label="Edit campaign budget"
              className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
            >
              <Pencil className="w-4 h-4 stroke-[1.7]" />
            </button>
          </div>

          {/* Objective row */}
          <div className="px-4 py-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
            <Globe className="w-[19px] h-[19px] text-[#4b4f56] stroke-[1.7] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[15.5px] font-normal text-[#1c1e21]">Objective</div>
              <div className="text-[13px] text-[#65676b] mt-0.5 leading-snug">
                {campaign.objective}
              </div>
            </div>
          </div>

          {campaignMoreOpen && (
            <div className="px-4 py-3 space-y-2.5 bg-[#fafbfc] border-b border-[#eef0f3] text-[13px]">
              <div>
                <div className="text-[#1c1e21] font-medium">Optimization goal</div>
                <div className="text-[#65676b] mt-0.5">{campaign.optimizationGoal}</div>
              </div>
              <div>
                <div className="text-[#1c1e21] font-medium">Billing event</div>
                <div className="text-[#65676b] mt-0.5">Charged per {campaign.billingEvent}</div>
              </div>
              <div>
                <div className="text-[#1c1e21] font-medium">Attribution setting</div>
                <div className="text-[#65676b] mt-0.5">{campaign.attributionSetting}</div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCampaignMoreOpen((v) => !v)}
            className="w-full h-[42px] flex items-center justify-center gap-1.5 text-[14px] font-medium text-[#1c1e21] hover:bg-black/[0.02]"
          >
            {campaignMoreOpen ? (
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
        </section>

        {/* AD SET Section */}
        <section className="bg-white mt-2.5 border-y border-[#e4e6eb]">
          <div className="px-4 pt-3.5 pb-1.5">
            <h2 className="text-[17px] font-bold text-[#1c1e21]">Ad set</h2>
          </div>

          {/* Schedule row */}
          <div className="px-4 py-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
            <Calendar className="w-[19px] h-[19px] text-[#4b4f56] stroke-[1.7] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[15.5px] font-normal text-[#1c1e21]">Schedule</div>
              <div className="text-[13px] text-[#65676b] mt-0.5 leading-snug">
                {campaign.startDate}-{campaign.endDate || 'ongoing'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setStartDateDraft(campaign.startDate);
                setEndDateDraft(campaign.endDate || '');
                setScheduleModalOpen(true);
              }}
              aria-label="Edit schedule"
              className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
            >
              <Pencil className="w-4 h-4 stroke-[1.7]" />
            </button>
          </div>

          {/* Audience row */}
          <div className="px-4 py-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
            <AudienceOutlineIcon className="w-[19px] h-[19px] text-[#4b4f56] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[15.5px] font-normal text-[#1c1e21]">Audience</div>
              <div className="mt-0.5 space-y-0.5 text-[13px] text-[#65676b] leading-[1.38]">
                {audienceLines.map((line, idx) => (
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

          {adSetMoreOpen && (
            <div className="bg-[#fafbfc] divide-y divide-[#eef0f3] border-b border-[#eef0f3]">
              <div className="px-4 py-3 flex items-start gap-3">
                <PlacementsOutlineIcon className="w-[19px] h-[19px] text-[#4b4f56] shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-[14.5px] text-[#1c1e21]">Placements</div>
                  <div className="text-[12.5px] text-[#65676b] mt-0.5">{campaign.placements}</div>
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
              <div className="px-4 py-3 text-[13px]">
                <div className="text-[#1c1e21] font-medium">Conversion location</div>
                <div className="text-[#65676b] mt-0.5">{campaign.conversionLocation}</div>
              </div>
              <div className="px-4 py-3 text-[13px]">
                <div className="text-[#1c1e21] font-medium">Ad set name</div>
                <div className="text-[#65676b] mt-0.5 truncate">{campaign.adSetName}</div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setAdSetMoreOpen((v) => !v)}
            className="w-full h-[42px] flex items-center justify-center gap-1.5 text-[14px] font-medium text-[#1c1e21] hover:bg-black/[0.02]"
          >
            {adSetMoreOpen ? (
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
        </section>

        {/* AD Section */}
        <section className="bg-white mt-2.5 border-y border-[#e4e6eb]">
          <div className="px-4 pt-3.5 pb-1.5">
            <h2 className="text-[17px] font-bold text-[#1c1e21]">Ad</h2>
          </div>

          {/* Video / Photo row */}
          <div className="px-4 py-3.5 flex items-start gap-3 border-b border-[#eef0f3]">
            <VideoFilmOutlineIcon className="w-[19px] h-[19px] text-[#4b4f56] shrink-0 mt-0.5" />
            <button
              type="button"
              onClick={() => {
                setMediaUploadError(null);
                setMediaUploadNotice(null);
                setMediaModalOpen(true);
              }}
              className="flex-1 min-w-0 text-left"
            >
              <div className="text-[15.5px] font-normal text-[#1c1e21]">
                {campaign.creative.mediaType === 'Image' ? 'Photo' : 'Video'}
              </div>
              <div className="text-[13px] text-[#65676b] mt-0.5 truncate">
                {campaign.creative.mediaFilename ||
                  (campaign.creative.mediaType === 'Image'
                    ? 'creative-image.jpg'
                    : 'ads-setup-copy.mp4')}
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setMediaUploadError(null);
                setMediaUploadNotice(null);
                setMediaModalOpen(true);
              }}
              aria-label="Edit video or photo"
              className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
            >
              <Pencil className="w-4 h-4 stroke-[1.7]" />
            </button>
          </div>

          {/* Ad creative row -> opens EditAdCreativeScreen */}
          <div className="px-4 py-3.5 flex items-start gap-3">
            <CreativeEditOutlineIcon className="w-[19px] h-[19px] text-[#4b4f56] shrink-0 mt-0.5" />
            <button
              type="button"
              onClick={() => onOpenEditAdCreative(campaign.id)}
              className="flex-1 min-w-0 text-left"
            >
              <div className="text-[15.5px] font-normal text-[#1c1e21]">Ad creative</div>
              <div className="text-[13px] text-[#65676b] mt-0.5 truncate">
                {campaign.creative.destinationUrl ||
                  campaign.creative.headline ||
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
        </section>
      </div>

      {/* Floating Swirl Button matching all other screens */}
      <FloatingSwirlButton
        onClick={() => setSetupSummaryOpen(true)}
        ariaLabel="Campaign setup summary"
        positionClass="right-3.5 bottom-4"
      />

      {/* Setup Summary Sheet */}
      <BottomSheet
        open={setupSummaryOpen}
        onClose={() => setSetupSummaryOpen(false)}
        title="Campaign setup summary"
      >
        <div className="px-5 py-2 space-y-3 text-[13.5px] text-[#4b4f56]">
          <div className="rounded-lg bg-[#f4f6f9] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Status</span>
              <span className="font-medium text-[#1c1e21]">
                {campaign.status === 'Paused' ? 'Off' : campaign.status}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Daily budget</span>
              <span className="font-medium text-[#1c1e21] tabular-nums">
                {formatMoney(campaign.dailyBudget, currency)} {currency}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Objective</span>
              <span className="font-medium text-[#1c1e21]">{campaign.objective}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Schedule</span>
              <span className="font-medium text-[#1c1e21] truncate max-w-[65%]">
                {campaign.startDate}-{campaign.endDate || 'ongoing'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Placements</span>
              <span className="font-medium text-[#1c1e21] truncate max-w-[65%]">
                {campaign.placements}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSetupSummaryOpen(false);
              onOpenEditAdCreative(campaign.id);
            }}
            className="w-full h-10 rounded-[6px] bg-[#1868db] text-white text-[14px] font-medium"
          >
            Edit ad creative
          </button>
        </div>
      </BottomSheet>

      {/* Edit Budget Modal */}
      <BottomSheet
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title="Edit daily budget"
      >
        <form onSubmit={handleSaveBudget} className="px-5 py-2 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-[#4b4f56]">
              Daily budget ({currencySymbol} {currency})
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={budgetDraft}
              onChange={(e) => setBudgetDraft(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[15px] tabular-nums"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setBudgetModalOpen(false)}
              className="h-10 rounded-lg border border-[#ccd0d5] text-[#1c1e21] text-[14px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#1868db] text-white text-[14px] font-medium"
            >
              Save
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Edit Schedule Modal */}
      <BottomSheet
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Edit schedule"
      >
        <form onSubmit={handleSaveSchedule} className="px-5 py-2 space-y-3.5">
          <div className="space-y-1">
            <label className="block text-[13px] font-medium text-[#4b4f56]">Start date</label>
            <input
              type="text"
              value={startDateDraft}
              onChange={(e) => setStartDateDraft(e.target.value)}
              placeholder="e.g. 12 Dec 2026"
              className="w-full h-11 px-3.5 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14.5px]"
              autoFocus
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[13px] font-medium text-[#4b4f56]">
              End date (leave blank for ongoing)
            </label>
            <input
              type="text"
              value={endDateDraft}
              onChange={(e) => setEndDateDraft(e.target.value)}
              placeholder="ongoing"
              className="w-full h-11 px-3.5 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14.5px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setScheduleModalOpen(false)}
              className="h-10 rounded-lg border border-[#ccd0d5] text-[#1c1e21] text-[14px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#1868db] text-white text-[14px] font-medium"
            >
              Save
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Edit Audience Modal */}
      <BottomSheet
        open={audienceModalOpen}
        onClose={() => setAudienceModalOpen(false)}
        title="Edit audience"
      >
        <form onSubmit={handleSaveAudience} className="px-5 py-2 space-y-3.5">
          <div className="space-y-1">
            <label className="block text-[13px] font-medium text-[#4b4f56]">
              Separate lines using ·
            </label>
            <textarea
              rows={4}
              value={audienceDraft}
              onChange={(e) => setAudienceDraft(e.target.value)}
              className="w-full p-3 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14px] leading-snug resize-none"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setAudienceModalOpen(false)}
              className="h-10 rounded-lg border border-[#ccd0d5] text-[#1c1e21] text-[14px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#1868db] text-white text-[14px] font-medium"
            >
              Save
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Edit Placements Modal */}
      <BottomSheet
        open={placementsModalOpen}
        onClose={() => setPlacementsModalOpen(false)}
        title="Edit placements"
      >
        <form onSubmit={handleSavePlacements} className="px-5 py-2 space-y-3.5">
          <input
            type="text"
            value={placementsDraft}
            onChange={(e) => setPlacementsDraft(e.target.value)}
            className="w-full h-11 px-3.5 rounded-lg border border-[#ccd0d5] focus:border-[#1868db] focus:outline-none text-[14.5px]"
            autoFocus
          />
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPlacementsModalOpen(false)}
              className="h-10 rounded-lg border border-[#ccd0d5] text-[#1c1e21] text-[14px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#1868db] text-white text-[14px] font-medium"
            >
              Save
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Replace Video / Photo Sheet */}
      <BottomSheet
        open={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        title={campaign.creative.mediaType === 'Image' ? 'Replace photo' : 'Replace video'}
      >
        <div className="px-5 py-2 space-y-3.5">
          <div
            className="relative aspect-[16/9] w-full rounded-xl overflow-hidden bg-[#18191a] border border-[#e4e6eb] cursor-pointer"
            onClick={() => {
              if (campaign.creative.mediaType !== 'Video') return;
              const v = previewVideoRef.current;
              if (!v) return;
              if (v.paused || v.ended) {
                setPreviewError(null);
                if (v.ended) v.currentTime = 0;
                v.muted = previewMuted;
                v.play()
                  .then(() => setPreviewPlaying(true))
                  .catch(() => {
                    v.muted = true;
                    setPreviewMuted(true);
                    v.play()
                      .then(() => setPreviewPlaying(true))
                      .catch(() => {
                        setPreviewPlaying(false);
                        setPreviewError('Video play nahi ho paya.');
                      });
                  });
              } else {
                v.pause();
                setPreviewPlaying(false);
              }
            }}
          >
            <AdCreativeVisual
              creative={campaign.creative}
              size="feed"
              isPlaying={previewPlaying}
              isMuted={previewMuted}
              videoRef={previewVideoRef}
              onVideoPlayStateChange={setPreviewPlaying}
              onVideoBufferingChange={setPreviewBuffering}
              onVideoError={(msg) => setPreviewError(msg)}
              onVideoEnded={() => setPreviewPlaying(false)}
            />
            {campaign.creative.mediaType === 'Video' && previewBuffering && !previewError && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
                <div className="w-8 h-8 rounded-full border-[3px] border-white/40 border-t-white animate-spin" />
              </div>
            )}
            {campaign.creative.mediaType === 'Video' && !previewPlaying && !previewBuffering && !previewError && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/15 pointer-events-none">
                <div className="w-11 h-11 rounded-full bg-black/50 border border-white/70 flex items-center justify-center text-white shadow">
                  <Play className="w-5 h-5 fill-white ml-0.5" />
                </div>
              </div>
            )}
            {previewError && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60 px-4 text-center pointer-events-none">
                <p className="text-[12px] text-white/95 font-medium">{previewError}</p>
              </div>
            )}
            {campaign.creative.mediaType === 'Video' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = !previewMuted;
                  setPreviewMuted(next);
                  if (previewVideoRef.current) previewVideoRef.current.muted = next;
                }}
                aria-label={previewMuted ? 'Unmute preview video' : 'Mute preview video'}
                className="absolute right-2 bottom-2 w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center"
              >
                {previewMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,image/*"
            onChange={(e) => void handleMediaFilePicked(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={isUpdatingMedia}
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-11 rounded-lg bg-[#1868db] hover:bg-[#155bc2] disabled:opacity-60 text-white text-[14px] font-medium flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" />
            <span>
              {isUpdatingMedia ? 'Processing media...' : 'Choose new video or photo'}
            </span>
          </button>

          {mediaUploadNotice && (
            <p className="text-[12.5px] text-[#1868db] text-center font-medium">
              {mediaUploadNotice}
            </p>
          )}
          {mediaUploadError && (
            <p className="text-[12.5px] text-[#c4322b] text-center font-medium">
              {mediaUploadError}
            </p>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
