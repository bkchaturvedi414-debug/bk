import {
  emitCapturedThumbnail,
  isFirefoxAndroidBrowser,
  isImageDataUrlBlack,
} from './mediaThumbnail';

export interface VideoCompressionResult {
  blob: Blob;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
  thumbnailDataUrl?: string;
  durationSeconds?: number;
}

const COMPRESS_TRIGGER_BYTES = 21.5 * 1024 * 1024;
const TARGET_OUTPUT_BYTES = 18 * 1024 * 1024;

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

function sampleCanvasLuma(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): { avgLuma: number; maxLuma: number; isBlack: boolean } {
  try {
    const sw = Math.max(1, w);
    const sh = Math.max(1, h);
    const data = ctx.getImageData(0, 0, sw, sh).data;
    const stepX = sw <= 32 ? 1 : Math.max(1, Math.floor(sw / 18));
    const stepY = sh <= 32 ? 1 : Math.max(1, Math.floor(sh / 18));
    let sum = 0;
    let count = 0;
    let maxLuma = 0;
    let opaqueCount = 0;

    for (let y = 0; y < sh; y += stepY) {
      for (let x = 0; x < sw; x += stepX) {
        const idx = (y * sw + x) * 4;
        if (data[idx + 3] > 16) opaqueCount++;
        const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (luma > maxLuma) maxLuma = luma;
        sum += luma;
        count++;
      }
    }

    if (opaqueCount === 0) {
      return { avgLuma: 0, maxLuma: 0, isBlack: true };
    }
    const avgLuma = count > 0 ? sum / count : 0;
    const isBlack = maxLuma < 14 && avgLuma < 5;
    return { avgLuma, maxLuma, isBlack };
  } catch {
    return { avgLuma: 0, maxLuma: 0, isBlack: true };
  }
}

function captureCanvasThumb(
  canvas: HTMLCanvasElement
): { dataUrl?: string; maxLuma: number; isBlack: boolean } {
  try {
    const scale = Math.min(1, 320 / Math.max(canvas.width || 1, canvas.height || 1));
    const tw = Math.max(1, Math.round(canvas.width * scale));
    const th = Math.max(1, Math.round(canvas.height * scale));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = tw;
    thumbCanvas.height = th;
    const tctx = thumbCanvas.getContext('2d');
    if (!tctx) return { maxLuma: 0, isBlack: true };
    tctx.drawImage(canvas, 0, 0, tw, th);
    const metrics = sampleCanvasLuma(tctx, tw, th);
    if (metrics.isBlack) return { maxLuma: metrics.maxLuma, isBlack: true };
    return {
      dataUrl: thumbCanvas.toDataURL('image/jpeg', 0.72),
      maxLuma: metrics.maxLuma,
      isBlack: false,
    };
  } catch {
    return { maxLuma: 0, isBlack: true };
  }
}

/**
 * Decodes a real frame from the finished compressed Blob to guarantee it is NOT
 * a solid-black/blank MediaRecorder output before we ever replace the user's video.
 */
async function verifyVideoBlobNotBlack(blob: Blob): Promise<boolean> {
  if (typeof document === 'undefined' || !blob || blob.size <= 0) return false;
  const url = URL.createObjectURL(blob);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    'position:fixed;left:0;top:0;width:48px;height:48px;opacity:0.004;pointer-events:none;overflow:hidden;z-index:-9999;';
  const v = document.createElement('video');
  v.muted = true;
  v.defaultMuted = true;
  v.playsInline = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.preload = 'auto';
  v.style.cssText = 'width:48px;height:48px;object-fit:cover;display:block;';
  host.appendChild(v);
  document.body.appendChild(host);

  try {
    return await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        resolve(ok);
      };
      const timer = window.setTimeout(() => finish(false), 3500);

      const checkFrame = (): boolean => {
        try {
          if (!v.videoWidth || !v.videoHeight) return false;
          const c = document.createElement('canvas');
          c.width = 48;
          c.height = 48;
          const ctx = c.getContext('2d');
          if (!ctx) return false;
          ctx.drawImage(v, 0, 0, 48, 48);
          const m = sampleCanvasLuma(ctx, 48, 48);
          return !m.isBlack;
        } catch {
          return false;
        }
      };

      const probe = async () => {
        if (done) return;
        if (checkFrame()) {
          finish(true);
          return;
        }
        try {
          const target =
            Number.isFinite(v.duration) && v.duration > 0.6
              ? Math.min(0.8, v.duration * 0.25)
              : 0.2;
          v.currentTime = target;
          await new Promise<void>((res) => {
            const t = window.setTimeout(res, 650);
            v.addEventListener(
              'seeked',
              () => {
                window.clearTimeout(t);
                res();
              },
              { once: true }
            );
          });
        } catch {
          // Proceed to final check
        }
        if (checkFrame()) {
          finish(true);
          return;
        }
        try {
          await v.play();
          await new Promise<void>((res) => window.setTimeout(res, 220));
          v.pause();
        } catch {
          // Ignore autoplay refusal
        }
        finish(checkFrame());
      };

      v.addEventListener('loadeddata', () => void probe(), { once: true });
      v.addEventListener('canplay', () => void probe(), { once: true });
      v.addEventListener('error', () => finish(false), { once: true });
      v.src = url;
      try {
        v.load();
      } catch {
        finish(false);
      }
    });
  } finally {
    try {
      v.pause();
      v.removeAttribute('src');
      v.load();
    } catch {
      // Ignore cleanup errors
    }
    try {
      host.remove();
    } catch {
      // Ignore DOM removal errors
    }
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }
}

/**
 * Automatically shrinks large phone videos on-device (480p–540p, VP8/MP4) when the
 * browser can reliably encode real non-black frames.
 * Skips canvas re-encoding on Firefox Android (GeckoView produces black WebM outputs)
 * and always verifies non-black pixels both before recording and on the final Blob.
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
    isFirefoxAndroidBrowser() ||
    originalBytes <= COMPRESS_TRIGGER_BYTES
  ) {
    return passthrough;
  }

  const chosenMime = pickSupportedRecorderMime();
  if (chosenMime === null) {
    return passthrough;
  }

  const tempUrl = URL.createObjectURL(inputBlob);
  // Mount inside viewport at opacity 0.004 so browsers actively decode every frame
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
  let nonBlackFrameCount = 0;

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

    // Confirm this browser can actually paint non-black decoded pixels onto canvas before recording
    const canPaintRealPixels = await (async (): Promise<boolean> => {
      try {
        video.muted = true;
        await video.play();
      } catch {
        return false;
      }
      const deadline = Date.now() + 1800;
      let goodChecks = 0;
      while (Date.now() < deadline) {
        try {
          ctx.drawImage(video, 0, 0, outW, outH);
          const check = sampleCanvasLuma(ctx, outW, outH);
          if (!check.isBlack) {
            goodChecks++;
            if (goodChecks >= 2) {
              const snap = captureCanvasThumb(canvas);
              if (snap.dataUrl && !snap.isBlack && snap.maxLuma > bestThumbLuma) {
                bestThumbLuma = snap.maxLuma;
                capturedThumb = snap.dataUrl;
              }
              return true;
            }
          }
        } catch {
          // Wait for next frame
        }
        await new Promise<void>((res) => window.setTimeout(res, 90));
      }
      return false;
    })();

    if (!canPaintRealPixels) {
      return {
        ...passthrough,
        durationSeconds: videoDuration > 0 ? Math.max(1, Math.round(videoDuration)) : undefined,
      };
    }

    // Reset back to frame 0 cleanly for recording
    try {
      video.pause();
      video.currentTime = 0;
      await new Promise<void>((res) => {
        const t = window.setTimeout(res, 500);
        video.addEventListener(
          'seeked',
          () => {
            window.clearTimeout(t);
            res();
          },
          { once: true }
        );
      });
    } catch {
      // Proceed from current position
    }

    const targetDur = Math.max(5, videoDuration || 15);
    const rawBps = Math.round((TARGET_OUTPUT_BYTES * 8) / targetDur) - 64_000;
    const videoBitsPerSecond = Math.max(300_000, Math.min(820_000, rawBps));

    canvasStream = canvas.captureStream(24);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    try {
      const capFn =
        (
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
        const outMime = (recorder?.mimeType || chosenMime || 'video/webm').split(';')[0];
        finishRecording(new Blob(chunks, { type: outMime || 'video/webm' }));
      };

      let lastPct = -1;
      let frameCount = 0;

      const drawAndSample = () => {
        ctx.drawImage(video, 0, 0, outW, outH);
        frameCount++;
        // Sample infrequently to avoid GPU->CPU readback stalls that desync audio ahead of video
        if (frameCount <= 3 || frameCount % 30 === 0) {
          const check = sampleCanvasLuma(ctx, outW, outH);
          if (!check.isBlack) {
            nonBlackFrameCount++;
          }
        }
        if (
          frameCount === 4 ||
          (video.currentTime > 0.6 && video.currentTime < 1.8 && bestThumbLuma < 35)
        ) {
          const snap = captureCanvasThumb(canvas);
          if (snap.dataUrl && !snap.isBlack && snap.maxLuma > bestThumbLuma) {
            bestThumbLuma = snap.maxLuma;
            capturedThumb = snap.dataUrl;
          }
        }
      };

      const drawTick = () => {
        if (stopResolved) return;
        try {
          drawAndSample();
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

      // Paint initial frame and verify before starting recorder
      try {
        ctx.drawImage(video, 0, 0, outW, outH);
        if (!sampleCanvasLuma(ctx, outW, outH).isBlack) {
          nonBlackFrameCount++;
        }
      } catch {
        // Ignore initial draw error
      }

      recorder!.start(300);
      onProgress?.(2);

      drawInterval = window.setInterval(() => {
        if (!stopResolved && !video.paused && !video.ended) {
          try {
            drawAndSample();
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
      nonBlackFrameCount >= 3 &&
      recordedBlob.size > 24_000 &&
      recordedBlob.size < originalBytes * 0.9
    ) {
      const outputIsRealVideo = await verifyVideoBlobNotBlack(recordedBlob);
      if (outputIsRealVideo) {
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
