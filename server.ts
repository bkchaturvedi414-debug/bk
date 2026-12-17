import 'dotenv/config';
import { execFile } from 'child_process';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

const DATE_PRESET_MAP: Record<string, string> = {
  today: 'today',
  yesterday: 'yesterday',
  last_7_days: 'last_7d',
  last_30_days: 'last_30d',
  this_week: 'this_week_sun_today',
  this_month: 'this_month',
  maximum: 'maximum',
};

function getMetaToken(): string | null {
  const token = process.env.META_ACCESS_TOKEN?.trim();
  return token && token.length > 0 ? token : null;
}

async function metaGraphFetch(endpoint: string, options?: RequestInit) {
  const token = getMetaToken();
  if (!token) {
    throw new Error('META_ACCESS_TOKEN is not configured on the server.');
  }
  const url = `${GRAPH_BASE}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const payload = await response.json();
  if (!response.ok) {
    const errMsg = payload?.error?.message || `Meta Graph API HTTP ${response.status}`;
    throw new Error(errMsg);
  }
  return payload;
}

const WORKSPACE_FILE = path.resolve(__dirname, '.workspace-data.json');
const MEDIA_DIR = path.resolve(__dirname, '.workspace-media');
const inFlightServerThumbs = new Map<
  string,
  Promise<{ thumbnailDataUrl?: string; durationSeconds?: number } | null>
>();

function cleanupStaleTempMedia() {
  try {
    if (!fs.existsSync(MEDIA_DIR)) return;
    for (const file of fs.readdirSync(MEDIA_DIR)) {
      if (file.includes('.tmp.') || file.endsWith('.part')) {
        try {
          fs.unlinkSync(path.join(MEDIA_DIR, file));
        } catch {
          // Ignore temp cleanup failure
        }
      }
    }
  } catch {
    // Ignore dir scan error
  }
}

async function optimizeVideoForPlaybackAndCloud(
  safeId: string,
  dataUrl: string
): Promise<string | undefined> {
  if (!safeId || !dataUrl.startsWith('data:video')) return undefined;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return undefined;

  const buf = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
  const header = dataUrl.slice(5, commaIdx);
  const mimeType = header.split(';')[0] || 'video/mp4';
  const ext = mimeType.includes('webm')
    ? 'webm'
    : mimeType.includes('quicktime')
      ? 'mov'
      : 'mp4';

  const ts = Date.now();
  const tmpIn = path.join(MEDIA_DIR, `${safeId}.${ts}.optin.tmp.${ext}`);
  const tmpOut = path.join(MEDIA_DIR, `${safeId}.${ts}.optout.tmp.mp4`);

  try {
    fs.writeFileSync(tmpIn, buf);

    let codec = '';
    let pixFmt = '';
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=codec_name,pix_fmt',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          tmpIn,
        ],
        { timeout: 6000 }
      );
      const lines = stdout.trim().split(/\r?\n/);
      codec = (lines[0] || '').trim().toLowerCase();
      pixFmt = (lines[1] || '').trim().toLowerCase();
    } catch {
      // Probe failure: optimize if large
    }

    const needsCloudSizeShrink = dataUrl.length > 12_000_000 || buf.length > 9_000_000;
    const needsCodecCompat =
      (codec && codec !== 'h264') || (pixFmt && pixFmt !== 'yuv420p') || mimeType !== 'video/mp4';

    if (!needsCloudSizeShrink && !needsCodecCompat) {
      return undefined;
    }

    const transcode = async (maxDim: number, crf: string, audioBitrate = '96k') => {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          tmpIn,
          '-c:v',
          'libx264',
          '-profile:v',
          'baseline',
          '-level',
          '3.1',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'veryfast',
          '-crf',
          crf,
          '-vf',
          `scale='min(${maxDim},iw)':-2`,
          '-c:a',
          'aac',
          '-b:a',
          audioBitrate,
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          tmpOut,
        ],
        { timeout: 45000 }
      );
    };

    await transcode(720, '27', '96k');

    if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 15_000_000) {
      await transcode(540, '31', '64k');
    }

    if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 18_000_000) {
      await transcode(480, '35', '48k');
    }

    if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 0) {
      const outBuf = fs.readFileSync(tmpOut);
      if (outBuf.length <= 21_500_000 && (needsCodecCompat || outBuf.length < buf.length)) {
        const optimizedDataUrl = `data:video/mp4;base64,${outBuf.toString('base64')}`;
        const mediaFile = path.join(MEDIA_DIR, `${safeId}.txt`);
        fs.writeFileSync(mediaFile, optimizedDataUrl, 'utf-8');
        return optimizedDataUrl;
      }
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    try {
      if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
    } catch {
      // Ignore cleanup
    }
    try {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } catch {
      // Ignore cleanup
    }
  }
}

async function extractMediaThumbnail(
  safeId: string
): Promise<{ thumbnailDataUrl?: string; durationSeconds?: number } | null> {
  if (!safeId) return null;
  const thumbCacheFile = path.join(MEDIA_DIR, `${safeId}.thumb.json`);
  try {
    if (fs.existsSync(thumbCacheFile)) {
      const cached = JSON.parse(fs.readFileSync(thumbCacheFile, 'utf-8')) as {
        thumbnailDataUrl?: string;
        durationSeconds?: number;
      };
      if (cached?.thumbnailDataUrl?.startsWith('data:image')) {
        return cached;
      }
    }
  } catch {
    // Regenerate if cache is unreadable
  }

  const existing = inFlightServerThumbs.get(safeId);
  if (existing) return existing;

  const task = (async () => {
    const mediaFile = path.join(MEDIA_DIR, `${safeId}.txt`);
    if (!fs.existsSync(mediaFile)) return null;

    const dataUrl = fs.readFileSync(mediaFile, 'utf-8');
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;

    const header = dataUrl.slice(5, commaIdx);
    const mimeType = header.split(';')[0] || 'application/octet-stream';
    if (mimeType.startsWith('image/')) {
      return { thumbnailDataUrl: dataUrl };
    }
    if (!mimeType.startsWith('video/')) {
      return null;
    }

    const ext = mimeType.includes('webm')
      ? 'webm'
      : mimeType.includes('quicktime')
        ? 'mov'
        : 'mp4';
    const tmpVid = path.join(MEDIA_DIR, `${safeId}.${Date.now()}.tmp.${ext}`);
    const tmpJpg = path.join(MEDIA_DIR, `${safeId}.${Date.now()}.tmp.jpg`);

    try {
      const buf = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
      fs.writeFileSync(tmpVid, buf);

      let durationSeconds: number | undefined;
      try {
        const { stdout } = await execFileAsync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            tmpVid,
          ],
          { timeout: 6000 }
        );
        const parsed = parseFloat(stdout.trim());
        if (Number.isFinite(parsed) && parsed > 0) {
          durationSeconds = Math.max(1, Math.round(parsed));
        }
      } catch {
        // Duration is optional
      }

      const runFfmpeg = async (vf: string, seekArgs: string[]) => {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            ...seekArgs,
            '-i',
            tmpVid,
            '-vf',
            vf,
            '-frames:v',
            '1',
            '-q:v',
            '4',
            '-f',
            'image2',
            tmpJpg,
          ],
          { timeout: 10000 }
        );
      };

      try {
        await runFfmpeg("thumbnail=30,scale='min(320,iw)':-2", []);
      } catch {
        // Fallback for ultra-short videos or codecs where thumbnail filter fails
      }

      if (!fs.existsSync(tmpJpg) || fs.statSync(tmpJpg).size === 0) {
        try {
          await runFfmpeg("scale='min(320,iw)':-2", ['-ss', '0.3']);
        } catch {
          await runFfmpeg("scale='min(320,iw)':-2", []);
        }
      }

      if (fs.existsSync(tmpJpg) && fs.statSync(tmpJpg).size > 0) {
        const jpgBuf = fs.readFileSync(tmpJpg);
        const thumbnailDataUrl = `data:image/jpeg;base64,${jpgBuf.toString('base64')}`;
        const result = { thumbnailDataUrl, durationSeconds };
        try {
          fs.writeFileSync(thumbCacheFile, JSON.stringify(result), 'utf-8');
        } catch {
          // Non-fatal cache error
        }
        return result;
      }

      return durationSeconds ? { durationSeconds } : null;
    } catch {
      return null;
    } finally {
      try {
        if (fs.existsSync(tmpVid)) fs.unlinkSync(tmpVid);
      } catch {
        // Ignore temp cleanup
      }
      try {
        if (fs.existsSync(tmpJpg)) fs.unlinkSync(tmpJpg);
      } catch {
        // Ignore temp cleanup
      }
    }
  })().finally(() => {
    inFlightServerThumbs.delete(safeId);
  });

  inFlightServerThumbs.set(safeId, task);
  return task;
}

async function createServer() {
  cleanupStaleTempMedia();
  const app = express();
  app.use(express.json({ limit: '100mb' }));

  app.get('/api/workspace', (_req, res) => {
    try {
      if (fs.existsSync(WORKSPACE_FILE)) {
        const raw = fs.readFileSync(WORKSPACE_FILE, 'utf-8');
        const data = JSON.parse(raw);
        res.json({ ok: true, workspace: data });
        return;
      }
    } catch {
      // Fallback to empty
    }
    res.json({ ok: true, workspace: null });
  });

  app.post('/api/workspace', (req, res) => {
    try {
      const payload = req.body;
      if (payload && typeof payload === 'object') {
        if (!fs.existsSync(MEDIA_DIR)) {
          fs.mkdirSync(MEDIA_DIR, { recursive: true });
        }
        // Save any inline custom media separately by mediaRefId/id and keep workspace JSON compact
        if (Array.isArray(payload.campaigns)) {
          for (const camp of payload.campaigns) {
            const dataUrl = camp?.creative?.customMediaDataUrl;
            const mediaId = String(camp?.creative?.mediaRefId || camp?.id || '').replace(
              /[^a-zA-Z0-9_-]/g,
              ''
            );
            if (typeof dataUrl === 'string' && dataUrl.length > 0 && mediaId) {
              const mediaFile = path.join(MEDIA_DIR, `${mediaId}.txt`);
              if (!fs.existsSync(mediaFile)) {
                fs.writeFileSync(mediaFile, dataUrl, 'utf-8');
              }
              if (camp.creative) {
                camp.creative.mediaRefId = mediaId;
                if (dataUrl.length > 20000) {
                  delete camp.creative.customMediaDataUrl;
                }
              }
            }
          }
        }
        fs.writeFileSync(WORKSPACE_FILE, JSON.stringify(payload), 'utf-8');
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.post('/api/media/:id', async (req, res) => {
    try {
      const safeId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      if (!safeId || !dataUrl.startsWith('data:')) {
        res.status(400).json({ ok: false });
        return;
      }
      if (!fs.existsSync(MEDIA_DIR)) {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
      }
      const mediaFile = path.join(MEDIA_DIR, `${safeId}.txt`);
      const thumbCacheFile = path.join(MEDIA_DIR, `${safeId}.thumb.json`);
      if (fs.existsSync(thumbCacheFile)) {
        try {
          fs.unlinkSync(thumbCacheFile);
        } catch {
          // Ignore stale thumb cache
        }
      }
      fs.writeFileSync(mediaFile, dataUrl, 'utf-8');
      const optimizedDataUrl = dataUrl.startsWith('data:video')
        ? await optimizeVideoForPlaybackAndCloud(safeId, dataUrl).catch(() => undefined)
        : undefined;
      const thumb = dataUrl.startsWith('data:video')
        ? await extractMediaThumbnail(safeId).catch(() => null)
        : null;
      res.json({
        ok: true,
        id: safeId,
        thumbnailDataUrl: thumb?.thumbnailDataUrl,
        durationSeconds: thumb?.durationSeconds,
        optimizedDataUrl,
      });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.post('/api/media/:id/chunk', async (req, res) => {
    try {
      const safeId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const chunk = typeof req.body?.chunk === 'string' ? req.body.chunk : '';
      const index = Number(req.body?.index ?? -1);
      const total = Number(req.body?.total ?? 0);
      if (!safeId || !chunk || !Number.isInteger(index) || index < 0 || index >= total) {
        res.status(400).json({ ok: false });
        return;
      }
      if (!fs.existsSync(MEDIA_DIR)) {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
      }
      const tempFile = path.join(MEDIA_DIR, `${safeId}.part`);
      if (index === 0) {
        fs.writeFileSync(tempFile, chunk, 'utf-8');
      } else {
        fs.appendFileSync(tempFile, chunk, 'utf-8');
      }
      let thumb: { thumbnailDataUrl?: string; durationSeconds?: number } | null = null;
      let optimizedDataUrl: string | undefined;
      if (index === total - 1) {
        const finalFile = path.join(MEDIA_DIR, `${safeId}.txt`);
        const thumbCacheFile = path.join(MEDIA_DIR, `${safeId}.thumb.json`);
        if (fs.existsSync(thumbCacheFile)) {
          try {
            fs.unlinkSync(thumbCacheFile);
          } catch {
            // Ignore stale thumb cache
          }
        }
        fs.renameSync(tempFile, finalFile);
        const fullDataUrl = fs.readFileSync(finalFile, 'utf-8');
        if (fullDataUrl.startsWith('data:video')) {
          optimizedDataUrl = await optimizeVideoForPlaybackAndCloud(safeId, fullDataUrl).catch(
            () => undefined
          );
        }
        thumb = await extractMediaThumbnail(safeId).catch(() => null);
      }
      res.json({
        ok: true,
        id: safeId,
        index,
        total,
        thumbnailDataUrl: thumb?.thumbnailDataUrl,
        durationSeconds: thumb?.durationSeconds,
        optimizedDataUrl,
      });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.get('/api/media/:id/thumb', async (req, res) => {
    try {
      const safeId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeId) {
        res.status(400).json({ ok: false });
        return;
      }
      const extracted = await extractMediaThumbnail(safeId);
      if (extracted?.thumbnailDataUrl) {
        res.json({ ok: true, ...extracted });
        return;
      }
    } catch {
      // Fall through to 404
    }
    res.status(404).json({ ok: false });
  });

  app.head('/api/media/:id', (req, res) => {
    try {
      const safeId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeId) {
        res.status(400).end();
        return;
      }
      const mediaFile = path.join(MEDIA_DIR, `${safeId}.txt`);
      if (fs.existsSync(mediaFile)) {
        res.status(200).end();
        return;
      }
    } catch {
      // Ignore errors
    }
    res.status(404).end();
  });

  app.get('/api/media/:id', (req, res) => {
    try {
      const safeId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeId) {
        res.status(400).json({ ok: false });
        return;
      }
      const mediaFile = path.join(MEDIA_DIR, `${safeId}.txt`);
      if (fs.existsSync(mediaFile)) {
        const dataUrl = fs.readFileSync(mediaFile, 'utf-8');
        res.json({ ok: true, dataUrl });
        return;
      }
    } catch {
      // Ignore read errors
    }
    res.status(404).json({ ok: false });
  });

  app.get('/api/media/:id/raw', (req, res) => {
    try {
      const safeId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeId) {
        res.status(400).end();
        return;
      }
      const mediaFile = path.join(MEDIA_DIR, `${safeId}.txt`);
      if (!fs.existsSync(mediaFile)) {
        res.status(404).end();
        return;
      }
      const dataUrl = fs.readFileSync(mediaFile, 'utf-8');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        res.status(404).end();
        return;
      }
      const header = dataUrl.slice(5, commaIdx);
      const mimeType = header.split(';')[0] || 'application/octet-stream';
      const buf = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
      const total = buf.length;
      const range = req.headers.range;
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number(match[1]);
          const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
          if (start >= total || start > end) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.send(buf.subarray(start, end + 1));
          return;
        }
      }

      res.setHeader('Content-Length', String(total));
      res.send(buf);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/api/meta/status', (_req, res) => {
    const token = getMetaToken();
    res.json({
      connected: Boolean(token),
      graphVersion: GRAPH_VERSION,
      mode: token ? 'live_meta_api' : 'editable_test_workspace',
    });
  });

  app.get('/api/meta/accounts', async (_req, res) => {
    const token = getMetaToken();
    if (!token) {
      res.json({ connected: false, accounts: [] });
      return;
    }
    try {
      const data = await metaGraphFetch(
        '/me/adaccounts?fields=id,account_id,name,currency,account_status,amount_spent,balance,spend_cap,business_name,business_street,business_state,business_country_code,tax_id&limit=50'
      );
      res.json({ connected: true, accounts: data.data || [] });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch Meta ad accounts';
      res.status(502).json({ connected: false, error: message });
    }
  });

  app.get('/api/meta/accounts/:accountId/campaigns', async (req, res) => {
    const token = getMetaToken();
    if (!token) {
      res.json({ connected: false, campaigns: [] });
      return;
    }
    const { accountId } = req.params;
    const dateKey = String(req.query.datePreset || 'today');
    const datePreset = DATE_PRESET_MAP[dateKey] || 'today';
    const actId = accountId.startsWith('act_') ? accountId : `act_${accountId}`;

    try {
      const fields = [
        'id',
        'name',
        'status',
        'effective_status',
        'objective',
        'daily_budget',
        'lifetime_budget',
        'start_time',
        'stop_time',
        `insights.date_preset(${datePreset}){spend,impressions,reach,clicks,cpc,cpm,ctr,frequency,actions,cost_per_action_type}`,
        'adsets{id,name,status,effective_status,daily_budget,start_time,end_time,optimization_goal,billing_event}',
        'ads{id,name,status,effective_status,creative{id,name,title,body,thumbnail_url,image_url,object_story_spec}}',
      ].join(',');
      const data = await metaGraphFetch(`/${encodeURIComponent(actId)}/campaigns?fields=${encodeURIComponent(fields)}&limit=100`);
      res.json({ connected: true, campaigns: data.data || [] });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch Meta campaigns';
      res.status(502).json({ connected: false, error: message });
    }
  });

  app.get('/api/meta/accounts/:accountId/transactions', async (req, res) => {
    const token = getMetaToken();
    if (!token) {
      res.json({ connected: false, transactions: [] });
      return;
    }
    const { accountId } = req.params;
    const actId = accountId.startsWith('act_') ? accountId : `act_${accountId}`;
    try {
      const data = await metaGraphFetch(
        `/${encodeURIComponent(actId)}/transactions?fields=id,time,status,billing_reason,charge_type,payment_option,provider_amount,amount,tax_amount,account_id&limit=50`
      );
      res.json({ connected: true, transactions: data.data || [] });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch Meta transactions';
      res.status(502).json({ connected: false, error: message });
    }
  });

  app.post('/api/meta/campaigns/:campaignId/status', async (req, res) => {
    const token = getMetaToken();
    if (!token) {
      res.status(400).json({ connected: false, error: 'Meta API not connected' });
      return;
    }
    const { campaignId } = req.params;
    const { status } = req.body as { status?: string };
    if (status !== 'ACTIVE' && status !== 'PAUSED') {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    try {
      const data = await metaGraphFetch(`/${encodeURIComponent(campaignId)}`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      res.json({ connected: true, result: data });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update campaign status';
      res.status(502).json({ connected: false, error: message });
    }
  });

  app.use((req, res, next) => {
    if (!req.path.startsWith('/api/media/') && !req.path.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
