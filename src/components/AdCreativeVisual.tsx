import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type { AdCreative } from '../types/ads';
import {
  captureFrameFromVideoElement,
  ensureThumbnailForSource,
  getCachedPlayableMediaUrl,
  getCachedThumbnail,
  getPlayableBlobUrlWithMime,
  getPlayableMediaUrl,
  isImageDataUrlBlack,
  isThumbKnownBroken,
  resolvePlayableMediaUrlAsync,
} from '../utils/mediaThumbnail';

interface AdCreativeVisualProps {
  creative: AdCreative;
  size?: 'thumb' | 'avatar' | 'feed' | 'story';
  isPlaying?: boolean;
  isMuted?: boolean;
  disableAutoCapture?: boolean;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  onVideoTimeUpdate?: (currentSec: number, durationSec: number) => void;
  onVideoPlayStateChange?: (playing: boolean) => void;
  onVideoBufferingChange?: (buffering: boolean) => void;
  onVideoReady?: (video: HTMLVideoElement) => void;
  onVideoError?: (message: string) => void;
  onVideoEnded?: () => void;
}

const AdCreativeVisualInner: React.FC<AdCreativeVisualProps> = ({
  creative,
  size = 'thumb',
  isPlaying = false,
  isMuted = false,
  disableAutoCapture = false,
  videoRef,
  onVideoTimeUpdate,
  onVideoPlayStateChange,
  onVideoBufferingChange,
  onVideoReady,
  onVideoError,
  onVideoEnded,
}) => {
  const customSrc =
    size === 'avatar'
      ? creative.customAvatarDataUrl || creative.customMediaDataUrl
      : creative.customMediaDataUrl;

  const isVideo =
    size === 'avatar' && creative.customAvatarDataUrl
      ? creative.customAvatarDataUrl.startsWith('data:video')
      : creative.mediaType === 'Video' || Boolean(creative.customMediaDataUrl?.startsWith('data:video'));

  const cacheKey = creative.mediaRefId || (customSrc ? customSrc.slice(0, 128) : '');

  const [capturedThumb, setCapturedThumb] = useState<string | undefined>(() =>
    cacheKey ? getCachedThumbnail(cacheKey) : undefined
  );
  const [savedThumbBroken, setSavedThumbBroken] = useState<boolean>(() =>
    isThumbKnownBroken(creative.customThumbnailDataUrl)
  );
  const [thumbLoadError, setThumbLoadError] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState(false);
  const [hasPlayedOnce, setHasPlayedOnce] = useState(false);
  const [videoHasFrame, setVideoHasFrame] = useState(false);
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState<string | undefined>(() => {
    if (!isVideo || !customSrc) return undefined;
    return getCachedPlayableMediaUrl(customSrc, true);
  });
  const mimeRetryAttemptedRef = useRef(false);
  const dataUrlRetryAttemptedRef = useRef(false);
  const thumbVideoCapturedRef = useRef(false);
  const internalVideoRef = useRef<HTMLVideoElement | null>(null);

  const assignVideoRef = useCallback(
    (node: HTMLVideoElement | null) => {
      if (node) {
        try {
          node.muted = isMuted;
          node.playsInline = true;
          node.setAttribute('playsinline', '');
          node.setAttribute('webkit-playsinline', '');
        } catch {
          // Ignore attribute errors
        }
        internalVideoRef.current = node;
        if (videoRef) {
          videoRef.current = node;
        }
      }
    },
    [videoRef, isMuted]
  );

  useEffect(() => {
    setMediaLoadError(false);
    setThumbLoadError(false);
    setHasPlayedOnce(false);
    setVideoHasFrame(false);
    mimeRetryAttemptedRef.current = false;
    dataUrlRetryAttemptedRef.current = false;
    thumbVideoCapturedRef.current = false;
    setSavedThumbBroken(isThumbKnownBroken(creative.customThumbnailDataUrl));
    if (cacheKey) {
      const cached = getCachedThumbnail(cacheKey);
      setCapturedThumb(cached && !isThumbKnownBroken(cached) ? cached : undefined);
    } else {
      setCapturedThumb(undefined);
    }
  }, [cacheKey, customSrc, creative.customThumbnailDataUrl]);

  // Tear down only when the component actually unmounts, and never clobber a newly mounted placement's ref
  useEffect(() => {
    return () => {
      const v = internalVideoRef.current;
      if (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore video teardown errors
        }
      }
      internalVideoRef.current = null;
      if (videoRef && videoRef.current === v) {
        videoRef.current = null;
      }
    };
  }, [videoRef]);

  useEffect(() => {
    if (isPlaying) {
      setHasPlayedOnce(true);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!cacheKey) return;
    const onCaptured = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ cacheKey?: string; thumbnailDataUrl?: string }>
      ).detail;
      if (detail?.cacheKey === cacheKey && detail.thumbnailDataUrl) {
        setThumbLoadError(false);
        setCapturedThumb(detail.thumbnailDataUrl);
      }
    };
    window.addEventListener('meta-ads-thumb-captured', onCaptured);
    return () => {
      window.removeEventListener('meta-ads-thumb-captured', onCaptured);
    };
  }, [cacheKey]);

  // Verify saved customThumbnailDataUrl isn't a solid-black frame from an earlier browser decode glitch
  useEffect(() => {
    const saved = creative.customThumbnailDataUrl;
    if (!isVideo || !saved || savedThumbBroken) return;
    let cancelled = false;
    void isImageDataUrlBlack(saved).then((isBlack) => {
      if (!cancelled && isBlack) {
        setSavedThumbBroken(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isVideo, creative.customThumbnailDataUrl, savedThumbBroken]);

  const validSavedThumb =
    creative.customThumbnailDataUrl && !savedThumbBroken
      ? creative.customThumbnailDataUrl
      : undefined;

  const isStaticPortraitFallback =
    creative.creativeVariant === 'portrait_red' && !customSrc && !creative.mediaRefId;

  const thumbSrc =
    (size === 'avatar' &&
    creative.customAvatarDataUrl &&
    !creative.customAvatarDataUrl.startsWith('data:video')
      ? creative.customAvatarDataUrl
      : undefined) ||
    validSavedThumb ||
    capturedThumb ||
    (cacheKey ? getCachedThumbnail(cacheKey) : undefined) ||
    (!isVideo ? customSrc : undefined);

  const captureSource =
    customSrc || (isVideo ? creative.defaultVideoUrl : undefined);

  useEffect(() => {
    if (
      !isVideo ||
      isStaticPortraitFallback ||
      thumbSrc ||
      !captureSource ||
      !cacheKey ||
      isPlaying ||
      disableAutoCapture
    ) {
      return;
    }
    let cancelled = false;
    let retryTimer = 0;

    const runCapture = (allowRetry: boolean) => {
      void ensureThumbnailForSource(captureSource, cacheKey).then((generated) => {
        if (cancelled) return;
        if (generated) {
          setThumbLoadError(false);
          setCapturedThumb(generated);
        } else if (allowRetry) {
          retryTimer = window.setTimeout(() => {
            if (!cancelled) runCapture(false);
          }, 1500);
        }
      });
    };

    runCapture(true);
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [isVideo, isStaticPortraitFallback, thumbSrc, captureSource, cacheKey, isPlaying, disableAutoCapture]);

  useEffect(() => {
    if (!isVideo || !customSrc || (size !== 'feed' && size !== 'story')) {
      setResolvedVideoUrl(undefined);
      return;
    }
    const cached = getCachedPlayableMediaUrl(customSrc, true);
    if (cached) {
      setResolvedVideoUrl(cached);
      return;
    }
    let cancelled = false;
    void resolvePlayableMediaUrlAsync(customSrc, true).then((url) => {
      if (!cancelled && url) {
        setResolvedVideoUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isVideo, customSrc, size]);

  const playableVideoSrc =
    isVideo && customSrc
      ? resolvedVideoUrl ||
        getCachedPlayableMediaUrl(customSrc, true) ||
        (customSrc.length < 3_000_000 ? getPlayableMediaUrl(customSrc, true) : undefined)
      : undefined;

  const hasCustomCreative = Boolean(customSrc || thumbSrc || creative.mediaRefId);

  const tryCaptureFromVisibleVideo = (v: HTMLVideoElement) => {
    if (
      thumbVideoCapturedRef.current ||
      !cacheKey ||
      thumbSrc ||
      !v.paused ||
      !v.videoWidth ||
      !v.videoHeight
    ) {
      return;
    }
    void captureFrameFromVideoElement(v, cacheKey).then((res) => {
      if (res?.dataUrl && !res.isBlack) {
        thumbVideoCapturedRef.current = true;
        setCapturedThumb(res.dataUrl);
      }
    });
  };

  if (hasCustomCreative) {
    if (isVideo && (size === 'feed' || size === 'story')) {
      if (playableVideoSrc && !mediaLoadError) {
        return (
          <div className="relative w-full h-full bg-[#18191a]">
            <video
              key={playableVideoSrc}
              ref={assignVideoRef}
              src={playableVideoSrc}
              poster={videoHasFrame ? undefined : thumbSrc}
              preload="auto"
              disablePictureInPicture
              className="w-full h-full object-cover"
              playsInline
              muted={isMuted}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoHasFrame(true);
                }
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  onVideoTimeUpdate?.(v.currentTime, v.duration);
                }
              }}
              onLoadedData={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoHasFrame(true);
                }
                onVideoBufferingChange?.(false);
                tryCaptureFromVisibleVideo(v);
              }}
              onCanPlay={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoHasFrame(true);
                }
                onVideoBufferingChange?.(false);
                onVideoReady?.(v);
              }}
              onCanPlayThrough={() => {
                onVideoBufferingChange?.(false);
              }}
              onWaiting={() => {
                onVideoBufferingChange?.(true);
              }}
              onStalled={() => {
                if (internalVideoRef.current && !internalVideoRef.current.paused) {
                  onVideoBufferingChange?.(true);
                }
              }}
              onSeeked={(e) => {
                onVideoBufferingChange?.(false);
                tryCaptureFromVisibleVideo(e.currentTarget);
              }}
              onPlaying={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoHasFrame(true);
                }
                setHasPlayedOnce(true);
                onVideoBufferingChange?.(false);
                onVideoPlayStateChange?.(true);
              }}
              onPlay={() => {
                setHasPlayedOnce(true);
                onVideoPlayStateChange?.(true);
              }}
              onPause={() => {
                onVideoBufferingChange?.(false);
                onVideoPlayStateChange?.(false);
              }}
              onError={() => {
                onVideoBufferingChange?.(false);
                if (!mimeRetryAttemptedRef.current && (customSrc || playableVideoSrc)) {
                  mimeRetryAttemptedRef.current = true;
                  const sourceForRetry = customSrc?.startsWith('data:')
                    ? customSrc
                    : playableVideoSrc;
                  void getPlayableBlobUrlWithMime(sourceForRetry).then((altUrl) => {
                    if (altUrl && altUrl !== playableVideoSrc) {
                      setResolvedVideoUrl(altUrl);
                      setMediaLoadError(false);
                    } else if (
                      !dataUrlRetryAttemptedRef.current &&
                      customSrc?.startsWith('data:') &&
                      customSrc !== playableVideoSrc
                    ) {
                      dataUrlRetryAttemptedRef.current = true;
                      setResolvedVideoUrl(customSrc);
                      setMediaLoadError(false);
                    } else {
                      setMediaLoadError(true);
                      onVideoPlayStateChange?.(false);
                      onVideoError?.('Video decode nahi ho paya.');
                    }
                  });
                  return;
                }
                if (
                  !dataUrlRetryAttemptedRef.current &&
                  customSrc?.startsWith('data:') &&
                  customSrc !== playableVideoSrc
                ) {
                  dataUrlRetryAttemptedRef.current = true;
                  setResolvedVideoUrl(customSrc);
                  setMediaLoadError(false);
                  return;
                }
                setMediaLoadError(true);
                onVideoPlayStateChange?.(false);
                onVideoError?.('Video decode nahi ho paya.');
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (!videoHasFrame && v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoHasFrame(true);
                }
                if (onVideoTimeUpdate) {
                  onVideoTimeUpdate(v.currentTime, v.duration || creative.durationSeconds);
                }
              }}
              onEnded={() => {
                onVideoBufferingChange?.(false);
                onVideoPlayStateChange?.(false);
                onVideoEnded?.();
              }}
            />
            {!(hasPlayedOnce && (videoHasFrame || isPlaying)) && thumbSrc && !thumbLoadError && (
              <img
                src={thumbSrc}
                alt={creative.adName}
                referrerPolicy="no-referrer"
                onError={() => setThumbLoadError(true)}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              />
            )}
          </div>
        );
      }
      if (thumbSrc && !thumbLoadError) {
        return (
          <img
            src={thumbSrc}
            alt={creative.adName}
            referrerPolicy="no-referrer"
            onError={() => setThumbLoadError(true)}
            className="w-full h-full object-cover"
          />
        );
      }
      // Keep a clean dark frame while the uploaded video hydrates from local/cloud storage
      // instead of flashing the blue text placeholder.
      if (creative.mediaRefId) {
        return <div className="w-full h-full bg-[#18191a]" />;
      }
    }

    if ((size === 'thumb' || size === 'avatar') && thumbSrc && !thumbLoadError) {
      return (
        <img
          src={thumbSrc}
          alt={creative.adName}
          referrerPolicy="no-referrer"
          onError={() => {
            if (thumbSrc === validSavedThumb) {
              setSavedThumbBroken(true);
            } else {
              setThumbLoadError(true);
            }
          }}
          className="w-full h-full object-cover"
        />
      );
    }

    // Never render a <video> inside small thumb/avatar boxes (causes black boxes & SurfaceTexture ghosting on Firefox Android).
    // Always show a clean static thumbnail placeholder until the JPEG frame arrives.
    if (isVideo && (size === 'thumb' || size === 'avatar')) {
      return (
        <div className="w-full h-full bg-gradient-to-br from-[#dce6f5] to-[#c4d4ea] flex items-center justify-center text-[#1868db] select-none">
          <div className="w-5 h-5 rounded-full bg-white/85 shadow-xs flex items-center justify-center">
            <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
          </div>
        </div>
      );
    }

    if (!isVideo && (customSrc || thumbSrc) && !mediaLoadError) {
      return (
        <img
          src={customSrc || thumbSrc}
          alt={creative.adName}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setMediaLoadError(true)}
        />
      );
    }
  }

  // Real extracted ad video for portrait_red in feed/story preview
  if (
    (size === 'feed' || size === 'story') &&
    (creative.defaultVideoUrl || creative.creativeVariant === 'portrait_red')
  ) {
    const videoSrc = creative.defaultVideoUrl || '/assets/asthetic_ad.mp4';
    return (
      <div className="relative w-full h-full bg-[#18191a]">
        <video
          key={videoSrc}
          ref={assignVideoRef}
          src={videoSrc}
          poster={videoHasFrame ? undefined : '/assets/asthetic_thumb.jpg'}
          disablePictureInPicture
          className="w-full h-full object-cover object-top select-none"
          playsInline
          muted={isMuted}
          preload="auto"
          onLoadedData={(e) => {
            if (e.currentTarget.videoWidth > 0 && e.currentTarget.videoHeight > 0) {
              setVideoHasFrame(true);
            }
            onVideoBufferingChange?.(false);
          }}
          onCanPlay={(e) => {
            if (e.currentTarget.videoWidth > 0 && e.currentTarget.videoHeight > 0) {
              setVideoHasFrame(true);
            }
            onVideoBufferingChange?.(false);
            onVideoReady?.(e.currentTarget);
          }}
          onCanPlayThrough={() => onVideoBufferingChange?.(false)}
          onWaiting={() => onVideoBufferingChange?.(true)}
          onStalled={() => {
            if (internalVideoRef.current && !internalVideoRef.current.paused) {
              onVideoBufferingChange?.(true);
            }
          }}
          onPlaying={() => {
            setHasPlayedOnce(true);
            setVideoHasFrame(true);
            onVideoBufferingChange?.(false);
            onVideoPlayStateChange?.(true);
          }}
          onPlay={() => {
            setHasPlayedOnce(true);
            onVideoPlayStateChange?.(true);
          }}
          onPause={() => {
            onVideoBufferingChange?.(false);
            onVideoPlayStateChange?.(false);
          }}
          onError={() => {
            onVideoBufferingChange?.(false);
            onVideoPlayStateChange?.(false);
            onVideoError?.('Video load nahi ho paya.');
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            onVideoTimeUpdate?.(v.currentTime, v.duration || creative.durationSeconds);
          }}
          onEnded={() => {
            onVideoBufferingChange?.(false);
            onVideoPlayStateChange?.(false);
            onVideoEnded?.();
          }}
        />
        {!(hasPlayedOnce && (videoHasFrame || isPlaying)) && (
          <img
            src="/assets/asthetic_thumb.jpg"
            alt={creative.adName}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-top select-none pointer-events-none"
          />
        )}
      </div>
    );
  }

  // User-provided portrait creative thumbnail & avatar
  if (creative.creativeVariant === 'portrait_red') {
    const assetSrc =
      size === 'avatar' ? '/assets/asthetic_avatar.jpg' : '/assets/asthetic_thumb.jpg';
    return (
      <img
        src={assetSrc}
        alt={creative.adName}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover object-top select-none"
      />
    );
  }

  const palettes = {
    studio_blue: {
      bg: 'from-[#1d4ed8] via-[#1e40af] to-[#0f172a]',
      sub: 'NEW COLLECTION',
    },
    minimal_dark: {
      bg: 'from-[#1e293b] via-[#0f172a] to-[#020617]',
      sub: 'WEEKLY BRIEF',
    },
    warm_editorial: {
      bg: 'from-[#b45309] via-[#92400e] to-[#451a03]',
      sub: 'DIRECT LINK',
    },
  }[
    creative.creativeVariant === 'studio_blue' ||
    creative.creativeVariant === 'minimal_dark' ||
    creative.creativeVariant === 'warm_editorial'
      ? creative.creativeVariant
      : 'studio_blue'
  ];

  if (size === 'avatar') {
    const initials = creative.pageName
      .replace(/[^a-zA-Z0-9]/g, ' ')
      .trim()
      .slice(0, 2)
      .toUpperCase();
    return (
      <div
        className={`w-full h-full bg-gradient-to-br ${palettes.bg} flex items-center justify-center text-white font-bold text-xs tracking-tight select-none`}
      >
        {initials || 'AD'}
      </div>
    );
  }

  if (size === 'thumb') {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br ${palettes.bg} flex flex-col items-center justify-center p-1 text-white relative overflow-hidden select-none`}
      >
        <div className="w-5 h-5 rounded-full bg-white/15 border border-white/25 flex items-center justify-center mb-0.5">
          <div className="w-2 h-2 rounded-full bg-white/90" />
        </div>
        <span className="text-[7px] font-bold tracking-wider uppercase leading-none opacity-95 truncate max-w-full">
          {creative.pageName.slice(0, 8)}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full bg-gradient-to-br ${palettes.bg} relative overflow-hidden flex flex-col items-center justify-center p-6 text-white select-none`}
    >
      <div className="relative z-10 flex flex-col items-center text-center max-w-[260px]">
        <div className="w-16 h-16 rounded-full bg-black/35 border border-white/30 flex items-center justify-center mb-3 shadow-lg">
          <span className="text-xl font-bold tracking-tight">
            {creative.pageName.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div className="text-xs font-semibold tracking-[0.18em] uppercase text-white/80 mb-1">
          {palettes.sub}
        </div>
        <div className="text-2xl font-bold tracking-tight leading-tight mb-2">
          {creative.adName}
        </div>
        <p className="text-xs text-white/85 line-clamp-2 leading-relaxed">
          {creative.primaryText || `${creative.pageName} · Official Sponsored Creative`}
        </p>
      </div>
    </div>
  );
};

export const AdCreativeVisual = React.memo(AdCreativeVisualInner);
