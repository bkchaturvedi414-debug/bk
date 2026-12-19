import { emitCapturedThumbnail, isImageDataUrlBlack } from './mediaThumbnail';

export interface VideoCompressionResult {
  blob: Blob;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
  thumbnailDataUrl?: string;
  durationSeconds?: number;
}

const COMPRESS_TRIGGER_BYTES = 1.8 * 1024 * 1024;
const TARGET_OUTPUT_BYTES = 1.65 * 1024 * 1024;

function pickSupportedRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Android|Firefox|Fennec/i.test(ua);
  const candidates = isSafari
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ]
    : [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp8',
        'video/webm;codecs=vp9,opus',
        'video/webm',
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
      ];

  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore probe error
    }
  }
  return '';
}

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function captureCanvasThumb(canvas: HTMLCanvasElement): { dataUrl?: string; maxLuma: number } {
  try {
    const scale = Math.min(1, 320 / Math.max(canvas.width || 1, canvas.height || 1));
    const tw = Math.max(1, Math.round(canvas.width * scale));
    const th = Math.max(1, Math.round(canvas.height * scale));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = tw;
    thumbCanvas.height = th;
    const tctx = thumbCanvas.getContext('2d');
    if (!tctx) return { maxLuma: 0 };
    tctx.drawImage(canvas, 0, 0, tw, th);
    const data = tctx.getImageData(0, 0, tw, th).data;
    let maxLuma = 0;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (luma > maxLuma) maxLuma = luma;
      sum += luma;
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    if (maxLuma < 12 && avg < 4) return { maxLuma };
    return { dataUrl: thumbCanvas.toDataURL('image/jpeg', 0.72), maxLuma };
  } catch {
    return { maxLuma: 0 };
  }
}

/**
 * Automatically shrinks large phone videos on-device (480p–540p, VP8/MP4) so they:
 *  - finish uploading in a few seconds instead of stalling mobile networks,
 *  - never OOM Firefox Android during base64/blob playback, and
 *  - capture a real non-black JPEG thumbnail directly from the decoded frame.
 * Always falls back safely to the original Blob if compression fails or doesn't save space.
 */
export async function compressVideoIfNeeded(
  inputBlob: Blob,
  cacheKey?: string,
  onProgress?: (pct: number) => void
): Promise<VideoCompressionResult> {
  const originalBytes = inputBlob.size;
  const passthrough: VideoCompressionResult = {
    blob: inputBlob,
    compressed: false,
    originalBytes,
    finalBytes: originalBytes,
  };

  if (
    typeof document === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    originalBytes <= COMPRESS_TRIGGER_BYTES
  ) {
    return passthrough;
  }

  const chosenMime = pickSupportedRecorderMime();
  if (chosenMime === null) {
    return passthrough;
  }

  const tempUrl = URL.createObjectURL(inputBlob);
  // Mount inside viewport at opacity 0.004 so GeckoView/WebRender decodes every frame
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
  host.appendChild(video);
  document.body.appendChild(host);

  let rafId = 0;
  let overallTimer = 0;
  let drawInterval = 0;
  let canvasStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let capturedThumb: string | undefined;
  let bestThumbLuma = 0;
  let videoDuration = 0;

  const stopStreamTracks = (s: MediaStream | null) => {
    if (!s) return;
    for (const track of s.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    }
  };

  try {
    const metadataReady = await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(ok);
      };
      const timer = window.setTimeout(() => done(false), 6000);
      video.addEventListener('loadeddata', () => done(true), { once: true });
      video.addEventListener('canplay', () => done(true), { once: true });
      video.addEventListener('error', () => done(false), { once: true });
      video.src = tempUrl;
      try {
        video.load();
      } catch {
        done(false);
      }
    });

    if (!metadataReady || !video.videoWidth || !video.videoHeight) {
      return passthrough;
    }

    videoDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    // Skip ultra-long videos (> 90s) to avoid holding the user's phone waiting for realtime re-encode
    if (videoDuration > 90) {
      return {
        ...passthrough,
        durationSeconds: Math.max(1, Math.round(videoDuration)),
      };
    }

    const maxDim = originalBytes > 6 * 1024 * 1024 ? 480 : 540;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const outW = makeEven(video.videoWidth * scale);
    const outH = makeEven(video.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') {
      return passthrough;
    }

    const targetDur = Math.max(5, videoDuration || 15);
    const rawBps = Math.round((TARGET_OUTPUT_BYTES * 8) / targetDur) - 64_000;
    const videoBitsPerSecond = Math.max(300_000, Math.min(820_000, rawBps));

    canvasStream = canvas.captureStream(24);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Preserve audio when the browser supports captureStream() on the media element
    try {
      const capFn = (
        video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        }
      ).captureStream ||
        (
          video as HTMLVideoElement & {
            mozCaptureStream?: () => MediaStream;
          }
        ).mozCaptureStream;
      if (typeof capFn === 'function') {
        const audioStream = capFn.call(video);
        for (const at of audioStream.getAudioTracks()) {
          combinedTracks.push(at);
        }
      }
    } catch {
      // Proceed video-only if audio track capture is blocked
    }

    const combinedStream = new MediaStream(combinedTracks);
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond,
      ...(chosenMime ? { mimeType: chosenMime } : {}),
    };

    try {
      recorder = new MediaRecorder(combinedStream, recorderOptions);
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }

    const chunks: Blob[] = [];
    let stopResolved = false;

    const recordedBlob = await new Promise<Blob | null>((resolve) => {
      const finishRecording = (blob: Blob | null) => {
        if (stopResolved) return;
        stopResolved = true;
        window.clearTimeout(overallTimer);
        if (drawInterval) window.clearInterval(drawInterval);
        if (rafId) window.cancelAnimationFrame(rafId);
        resolve(blob);
      };

      const maxWaitMs = Math.min(48_000, Math.max(15_000, Math.round(targetDur * 1850)));
      overallTimer = window.setTimeout(() => {
        try {
          if (recorder && recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            finishRecording(null);
          }
        } catch {
          finishRecording(null);
        }
      }, maxWaitMs);

      recorder!.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };
      recorder!.onerror = () => finishRecording(null);
      recorder!.onstop = () => {
        if (chunks.length === 0) {
          finishRecording(null);
          return;
        }
        const outMime = (
          recorder?.mimeType ||
          chosenMime ||
          'video/webm'
        ).split(';')[0];
        finishRecording(new Blob(chunks, { type: outMime || 'video/webm' }));
      };

      let lastPct = -1;
      let frameCount = 0;

      const drawTick = () => {
        if (stopResolved) return;
        try {
          ctx.drawImage(video, 0, 0, outW, outH);
          frameCount++;
          if (
            frameCount === 4 ||
            frameCount === 18 ||
            (video.currentTime > 0.6 && video.currentTime < 1.8 && bestThumbLuma < 35)
          ) {
            const snap = captureCanvasThumb(canvas);
            if (snap.dataUrl && snap.maxLuma > bestThumbLuma) {
              bestThumbLuma = snap.maxLuma;
              capturedThumb = snap.dataUrl;
            }
          }
        } catch {
          // Ignore transient draw frame error
        }

        if (videoDuration > 0 && onProgress) {
          const pct = Math.min(99, Math.max(1, Math.round((video.currentTime / videoDuration) * 100)));
          if (pct !== lastPct) {
            lastPct = pct;
            onProgress(pct);
          }
        }

        if (video.ended) {
          try {
            if (recorder && recorder.state !== 'inactive') {
              recorder.stop();
            }
          } catch {
            finishRecording(null);
          }
          return;
        }
        rafId = window.requestAnimationFrame(drawTick);
      };

      video.addEventListener(
        'ended',
        () => {
          try {
            if (recorder && recorder.state !== 'inactive') {
              recorder.stop();
            }
          } catch {
            finishRecording(null);
          }
        },
        { once: true }
      );

      try {
        video.currentTime = 0;
      } catch {
        // Start from wherever decoded
      }

      // Draw initial frame before starting recorder so frame 0 isn't blank
      try {
        ctx.drawImage(video, 0, 0, outW, outH);
      } catch {
        // Ignore initial draw error
      }

      recorder!.start(300);
      onProgress?.(2);

      // Keep frames flowing even when a mobile tab drops rAF rate slightly
      drawInterval = window.setInterval(() => {
        if (!stopResolved && !video.paused && !video.ended) {
          try {
            ctx.drawImage(video, 0, 0, outW, outH);
          } catch {
            // Ignore draw error
          }
        }
      }, 45);

      video.muted = true;
      void video
        .play()
        .then(() => {
          drawTick();
        })
        .catch(() => {
          finishRecording(null);
        });
    });

    if (capturedThumb && cacheKey && !(await isImageDataUrlBlack(capturedThumb))) {
      emitCapturedThumbnail(
        cacheKey,
        capturedThumb,
        videoDuration > 0 ? Math.max(1, Math.round(videoDuration)) : undefined
      );
    }

    if (
      recordedBlob &&
      recordedBlob.size > 16_000 &&
      recordedBlob.size < originalBytes * 0.9
    ) {
      onProgress?.(100);
      return {
        blob: recordedBlob,
        compressed: true,
        originalBytes,
        finalBytes: recordedBlob.size,
        thumbnailDataUrl: capturedThumb,
        durationSeconds: videoDuration > 0 ? Math.max(1, Math.round(videoDuration)) : undefined,
      };
    }

    return {
      ...passthrough,
      thumbnailDataUrl: capturedThumb,
      durationSeconds: videoDuration > 0 ? Math.max(1, Math.round(videoDuration)) : undefined,
    };
  } catch {
    return passthrough;
  } finally {
    if (rafId) window.cancelAnimationFrame(rafId);
    if (drawInterval) window.clearInterval(drawInterval);
    if (overallTimer) window.clearTimeout(overallTimer);
    try {
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch {
      // Ignore stop errors
    }
    stopStreamTracks(canvasStream);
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
    try {
      URL.revokeObjectURL(tempUrl);
    } catch {
      // Ignore revoke errors
    }
  }
}
