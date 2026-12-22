import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Globe,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  ThumbsUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Campaign } from '../types/ads';
import { formatDuration } from '../utils/format';
import { AdCreativeVisual } from './AdCreativeVisual';
import { BottomSheet } from './BottomSheet';
import {
  FacebookCircleIcon,
  FacebookShareArrowIcon,
  InstagramOutlineIcon,
  MonitorMiniIcon,
} from './MetaIcons';

const FACEBOOK_FORMATS = [
  'Mobile feed',
  'News Feed',
  'Facebook profile feed',
  'Facebook notifications – mobile',
  'Facebook in-stream reels – Mobile',
  'Facebook in-stream reels',
  'Marketplace – mobile',
  'Facebook Reels – Mobile',
  'Facebook Stories',
] as const;

type FacebookFormatLabel = (typeof FACEBOOK_FORMATS)[number];

const isVerticalFacebookFormat = (format: FacebookFormatLabel) =>
  format === 'Facebook in-stream reels – Mobile' ||
  format === 'Facebook in-stream reels' ||
  format === 'Facebook Reels – Mobile' ||
  format === 'Facebook Stories';

interface AdPreviewScreenProps {
  campaign: Campaign;
  cloudUserUid?: string | null;
  cloudAuthReady?: boolean;
  onBack: () => void;
  onToggleLike: (campaignId: string) => void;
  onEnsureMediaLoaded?: (campaign: Campaign) => Promise<boolean>;
}

const AdPreviewScreenInner: React.FC<AdPreviewScreenProps> = ({
  campaign,
  cloudUserUid = null,
  cloudAuthReady = true,
  onBack,
  onToggleLike,
  onEnsureMediaLoaded,
}) => {
  const { creative } = campaign;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const feedProgressRef = useRef<HTMLDivElement | null>(null);
  const feedThumbRef = useRef<HTMLDivElement | null>(null);
  const storyProgressRef = useRef<HTMLDivElement | null>(null);
  const storyTopProgressRef = useRef<HTMLDivElement | null>(null);
  const feedTimeRef = useRef<HTMLSpanElement | null>(null);
  const storyTimeRef = useRef<HTMLSpanElement | null>(null);
  const pendingPlayRef = useRef(false);
  const bufferingTimerRef = useRef<number>(0);
  const elapsedSecRef = useRef(0);
  const totalSecRef = useRef(creative.durationSeconds || 14);
  const lastRenderedSecRef = useRef(-1);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [activePlacement, setActivePlacement] = useState<'feed' | 'stories' | 'native'>('feed');
  const [selectedFormat, setSelectedFormat] = useState<FacebookFormatLabel>('Mobile feed');
  const [formatsModalOpen, setFormatsModalOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [totalSec, setTotalSec] = useState(creative.durationSeconds || 14);
  const [showPrimaryText, setShowPrimaryText] = useState(false);
  const [destinationSheetOpen, setDestinationSheetOpen] = useState(false);
  const [commentSheetOpen, setCommentSheetOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [comments, setComments] = useState<{ author: string; text: string }[]>([]);
  const [newComment, setNewComment] = useState('');

  const [isLoadingCloudMedia, setIsLoadingCloudMedia] = useState(false);
  const [mediaAttempted, setMediaAttempted] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  const hasVideoElement =
    creative.mediaType === 'Video' &&
    Boolean(
      creative.customMediaDataUrl ||
        creative.mediaRefId ||
        creative.defaultVideoUrl ||
        creative.creativeVariant === 'portrait_red'
    );

  const isMissingCustomMedia = Boolean(creative.mediaRefId && !creative.customMediaDataUrl);

  // Hydrate full video/image from IndexedDB or cloud on mount, on auth ready, and on manual retry
  useEffect(() => {
    if (!isMissingCustomMedia || !onEnsureMediaLoaded) {
      setIsLoadingCloudMedia(false);
      setMediaAttempted(false);
      return;
    }
    let cancelled = false;
    setIsLoadingCloudMedia(true);
    void onEnsureMediaLoaded(campaign)
      .then((loaded) => {
        if (!cancelled) {
          setIsLoadingCloudMedia(false);
          if (!loaded && cloudAuthReady) {
            setMediaAttempted(true);
          } else if (loaded) {
            setMediaAttempted(false);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsLoadingCloudMedia(false);
          if (cloudAuthReady) setMediaAttempted(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    campaign.id,
    creative.mediaRefId,
    isMissingCustomMedia,
    cloudUserUid,
    cloudAuthReady,
    retryCounter,
    onEnsureMediaLoaded,
  ]);

  // Reset playing indicator cleanly if media is no longer available
  useEffect(() => {
    if (isMissingCustomMedia && isPlaying) {
      setIsPlaying(false);
    }
  }, [isMissingCustomMedia, isPlaying]);

  // Brief Meta-style loading spinner matching transition into Ad preview
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsInitialLoading(false);
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);

  const setBufferingDebounced = useCallback((nextBuffering: boolean) => {
    if (bufferingTimerRef.current) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = 0;
    }
    if (!nextBuffering) {
      setIsBuffering(false);
      return;
    }
    bufferingTimerRef.current = window.setTimeout(() => {
      bufferingTimerRef.current = 0;
      setIsBuffering(true);
    }, 350);
  }, []);

  // Reset video playback UI cleanly when switching campaign/media
  useEffect(() => {
    setVideoError(null);
    setBufferingDebounced(false);
    pendingPlayRef.current = false;
  }, [campaign.id, creative.mediaRefId, creative.customMediaDataUrl, setBufferingDebounced]);

  // Pause video cleanly when switching placement, format, or leaving Ad Preview
  useEffect(() => {
    return () => {
      pendingPlayRef.current = false;
      videoRef.current?.pause();
    };
  }, [activePlacement, selectedFormat]);

  const switchPlacement = (next: 'feed' | 'stories' | 'native') => {
    pendingPlayRef.current = false;
    videoRef.current?.pause();
    setIsPlaying(false);
    setBufferingDebounced(false);
    setVideoError(null);
    setActivePlacement(next);
  };

  const handleSelectFacebookFormat = (format: FacebookFormatLabel) => {
    pendingPlayRef.current = false;
    videoRef.current?.pause();
    setIsPlaying(false);
    setBufferingDebounced(false);
    setVideoError(null);
    setSelectedFormat(format);
    setActivePlacement('feed');
    setFormatsModalOpen(false);
  };

  useEffect(() => {
    return () => {
      if (bufferingTimerRef.current) {
        window.clearTimeout(bufferingTimerRef.current);
      }
    };
  }, []);

  const applyScrubberDom = useCallback((curSec: number, durSec: number) => {
    const safeDur = durSec > 0 ? durSec : 1;
    const ratio = Math.min(1, Math.max(0, curSec / safeDur));
    const scaleStr = `scaleX(${ratio})`;
    if (feedProgressRef.current) {
      feedProgressRef.current.style.transform = scaleStr;
    }
    if (feedThumbRef.current) {
      feedThumbRef.current.style.transform = `translate3d(${ratio * 100}%, 0, 0)`;
    }
    if (storyProgressRef.current) {
      storyProgressRef.current.style.transform = scaleStr;
    }
    if (storyTopProgressRef.current) {
      storyTopProgressRef.current.style.transform = scaleStr;
    }
    const wholeSec = Math.floor(curSec);
    if (wholeSec !== lastRenderedSecRef.current) {
      lastRenderedSecRef.current = wholeSec;
      const clockText = `${formatDuration(wholeSec)} / ${formatDuration(
        Math.max(1, Math.round(safeDur))
      )}`;
      if (feedTimeRef.current) {
        feedTimeRef.current.textContent = clockText;
      }
      if (storyTimeRef.current) {
        storyTimeRef.current.textContent = clockText;
      }
    }
  }, []);

  useEffect(() => {
    totalSecRef.current = totalSec;
    lastRenderedSecRef.current = -1;
    applyScrubberDom(elapsedSecRef.current, totalSec);
  }, [totalSec, applyScrubberDom]);

  const handleVideoTimeUpdate = useCallback(
    (cur: number, dur: number) => {
      elapsedSecRef.current = cur;
      if (dur && Number.isFinite(dur) && dur > 0) {
        const rounded = Math.max(1, Math.round(dur));
        if (rounded !== totalSecRef.current) {
          totalSecRef.current = rounded;
          setTotalSec(rounded);
        }
      }
      applyScrubberDom(cur, totalSecRef.current);
    },
    [applyScrubberDom]
  );

  const handleVideoEnded = useCallback(() => {
    pendingPlayRef.current = false;
    setIsPlaying(false);
    setBufferingDebounced(false);
    elapsedSecRef.current = 0;
    lastRenderedSecRef.current = -1;
    applyScrubberDom(0, totalSecRef.current);
  }, [applyScrubberDom, setBufferingDebounced]);

  const handleVideoError = useCallback(
    (message: string) => {
      pendingPlayRef.current = false;
      setBufferingDebounced(false);
      setIsPlaying(false);
      setVideoError(message);
    },
    [setBufferingDebounced]
  );

  const startPlayback = useCallback(
    (v: HTMLVideoElement) => {
      setVideoError(null);
      try {
        if (v.ended) {
          v.currentTime = 0;
        }
        v.muted = isMuted;
      } catch {
        // Ignore seek/mute errors before play
      }
      const playPromise = v.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            pendingPlayRef.current = false;
            setBufferingDebounced(false);
            setIsPlaying(true);
          })
          .catch((err: unknown) => {
            const name = err instanceof Error ? err.name : '';
            if (name === 'AbortError') return;
            // If unmuted autoplay/playback is blocked, retry muted
            v.muted = true;
            setIsMuted(true);
            v.play()
              .then(() => {
                pendingPlayRef.current = false;
                setBufferingDebounced(false);
                setIsPlaying(true);
              })
              .catch(() => {
                pendingPlayRef.current = false;
                setBufferingDebounced(false);
                setIsPlaying(false);
                setVideoError('Video play nahi ho paya.');
              });
          });
      } else {
        pendingPlayRef.current = false;
        setBufferingDebounced(false);
        setIsPlaying(true);
      }
    },
    [isMuted, setBufferingDebounced]
  );

  const handleVideoReady = useCallback(
    (v: HTMLVideoElement) => {
      setVideoError(null);
      setBufferingDebounced(false);
      if (pendingPlayRef.current) {
        startPlayback(v);
      }
    },
    [startPlayback, setBufferingDebounced]
  );

  // GPU-composited scrubber clock throttled to ~30fps so screen recording stays silky smooth
  useEffect(() => {
    if (!hasVideoElement || !isPlaying) return;
    let rafId = 0;
    let lastTick = 0;
    const tick = (now: number) => {
      if (now - lastTick >= 33) {
        lastTick = now;
        const v = videoRef.current;
        if (v) {
          const dur =
            Number.isFinite(v.duration) && v.duration > 0 ? v.duration : totalSecRef.current;
          elapsedSecRef.current = v.currentTime;
          applyScrubberDom(v.currentTime, dur);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasVideoElement, isPlaying, applyScrubberDom]);

  // Sync play/pause for non-video fallback only
  useEffect(() => {
    if (hasVideoElement || !isPlaying) return;
    const interval = window.setInterval(() => {
      const next = elapsedSecRef.current + 1 >= totalSecRef.current ? 0 : elapsedSecRef.current + 1;
      elapsedSecRef.current = next;
      applyScrubberDom(next, totalSecRef.current);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasVideoElement, isPlaying, applyScrubberDom]);

  // Sync mute state to HTMLVideoElement
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const triggerRetryMedia = () => {
    if (isLoadingCloudMedia) return;
    setVideoError(null);
    setMediaAttempted(false);
    setRetryCounter((c) => c + 1);
    const v = videoRef.current;
    if (v && !isMissingCustomMedia) {
      pendingPlayRef.current = true;
      setBufferingDebounced(true);
      try {
        v.load();
      } catch {
        setBufferingDebounced(false);
      }
    }
  };

  const togglePlayPause = () => {
    if (isMissingCustomMedia) {
      triggerRetryMedia();
      return;
    }
    const v = videoRef.current;
    if (!v) {
      if (hasVideoElement) {
        pendingPlayRef.current = true;
        setBufferingDebounced(true);
      } else {
        setIsPlaying((prev) => !prev);
      }
      return;
    }
    if (v.paused || v.ended) {
      if (v.error || (v.readyState === 0 && v.networkState === 3)) {
        pendingPlayRef.current = true;
        setVideoError(null);
        setBufferingDebounced(true);
        try {
          v.load();
        } catch {
          pendingPlayRef.current = false;
          setBufferingDebounced(false);
          setVideoError('Video reload nahi ho paya.');
        }
        return;
      }
      startPlayback(v);
    } else {
      pendingPlayRef.current = false;
      v.pause();
      setBufferingDebounced(false);
      setIsPlaying(false);
    }
  };

  const handleSeek = (val: number) => {
    elapsedSecRef.current = val;
    lastRenderedSecRef.current = -1;
    applyScrubberDom(val, totalSecRef.current);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2200);
  };

  const initialProgressPct =
    totalSec > 0 ? Math.min(100, (elapsedSecRef.current / totalSec) * 100) : 0;

  const handleCopyDestination = async () => {
    try {
      await navigator.clipboard.writeText(creative.destinationUrl);
      showToast('Destination URL copied');
    } catch {
      showToast('URL ready to open');
    }
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    setComments((prev) => [...prev, { author: 'Preview User', text: newComment.trim() }]);
    setNewComment('');
  };

  if (isInitialLoading) {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white">
        <header className="shrink-0 h-[3.125rem] px-[0.75rem] bg-white flex items-center gap-[0.75rem]">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to campaign details"
            className="w-[2.25rem] h-[2.25rem] -ml-[0.25rem] rounded-full flex items-center justify-center text-[#1c1e21] hover:bg-black/5"
          >
            <ArrowLeft className="w-[1.25rem] h-[1.25rem] stroke-[1.9]" />
          </button>
          <h1 className="text-[1.0625rem] font-medium text-[#1c1e21]">Ad preview</h1>
        </header>
        <div className="flex-1 flex items-center justify-center bg-white">
          <div className="w-[34px] h-[34px] rounded-full border-[3px] border-[#e4e6eb] border-t-[#1868db] animate-spin" />
        </div>
      </div>
    );
  }

  const isVerticalFormat = isVerticalFacebookFormat(selectedFormat);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white relative animate-[slideInRight_300ms_cubic-bezier(0.22,1,0.36,1)]">
      {/* Top White App Bar */}
      <header className="shrink-0 h-[3.125rem] px-[0.75rem] bg-white flex items-center gap-[0.75rem]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to campaign details"
          className="w-[2.25rem] h-[2.25rem] -ml-[0.25rem] rounded-full flex items-center justify-center text-[#1c1e21] hover:bg-black/5"
        >
          <ArrowLeft className="w-[1.25rem] h-[1.25rem] stroke-[1.9]" />
        </button>
        <h1 className="text-[1.0625rem] font-medium text-[#1c1e21]">Ad preview</h1>
      </header>

      {/* Scrollable Placement Previews */}
      <div className="flex-1 overflow-y-auto no-scrollbar bg-white">
        {/* Placement 1 Header Bar: dynamic Facebook format (default MOBILE FEED) */}
        <div className="w-full px-3.5 py-2.5 bg-[#dde1e7] border-y border-[#d2d7df] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => switchPlacement('feed')}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <FacebookCircleIcon className="w-5 h-5 text-[#4b4f56] shrink-0" />
            <span className="text-[12px] font-medium tracking-wider text-[#4b4f56] uppercase truncate">
              {selectedFormat}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFormatsModalOpen(true)}
            aria-label="Choose Facebook format"
            className="w-7 h-7 -mr-1 rounded-full flex items-center justify-center text-[#4b4f56] hover:bg-black/5 shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {/* Facebook Mobile Feed / Reels / Marketplace / Notifications Card */}
        {activePlacement === 'feed' && isVerticalFormat && (
          <div className="p-4 flex justify-center bg-[#f0f2f5]">
            <div
              className="w-[290px] aspect-[9/16] rounded-2xl overflow-hidden bg-black relative shadow-lg cursor-pointer"
              onClick={togglePlayPause}
            >
              <AdCreativeVisual
                creative={creative}
                size="story"
                isPlaying={isPlaying}
                isMuted={isMuted}
                videoRef={videoRef}
                onVideoPlayStateChange={setIsPlaying}
                onVideoBufferingChange={setBufferingDebounced}
                onVideoReady={handleVideoReady}
                onVideoError={handleVideoError}
                onVideoTimeUpdate={handleVideoTimeUpdate}
                onVideoEnded={handleVideoEnded}
              />

              {(isLoadingCloudMedia || (isMissingCustomMedia && !cloudAuthReady)) && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
                  <div className="px-3.5 py-2 rounded-full bg-black/75 text-white text-[12px] font-medium flex items-center gap-2 shadow">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Loading {creative.mediaType === 'Image' ? 'photo' : 'video'}...</span>
                  </div>
                </div>
              )}

              {videoError && !isLoadingCloudMedia && !isMissingCustomMedia && (
                <div
                  className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/65 px-5 text-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="text-[12px] font-medium text-white/95 leading-snug">
                    Video play nahi ho raha — Retry dabayein ya Edit setup se MP4 re-upload karein.
                  </p>
                  <button
                    type="button"
                    onClick={triggerRetryMedia}
                    className="px-3.5 py-1.5 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold flex items-center gap-1.5 shadow"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {isBuffering && !videoError && !isLoadingCloudMedia && !isMissingCustomMedia && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                  <div className="w-10 h-10 rounded-full border-[3px] border-white/40 border-t-white animate-spin" />
                </div>
              )}

              {!isPlaying && !isBuffering && !videoError && !isLoadingCloudMedia && !isMissingCustomMedia && creative.mediaType === 'Video' && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none">
                  <div className="w-13 h-13 rounded-full bg-black/45 border border-white/60 flex items-center justify-center text-white shadow-md">
                    <Play className="w-6 h-6 fill-white ml-0.5" />
                  </div>
                </div>
              )}

              <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/65 to-transparent flex items-center justify-between text-white">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-full overflow-hidden border border-white/40 shrink-0">
                    <AdCreativeVisual creative={creative} size="avatar" disableAutoCapture={isPlaying} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold leading-none truncate">{creative.pageName}</div>
                    <div className="text-[10px] text-white/80 mt-0.5">{selectedFormat}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMuted((m) => !m);
                  }}
                  aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                  className="w-7 h-7 flex items-center justify-center shrink-0"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>

              <div
                className="absolute bottom-3 inset-x-3 flex flex-col gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {creative.primaryText && (
                  <p className="text-[11.5px] text-white/95 line-clamp-2 drop-shadow leading-snug">
                    {creative.primaryText}
                  </p>
                )}
                {creative.mediaType === 'Video' && (
                  <div className="flex items-center gap-2 text-white">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? 'Pause video' : 'Play video'}
                      className="w-6 h-6 flex items-center justify-center shrink-0"
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-white" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-white" />
                      )}
                    </button>
                    <span
                      ref={storyTimeRef}
                      className="text-[11px] font-medium tabular-nums shrink-0 drop-shadow"
                    >
                      {formatDuration(Math.floor(elapsedSecRef.current))} / {formatDuration(totalSec)}
                    </span>
                    <div
                      className="flex-1 h-4 flex items-center cursor-pointer relative"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        handleSeek(ratio * totalSec);
                      }}
                    >
                      <div className="w-full h-[3px] bg-white/40 rounded-full relative overflow-hidden">
                        <div
                          ref={storyProgressRef}
                          className="absolute inset-0 bg-[#1877f2] rounded-full origin-left"
                          style={{ transform: `scaleX(${initialProgressPct / 100})` }}
                        />
                      </div>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setDestinationSheetOpen(true)}
                  className="w-full py-2 rounded-lg bg-[#1877f2] text-white text-[13px] font-semibold shadow-md"
                >
                  {creative.ctaLabel}
                </button>
              </div>
            </div>
          </div>
        )}

        {activePlacement === 'feed' && !isVerticalFormat && (
          <div className="bg-white px-9 py-2">
            <div className="bg-white">
              {/* Post Header */}
              <div className="px-3 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full overflow-hidden border border-black/10 shrink-0">
                    <AdCreativeVisual creative={creative} size="avatar" disableAutoCapture={isPlaying} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-[#050505] truncate leading-tight">
                      {creative.pageName}
                    </div>
                    <div className="flex items-center gap-1 text-[11.5px] text-[#65676b] mt-0.5">
                      <span>Ad</span>
                      <span>·</span>
                      <Globe className="w-3 h-3" />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 text-[#4b4f56]">
                  <button
                    type="button"
                    onClick={() => setShowPrimaryText((v) => !v)}
                    aria-label="Toggle ad text"
                    className="w-7 h-7 rounded-full hover:bg-black/5 flex items-center justify-center"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    aria-label="Close preview"
                    className="w-7 h-7 rounded-full hover:bg-black/5 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {showPrimaryText && creative.primaryText && (
                <div className="px-3 pb-2 text-[12.5px] text-[#050505] leading-snug">
                  {creative.primaryText}
                </div>
              )}

              {/* Video / Photo Preview Frame */}
              <div
                className="relative w-full aspect-[4/4.35] bg-[#18191a] overflow-hidden cursor-pointer"
                onClick={togglePlayPause}
              >
                <AdCreativeVisual
                  creative={creative}
                  size="feed"
                  isPlaying={isPlaying}
                  isMuted={isMuted}
                  videoRef={videoRef}
                  onVideoPlayStateChange={setIsPlaying}
                  onVideoBufferingChange={setBufferingDebounced}
                  onVideoReady={handleVideoReady}
                  onVideoError={handleVideoError}
                  onVideoTimeUpdate={handleVideoTimeUpdate}
                  onVideoEnded={handleVideoEnded}
                />

                {/* Center Play Overlay Button, Buffering Spinner, Cloud Media Loading, or Retry */}
                {isLoadingCloudMedia || (isMissingCustomMedia && !cloudAuthReady) ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
                    <div className="px-3.5 py-2 rounded-full bg-black/75 text-white text-[12px] font-medium flex items-center gap-2 shadow">
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span>Loading {creative.mediaType === 'Image' ? 'photo' : 'video'}...</span>
                    </div>
                  </div>
                ) : isMissingCustomMedia && mediaAttempted ? (
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/60 px-6 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <p className="text-[12.5px] font-medium text-white/95 leading-snug">
                      {cloudUserUid
                        ? 'Video not found in cloud yet. Re-upload it in Edit ad or open on the original phone to sync.'
                        : 'Sign in with Google to load synced videos on this phone.'}
                    </p>
                    <button
                      type="button"
                      onClick={triggerRetryMedia}
                      className="px-3.5 py-1.5 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold flex items-center gap-1.5 shadow"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                ) : videoError ? (
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/65 px-5 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <p className="text-[12px] font-medium text-white/95 leading-snug">
                      Video play nahi ho raha — Retry dabayein ya Edit setup se MP4 re-upload karein.
                    </p>
                    <button
                      type="button"
                      onClick={triggerRetryMedia}
                      className="px-3.5 py-1.5 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold flex items-center gap-1.5 shadow"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                ) : isBuffering ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                    <div className="w-10 h-10 rounded-full border-[3px] border-white/40 border-t-white animate-spin" />
                  </div>
                ) : (
                  !isPlaying &&
                  creative.mediaType === 'Video' && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none">
                      <div className="w-13 h-13 rounded-full bg-black/45 border border-white/60 flex items-center justify-center text-white shadow-md">
                        <Play className="w-6 h-6 fill-white ml-0.5" />
                      </div>
                    </div>
                  )
                )}

                {/* Video Controls Bar with blue scrubber fill matching Video 00:45-00:59 */}
                {creative.mediaType === 'Video' && (
                  <div
                    className="absolute bottom-0 inset-x-0 px-2.5 py-2 bg-gradient-to-t from-black/75 via-black/35 to-transparent flex items-center gap-2 text-white"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? 'Pause video' : 'Play video'}
                      className="w-6 h-6 flex items-center justify-center shrink-0"
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-white" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-white" />
                      )}
                    </button>

                    <span
                      ref={feedTimeRef}
                      className="text-[11.5px] font-medium tabular-nums shrink-0"
                    >
                      {formatDuration(Math.floor(elapsedSecRef.current))} / {formatDuration(totalSec)}
                    </span>

                    <div
                      className="flex-1 h-4 flex items-center cursor-pointer relative"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        handleSeek(ratio * totalSec);
                      }}
                    >
                      <div className="w-full h-[3px] bg-white/40 rounded-full relative">
                        <div className="absolute inset-0 rounded-full overflow-hidden">
                          <div
                            ref={feedProgressRef}
                            className="w-full h-full bg-[#1877f2] origin-left"
                            style={{ transform: `scaleX(${initialProgressPct / 100})` }}
                          />
                        </div>
                        <div
                          ref={feedThumbRef}
                          className="absolute inset-0 pointer-events-none"
                          style={{ transform: `translate3d(${initialProgressPct}%, 0, 0)` }}
                        >
                          <span className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#1877f2] shadow" />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                      className="w-6 h-6 flex items-center justify-center shrink-0"
                    >
                      {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}
              </div>

              {/* Destination URL + Learn more bar */}
              <div className="px-3 py-2.5 bg-[#eff0f5] flex items-center justify-between gap-2.5">
                <span className="text-[12.5px] font-medium text-[#1c1e21] truncate">
                  {creative.destinationUrl}
                </span>
                <button
                  type="button"
                  onClick={() => setDestinationSheetOpen(true)}
                  className="px-3.5 py-1.5 rounded-full bg-[#e4e5ea] hover:bg-[#d8dadf] text-[12.5px] font-medium text-[#1c1e21] whitespace-nowrap shrink-0"
                >
                  {creative.ctaLabel}
                </button>
              </div>

              {/* Reaction Count Row */}
              <div className="px-3 py-2 flex items-center gap-1.5 border-b border-[#e4e6eb]">
                <span className="w-4 h-4 rounded-full bg-[#1877f2] flex items-center justify-center">
                  <ThumbsUp className="w-2.5 h-2.5 text-white fill-white" />
                </span>
                <span className="text-[12.5px] text-[#65676b] tabular-nums">{creative.likesCount}</span>
                {comments.length + creative.commentsCount > 0 && (
                  <span className="ml-auto text-[11.5px] text-[#65676b] tabular-nums">
                    {comments.length + creative.commentsCount} comments
                  </span>
                )}
              </div>

              {/* Social Action Bar: Like, Comment, Share */}
              <div className="grid grid-cols-3 h-9 text-[12.5px] font-medium text-[#65676b]">
                <button
                  type="button"
                  onClick={() => onToggleLike(campaign.id)}
                  className={`flex items-center justify-center gap-1.5 hover:bg-black/[0.03] ${
                    creative.isLiked ? 'text-[#1877f2]' : ''
                  }`}
                >
                  <ThumbsUp className={`w-4 h-4 ${creative.isLiked ? 'fill-[#1877f2]' : ''}`} />
                  <span>Like</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCommentSheetOpen(true)}
                  className="flex items-center justify-center gap-1.5 hover:bg-black/[0.03]"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Comment</span>
                </button>
                <button
                  type="button"
                  onClick={() => showToast('Ad preview link copied')}
                  className="flex items-center justify-center gap-1.5 hover:bg-black/[0.03]"
                >
                  <FacebookShareArrowIcon className="w-4 h-4" />
                  <span>Share</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Placement 2 Header Bar: INSTAGRAM STORIES */}
        <button
          type="button"
          onClick={() => switchPlacement(activePlacement === 'stories' ? 'feed' : 'stories')}
          className="w-full px-3.5 py-2.5 mt-1 bg-[#dde1e7] border-y border-[#d2d7df] flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <InstagramOutlineIcon className="w-5 h-5 text-[#4b4f56]" />
            <span className="text-[12px] font-medium tracking-wider text-[#4b4f56] uppercase">
              INSTAGRAM STORIES
            </span>
          </div>
          <SlidersHorizontal className="w-4 h-4 text-[#4b4f56]" />
        </button>

        {/* Expandable Instagram Stories 9:16 Preview */}
        {activePlacement === 'stories' && (
          <div className="p-4 flex justify-center bg-[#f0f2f5]">
            <div
              className="w-[290px] aspect-[9/16] rounded-2xl overflow-hidden bg-black relative shadow-lg cursor-pointer"
              onClick={togglePlayPause}
            >
              <AdCreativeVisual
                creative={creative}
                size="story"
                isPlaying={isPlaying}
                isMuted={isMuted}
                videoRef={videoRef}
                onVideoPlayStateChange={setIsPlaying}
                onVideoBufferingChange={setBufferingDebounced}
                onVideoReady={handleVideoReady}
                onVideoError={handleVideoError}
                onVideoTimeUpdate={handleVideoTimeUpdate}
                onVideoEnded={handleVideoEnded}
              />

              {(isLoadingCloudMedia || (isMissingCustomMedia && !cloudAuthReady)) && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
                  <div className="px-3.5 py-2 rounded-full bg-black/75 text-white text-[12px] font-medium flex items-center gap-2 shadow">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Loading {creative.mediaType === 'Image' ? 'photo' : 'video'}...</span>
                  </div>
                </div>
              )}

              {isMissingCustomMedia && mediaAttempted && !isLoadingCloudMedia && cloudAuthReady && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/60 px-6 text-center z-10"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="text-[12px] font-medium text-white/95 leading-snug">
                    {cloudUserUid
                      ? 'Video not found in cloud yet. Re-upload it in Edit ad or open on the original phone to sync.'
                      : 'Sign in with Google to load synced videos on this phone.'}
                  </p>
                  <button
                    type="button"
                    onClick={triggerRetryMedia}
                    className="px-3.5 py-1.5 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold flex items-center gap-1.5 shadow"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {videoError && !isLoadingCloudMedia && !isMissingCustomMedia && (
                <div
                  className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/65 px-5 text-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="text-[12px] font-medium text-white/95 leading-snug">
                    Video play nahi ho raha — Retry dabayein ya Edit setup se MP4 re-upload karein.
                  </p>
                  <button
                    type="button"
                    onClick={triggerRetryMedia}
                    className="px-3.5 py-1.5 rounded-full bg-white text-[#1c1e21] text-[12px] font-semibold flex items-center gap-1.5 shadow"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {isBuffering && !videoError && !isLoadingCloudMedia && !isMissingCustomMedia && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                  <div className="w-10 h-10 rounded-full border-[3px] border-white/40 border-t-white animate-spin" />
                </div>
              )}

              {!isPlaying && !isBuffering && !videoError && !isLoadingCloudMedia && !isMissingCustomMedia && creative.mediaType === 'Video' && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none">
                  <div className="w-13 h-13 rounded-full bg-black/45 border border-white/60 flex items-center justify-center text-white shadow-md">
                    <Play className="w-6 h-6 fill-white ml-0.5" />
                  </div>
                </div>
              )}

              {/* Story Progress Bar & Header */}
              <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/70 to-transparent">
                <div className="h-0.5 bg-white/35 rounded-full overflow-hidden mb-2.5">
                  <div
                    ref={storyTopProgressRef}
                    className="w-full h-full bg-white origin-left"
                    style={{ transform: `scaleX(${initialProgressPct / 100})` }}
                  />
                </div>
                <div className="flex items-center justify-between text-white">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full overflow-hidden border border-white/40">
                      <AdCreativeVisual creative={creative} size="avatar" disableAutoCapture={isPlaying} />
                    </div>
                    <div>
                      <div className="text-[12px] font-bold leading-none">{creative.pageHandle}</div>
                      <div className="text-[10px] text-white/80 mt-0.5">Sponsored</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {creative.mediaType === 'Video' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsMuted((m) => !m);
                        }}
                        aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                        className="w-7 h-7 flex items-center justify-center"
                      >
                        {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        switchPlacement('feed');
                      }}
                      className="w-7 h-7 flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Story Bottom CTA Pill & Time Controls */}
              <div
                className="absolute bottom-3 inset-x-4 flex flex-col items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {creative.mediaType === 'Video' && (
                  <div className="w-full flex items-center gap-2 text-white">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? 'Pause video' : 'Play video'}
                      className="w-6 h-6 flex items-center justify-center shrink-0"
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-white" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-white" />
                      )}
                    </button>
                    <span
                      ref={storyTimeRef}
                      className="text-[11px] font-medium tabular-nums shrink-0 drop-shadow"
                    >
                      {formatDuration(Math.floor(elapsedSecRef.current))} / {formatDuration(totalSec)}
                    </span>
                    <div
                      className="flex-1 h-4 flex items-center cursor-pointer relative"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        handleSeek(ratio * totalSec);
                      }}
                    >
                      <div className="w-full h-[3px] bg-white/40 rounded-full relative overflow-hidden">
                        <div
                          ref={storyProgressRef}
                          className="absolute inset-0 bg-[#1877f2] rounded-full origin-left"
                          style={{ transform: `scaleX(${initialProgressPct / 100})` }}
                        />
                      </div>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setDestinationSheetOpen(true)}
                  className="px-5 py-2 rounded-full bg-white text-[#1c1e21] text-[13px] font-bold shadow-md"
                >
                  {creative.ctaLabel}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Placement 3 Header Bar: MOBILE NATIVE matching reference video 0:29 */}
        <button
          type="button"
          onClick={() => switchPlacement(activePlacement === 'native' ? 'feed' : 'native')}
          className="w-full px-3.5 py-2.5 mt-1 bg-[#dde1e7] border-y border-[#d2d7df] flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <MonitorMiniIcon className="w-5 h-5 text-[#4b4f56]" />
            <span className="text-[12px] font-medium tracking-wider text-[#4b4f56] uppercase">
              MOBILE NATIVE
            </span>
          </div>
          <SlidersHorizontal className="w-4 h-4 text-[#4b4f56]" />
        </button>

        {activePlacement === 'native' && (
          <div className="p-4 bg-[#f0f2f5]">
            <div className="bg-white rounded-xl border border-[#dce1e7] p-3 flex items-center gap-3 shadow-xs">
              <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#18191a] shrink-0">
                <AdCreativeVisual creative={creative} size="thumb" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-medium text-[#65676b] uppercase tracking-wide">
                  Sponsored · Native
                </div>
                <div className="text-[14px] font-semibold text-[#1c1e21] truncate mt-0.5">
                  {creative.headline || creative.pageName}
                </div>
                <div className="text-[12px] text-[#65676b] truncate">
                  {creative.destinationUrl}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDestinationSheetOpen(true)}
                className="px-3 py-1.5 rounded-full bg-[#1877f2] text-white text-[12px] font-semibold shrink-0"
              >
                {creative.ctaLabel}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Centered Facebook formats modal matching reference video 0:26–0:33 */}
      {formatsModalOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center p-5"
          onClick={() => setFormatsModalOpen(false)}
        >
          <div
            className="w-full max-w-[330px] max-h-[82%] bg-white rounded-[8px] shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#e4e6eb] flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-[#1c1e21]">Facebook formats</h2>
              <button
                type="button"
                onClick={() => setFormatsModalOpen(false)}
                aria-label="Close formats menu"
                className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[#65676b] hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-[#eef0f3]">
              {FACEBOOK_FORMATS.map((format) => {
                const isSelected = selectedFormat === format;
                return (
                  <button
                    key={format}
                    type="button"
                    onClick={() => handleSelectFacebookFormat(format)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02]"
                  >
                    <span className="text-[15px] text-[#1c1e21] leading-snug">{format}</span>
                    <span
                      className={`w-[21px] h-[21px] rounded-full border-2 flex items-center justify-center shrink-0 ${
                        isSelected ? 'border-[#1868db]' : 'border-[#65676b]'
                      }`}
                    >
                      {isSelected && (
                        <span className="w-[10px] h-[10px] rounded-full bg-[#1868db]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#1c1e21] text-white text-[12px] font-medium shadow-lg z-30">
          {toastMsg}
        </div>
      )}

      {/* Destination URL Preview Sheet */}
      <BottomSheet
        open={destinationSheetOpen}
        onClose={() => setDestinationSheetOpen(false)}
        title="Ad destination"
      >
        <div className="px-5 py-2 space-y-4">
          <div className="p-3.5 rounded-xl bg-[#f4f6f9] border border-[#dce1e7]">
            <div className="text-[11px] font-semibold text-[#65676b] uppercase tracking-wide mb-1">
              Destination URL
            </div>
            <div className="text-[13px] font-medium text-[#1877f2] break-all">
              {creative.destinationUrl}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleCopyDestination}
              className="h-11 rounded-xl bg-[#1877f2] text-white text-[14px] font-semibold"
            >
              Copy URL
            </button>
            <button
              type="button"
              onClick={() => setDestinationSheetOpen(false)}
              className="h-11 rounded-xl border border-[#dce1e7] text-[#1c1e21] text-[14px] font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Comment Preview Sheet */}
      <BottomSheet
        open={commentSheetOpen}
        onClose={() => setCommentSheetOpen(false)}
        title="Ad comments preview"
      >
        <div className="px-5 py-2 space-y-3">
          {comments.length === 0 ? (
            <p className="text-[13px] text-[#65676b] text-center py-4">
              No comments yet in this preview. Add a test comment below.
            </p>
          ) : (
            <div className="space-y-2">
              {comments.map((c, idx) => (
                <div key={idx} className="p-2.5 rounded-xl bg-[#f0f2f5] text-[13px]">
                  <div className="font-bold text-[#050505]">{c.author}</div>
                  <div className="text-[#1c1e21] mt-0.5">{c.text}</div>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={handleAddComment} className="flex gap-2 pt-1">
            <input
              type="text"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Write a test comment..."
              className="flex-1 h-10 px-3 rounded-full bg-[#f0f2f5] text-[13px] focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 h-10 rounded-full bg-[#1877f2] text-white text-[13px] font-semibold"
            >
              Post
            </button>
          </form>
        </div>
      </BottomSheet>
    </div>
  );
};

export const AdPreviewScreen = React.memo(AdPreviewScreenInner);
