const objectUrlCache = new Map<string, string>();
const thumbnailCache = new Map<string, string>();
const pendingCaptures = new Map<string, Promise<string | undefined>>();
const verifiedThumbCache = new Map<string, boolean>();

function thumbKey(dataUrl: string): string {
  return `${dataUrl.length}:${dataUrl.slice(0, 64)}:${dataUrl.slice(-32)}`;
}

export function isThumbKnownBroken(dataUrl?: string): boolean {
  if (!dataUrl) return false;
  return verifiedThumbCache.get(thumbKey(dataUrl)) === false;
}

export function emitCapturedThumbnail(
  cacheKey: string,
  thumbnailDataUrl: string,
  durationSeconds?: number
): void {
  if (!cacheKey || !thumbnailDataUrl) return;
  thumbnailCache.set(cacheKey, thumbnailDataUrl);
  verifiedThumbCache.set(thumbKey(thumbnailDataUrl), true);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('meta-ads-thumb-captured', {
        detail: { cacheKey, thumbnailDataUrl, durationSeconds },
      })
    );
  }
}

function analyzeCanvasLuma(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): { avgLuma: number; maxLuma: number; isBlack: boolean } {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    const stepX = Math.max(1, Math.floor(w / 16));
    const stepY = Math.max(1, Math.floor(h / 16));
    let sum = 0;
    let count = 0;
    let maxLuma = 0;

    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        sum += luma;
        if (luma > maxLuma) maxLuma = luma;
        count++;
      }
    }

    const avgLuma = count > 0 ? sum / count : 0;
    const isBlack = maxLuma < 20 && avgLuma < 8;
    return { avgLuma, maxLuma, isBlack };
  } catch {
    return { avgLuma: 30, maxLuma: 60, isBlack: false };
  }
}

export async function isImageDataUrlBlack(dataUrl?: string): Promise<boolean> {
  if (!dataUrl || typeof document === 'undefined') return true;
  if (!dataUrl.startsWith('data:image')) return true;

  const k = thumbKey(dataUrl);
  const cached = verifiedThumbCache.get(k);
  if (cached !== undefined) {
    return !cached;
  }

  const isBlack = await new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(false);
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const { isBlack: blackFrame } = analyzeCanvasLuma(ctx, 24, 24);
        resolve(blackFrame);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(true);
    img.src = dataUrl;
  });

  verifiedThumbCache.set(k, !isBlack);
  return isBlack;
}

export function getPlayableMediaUrl(dataUrlOrPath: string): string {
  if (!dataUrlOrPath || !dataUrlOrPath.startsWith('data:')) {
    return dataUrlOrPath;
  }
  const existing = objectUrlCache.get(dataUrlOrPath);
  if (existing) return existing;

  try {
    const commaIdx = dataUrlOrPath.indexOf(',');
    if (commaIdx === -1) return dataUrlOrPath;
    const header = dataUrlOrPath.slice(5, commaIdx);
    const mimeType = header.split(';')[0] || 'application/octet-stream';
    const isBase64 = header.includes('base64');
    const rawData = dataUrlOrPath.slice(commaIdx + 1);

    let bytes: Uint8Array;
    if (isBase64) {
      const binary = atob(rawData);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
    } else {
      const decoded = decodeURIComponent(rawData);
      bytes = new TextEncoder().encode(decoded);
    }

    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(dataUrlOrPath, url);
    return url;
  } catch {
    return dataUrlOrPath;
  }
}

export function getCachedThumbnail(cacheKey: string): string | undefined {
  return thumbnailCache.get(cacheKey);
}

function encodeCanvasUnderLimit(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number
): { dataUrl?: string; avgLuma: number; maxLuma: number; isBlack: boolean } {
  const attempts = [
    { maxDim: 320, quality: 0.74 },
    { maxDim: 280, quality: 0.62 },
    { maxDim: 220, quality: 0.54 },
  ];

  let lastResult: { dataUrl?: string; avgLuma: number; maxLuma: number; isBlack: boolean } = {
    dataUrl: undefined,
    avgLuma: 0,
    maxLuma: 0,
    isBlack: true,
  };

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(srcWidth || 1, srcHeight || 1));
    const w = Math.max(1, Math.round(srcWidth * scale));
    const h = Math.max(1, Math.round(srcHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return lastResult;

    ctx.drawImage(source, 0, 0, w, h);
    const metrics = analyzeCanvasLuma(ctx, w, h);
    const out = canvas.toDataURL('image/jpeg', quality);
    lastResult = { dataUrl: out, ...metrics };
    if (out.length <= 50000) {
      return lastResult;
    }
  }

  return lastResult;
}

export async function captureFrameFromVideoElement(
  video: HTMLVideoElement,
  cacheKey?: string
): Promise<{ dataUrl?: string; avgLuma: number; maxLuma: number; isBlack: boolean } | null> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  // Try createImageBitmap first (helps Firefox Android sync GPU SurfaceTexture frames)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(video);
      try {
        const res = encodeCanvasUnderLimit(bitmap, vw, vh);
        if (res.dataUrl && !res.isBlack) {
          if (cacheKey) {
            const dur =
              Number.isFinite(video.duration) && video.duration > 0
                ? Math.max(1, Math.round(video.duration))
                : undefined;
            emitCapturedThumbnail(cacheKey, res.dataUrl, dur);
          }
          return res;
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to direct drawImage
    }
  }

  try {
    const res = encodeCanvasUnderLimit(video, vw, vh);
    if (res.dataUrl && !res.isBlack && cacheKey) {
      const dur =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.max(1, Math.round(video.duration))
          : undefined;
      emitCapturedThumbnail(cacheKey, res.dataUrl, dur);
    }
    return res;
  } catch {
    return null;
  }
}

const waitAnimationFrames = (video?: HTMLVideoElement, count = 2) =>
  new Promise<void>((resolve) => {
    let done = false;
    const finishWait = () => {
      if (done) return;
      done = true;
      window.clearTimeout(fallback);
      resolve();
    };
    const fallback = window.setTimeout(finishWait, 150);

    const rvfc = (
      video as (HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number;
      }) | undefined
    )?.requestVideoFrameCallback;

    if (typeof rvfc === 'function' && video && !video.paused) {
      try {
        rvfc.call(video, finishWait);
        return;
      } catch {
        // Fall through to rAF
      }
    }

    let remaining = count;
    const step = () => {
      if (done) return;
      remaining--;
      if (remaining <= 0) {
        finishWait();
      } else {
        window.requestAnimationFrame(step);
      }
    };
    window.requestAnimationFrame(step);
  });

export function isFirefoxAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent) && /Firefox|Fennec/i.test(navigator.userAgent);
}

export async function captureThumbnailAndDuration(
  mediaSource: string,
  cacheKey?: string
): Promise<{ thumbnailDataUrl?: string; durationSeconds?: number }> {
  if (!mediaSource || typeof document === 'undefined') return {};

  if (mediaSource.includes('asthetic_ad.mp4')) {
    return { thumbnailDataUrl: '/assets/asthetic_thumb.jpg', durationSeconds: 14 };
  }

  const effectiveKey = cacheKey || mediaSource.slice(0, 128);
  const cached = thumbnailCache.get(effectiveKey);
  if (cached && !isThumbKnownBroken(cached) && !mediaSource.startsWith('data:video')) {
    return { thumbnailDataUrl: cached };
  }

  if (mediaSource.startsWith('data:image')) {
    const thumb = await new Promise<string | undefined>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const encoded = encodeCanvasUnderLimit(img, img.width || 1, img.height || 1);
          if (encoded.dataUrl) {
            thumbnailCache.set(effectiveKey, encoded.dataUrl);
            verifiedThumbCache.set(thumbKey(encoded.dataUrl), !encoded.isBlack);
          }
          resolve(encoded.dataUrl);
        } catch {
          resolve(undefined);
        }
      };
      img.onerror = () => resolve(undefined);
      img.src = mediaSource;
    });
    return { thumbnailDataUrl: thumb };
  }

  // Never create detached <video> elements on Firefox Android — GeckoView leaks a ghost SurfaceTexture at (0,0)
  if (isFirefoxAndroidBrowser()) {
    return {};
  }

  const playable = getPlayableMediaUrl(mediaSource);

  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'metadata';
    // Only set crossOrigin for external http(s) URLs; never on blob:/data:/same-origin
    if (
      (playable.startsWith('http://') || playable.startsWith('https://')) &&
      typeof window !== 'undefined' &&
      !playable.startsWith(window.location.origin)
    ) {
      video.crossOrigin = 'anonymous';
    }
    // Keep video completely detached from DOM and NEVER call video.play()
    let finished = false;
    let bestCandidate: { dataUrl?: string; avgLuma: number; isBlack: boolean } | null = null;

    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors
      }
    };

    const finish = (thumb?: string, dur?: number) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(overallTimer);
      cleanup();
      if (thumb) {
        thumbnailCache.set(effectiveKey, thumb);
        verifiedThumbCache.set(thumbKey(thumb), true);
      }
      resolve({
        thumbnailDataUrl: thumb,
        durationSeconds:
          dur && Number.isFinite(dur) && dur > 0 ? Math.max(1, Math.round(dur)) : undefined,
      });
    };

    const drawFrame = () => captureFrameFromVideoElement(video);

    const overallTimer = window.setTimeout(async () => {
      const last = await drawFrame();
      const chosen =
        bestCandidate && !bestCandidate.isBlack
          ? bestCandidate.dataUrl
          : last && !last.isBlack
            ? last.dataUrl
            : undefined;
      finish(chosen, video.duration);
    }, 3000);

    const seekTo = (sec: number) =>
      new Promise<void>((res) => {
        if (finished) {
          res();
          return;
        }
        let settled = false;
        const onSeeked = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(t);
          video.removeEventListener('seeked', onSeeked);
          res();
        };
        const t = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          video.removeEventListener('seeked', onSeeked);
          res();
        }, 1000);
        video.addEventListener('seeked', onSeeked);
        try {
          video.currentTime = Math.max(0, sec);
        } catch {
          onSeeked();
        }
      });

    const extractBestFrame = async () => {
      if (finished) return;
      const dur = video.duration;
      const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0;

      const seekTargets =
        safeDur > 1.5
          ? [
              Math.min(1.2, safeDur * 0.22),
              Math.min(2.8, safeDur * 0.48),
              Math.min(0.45, safeDur * 0.1),
              safeDur * 0.72,
            ]
          : safeDur > 0.25
            ? [safeDur * 0.35, safeDur * 0.65, 0.05]
            : [0];

      for (const targetTime of seekTargets) {
        if (finished) return;
        if (safeDur > 0.1) {
          await seekTo(targetTime);
        }
        await waitAnimationFrames(video, 2);

        const measured = await drawFrame();
        if (measured?.dataUrl) {
          if (!bestCandidate || measured.avgLuma > bestCandidate.avgLuma) {
            bestCandidate = measured;
          }
          if (!measured.isBlack) {
            finish(measured.dataUrl, dur);
            return;
          }
        }
      }

      finish(
        bestCandidate && !bestCandidate.isBlack ? bestCandidate.dataUrl : undefined,
        dur
      );
    };

    let extractionStarted = false;
    const startOnce = () => {
      if (extractionStarted || finished) return;
      extractionStarted = true;
      void extractBestFrame();
    };

    video.addEventListener('loadeddata', startOnce, { once: true });
    video.addEventListener('canplay', startOnce, { once: true });
    video.addEventListener('error', () => {
      finish(undefined, undefined);
    });

    video.src = playable;
    try {
      video.load();
    } catch {
      // Ignore load error
    }
  });
}

export async function fetchServerThumbnail(
  mediaId: string
): Promise<{ thumbnailDataUrl?: string; durationSeconds?: number }> {
  if (!mediaId || typeof window === 'undefined') return {};
  const cleanId = mediaId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return {};
  try {
    const res = await fetch(`/api/media/${encodeURIComponent(cleanId)}/thumb`);
    if (!res.ok) return {};
    const data = (await res.json()) as {
      ok?: boolean;
      thumbnailDataUrl?: string;
      durationSeconds?: number;
    };
    if (data?.thumbnailDataUrl?.startsWith('data:image')) {
      emitCapturedThumbnail(mediaId, data.thumbnailDataUrl, data.durationSeconds);
      return {
        thumbnailDataUrl: data.thumbnailDataUrl,
        durationSeconds: data.durationSeconds,
      };
    }
  } catch {
    // Non-fatal server thumb fallback
  }
  return {};
}

export function ensureThumbnailForSource(
  mediaSource: string,
  cacheKey: string
): Promise<string | undefined> {
  const existing = thumbnailCache.get(cacheKey);
  if (existing && !isThumbKnownBroken(existing)) return Promise.resolve(existing);

  const pending = pendingCaptures.get(cacheKey);
  if (pending) return pending;

  const task = (async () => {
    if (cacheKey && (mediaSource.startsWith('/api/media/') || mediaSource.startsWith('data:video'))) {
      const serverFirst = await fetchServerThumbnail(cacheKey);
      if (serverFirst.thumbnailDataUrl && !(await isImageDataUrlBlack(serverFirst.thumbnailDataUrl))) {
        return serverFirst.thumbnailDataUrl;
      }
    }

    const res = await captureThumbnailAndDuration(mediaSource, cacheKey);
    if (res.thumbnailDataUrl && !(await isImageDataUrlBlack(res.thumbnailDataUrl))) {
      emitCapturedThumbnail(cacheKey, res.thumbnailDataUrl, res.durationSeconds);
      return res.thumbnailDataUrl;
    }

    if (cacheKey) {
      const serverFallback = await fetchServerThumbnail(cacheKey);
      if (serverFallback.thumbnailDataUrl) {
        return serverFallback.thumbnailDataUrl;
      }
    }
    return undefined;
  })().finally(() => {
    pendingCaptures.delete(cacheKey);
  });

  pendingCaptures.set(cacheKey, task);
  return task;
}
