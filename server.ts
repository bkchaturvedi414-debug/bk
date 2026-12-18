import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

const SAFE_META_ID_RE = /^(act_)?[a-zA-Z0-9_-]{1,64}$/;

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

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!req.path.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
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
    const accountId = String(req.params.accountId || '').trim();
    if (!SAFE_META_ID_RE.test(accountId)) {
      res.status(400).json({ connected: false, error: 'Invalid account ID' });
      return;
    }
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
      const data = await metaGraphFetch(
        `/${encodeURIComponent(actId)}/campaigns?fields=${encodeURIComponent(fields)}&limit=100`
      );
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
    const accountId = String(req.params.accountId || '').trim();
    if (!SAFE_META_ID_RE.test(accountId)) {
      res.status(400).json({ connected: false, error: 'Invalid account ID' });
      return;
    }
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
    const campaignId = String(req.params.campaignId || '').trim();
    if (!SAFE_META_ID_RE.test(campaignId)) {
      res.status(400).json({ error: 'Invalid campaign ID' });
      return;
    }
    const { status } = (req.body || {}) as { status?: string };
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

  // Explicitly return 404 JSON for any unknown/removed API routes (including removed shared workspace/media routes)
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Not found' });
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
