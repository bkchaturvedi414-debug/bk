const objectUrlCache = new Map<string, string>();
const trackedStandaloneUrls = new Set<string>();
const thumbnailCache = new Map<string, string>();
const pendingCaptures = new Map<string, Promise<string | undefined>>();
const verifiedThumbCache = new Map<string, boolean>();

function thumbKey(dataUrl: string): string {
  return `${dataUrl.length}:${dataUrl.slice(0, 64)}:${dataUrl.slice(-32)}`;
}

function dataUrlCacheKey(dataUrl: string): string {
  return `${dataUrl.length}:${dataUrl.slice(0, 96)}:${dataUrl.slice(-48)}`;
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
    const stepX = w <= 32 ? 1 : Math.max(1, Math.floor(w / 20));
    const stepY = h <= 32 ? 1 : Math.max(1, Math.floor(h / 20));
    let sum = 0;
    let count = 0;
    let maxLuma = 0;
    let opaqueCount = 0;

    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        const idx = (y * w + x) * 4;
        const a = data[idx + 3];
        if (a > 16) opaqueCount++;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        sum += luma;
        if (luma > maxLuma) maxLuma = luma;
        count++;
      }
    }

    if (opaqueCount === 0) {
      return { avgLuma: 0, maxLuma: 0, isBlack: true };
    }
    const avgLuma = count > 0 ? sum / count : 0;
    // Reject only truly solid-black decode glitches so dark-theme ad videos with text/logos are kept
    const isBlack = maxLuma < 12 && avgLuma < 4;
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

export function registerPlayableMediaUrl(dataUrl: string, blobUrl: string): void {
  if (!dataUrl || !blobUrl || !dataUrl.startsWith('data:')) return;
  const fp = dataUrlCacheKey(dataUrl);
  objectUrlCache.set(fp, blobUrl);
  objectUrlCache.set(`v:${fp}`, blobUrl);
}

export function registerTrackedObjectUrl(blobUrl: string): string {
  if (blobUrl && blobUrl.startsWith('blob:')) {
    trackedStandaloneUrls.add(blobUrl);
  }
  return blobUrl;
}

export function clearMediaCaches(): void {
  const uniqueUrls = new Set<string>([...objectUrlCache.values(), ...trackedStandaloneUrls.values()]);
  for (const url of uniqueUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }
  objectUrlCache.clear();
  trackedStandaloneUrls.clear();
  thumbnailCache.clear();
  pendingCaptures.clear();
  verifiedThumbCache.clear();
}

export function blobToDataUrl(blob: Blob, timeoutMs = 15000): Promise<string | null> {
  if (typeof FileReader === 'undefined' || !blob || blob.size <= 0) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const reader = new FileReader();
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      if (typeof window !== 'undefined') window.clearTimeout(timer);
      resolve(val);
    };
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            try {
              reader.abort();
            } catch {
              // Ignore abort errors
            }
            finish(null);
          }, timeoutMs)
        : 0;
    reader.onload = () => {
      finish(
        typeof reader.result === 'string' && reader.result.startsWith('data:')
          ? reader.result
          : null
      );
    };
    reader.onerror = () => finish(null);
    reader.onabort = () => finish(null);
    try {
      reader.readAsDataURL(blob);
    } catch {
      finish(null);
    }
  });
}

export async function detectFileMediaKind(file: File): Promise<'video' | 'image' | 'unknown'> {
  const mime = (file.type || '').trim().toLowerCase();
  if (mime === 'image/svg+xml' || /\.svg$/i.test(file.name)) return 'unknown';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';

  if (/\.(mp4|mov|webm|m4v|3gp|3g2|mkv|avi|mpeg|mpg|mts|ts|hevc|ogv)$/i.test(file.name)) {
    return 'video';
  }
  if (/\.(jpg|jpeg|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name)) {
    return 'image';
  }

  // Fallback for Android content:// pickers that omit both file.type and extension
  try {
    const buf = await file.slice(0, 16).arrayBuffer();
    const b = new Uint8Array(buf);
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image';
    if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
      return 'image';
    }
    if (b.length >= 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) {
      return 'image';
    }
    if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'image';
    if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
      return 'video';
    }
    if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) {
      const fourcc = String.fromCharCode(b[8], b[9], b[10], b[11]);
      if (fourcc === 'WEBP') return 'image';
      if (fourcc === 'AVI ') return 'video';
    }
    if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
      if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis'].includes(brand)) {
        return brand.startsWith('hev') ? 'video' : 'image';
      }
      return 'video';
    }
  } catch {
    // Ignore slice errors
  }
  return 'unknown';
}

export function normalizeMediaDataUrl(dataUrl: string, isVideoHint: boolean): string {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl;
  const header = dataUrl.slice(5, commaIdx);
  const mimeType = (header.split(';')[0] || '').trim().toLowerCase();
  if (!mimeType || mimeType === 'application/octet-stream') {
    const rest = header.includes(';') ? header.slice(header.indexOf(';')) : ';base64';
    const nextMime = isVideoHint ? 'video/mp4' : 'image/jpeg';
    return `data:${nextMime}${rest}${dataUrl.slice(commaIdx)}`;
  }
  return dataUrl;
}

export function getCachedPlayableMediaUrl(
  dataUrlOrPath: string,
  isVideoHint = false
): string | undefined {
  if (!dataUrlOrPath) return undefined;
  if (!dataUrlOrPath.startsWith('data:')) return dataUrlOrPath;
  const fp = dataUrlCacheKey(dataUrlOrPath);
  return objectUrlCache.get(isVideoHint ? `v:${fp}` : fp) || objectUrlCache.get(fp);
}

export function getPlayableMediaUrl(dataUrlOrPath: string, isVideoHint = false): string {
  if (!dataUrlOrPath || !dataUrlOrPath.startsWith('data:')) {
    return dataUrlOrPath;
  }
  const fp = dataUrlCacheKey(dataUrlOrPath);
  const cacheKey = isVideoHint ? `v:${fp}` : fp;
  const existing = objectUrlCache.get(cacheKey);
  if (existing) return existing;

  try {
    const commaIdx = dataUrlOrPath.indexOf(',');
    if (commaIdx === -1) return dataUrlOrPath;
    const header = dataUrlOrPath.slice(5, commaIdx);
    let mimeType = (header.split(';')[0] || '').trim().toLowerCase() || 'application/octet-stream';
    if (isVideoHint && (!mimeType || mimeType === 'application/octet-stream')) {
      mimeType = 'video/mp4';
    }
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
    objectUrlCache.set(fp, url);
    objectUrlCache.set(`v:${fp}`, url);
    return url;
  } catch {
    return dataUrlOrPath;
  }
}

export async function resolvePlayableMediaUrlAsync(
  dataUrlOrPath: string,
  isVideoHint = false
): Promise<string> {
  if (!dataUrlOrPath || !dataUrlOrPath.startsWith('data:')) {
    return dataUrlOrPath;
  }
  const fp = dataUrlCacheKey(dataUrlOrPath);
  const cacheKey = isVideoHint ? `v:${fp}` : fp;
  const existing = objectUrlCache.get(cacheKey);
  if (existing) return existing;

  // Prefer native C++ fetch(dataUrl) decoding to avoid JS atob() OOM crashes on Firefox Android
  try {
    const res = await fetch(dataUrlOrPath);
    if (res.ok) {
      let blob = await res.blob();
      if (isVideoHint && (!blob.type || blob.type === 'application/octet-stream')) {
        blob = new Blob([blob], { type: 'video/mp4' });
      }
      if (blob.size > 0) {
        const url = URL.createObjectURL(blob);
        objectUrlCache.set(fp, url);
        objectUrlCache.set(`v:${fp}`, url);
        return url;
      }
    }
  } catch {
    // Fall back to synchronous decoder below
  }

  return getPlayableMediaUrl(dataUrlOrPath, isVideoHint);
}

export async function getPlayableBlobUrlWithMime(
  dataUrlOrPath: string,
  mimeOverride?: string
): Promise<string | null> {
  if (!dataUrlOrPath) return null;
  if (!dataUrlOrPath.startsWith('data:') && !dataUrlOrPath.startsWith('blob:')) {
    return null;
  }
  try {
    const res = await fetch(dataUrlOrPath);
    if (!res.ok) return null;
    const rawBlob = await res.blob();
    if (!rawBlob || rawBlob.size <= 0) return null;
    const detectedType = (rawBlob.type || '').trim().toLowerCase();
    const resolvedMime =
      mimeOverride ||
      (detectedType.includes('webm') ? 'video/mp4' : detectedType.includes('mp4') ? 'video/webm' : 'video/mp4');
    const altKey = `mime:${resolvedMime}:${dataUrlCacheKey(dataUrlOrPath)}`;
    const cached = objectUrlCache.get(altKey);
    if (cached) return cached;
    const retyped = new Blob([rawBlob], { type: resolvedMime });
    const url = URL.createObjectURL(retyped);
    objectUrlCache.set(altKey, url);
    return url;
  } catch {
    return null;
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

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    const metrics = analyzeCanvasLuma(ctx, w, h);
    if (metrics.isBlack && metrics.maxLuma === 0) {
      return lastResult;
    }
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

let videoCaptureQueue: Promise<void> = Promise.resolve();

function enqueueVideoCapture<T>(task: () => Promise<T>): Promise<T> {
  const run = videoCaptureQueue.then(task, task);
  videoCaptureQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export async function captureThumbnailAndDuration(
  mediaSource: string,
  cacheKey?: string,
  isImageHint = false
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

  if (mediaSource.startsWith('data:image') || (isImageHint && mediaSource.startsWith('blob:'))) {
    const thumb = await new Promise<string | undefined>((resolve) => {
      let done = false;
      const finish = (val: string | undefined) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        resolve(val);
      };
      const timer = window.setTimeout(() => finish(undefined), 3000);
      const img = new Image();
      img.onload = () => {
        try {
          const encoded = encodeCanvasUnderLimit(img, img.width || 1, img.height || 1);
          if (encoded.dataUrl) {
            thumbnailCache.set(effectiveKey, encoded.dataUrl);
            verifiedThumbCache.set(thumbKey(encoded.dataUrl), !encoded.isBlack);
          }
          finish(encoded.dataUrl);
        } catch {
          finish(undefined);
        }
      };
      img.onerror = () => finish(undefined);
      img.src = mediaSource;
    });
    return { thumbnailDataUrl: thumb };
  }

  const playable = getPlayableMediaUrl(mediaSource);

  // Serialize video decoding globally so at most 1 temporary <video> element exists (prevents GeckoView SurfaceTexture leaks)
  return enqueueVideoCapture(async () => {
    const rechecked = thumbnailCache.get(effectiveKey);
    if (rechecked && !isThumbKnownBroken(rechecked) && !mediaSource.startsWith('data:video')) {
      return { thumbnailDataUrl: rechecked };
    }

    return new Promise<{ thumbnailDataUrl?: string; durationSeconds?: number }>((resolve) => {
      // Keep inside viewport bounds so GeckoView/WebRender and Safari iOS do not cull the video compositor surface
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText =
        'position:fixed;left:0;top:0;width:64px;height:64px;opacity:0.004;pointer-events:none;overflow:hidden;z-index:-9999;';

      const video = document.createElement('video');
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.style.cssText = 'width:64px;height:64px;object-fit:cover;display:block;';
      // Only set crossOrigin for external http(s) URLs; never on blob:/data:/same-origin
      if (
        (playable.startsWith('http://') || playable.startsWith('https://')) &&
        typeof window !== 'undefined' &&
        !playable.startsWith(window.location.origin)
      ) {
        video.crossOrigin = 'anonymous';
      }

      host.appendChild(video);
      document.body.appendChild(host);

      let finished = false;
      let bestCandidate: { dataUrl?: string; avgLuma: number; isBlack: boolean } | null = null;
      let extractionStarted = false;
      let kickTimer = 0;

      const cleanup = () => {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          // Ignore cleanup errors
        }
        try {
          host.remove();
        } catch {
          // Ignore DOM removal errors
        }
      };

      const finish = (thumb?: string, dur?: number) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(overallTimer);
        if (kickTimer) window.clearTimeout(kickTimer);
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
      }, 4500);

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
          }, 850);
          video.addEventListener('seeked', onSeeked);
          try {
            video.currentTime = Math.max(0, sec);
          } catch {
            onSeeked();
          }
        });

      const tryPlayPulse = async (): Promise<{
        dataUrl?: string;
        avgLuma: number;
        maxLuma: number;
        isBlack: boolean;
      } | null> => {
        if (finished) return null;
        try {
          video.muted = true;
          const playPromise = video.play();
          if (playPromise && typeof playPromise.then === 'function') {
            await Promise.race([
              playPromise.catch(() => undefined),
              new Promise<void>((res) => window.setTimeout(res, 750)),
            ]);
          }
          await waitAnimationFrames(video, 3);
          const pulsed = await drawFrame();
          try {
            video.pause();
          } catch {
            // Ignore pause error
          }
          return pulsed;
        } catch {
          return null;
        }
      };

      const extractBestFrame = async () => {
        if (finished) return;
        const dur = video.duration;
        const seekableEnd =
          video.seekable && video.seekable.length > 0 ? video.seekable.end(0) : 0;
        const safeDur =
          Number.isFinite(dur) && dur > 0
            ? dur
            : Number.isFinite(seekableEnd) && seekableEnd > 0
              ? seekableEnd
              : 0;

        const seekTargets =
          safeDur > 1.5
            ? [
                Math.min(1.0, safeDur * 0.2),
                Math.min(2.5, safeDur * 0.45),
                Math.min(0.4, safeDur * 0.1),
                0.05,
                safeDur * 0.72,
              ]
            : safeDur > 0.25
              ? [safeDur * 0.35, safeDur * 0.65, 0.05]
              : [0, 0.4];

        let attemptedPulse = false;

        for (const targetTime of seekTargets) {
          if (finished) return;
          if (safeDur > 0.1 || targetTime > 0) {
            await seekTo(targetTime);
          }
          await waitAnimationFrames(video, 2);

          let measured = await drawFrame();
          if ((!measured?.dataUrl || measured.isBlack) && !attemptedPulse) {
            attemptedPulse = true;
            const pulsed = await tryPlayPulse();
            if (pulsed?.dataUrl && (!measured || pulsed.avgLuma >= measured.avgLuma)) {
              measured = pulsed;
            }
          }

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

        if (!attemptedPulse && !finished) {
          const pulsed = await tryPlayPulse();
          if (pulsed?.dataUrl && (!bestCandidate || pulsed.avgLuma > bestCandidate.avgLuma)) {
            bestCandidate = pulsed;
          }
        }

        finish(
          bestCandidate && !bestCandidate.isBlack ? bestCandidate.dataUrl : undefined,
          dur
        );
      };

      const startOnce = () => {
        if (extractionStarted || finished) return;
        extractionStarted = true;
        if (kickTimer) window.clearTimeout(kickTimer);
        void extractBestFrame();
      };

      video.addEventListener('loadeddata', startOnce, { once: true });
      video.addEventListener('canplay', startOnce, { once: true });
      video.addEventListener('error', () => {
        finish(undefined, undefined);
      });

      // GeckoView / mobile browsers occasionally hold off decoding frame 0 until play() is nudged
      kickTimer = window.setTimeout(() => {
        if (!extractionStarted && !finished) {
          try {
            video.play().catch(() => {});
          } catch {
            // Ignore autoplay rejection
          }
        }
      }, 1100);

      video.src = playable;
      try {
        video.load();
      } catch {
        // Ignore load error
      }
      if (video.readyState >= 2) {
        startOnce();
      }
    });
  });
}

export function ensureThumbnailForSource(
  mediaSource: string,
  cacheKey: string
): Promise<string | undefined> {
  if (!mediaSource) return Promise.resolve(undefined);
  const existing = thumbnailCache.get(cacheKey);
  if (existing && !isThumbKnownBroken(existing)) return Promise.resolve(existing);

  const pending = pendingCaptures.get(cacheKey);
  if (pending) return pending;

  const task = (async () => {
    const res = await captureThumbnailAndDuration(mediaSource, cacheKey);
    if (res.thumbnailDataUrl && !(await isImageDataUrlBlack(res.thumbnailDataUrl))) {
      emitCapturedThumbnail(cacheKey, res.thumbnailDataUrl, res.durationSeconds);
      return res.thumbnailDataUrl;
    }
    return undefined;
  })().finally(() => {
    pendingCaptures.delete(cacheKey);
  });

  pendingCaptures.set(cacheKey, task);
  return task;
}
