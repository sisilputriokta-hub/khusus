import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { normalizeMetaResults, type MetaResultContext } from './src/utils/metaResults';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
const META_GRAPH_VERSION = 'v21.0';
const GEMINI_MODEL = 'gemini-3-flash-preview';

const ALLOWED_DATE_PRESETS = new Set([
  'today',
  'yesterday',
  'last_7d',
  'last_14d',
  'last_30d',
  'this_month',
]);

const DATA_DIR = process.env.ADPULSE_DATA_DIR?.trim() || path.resolve(process.cwd(), '.data');
const KEY_FILE = path.join(DATA_DIR, '.master.key');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.enc');
const WORKSPACE_FILE = path.join(DATA_DIR, 'workspace.json');
const META_OAUTH_COOKIE = 'meta_oauth_state';
const META_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

interface StoredMetaAccount {
  id: string;
  name: string;
  accountId: string;
  token: string;
  source: 'ENV_JSON' | 'ENV_SHARED' | 'RUNTIME';
  addedAt: string;
  tokenUpdatedAt?: string;
  longLived?: boolean;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  target: string;
  ip: string;
}

interface WorkspaceStore {
  leads: unknown[];
  bookings: unknown[];
  settings: Record<string, unknown>;
  aiAnalyses: unknown[];
  readNotificationIds: string[];
  auditLogs: AuditEntry[];
}

const runtimeAccounts = new Map<string, StoredMetaAccount>();
const pendingMetaOAuthStates = new Map<string, number>();

class AccountPersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountPersistenceError';
  }
}

const defaultSettings = {
  userName: 'Administrator BOAI',
  userRole: 'Admin',
  businessName: 'BOAI TCM Health Enterprise',
  defaultCurrency: 'IDR',
  timezone: 'Asia/Jakarta',
  dailySpendLimit: 2500000,
  minCtrThreshold: 1.0,
  maxCprThreshold: 120000,
  pushNotifications: true,
  theme: 'light',
  autoSyncMinutes: 15,
};

let workspaceStore: WorkspaceStore = {
  leads: [],
  bookings: [],
  settings: { ...defaultSettings },
  aiAnalyses: [],
  readNotificationIds: [],
  auditLogs: [],
};

function ensureDataDir() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

function getOrCreateEncryptionKey(): Buffer {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(KEY_FILE)) {
      const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
      const buf = Buffer.from(hex, 'hex');
      if (buf.length === 32) return buf;
      throw new AccountPersistenceError(
        'Kunci enkripsi brankas Meta tidak valid; token tidak dapat disimpan dengan aman.'
      );
    }
    const key = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, key.toString('hex'), { mode: 0o600, flag: 'wx' });
    return key;
  } catch (err) {
    if (err instanceof AccountPersistenceError) throw err;
    throw new AccountPersistenceError(
      'Kunci enkripsi brankas Meta tidak dapat dibuat atau dibaca. Periksa izin folder penyimpanan.'
    );
  }
}

function savePersistedAccounts() {
  let temporaryFile = '';
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const key = getOrCreateEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const payload = JSON.stringify(Array.from(runtimeAccounts.values()));
    const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const record = JSON.stringify({
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    });
    temporaryFile = `${ACCOUNTS_FILE}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temporaryFile, record, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporaryFile, ACCOUNTS_FILE);
  } catch (err) {
    if (temporaryFile && fs.existsSync(temporaryFile)) {
      try {
        fs.unlinkSync(temporaryFile);
      } catch {
        // Preserve the original storage error.
      }
    }
    if (err instanceof AccountPersistenceError) throw err;
    throw new AccountPersistenceError(
      'Brankas token Meta gagal disimpan. Periksa izin folder penyimpanan dan coba lagi.'
    );
  }
}

function restoreRuntimeAccounts(snapshot: Map<string, StoredMetaAccount>) {
  runtimeAccounts.clear();
  for (const [accountId, account] of snapshot) {
    runtimeAccounts.set(accountId, account);
  }
}

function getMetaOAuthConfig() {
  const appId = process.env.META_APP_ID?.trim() || '';
  const appSecret = process.env.META_APP_SECRET?.trim() || '';
  const appUrl = process.env.APP_URL?.trim() || '';
  const missing: string[] = [];
  let appOrigin = '';
  let redirectUri = '';

  if (!appId) missing.push('META_APP_ID');
  if (!appSecret) missing.push('META_APP_SECRET');
  if (!appUrl) {
    missing.push('APP_URL');
  } else {
    try {
      const url = new URL(appUrl);
      const localHttpHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localHttpHost)) {
        missing.push('APP_URL harus menggunakan HTTPS (kecuali localhost).');
      } else {
        appOrigin = url.origin;
        redirectUri = new URL('/api/auth/meta/callback', url.origin).toString();
      }
    } catch {
      missing.push('APP_URL harus berupa URL yang valid.');
    }
  }

  return {
    appId,
    appSecret,
    appOrigin,
    redirectUri,
    missing,
    configured: missing.length === 0,
  };
}

function loadPersistedAccounts() {
  try {
    if (!fs.existsSync(ACCOUNTS_FILE) || !fs.existsSync(KEY_FILE)) return;
    const key = Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'hex');
    if (key.length !== 32) return;
    const raw = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
    if (!raw.iv || !raw.tag || !raw.data) return;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(raw.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(raw.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(raw.data, 'hex')),
      decipher.final(),
    ]).toString('utf8');
    const list = JSON.parse(decrypted);
    if (!Array.isArray(list)) return;
    for (const acc of list) {
      if (
        acc &&
        typeof acc.accountId === 'string' &&
        /^act_\d{1,30}$/.test(acc.accountId) &&
        typeof acc.token === 'string' &&
        acc.token.length >= 20
      ) {
        runtimeAccounts.set(acc.accountId, {
          id: acc.accountId,
          name: acc.name || acc.accountId,
          accountId: acc.accountId,
          token: acc.token,
          source: 'RUNTIME',
          addedAt: acc.addedAt || new Date().toISOString(),
          tokenUpdatedAt: acc.tokenUpdatedAt,
          longLived: Boolean(acc.longLived),
        });
      }
    }
  } catch {
    // ignore corrupt/missing store
  }
}

function loadWorkspaceStore() {
  try {
    ensureDataDir();
    if (!fs.existsSync(WORKSPACE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(WORKSPACE_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      workspaceStore = {
        leads: Array.isArray(raw.leads) ? raw.leads : [],
        bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
        settings:
          raw.settings && typeof raw.settings === 'object'
            ? { ...defaultSettings, ...raw.settings }
            : { ...defaultSettings },
        aiAnalyses: Array.isArray(raw.aiAnalyses) ? raw.aiAnalyses : [],
        readNotificationIds: Array.isArray(raw.readNotificationIds)
          ? raw.readNotificationIds
          : [],
        auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs.slice(0, 150) : [],
      };
    }
  } catch {
    // ignore
  }
}

function saveWorkspaceStore() {
  try {
    ensureDataDir();
    fs.writeFileSync(WORKSPACE_FILE, JSON.stringify(workspaceStore, null, 2), { mode: 0o600 });
  } catch {
    // ignore
  }
}

loadPersistedAccounts();
loadWorkspaceStore();

function maskToken(token: string): string {
  if (!token || token.length < 10) return '****';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRequestHttps(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = req.get('x-forwarded-proto');
  return typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https';
}

function appendAudit(action: string, target: string, ip: string) {
  workspaceStore.auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    action: action.slice(0, 80),
    target: target.slice(0, 160),
    ip: ip.slice(0, 64),
  });
  if (workspaceStore.auditLogs.length > 150) {
    workspaceStore.auditLogs.length = 150;
  }
  saveWorkspaceStore();
}

function getEnvAccounts(): StoredMetaAccount[] {
  const result: StoredMetaAccount[] = [];
  const seen = new Set<string>();
  const rawJson = process.env.META_ACCOUNTS_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const rawId = typeof item.accountId === 'string' ? item.accountId.trim() : '';
          const accountId = rawId.startsWith('act_') ? rawId : `act_${rawId}`;
          const token = typeof item.token === 'string' ? item.token.trim() : '';
          const name =
            typeof item.name === 'string' && item.name.trim() ? item.name.trim() : accountId;
          if (/^act_\d{1,30}$/.test(accountId) && token.length >= 20 && !seen.has(accountId)) {
            seen.add(accountId);
            result.push({
              id: accountId,
              name,
              accountId,
              token,
              source: 'ENV_JSON',
              addedAt: 'Server .env',
            });
          }
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const sharedToken = process.env.META_ACCESS_TOKEN?.trim() || '';
  const sharedIds = (process.env.META_AD_ACCOUNT_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .map((s) => (s && !s.startsWith('act_') ? `act_${s}` : s))
    .filter((s) => /^act_\d{1,30}$/.test(s));

  if (sharedToken.length >= 20) {
    for (const accountId of sharedIds) {
      if (!seen.has(accountId)) {
        seen.add(accountId);
        result.push({
          id: accountId,
          name: accountId,
          accountId,
          token: sharedToken,
          source: 'ENV_SHARED',
          addedAt: 'Server .env',
        });
      }
    }
  }
  return result;
}

function getAllAccounts(): StoredMetaAccount[] {
  const map = new Map<string, StoredMetaAccount>();
  for (const acc of getEnvAccounts()) {
    map.set(acc.accountId, acc);
  }
  for (const [accountId, acc] of runtimeAccounts.entries()) {
    map.set(accountId, acc);
  }
  return Array.from(map.values());
}

function toPublicAccount(acc: StoredMetaAccount) {
  return {
    id: acc.id,
    name: acc.name,
    accountId: acc.accountId,
    source: acc.source,
    maskedToken: maskToken(acc.token),
    addedAt: acc.addedAt,
    tokenUpdatedAt: acc.tokenUpdatedAt || acc.addedAt,
    longLived: Boolean(acc.longLived),
  };
}

function getAllowedOrigins(req: express.Request): Set<string> {
  const allowed = new Set<string>();
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = isRequestHttps(req) ? 'https' : 'http';
  if (host) {
    allowed.add(`${proto}://${host}`);
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  if (process.env.APP_URL?.trim()) {
    try {
      allowed.add(new URL(process.env.APP_URL.trim()).origin);
    } catch {
      // ignore
    }
  }
  if (process.env.ALLOWED_ORIGINS?.trim()) {
    for (const raw of process.env.ALLOWED_ORIGINS.split(',')) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        // ignore
      }
    }
  }
  return allowed;
}

function verifyMutationOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const origin = req.get('origin');
  const allowed = getAllowedOrigins(req);
  const hasCustomHeader = req.get('x-requested-with') === 'XMLHttpRequest';
  if (origin && !allowed.has(origin)) {
    res.status(403).json({ error: 'Origin tidak diizinkan.' });
    return;
  }
  if (!origin && !hasCustomHeader) {
    res.status(403).json({ error: 'Header permintaan tidak valid.' });
    return;
  }
  next();
}

interface DateFilter {
  mode: 'preset' | 'custom';
  datePreset: string;
  since?: string;
  until?: string;
}

function sanitizeTokenInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/^["'\s]+|["'\s]+$/g, '').trim();
}

function formatMetaApiError(json: { error?: { code?: number; message?: string } }, fallback: string) {
  const code = json?.error?.code;
  const msg = json?.error?.message || fallback;
  if (code === 190) {
    return `Token Meta kedaluwarsa atau tidak valid (${msg}). Klik Perbarui Token tanpa perlu keluar sesi.`;
  }
  if (code === 17 || code === 4 || code === 80004) {
    return `Batas permintaan Meta API tercapai (${msg}). Sinkronisasi otomatis akan mencoba ulang secara berkala.`;
  }
  return msg;
}

const TRANSIENT_META_CODES = new Set([2, 4, 17, 80004]);

async function fetchMetaWithRetry(
  url: string,
  token: string,
  init: RequestInit = {},
  retries = 2
): Promise<Response> {
  let attempt = 0;
  while (true) {
    try {
      const resp = await fetch(url, {
        ...init,
        headers: {
          ...(init.headers || {}),
          Authorization: `Bearer ${token}`,
        },
      });
      if ((resp.status === 429 || resp.status >= 500) && attempt < retries) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      if (!resp.ok && attempt < retries) {
        const cloned = resp.clone();
        try {
          const parsed = (await cloned.json()) as { error?: { code?: number } };
          if (parsed?.error?.code && TRANSIENT_META_CODES.has(parsed.error.code)) {
            attempt += 1;
            await new Promise((r) => setTimeout(r, 600 * attempt));
            continue;
          }
        } catch {
          // ignore non-json
        }
      }
      return resp;
    } catch (err) {
      if (attempt < retries) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      throw err;
    }
  }
}

async function exchangeForLongLivedToken(
  token: string
): Promise<{ token: string; longLived: boolean }> {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    return { token, longLived: false };
  }
  try {
    const params = new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: token,
    });
    const resp = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?${params.toString()}`
    );
    const json = (await resp.json()) as { access_token?: string };
    if (resp.ok && typeof json.access_token === 'string' && json.access_token.length >= 20) {
      return { token: json.access_token, longLived: true };
    }
  } catch {
    // Keep original token (e.g., permanent System User tokens do not need exchange)
  }
  return { token, longLived: false };
}

function buildInsightsClause(dateFilter: DateFilter): string {
  const insightFields =
    'spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values,actions_results';
  const reportingSettings =
    '.use_unified_attribution_setting(true).action_report_time(impression)';
  if (dateFilter.mode === 'custom' && dateFilter.since && dateFilter.until) {
    return `insights.time_range({'since':'${dateFilter.since}','until':'${dateFilter.until}'})${reportingSettings}{${insightFields}}`;
  }
  return `insights.date_preset(${dateFilter.datePreset})${reportingSettings}{${insightFields}}`;
}

function extractActionNumber(
  actions: Array<{ action_type?: string; value?: string | number }> | undefined,
  types: string[]
): number {
  if (!Array.isArray(actions)) return 0;
  for (const targetType of types) {
    const found = actions.find((a) => a && typeof a === 'object' && a.action_type === targetType);
    if (found) return Number(found.value) || 0;
  }
  return 0;
}

async function fetchPaginatedMetaList(
  initialUrl: string,
  token: string,
  accountName: string,
  maxPages = 6
) {
  const collected: Record<string, unknown>[] = [];
  let nextUrl: string | null = initialUrl;
  let page = 0;

  while (nextUrl && page < maxPages) {
    const resp: Response = await fetchMetaWithRetry(nextUrl, token);
    const json = (await resp.json()) as {
      data?: Record<string, unknown>[];
      paging?: { next?: string };
      error?: { code?: number; message?: string };
    };
    if (!resp.ok || json.error) {
      throw new Error(formatMetaApiError(json, `Meta API error pada ${accountName}`));
    }
    if (Array.isArray(json.data)) {
      collected.push(...json.data);
    }
    nextUrl = typeof json.paging?.next === 'string' ? json.paging.next : null;
    page += 1;
  }
  return collected;
}

const ALL_MONITORED_EFFECTIVE_STATUSES = [
  'ACTIVE',
  'PAUSED',
  'PENDING_REVIEW',
  'DISAPPROVED',
  'PREAPPROVED',
  'PENDING_BILLING_INFO',
  'CAMPAIGN_PAUSED',
  'ADSET_PAUSED',
  'IN_PROCESS',
  'WITH_ISSUES',
  'ARCHIVED',
];

async function fetchMetaEntitiesWithDrafts(
  base: string,
  entityPath: 'campaigns' | 'adsets' | 'ads',
  fields: string,
  token: string,
  accountName: string
) {
  const statusFilter = encodeURIComponent(JSON.stringify(ALL_MONITORED_EFFECTIVE_STATUSES));
  const filteredUrl = `${base}/${entityPath}?fields=${encodeURIComponent(
    fields
  )}&effective_status=${statusFilter}&limit=100`;
  try {
    return await fetchPaginatedMetaList(filteredUrl, token, accountName);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (fields.includes('actions_results') && msg.includes('actions_results')) {
      return fetchMetaEntitiesWithDrafts(
        base,
        entityPath,
        fields.replace(',actions_results', ''),
        token,
        accountName
      );
    }
    // If Meta rejects any effective_status enum for this object/version, try core set then unfiltered
    if (
      msg.includes('effective_status') ||
      msg.includes('Invalid parameter') ||
      msg.includes('#100')
    ) {
      try {
        const coreStatusFilter = encodeURIComponent(
          JSON.stringify(['ACTIVE', 'PAUSED', 'ARCHIVED'])
        );
        return await fetchPaginatedMetaList(
          `${base}/${entityPath}?fields=${encodeURIComponent(
            fields
          )}&effective_status=${coreStatusFilter}&limit=100`,
          token,
          accountName
        );
      } catch {
        return await fetchPaginatedMetaList(
          `${base}/${entityPath}?fields=${encodeURIComponent(fields)}&limit=100`,
          token,
          accountName
        );
      }
    }
    throw err;
  }
}

function classifyDraftState(
  status: string,
  effectiveStatus: string,
  configuredStatus: string,
  spend: number,
  impressions: number
): boolean {
  const eff = effectiveStatus.toUpperCase();
  const st = status.toUpperCase();
  const cfg = configuredStatus.toUpperCase();
  if (
    eff === 'DRAFT' ||
    eff === 'IN_PROCESS' ||
    eff === 'PENDING_REVIEW' ||
    eff === 'PREAPPROVED' ||
    eff === 'PENDING_BILLING_INFO'
  ) {
    return true;
  }
  if ((st === 'PAUSED' || cfg === 'PAUSED' || eff === 'PAUSED') && spend === 0 && impressions === 0) {
    return true;
  }
  return false;
}

function normalizeInsightNumbers(
  rawItem: Record<string, unknown>,
  resultContext: MetaResultContext = {}
) {
  const insightsWrapper = rawItem.insights as { data?: Array<Record<string, unknown>> } | undefined;
  const row = insightsWrapper?.data?.[0] || {};
  const spend = Number(row.spend) || 0;
  const impressions = Number(row.impressions) || 0;
  const reach = Number(row.reach) || 0;
  const frequency =
    Number(row.frequency) || (reach > 0 ? impressions / reach : 0);
  const clicks = Number(row.clicks) || 0;
  const linkClicks = Number(row.inline_link_clicks) || clicks;
  const actions = Array.isArray(row.actions) ? row.actions : [];
  const actionValues = Array.isArray(row.action_values) ? row.action_values : [];
  const results = normalizeMetaResults(row.actions_results, actions, {
    objective: resultContext.objective ?? rawItem.objective,
    optimizationGoal: resultContext.optimizationGoal ?? rawItem.optimization_goal,
    promotedObject: resultContext.promotedObject ?? rawItem.promoted_object,
    reach,
    impressions,
  });
  const revenue = extractActionNumber(actionValues, ['purchase', 'omni_purchase']);

  return {
    spend,
    impressions,
    reach,
    frequency,
    clicks,
    linkClicks,
    ctr: impressions > 0 ? (linkClicks / impressions) * 100 : 0,
    cpc: linkClicks > 0 ? spend / linkClicks : 0,
    cpm: impressions > 0 ? (spend / impressions) * 1000 : 0,
    results,
    costPerResult: results > 0 ? spend / results : 0,
    revenue,
    roas: spend > 0 ? revenue / spend : 0,
  };
}

function formatTargetingLocation(targeting: Record<string, unknown> | undefined): string {
  if (!targeting || typeof targeting !== 'object') return 'Data belum tersedia';
  const geo = targeting.geo_locations as Record<string, unknown> | undefined;
  if (!geo) return 'Global / Tidak ditentukan';
  const parts: string[] = [];
  if (Array.isArray(geo.countries) && geo.countries.length > 0) {
    parts.push(geo.countries.join(', '));
  }
  if (Array.isArray(geo.cities) && geo.cities.length > 0) {
    const names = geo.cities
      .slice(0, 3)
      .map((c: { name?: string }) => c?.name)
      .filter(Boolean);
    if (names.length > 0) parts.push(names.join(', '));
  }
  if (Array.isArray(geo.regions) && geo.regions.length > 0) {
    const names = geo.regions
      .slice(0, 2)
      .map((r: { name?: string }) => r?.name)
      .filter(Boolean);
    if (names.length > 0) parts.push(names.join(', '));
  }
  return parts.length > 0 ? parts.join(' · ') : 'Lokasi Kustom';
}

function formatTargetingAge(targeting: Record<string, unknown> | undefined): string {
  if (!targeting || typeof targeting !== 'object') return 'Data belum tersedia';
  const min = targeting.age_min;
  const max = targeting.age_max;
  if (min || max) {
    return `${min || 18} – ${max || 65}+ tahun`;
  }
  return 'Data belum tersedia';
}

function formatPlacement(targeting: Record<string, unknown> | undefined): string {
  if (!targeting || typeof targeting !== 'object') return 'Advantage+ Placements';
  const platforms = Array.isArray(targeting.publisher_platforms)
    ? targeting.publisher_platforms
    : [];
  if (platforms.length === 0) return 'Advantage+ (FB & IG)';
  return platforms
    .map((p) => (p === 'facebook' ? 'Facebook' : p === 'instagram' ? 'Instagram' : String(p)))
    .join(', ');
}

async function fetchAccountBundle(account: StoredMetaAccount, dateFilter: DateFilter) {
  const detailFields =
    'id,name,account_status,disable_reason,currency,balance,amount_spent,spend_cap';
  const detailUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
    account.accountId
  )}?fields=${encodeURIComponent(detailFields)}`;

  const dailyFields =
    'date_start,spend,impressions,reach,clicks,inline_link_clicks,actions,action_values,actions_results';
  const dailyParams = new URLSearchParams({
    fields: dailyFields,
    time_increment: '1',
    limit: '60',
    use_unified_attribution_setting: 'true',
    action_report_time: 'impression',
  });
  if (dateFilter.mode === 'custom' && dateFilter.since && dateFilter.until) {
    dailyParams.set(
      'time_range',
      JSON.stringify({ since: dateFilter.since, until: dateFilter.until })
    );
  } else {
    dailyParams.set('date_preset', dateFilter.datePreset);
  }
  const dailyUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
    account.accountId
  )}/insights?${dailyParams.toString()}`;

  const insightsClause = buildInsightsClause(dateFilter);
  const campaignFields = [
    'id',
    'name',
    'status',
    'effective_status',
    'configured_status',
    'created_time',
    'objective',
    'daily_budget',
    'lifetime_budget',
    insightsClause,
  ].join(',');
  const adSetFields = [
    'id',
    'name',
    'campaign_id',
    'status',
    'effective_status',
    'configured_status',
    'created_time',
    'targeting',
    'optimization_goal',
    'promoted_object',
    'daily_budget',
    'lifetime_budget',
    insightsClause,
  ].join(',');
  const adFields = [
    'id',
    'name',
    'adset_id',
    'campaign_id',
    'status',
    'effective_status',
    'configured_status',
    'created_time',
    'creative{id,name,thumbnail_url,image_url,title,body,call_to_action_type,object_story_spec}',
    insightsClause,
  ].join(',');

  const base = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
    account.accountId
  )}`;

  const [detailResp, initialDailyResp, rawCampaigns, rawAdSets, rawAds] = await Promise.all([
    fetchMetaWithRetry(detailUrl, account.token),
    fetchMetaWithRetry(dailyUrl, account.token),
    fetchMetaEntitiesWithDrafts(base, 'campaigns', campaignFields, account.token, account.name),
    fetchMetaEntitiesWithDrafts(base, 'adsets', adSetFields, account.token, account.name),
    fetchMetaEntitiesWithDrafts(base, 'ads', adFields, account.token, account.name),
  ]);
  let dailyResp = initialDailyResp;
  if (!dailyResp.ok && dailyFields.includes('actions_results')) {
    const errorJson = (await dailyResp.clone().json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    if (errorJson.error?.message?.includes('actions_results')) {
      dailyParams.set('fields', dailyFields.replace(',actions_results', ''));
      const fallbackDailyUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
        account.accountId
      )}/insights?${dailyParams.toString()}`;
      dailyResp = await fetchMetaWithRetry(fallbackDailyUrl, account.token);
    }
  }

  const detailJson = await detailResp.json();
  if (!detailResp.ok || detailJson.error) {
    throw new Error(formatMetaApiError(detailJson, `Gagal memuat detail akun ${account.name}`));
  }

  let dailyRows: Record<string, unknown>[] = [];
  if (dailyResp.ok) {
    const dailyJson = await dailyResp.json();
    dailyRows = Array.isArray(dailyJson.data) ? dailyJson.data : [];
  }

  const campaignObjectiveMap = new Map(
    rawCampaigns.map((campaign) => [
      String(campaign.id || ''),
      String(campaign.objective || 'UNKNOWN'),
    ])
  );
  const adSetResultContextMap = new Map<string, MetaResultContext>(
    rawAdSets.map((adSet) => {
      const campaignId = String(adSet.campaign_id || '');
      return [
        String(adSet.id || ''),
        {
          objective: campaignObjectiveMap.get(campaignId),
          optimizationGoal:
            typeof adSet.optimization_goal === 'string' ? adSet.optimization_goal : undefined,
          promotedObject: adSet.promoted_object,
        },
      ];
    })
  );
  const adSetResultsByCampaign = new Map<string, number>();
  for (const adSet of rawAdSets) {
    const campaignId = String(adSet.campaign_id || '');
    const adSetId = String(adSet.id || '');
    const resultContext = adSetResultContextMap.get(adSetId) || {};
    const resultCount = normalizeInsightNumbers(adSet, resultContext).results;
    adSetResultsByCampaign.set(
      campaignId,
      (adSetResultsByCampaign.get(campaignId) || 0) + resultCount
    );
  }

  const accountDailyResults = dailyRows.reduce((total, row) => {
    const actions = Array.isArray(row.actions) ? row.actions : [];
    return total + normalizeMetaResults(row.actions_results, actions, {
      reach: Number(row.reach) || 0,
      impressions: Number(row.impressions) || 0,
    });
  }, 0);
  const adSetResults = Array.from(adSetResultsByCampaign.values()).reduce(
    (total, results) => total + results,
    0
  );
  const dailyResultsByDate = new Map<string, number>();
  const resultWarnings: string[] = [];

  if (adSetResults > accountDailyResults) {
    const dailyResultParams = new URLSearchParams({
      fields: 'date_start,adset_id,actions,actions_results',
      level: 'adset',
      time_increment: '1',
      limit: '500',
      use_unified_attribution_setting: 'true',
      action_report_time: 'impression',
    });
    if (dateFilter.mode === 'custom' && dateFilter.since && dateFilter.until) {
      dailyResultParams.set(
        'time_range',
        JSON.stringify({ since: dateFilter.since, until: dateFilter.until })
      );
    } else {
      dailyResultParams.set('date_preset', dateFilter.datePreset);
    }

    const dailyResultUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
      account.accountId
    )}/insights`;
    const fetchDailyAdSetResults = () =>
      fetchPaginatedMetaList(
        `${dailyResultUrl}?${dailyResultParams.toString()}`,
        account.token,
        account.name,
        12
      );

    try {
      let adSetDailyRows: Record<string, unknown>[];
      try {
        adSetDailyRows = await fetchDailyAdSetResults();
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (!message.includes('actions_results')) throw err;
        dailyResultParams.set('fields', 'date_start,adset_id,actions');
        adSetDailyRows = await fetchDailyAdSetResults();
      }

      for (const row of adSetDailyRows) {
        const date = typeof row.date_start === 'string' ? row.date_start : '';
        const adSetId = typeof row.adset_id === 'string' ? row.adset_id : '';
        if (!date || !adSetId) continue;
        const resultContext = adSetResultContextMap.get(adSetId);
        if (!resultContext) continue;
        const actions = Array.isArray(row.actions) ? row.actions : [];
        const resultCount = normalizeMetaResults(row.actions_results, actions, resultContext);
        dailyResultsByDate.set(date, (dailyResultsByDate.get(date) || 0) + resultCount);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kesalahan tidak diketahui.';
      resultWarnings.push(`Results harian belum dapat dipetakan dari Ad Set: ${message}`);
      console.error(`Meta daily Results fallback failed for ${account.accountId}: ${message}`);
    }
  }

  const currency = String(detailJson.currency || 'IDR').toUpperCase();
  const divisor = currency === 'IDR' || currency === 'JPY' || currency === 'KRW' ? 1 : 100;

  const health = {
    accountId: account.accountId,
    name: account.name,
    accountStatus: Number(detailJson.account_status) || 1,
    disableReason: Number(detailJson.disable_reason) || 0,
    currency,
    balance: (Number(detailJson.balance) || 0) / divisor,
    amountSpent: (Number(detailJson.amount_spent) || 0) / divisor,
    spendCap: (Number(detailJson.spend_cap) || 0) / divisor,
  };

  const campaignNameMap = new Map<string, string>();
  const campaigns = rawCampaigns.map((c) => {
    const id = String(c.id || '');
    const name = String(c.name || id);
    const objective = campaignObjectiveMap.get(id) || 'UNKNOWN';
    campaignNameMap.set(id, name);
    const metrics = normalizeInsightNumbers(c, { objective });
    const adSetResultCount = adSetResultsByCampaign.get(id) || 0;
    const results = adSetResultCount > 0 ? adSetResultCount : metrics.results;
    const status = String(c.status || 'UNKNOWN');
    const effectiveStatus = String(c.effective_status || status || 'UNKNOWN');
    const configuredStatus = String(c.configured_status || status || 'UNKNOWN');
    const isDraft = classifyDraftState(
      status,
      effectiveStatus,
      configuredStatus,
      metrics.spend,
      metrics.impressions
    );
    return {
      id,
      name,
      accountId: account.accountId,
      accountName: account.name,
      currency,
      status,
      effectiveStatus,
      configuredStatus,
      createdTime: typeof c.created_time === 'string' ? c.created_time : undefined,
      isDraft,
      objective,
      dailyBudget: (Number(c.daily_budget) || 0) / divisor,
      lifetimeBudget: (Number(c.lifetime_budget) || 0) / divisor,
      ...metrics,
      results,
      costPerResult: results > 0 ? metrics.spend / results : 0,
      isDemo: false,
    };
  });

  const adSetNameMap = new Map<string, string>();
  const adsets = rawAdSets.map((as) => {
    const id = String(as.id || '');
    const name = String(as.name || id);
    const campaignId = String(as.campaign_id || '');
    adSetNameMap.set(id, name);
    const resultContext = adSetResultContextMap.get(id) || {
      objective: campaignObjectiveMap.get(campaignId),
    };
    const targeting = as.targeting as Record<string, unknown> | undefined;
    const metrics = normalizeInsightNumbers(as, resultContext);
    const status = String(as.status || 'UNKNOWN');
    const effectiveStatus = String(as.effective_status || status || 'UNKNOWN');
    const configuredStatus = String(as.configured_status || status || 'UNKNOWN');
    const isDraft = classifyDraftState(
      status,
      effectiveStatus,
      configuredStatus,
      metrics.spend,
      metrics.impressions
    );
    return {
      id,
      name,
      campaignId,
      campaignName: campaignNameMap.get(campaignId) || campaignId || '-',
      accountId: account.accountId,
      accountName: account.name,
      currency,
      status,
      effectiveStatus,
      configuredStatus,
      createdTime: typeof as.created_time === 'string' ? as.created_time : undefined,
      isDraft,
      targetingLocation: formatTargetingLocation(targeting),
      targetingAge: formatTargetingAge(targeting),
      placement: formatPlacement(targeting),
      dailyBudget: (Number(as.daily_budget) || 0) / divisor,
      lifetimeBudget: (Number(as.lifetime_budget) || 0) / divisor,
      spend: metrics.spend,
      reach: metrics.reach,
      impressions: metrics.impressions,
      frequency: metrics.frequency,
      clicks: metrics.clicks,
      linkClicks: metrics.linkClicks,
      ctr: metrics.ctr,
      cpc: metrics.cpc,
      cpm: metrics.cpm,
      results: metrics.results,
      costPerResult: metrics.costPerResult,
      isDemo: false,
    };
  });

  const ads = rawAds.map((ad) => {
    const id = String(ad.id || '');
    const name = String(ad.name || id);
    const campaignId = String(ad.campaign_id || '');
    const adSetId = String(ad.adset_id || '');
    const creative = (ad.creative || {}) as Record<string, unknown>;
    const previewUrl =
      (typeof creative.image_url === 'string' && creative.image_url) ||
      (typeof creative.thumbnail_url === 'string' && creative.thumbnail_url) ||
      '';
    const hasVideo = Boolean(
      (creative.object_story_spec as Record<string, unknown> | undefined)?.video_data
    );
    const metrics = normalizeInsightNumbers(
      ad,
      adSetResultContextMap.get(adSetId) || {
        objective: campaignObjectiveMap.get(campaignId),
      }
    );
    const status = String(ad.status || 'UNKNOWN');
    const effectiveStatus = String(ad.effective_status || status || 'UNKNOWN');
    const configuredStatus = String(ad.configured_status || status || 'UNKNOWN');
    const isDraft = classifyDraftState(
      status,
      effectiveStatus,
      configuredStatus,
      metrics.spend,
      metrics.impressions
    );
    return {
      id,
      name,
      adSetId,
      adSetName: adSetNameMap.get(adSetId) || adSetId || '-',
      campaignId,
      campaignName: campaignNameMap.get(campaignId) || campaignId || '-',
      accountId: account.accountId,
      accountName: account.name,
      currency,
      status,
      effectiveStatus,
      configuredStatus,
      createdTime: typeof ad.created_time === 'string' ? ad.created_time : undefined,
      isDraft,
      creativeType: hasVideo ? 'VIDEO' : previewUrl ? 'IMAGE' : 'UNKNOWN',
      previewUrl,
      headline: typeof creative.title === 'string' ? creative.title : name,
      bodyText: typeof creative.body === 'string' ? creative.body : '',
      callToAction:
        typeof creative.call_to_action_type === 'string'
          ? creative.call_to_action_type.replace(/_/g, ' ')
          : 'LEARN MORE',
      ...metrics,
      isDemo: false,
    };
  });

  const dailySeries = dailyRows
    .map((row) => {
      const date = typeof row.date_start === 'string' ? row.date_start : '';
      if (!date) return null;
      const spend = Number(row.spend) || 0;
      const impressions = Number(row.impressions) || 0;
      const reach = Number(row.reach) || 0;
      const clicks = Number(row.clicks) || 0;
      const linkClicks = Number(row.inline_link_clicks) || clicks;
      const actions = Array.isArray(row.actions) ? row.actions : [];
      const actionValues = Array.isArray(row.action_values) ? row.action_values : [];
      const results =
        dailyResultsByDate.get(date) ??
        normalizeMetaResults(row.actions_results, actions, {
          reach,
          impressions,
        });
      const revenue = extractActionNumber(actionValues, ['purchase', 'omni_purchase']);
      return {
        date,
        currency,
        spend,
        revenue,
        impressions,
        reach,
        clicks,
        linkClicks,
        results,
        ctr: impressions > 0 ? (linkClicks / impressions) * 100 : 0,
        cpc: linkClicks > 0 ? spend / linkClicks : 0,
        cpm: impressions > 0 ? (spend / impressions) * 1000 : 0,
        roas: spend > 0 ? revenue / spend : 0,
        isDemo: false,
      };
    })
    .filter(Boolean);

  return {
    health,
    dailySeries,
    campaigns,
    adsets,
    ads,
    resultWarnings,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const origin = req.get('origin');
    if (origin) {
      const allowed = getAllowedOrigins(req);
      if (allowed.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Vary', 'Origin');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api', (req, res, next) => {
    const rawIps = process.env.ALLOWED_IPS?.trim();
    if (!rawIps) {
      next();
      return;
    }
    const allowlist = new Set(
      rawIps
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const ip = getClientIp(req);
    if (!allowlist.has(ip)) {
      res.status(403).json({ error: 'Akses IP tidak terdaftar di ALLOWED_IPS.' });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const accounts = getAllAccounts();
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      pid: process.pid,
      pm2Managed: Boolean(process.env.pm_id !== undefined || process.env.PM2_HOME),
      pm2Id: process.env.pm_id ?? null,
      nodeVersion: process.version,
      mode: IS_PROD ? 'production' : 'development',
      host: HOST,
      port: PORT,
      geminiConfigured: Boolean(getGeminiClient()),
      accountCount: accounts.length,
    });
  });

  async function discoverAdAccountsForToken(token: string) {
    const fields = 'id,name,account_status,currency,balance,amount_spent,spend_cap,business_name';
    const [meResp, accRows] = await Promise.all([
      fetchMetaWithRetry(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/me?fields=id,name`,
        token
      ),
      fetchPaginatedMetaList(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/me/adaccounts?fields=${encodeURIComponent(
          fields
        )}&limit=100`,
        token,
        'Meta Token Discovery'
      ),
    ]);

    let profileName = 'Meta Token Profile';
    if (meResp.ok) {
      const meJson = (await meResp.json()) as { name?: string };
      if (meJson.name) profileName = meJson.name;
    }

    const discoveredMap = new Map<
      string,
      {
        id: string;
        name: string;
        accountStatus: number;
        currency: string;
        balance: number;
        amountSpent: number;
        spendCap: number;
        businessName: string;
      }
    >();

    const registerAccount = (a: Record<string, unknown>, fallbackBiz = '') => {
      const rawId = typeof a.id === 'string' ? a.id.trim() : '';
      const id = rawId && !rawId.startsWith('act_') && /^\d+$/.test(rawId) ? `act_${rawId}` : rawId;
      if (!/^act_\d{1,30}$/.test(id) || discoveredMap.has(id)) return;
      discoveredMap.set(id, {
        id,
        name: String(a.name || id),
        accountStatus: Number(a.account_status) || 1,
        currency: String(a.currency || 'IDR'),
        balance: Number(a.balance) || 0,
        amountSpent: Number(a.amount_spent) || 0,
        spendCap: Number(a.spend_cap) || 0,
        businessName: String(a.business_name || fallbackBiz || ''),
      });
    };

    for (const a of accRows) {
      registerAccount(a);
    }

    // Optional Business Manager discovery (gracefully ignored if scope business_management is absent)
    try {
      const bmFields = `id,name,owned_ad_accounts.limit(100){${fields}},client_ad_accounts.limit(100){${fields}}`;
      const bmResp = await fetchMetaWithRetry(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/me/businesses?fields=${encodeURIComponent(
          bmFields
        )}&limit=25`,
        token,
        {},
        1
      );
      if (bmResp.ok) {
        const bmJson = (await bmResp.json()) as {
          data?: Array<{
            name?: string;
            owned_ad_accounts?: { data?: Record<string, unknown>[] };
            client_ad_accounts?: { data?: Record<string, unknown>[] };
          }>;
        };
        for (const biz of bmJson.data || []) {
          const bizName = String(biz.name || '');
          for (const oa of biz.owned_ad_accounts?.data || []) {
            registerAccount(oa, bizName);
          }
          for (const ca of biz.client_ad_accounts?.data || []) {
            registerAccount(ca, bizName);
          }
        }
      }
    } catch {
      // Optional scope; safe to ignore
    }

    return { profileName, discovered: Array.from(discoveredMap.values()) };
  }

  app.get('/api/auth/meta/config', (_req, res) => {
    const config = getMetaOAuthConfig();
    res.json({
      configured: config.configured,
      callbackUri: config.redirectUri || null,
      missing: config.missing,
    });
  });

  app.get('/api/auth/meta/start', (_req, res) => {
    const config = getMetaOAuthConfig();
    if (!config.configured) {
      if (config.appOrigin) {
        res.redirect(303, `${config.appOrigin}/?meta_oauth=setup`);
      } else {
        res.status(503).type('text/plain').send(
          'Login Meta belum dikonfigurasi. Atur META_APP_ID, META_APP_SECRET, dan APP_URL pada server.'
        );
      }
      return;
    }

    const now = Date.now();
    for (const [pendingState, expiresAt] of pendingMetaOAuthStates) {
      if (expiresAt <= now) pendingMetaOAuthStates.delete(pendingState);
    }
    const state = crypto.randomBytes(32).toString('hex');
    pendingMetaOAuthStates.set(state, now + META_OAUTH_STATE_TTL_MS);
    const secureCookie = config.redirectUri.startsWith('https://') ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${META_OAUTH_COOKIE}=${state}; HttpOnly; SameSite=Lax; Path=/api/auth/meta/callback; Max-Age=600${secureCookie}`
    );

    const authorizeUrl = new URL('https://www.facebook.com/v21.0/dialog/oauth');
    authorizeUrl.search = new URLSearchParams({
      client_id: config.appId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'ads_read,ads_management,business_management',
      state,
    }).toString();
    res.redirect(302, authorizeUrl.toString());
  });

  app.get('/api/auth/meta/callback', async (req, res) => {
    const config = getMetaOAuthConfig();
    if (!config.configured) {
      res.status(503).type('text/plain').send('Konfigurasi Login Meta tidak lengkap.');
      return;
    }

    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const cookieState = (req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${META_OAUTH_COOKIE}=`))
      ?.slice(META_OAUTH_COOKIE.length + 1);
    const expiresAt = pendingMetaOAuthStates.get(state);
    pendingMetaOAuthStates.delete(state);

    const secureCookie = config.redirectUri.startsWith('https://') ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${META_OAUTH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/meta/callback; Max-Age=0${secureCookie}`
    );

    const validState =
      /^[a-f0-9]{64}$/.test(state) &&
      /^[a-f0-9]{64}$/.test(cookieState || '') &&
      Boolean(expiresAt && expiresAt > Date.now()) &&
      Buffer.byteLength(state) === Buffer.byteLength(cookieState || '') &&
      crypto.timingSafeEqual(Buffer.from(state), Buffer.from(cookieState || ''));
    if (!validState) {
      res.redirect(303, `${config.appOrigin}/?meta_oauth=failed`);
      return;
    }

    const redirectResult = (result: string, accountCount?: number) => {
      const redirectUrl = new URL('/', config.appOrigin);
      redirectUrl.searchParams.set('meta_oauth', result);
      if (typeof accountCount === 'number') {
        redirectUrl.searchParams.set('accounts', String(accountCount));
      }
      res.redirect(303, redirectUrl.toString());
    };

    if (typeof req.query.error === 'string') {
      redirectResult(req.query.error === 'access_denied' ? 'denied' : 'failed');
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!code || code.length > 4096) {
      redirectResult('failed');
      return;
    }

    try {
      const tokenParams = new URLSearchParams({
        client_id: config.appId,
        client_secret: config.appSecret,
        redirect_uri: config.redirectUri,
        code,
      });
      const tokenResponse = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?${tokenParams.toString()}`
      );
      const tokenJson = (await tokenResponse.json()) as { access_token?: unknown };
      if (
        !tokenResponse.ok ||
        typeof tokenJson.access_token !== 'string' ||
        tokenJson.access_token.length < 20
      ) {
        redirectResult('failed');
        return;
      }

      const exchanged = await exchangeForLongLivedToken(tokenJson.access_token);
      if (!exchanged.longLived) {
        redirectResult('failed');
        return;
      }

      const { discovered } = await discoverAdAccountsForToken(exchanged.token);
      if (discovered.length === 0) {
        redirectResult('no_accounts');
        return;
      }

      const previousAccounts = new Map(runtimeAccounts);
      const now = new Date().toISOString();
      for (const account of discovered) {
        const existing = runtimeAccounts.get(account.id);
        runtimeAccounts.set(account.id, {
          id: account.id,
          name: account.name || account.id,
          accountId: account.id,
          token: exchanged.token,
          source: 'RUNTIME',
          addedAt: existing?.addedAt || now,
          tokenUpdatedAt: now,
          longLived: exchanged.longLived,
        });
      }
      try {
        savePersistedAccounts();
      } catch (err) {
        restoreRuntimeAccounts(previousAccounts);
        throw err;
      }

      appendAudit(
        'META_OAUTH_LOGIN',
        `${discovered.length} Ad Account terhubung via OAuth`,
        getClientIp(req)
      );
      redirectResult('connected', discovered.length);
    } catch (err) {
      redirectResult(err instanceof AccountPersistenceError ? 'storage_error' : 'failed');
    }
  });

  // Meta Accounts API
  app.get('/api/accounts', (_req, res) => {
    res.json({
      accounts: getAllAccounts().map(toPublicAccount),
    });
  });

  app.get('/api/accounts/validate', async (_req, res) => {
    const all = getAllAccounts();
    const results = await Promise.all(
      all.map(async (acc) => {
        try {
          const resp = await fetchMetaWithRetry(
            `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
              acc.accountId
            )}?fields=id,name,account_status`,
            acc.token,
            {},
            1
          );
          const json = (await resp.json()) as { error?: { code?: number; message?: string } };
          if (!resp.ok || json.error) {
            return {
              accountId: acc.accountId,
              name: acc.name,
              valid: false,
              expired: json.error?.code === 190,
              error: formatMetaApiError(json, 'Token tidak valid.'),
            };
          }
          return {
            accountId: acc.accountId,
            name: acc.name,
            valid: true,
            expired: false,
            error: null,
          };
        } catch {
          return {
            accountId: acc.accountId,
            name: acc.name,
            valid: false,
            expired: false,
            error: 'Gagal menghubungi Meta Graph API.',
          };
        }
      })
    );
    res.json({ results });
  });

  app.post('/api/accounts/discover', verifyMutationOrigin, async (req, res) => {
    const rawToken = sanitizeTokenInput(req.body?.token);
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'Meta Access Token tidak valid (minimal 20 karakter).' });
      return;
    }
    try {
      const { profileName, discovered } = await discoverAdAccountsForToken(rawToken);
      appendAudit(
        'DISCOVER_META_ACCOUNTS',
        `${profileName} (${discovered.length} akun ditemukan)`,
        getClientIp(req)
      );
      res.json({ profileName, discovered });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Meta Graph API dari server.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/accounts/batch', verifyMutationOrigin, async (req, res) => {
    const rawToken = sanitizeTokenInput(req.body?.token);
    const items = Array.isArray(req.body?.accounts) ? req.body.accounts : [];
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'Meta Access Token tidak valid.' });
      return;
    }
    if (items.length === 0 || items.length > 200) {
      res.status(400).json({ error: 'Pilih minimal 1 hingga 200 Ad Account.' });
      return;
    }
    const previousAccounts = new Map(runtimeAccounts);
    try {
      const exchanged = await exchangeForLongLivedToken(rawToken);
      const { discovered } = await discoverAdAccountsForToken(exchanged.token);
      const verifiedMap = new Map<string, string>();
      for (const item of discovered) {
        verifiedMap.set(item.id, item.name || item.id);
      }
      const now = new Date().toISOString();
      let addedCount = 0;
      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const rawId = typeof raw.accountId === 'string' ? raw.accountId.trim() : '';
        const accountId = rawId && !rawId.startsWith('act_') ? `act_${rawId}` : rawId;
        if (!/^act_\d{1,30}$/.test(accountId)) continue;
        if (verifiedMap.size > 0 && !verifiedMap.has(accountId)) continue;
        const customName = typeof raw.name === 'string' ? raw.name.trim() : '';
        const accountName = customName || verifiedMap.get(accountId) || accountId;
        const existing = runtimeAccounts.get(accountId);
        runtimeAccounts.set(accountId, {
          id: accountId,
          name: accountName,
          accountId,
          token: exchanged.token,
          source: 'RUNTIME',
          addedAt: existing?.addedAt || now,
          tokenUpdatedAt: now,
          longLived: exchanged.longLived,
        });
        addedCount += 1;
      }
      if (addedCount === 0) {
        res.status(400).json({ error: 'Tidak ada Ad Account valid yang cocok dengan token ini.' });
        return;
      }
      savePersistedAccounts();
      appendAudit('BATCH_ADD_ACCOUNTS', `${addedCount} akun dihubungkan`, getClientIp(req));
      res.json({
        ok: true,
        addedCount,
        longLived: exchanged.longLived,
        accounts: getAllAccounts().map(toPublicAccount),
      });
    } catch (err) {
      restoreRuntimeAccounts(previousAccounts);
      const msg = err instanceof Error ? err.message : 'Gagal memverifikasi daftar akun ke Meta Graph API.';
      res.status(err instanceof AccountPersistenceError ? 500 : 400).json({ error: msg });
    }
  });

  app.post('/api/accounts/refresh-token', verifyMutationOrigin, async (req, res) => {
    const rawToken = sanitizeTokenInput(req.body?.token);
    const targetAccountId =
      typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : 'ALL';
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'Meta Access Token baru tidak valid (min. 20 karakter).' });
      return;
    }

    const previousAccounts = new Map(runtimeAccounts);
    try {
      const exchanged = await exchangeForLongLivedToken(rawToken);
      const { discovered } = await discoverAdAccountsForToken(exchanged.token);
      const discoveredIds = new Set(discovered.map((d) => d.id));
      const now = new Date().toISOString();
      let updatedCount = 0;

      for (const [accId, acc] of runtimeAccounts.entries()) {
        if (targetAccountId !== 'ALL' && accId !== targetAccountId) continue;
        if (discoveredIds.has(accId)) {
          runtimeAccounts.set(accId, {
            ...acc,
            token: exchanged.token,
            tokenUpdatedAt: now,
            longLived: exchanged.longLived,
          });
          updatedCount += 1;
        }
      }

      if (updatedCount === 0 && targetAccountId !== 'ALL') {
        const resp = await fetchMetaWithRetry(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
            targetAccountId
          )}?fields=id,name`,
          exchanged.token
        );
        const json = (await resp.json()) as { name?: string; error?: { code?: number; message?: string } };
        if (!resp.ok || json.error) {
          res.status(400).json({
            error: formatMetaApiError(json, 'Token baru ditolak untuk Ad Account tersebut.'),
          });
          return;
        }
        const existing = runtimeAccounts.get(targetAccountId);
        runtimeAccounts.set(targetAccountId, {
          id: targetAccountId,
          name: existing?.name || json.name || targetAccountId,
          accountId: targetAccountId,
          token: exchanged.token,
          source: 'RUNTIME',
          addedAt: existing?.addedAt || now,
          tokenUpdatedAt: now,
          longLived: exchanged.longLived,
        });
        updatedCount = 1;
      }

      if (updatedCount === 0) {
        res.status(400).json({
          error:
            'Token baru valid, namun tidak cocok dengan Ad Account yang sedang terhubung. Gunakan Tambah Akun untuk menghubungkan akun baru.',
        });
        return;
      }

      savePersistedAccounts();
      appendAudit(
        'REFRESH_META_TOKEN',
        `${updatedCount} akun diperbarui tokennya`,
        getClientIp(req)
      );
      res.json({
        ok: true,
        updatedCount,
        longLived: exchanged.longLived,
        accounts: getAllAccounts().map(toPublicAccount),
      });
    } catch (err) {
      restoreRuntimeAccounts(previousAccounts);
      const msg = err instanceof Error ? err.message : 'Gagal memperbarui token Meta.';
      res.status(err instanceof AccountPersistenceError ? 500 : 400).json({ error: msg });
    }
  });

  app.post('/api/accounts', verifyMutationOrigin, async (req, res) => {
    const rawAccountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const accountId =
      rawAccountId && !rawAccountId.startsWith('act_') ? `act_${rawAccountId}` : rawAccountId;
    const rawToken = sanitizeTokenInput(req.body?.token);
    const customName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

    if (!/^act_\d{1,30}$/.test(accountId)) {
      res.status(400).json({ error: 'Format Ad Account ID harus berupa act_123456789.' });
      return;
    }
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'Meta Access Token tidak valid.' });
      return;
    }

    const previousAccounts = new Map(runtimeAccounts);
    try {
      const exchanged = await exchangeForLongLivedToken(rawToken);
      const verifyUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
        accountId
      )}?fields=id,name,currency`;
      const metaResp = await fetchMetaWithRetry(verifyUrl, exchanged.token);
      const metaJson = await metaResp.json();
      if (!metaResp.ok || metaJson.error) {
        res.status(400).json({
          error: formatMetaApiError(
            metaJson,
            'Meta Graph API menolak token atau Ad Account ID.'
          ),
        });
        return;
      }
      const now = new Date().toISOString();
      const accountName = customName || metaJson.name || accountId;
      const existing = runtimeAccounts.get(accountId);
      runtimeAccounts.set(accountId, {
        id: accountId,
        name: accountName,
        accountId,
        token: exchanged.token,
        source: 'RUNTIME',
        addedAt: existing?.addedAt || now,
        tokenUpdatedAt: now,
        longLived: exchanged.longLived,
      });
      savePersistedAccounts();
      appendAudit('ADD_META_ACCOUNT', `${accountName} (${accountId})`, getClientIp(req));
      res.json({
        ok: true,
        account: toPublicAccount(runtimeAccounts.get(accountId)!),
        accounts: getAllAccounts().map(toPublicAccount),
      });
    } catch (err) {
      restoreRuntimeAccounts(previousAccounts);
      res.status(err instanceof AccountPersistenceError ? 500 : 502).json({
        error:
          err instanceof AccountPersistenceError
            ? err.message
            : 'Gagal menghubungi Meta Graph API dari server.',
      });
    }
  });

  app.delete('/api/accounts/:accountId', verifyMutationOrigin, (req, res) => {
    const accountId = typeof req.params.accountId === 'string' ? req.params.accountId.trim() : '';
    if (!/^act_\d{1,30}$/.test(accountId)) {
      res.status(400).json({ error: 'Account ID tidak valid.' });
      return;
    }
    if (!runtimeAccounts.has(accountId)) {
      res.status(404).json({
        error:
          'Akun ini berasal dari .env atau tidak ditemukan. Hapus dari .env jika ingin menonaktifkannya permanen.',
      });
      return;
    }
    const previousAccounts = new Map(runtimeAccounts);
    runtimeAccounts.delete(accountId);
    try {
      savePersistedAccounts();
    } catch (err) {
      restoreRuntimeAccounts(previousAccounts);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Brankas token Meta gagal disimpan.',
      });
      return;
    }
    appendAudit('REMOVE_META_ACCOUNT', accountId, getClientIp(req));
    res.json({
      ok: true,
      accounts: getAllAccounts().map(toPublicAccount),
    });
  });

  app.post('/api/accounts/logout', verifyMutationOrigin, (req, res) => {
    const count = runtimeAccounts.size;
    const previousAccounts = new Map(runtimeAccounts);
    runtimeAccounts.clear();
    try {
      savePersistedAccounts();
    } catch (err) {
      restoreRuntimeAccounts(previousAccounts);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Brankas token Meta gagal disimpan.',
      });
      return;
    }
    appendAudit('LOGOUT_META_SESSION', `${count} akun runtime diputuskan`, getClientIp(req));
    res.json({
      ok: true,
      accounts: getAllAccounts().map(toPublicAccount),
    });
  });

  app.post('/api/accounts/verify-multi', verifyMutationOrigin, async (req, res) => {
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (entries.length === 0 || entries.length > 50) {
      res.status(400).json({ error: 'Masukkan minimal 1 hingga 50 token / akun Meta.' });
      return;
    }

    let addedCount = 0;
    const errors: string[] = [];
    const now = new Date().toISOString();
    const previousAccounts = new Map(runtimeAccounts);

    for (const raw of entries) {
      if (!raw || typeof raw !== 'object') continue;
      const rawToken = sanitizeTokenInput(raw.token);
      const rawAccountId = typeof raw.accountId === 'string' ? raw.accountId.trim() : '';
      const customName = typeof raw.name === 'string' ? raw.name.trim() : '';

      if (rawToken.length < 20) {
        errors.push(`Token untuk ${rawAccountId || customName || 'entri'} tidak valid.`);
        continue;
      }

      try {
        const exchanged = await exchangeForLongLivedToken(rawToken);
        if (rawAccountId) {
          const accountId = rawAccountId.startsWith('act_') ? rawAccountId : `act_${rawAccountId}`;
          if (!/^act_\d{1,30}$/.test(accountId)) {
            errors.push(`Format Ad Account ID ${rawAccountId} tidak valid.`);
            continue;
          }
          const verifyUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
            accountId
          )}?fields=id,name,currency`;
          const metaResp = await fetchMetaWithRetry(verifyUrl, exchanged.token);
          const metaJson = await metaResp.json();
          if (!metaResp.ok || metaJson.error) {
            errors.push(
              `${accountId}: ${formatMetaApiError(metaJson, 'Token atau ID ditolak Meta API.')}`
            );
            continue;
          }
          const existing = runtimeAccounts.get(accountId);
          runtimeAccounts.set(accountId, {
            id: accountId,
            name: customName || metaJson.name || accountId,
            accountId,
            token: exchanged.token,
            source: 'RUNTIME',
            addedAt: existing?.addedAt || now,
            tokenUpdatedAt: now,
            longLived: exchanged.longLived,
          });
          addedCount += 1;
        } else {
          const { discovered } = await discoverAdAccountsForToken(exchanged.token);
          for (const a of discovered) {
            const existing = runtimeAccounts.get(a.id);
            runtimeAccounts.set(a.id, {
              id: a.id,
              name: customName ? `${customName} · ${a.name}` : a.name || a.id,
              accountId: a.id,
              token: exchanged.token,
              source: 'RUNTIME',
              addedAt: existing?.addedAt || now,
              tokenUpdatedAt: now,
              longLived: exchanged.longLived,
            });
            addedCount += 1;
          }
        }
      } catch (err) {
        errors.push(
          err instanceof Error
            ? err.message
            : `Gagal menghubungi Meta Graph API untuk ${rawAccountId || 'token'}.`
        );
      }
    }

    if (addedCount === 0) {
      res.status(400).json({
        error: errors[0] || 'Tidak ada Ad Account Meta yang berhasil diverifikasi.',
        errors,
      });
      return;
    }

    try {
      savePersistedAccounts();
    } catch (err) {
      restoreRuntimeAccounts(previousAccounts);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Brankas token Meta gagal disimpan.',
      });
      return;
    }
    appendAudit('MULTI_TOKEN_LOGIN', `${addedCount} Ad Account terhubung`, getClientIp(req));
    res.json({
      ok: true,
      addedCount,
      errors,
      accounts: getAllAccounts().map(toPublicAccount),
    });
  });

  // Meta Insights Bundle
  app.get('/api/meta/bundle', async (req, res) => {
    const allAccounts = getAllAccounts();
    if (allAccounts.length === 0) {
      res.json({
        accounts: [],
        accountDetails: [],
        dailySeries: [],
        accountDailySeries: [],
        campaigns: [],
        adsets: [],
        ads: [],
        errors: [],
        resultWarnings: [],
      });
      return;
    }

    const reqAccountId =
      typeof req.query.account_id === 'string' ? req.query.account_id.trim() : 'ALL';
    const datePreset =
      typeof req.query.date_preset === 'string' ? req.query.date_preset.trim() : 'last_30d';
    const since = typeof req.query.since === 'string' ? req.query.since.trim() : '';
    const until = typeof req.query.until === 'string' ? req.query.until.trim() : '';

    let dateFilter: DateFilter = { mode: 'preset', datePreset };
    if (since || until) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(since) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
        since > until
      ) {
        res
          .status(400)
          .json({ error: 'Rentang tanggal since/until harus berformat YYYY-MM-DD dan valid.' });
        return;
      }
      dateFilter = { mode: 'custom', datePreset: 'last_30d', since, until };
    } else if (!ALLOWED_DATE_PRESETS.has(datePreset)) {
      res.status(400).json({ error: 'Parameter date_preset tidak valid.' });
      return;
    }

    let targets: StoredMetaAccount[] = [];
    if (reqAccountId === 'ALL') {
      targets = allAccounts;
    } else {
      if (!/^act_\d{1,30}$/.test(reqAccountId)) {
        res.status(400).json({ error: 'Parameter account_id tidak valid.' });
        return;
      }
      const found = allAccounts.find((a) => a.accountId === reqAccountId);
      if (!found) {
        res.status(404).json({ error: 'Ad Account tidak terdaftar di Server Proxy.' });
        return;
      }
      targets = [found];
    }

    const campaigns: unknown[] = [];
    const adsets: unknown[] = [];
    const ads: unknown[] = [];
    const accountDetails: unknown[] = [];
    const resultWarnings: Array<{ accountId: string; name: string; message: string }> = [];
    const dailyMap = new Map<
      string,
      {
        date: string;
        currency: string;
        spend: number;
        revenue: number;
        impressions: number;
        reach: number;
        clicks: number;
        linkClicks: number;
        results: number;
        isDemo: boolean;
      }
    >();
    const accountDailyMap = new Map<
      string,
      {
        accountId: string;
        accountName: string;
        date: string;
        currency: string;
        spend: number;
        revenue: number;
        impressions: number;
        reach: number;
        clicks: number;
        linkClicks: number;
        results: number;
        isDemo: boolean;
      }
    >();
    const errors: Array<{ accountId: string; name: string; error: string }> = [];

    await Promise.all(
      targets.map(async (acc) => {
        try {
          const bundle = await fetchAccountBundle(acc, dateFilter);
          accountDetails.push(bundle.health);
          campaigns.push(...bundle.campaigns);
          adsets.push(...bundle.adsets);
          ads.push(...bundle.ads);
          for (const message of bundle.resultWarnings) {
            resultWarnings.push({ accountId: acc.accountId, name: acc.name, message });
          }

          for (const row of bundle.dailySeries) {
            if (!row) continue;
            const key = `${row.date}__${row.currency}`;
            const prev = dailyMap.get(key) || {
              date: row.date,
              currency: row.currency,
              spend: 0,
              revenue: 0,
              impressions: 0,
              reach: 0,
              clicks: 0,
              linkClicks: 0,
              results: 0,
              isDemo: false,
            };
            prev.spend += row.spend;
            prev.revenue += row.revenue;
            prev.impressions += row.impressions;
            prev.reach += row.reach;
            prev.clicks += row.clicks;
            prev.linkClicks += row.linkClicks;
            prev.results += row.results;
            dailyMap.set(key, prev);

            const accountKey = `${acc.accountId}__${row.date}__${row.currency}`;
            const accountPrev = accountDailyMap.get(accountKey) || {
              accountId: acc.accountId,
              accountName: acc.name,
              date: row.date,
              currency: row.currency,
              spend: 0,
              revenue: 0,
              impressions: 0,
              reach: 0,
              clicks: 0,
              linkClicks: 0,
              results: 0,
              isDemo: false,
            };
            accountPrev.spend += row.spend;
            accountPrev.revenue += row.revenue;
            accountPrev.impressions += row.impressions;
            accountPrev.reach += row.reach;
            accountPrev.clicks += row.clicks;
            accountPrev.linkClicks += row.linkClicks;
            accountPrev.results += row.results;
            accountDailyMap.set(accountKey, accountPrev);
          }
        } catch (err) {
          errors.push({
            accountId: acc.accountId,
            name: acc.name,
            error: err instanceof Error ? err.message : 'Gagal memuat data akun.',
          });
        }
      })
    );

    const dailySeries = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((pt) => ({
        ...pt,
        ctr: pt.impressions > 0 ? (pt.linkClicks / pt.impressions) * 100 : 0,
        cpc: pt.linkClicks > 0 ? pt.spend / pt.linkClicks : 0,
        cpm: pt.impressions > 0 ? (pt.spend / pt.impressions) * 1000 : 0,
        roas: pt.spend > 0 ? pt.revenue / pt.spend : 0,
      }));
    const accountDailySeries = Array.from(accountDailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date) || a.accountName.localeCompare(b.accountName))
      .map((pt) => ({
        ...pt,
        ctr: pt.impressions > 0 ? (pt.linkClicks / pt.impressions) * 100 : 0,
        cpc: pt.linkClicks > 0 ? pt.spend / pt.linkClicks : 0,
        cpm: pt.impressions > 0 ? (pt.spend / pt.impressions) * 1000 : 0,
        roas: pt.spend > 0 ? pt.revenue / pt.spend : 0,
      }));

    appendAudit('SYNC_META_DATA', `${reqAccountId} (${targets.length} akun)`, getClientIp(req));
    res.json({
      accounts: allAccounts.map(toPublicAccount),
      accountDetails,
      dailySeries,
      accountDailySeries,
      campaigns,
      adsets,
      ads,
      errors,
      resultWarnings,
    });
  });

  app.post('/api/meta/status', verifyMutationOrigin, async (req, res) => {
    const objectId = typeof req.body?.objectId === 'string' ? req.body.objectId.trim() : '';
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const nextStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : '';

    if (!/^\d{1,30}$/.test(objectId)) {
      res.status(400).json({ error: 'objectId tidak valid.' });
      return;
    }
    if (!/^act_\d{1,30}$/.test(accountId)) {
      res.status(400).json({ error: 'accountId tidak valid.' });
      return;
    }
    if (nextStatus !== 'ACTIVE' && nextStatus !== 'PAUSED') {
      res.status(400).json({ error: 'Status harus ACTIVE atau PAUSED.' });
      return;
    }
    const account = getAllAccounts().find((a) => a.accountId === accountId);
    if (!account) {
      res.status(404).json({ error: 'Akun Meta Ads tidak ditemukan di Server Proxy.' });
      return;
    }
    try {
      const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
        objectId
      )}`;
      const metaResp = await fetchMetaWithRetry(url, account.token, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await metaResp.json();
      if (!metaResp.ok || data.error) {
        res
          .status(502)
          .json({ error: formatMetaApiError(data, 'Gagal memperbarui status di Meta.') });
        return;
      }
      appendAudit(`STATUS_${nextStatus}`, `${account.name} · ${objectId}`, getClientIp(req));
      res.json({ ok: true, status: nextStatus });
    } catch {
      res.status(502).json({ error: 'Gagal menghubungi Meta Graph API.' });
    }
  });

  app.post('/api/meta/manage', verifyMutationOrigin, async (req, res) => {
    const body = req.body || {};
    const objectId = typeof body.objectId === 'string' ? body.objectId.trim() : '';
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    const entityType = body.entityType;
    const operation = body.operation;
    const updates = body.updates && typeof body.updates === 'object' ? body.updates : {};

    if (!/^\d{1,30}$/.test(objectId)) {
      res.status(400).json({ error: 'objectId tidak valid.' });
      return;
    }
    if (!/^act_\d{1,30}$/.test(accountId)) {
      res.status(400).json({ error: 'accountId tidak valid.' });
      return;
    }
    if (!['campaign', 'adset', 'ad'].includes(entityType)) {
      res.status(400).json({ error: 'Jenis objek Meta tidak valid.' });
      return;
    }
    if (operation !== 'update' && operation !== 'delete') {
      res.status(400).json({ error: 'Operasi Meta tidak valid.' });
      return;
    }

    const account = getAllAccounts().find((item) => item.accountId === accountId);
    if (!account) {
      res.status(404).json({ error: 'Akun Meta Ads tidak ditemukan di Server Proxy.' });
      return;
    }

    const apiUpdates: Record<string, string> = {};
    if (operation === 'update') {
      if (typeof updates.name === 'string') {
        const name = updates.name.trim();
        if (!name || name.length > 255) {
          res.status(400).json({ error: 'Nama harus berisi 1–255 karakter.' });
          return;
        }
        apiUpdates.name = name;
      } else if (updates.name !== undefined) {
        res.status(400).json({ error: 'Nama objek tidak valid.' });
        return;
      }

      if (updates.status !== undefined) {
        if (updates.status !== 'ACTIVE' && updates.status !== 'PAUSED') {
          res.status(400).json({ error: 'Status harus ACTIVE atau PAUSED.' });
          return;
        }
        apiUpdates.status = updates.status;
      }

      const hasDailyBudget = updates.dailyBudget !== undefined;
      const hasLifetimeBudget = updates.lifetimeBudget !== undefined;
      if (hasDailyBudget && hasLifetimeBudget) {
        res.status(400).json({ error: 'Perbarui satu jenis anggaran dalam satu waktu.' });
        return;
      }
      if ((hasDailyBudget || hasLifetimeBudget) && entityType === 'ad') {
        res.status(400).json({ error: 'Anggaran hanya dapat diubah pada campaign atau ad set.' });
        return;
      }
      if (hasDailyBudget || hasLifetimeBudget) {
        const amount = hasDailyBudget ? updates.dailyBudget : updates.lifetimeBudget;
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
          res.status(400).json({ error: 'Anggaran harus berupa angka lebih besar dari nol.' });
          return;
        }
      }
      if (Object.keys(updates).some(
        (key) => !['name', 'status', 'dailyBudget', 'lifetimeBudget'].includes(key)
      )) {
        res.status(400).json({ error: 'Ada kolom perubahan yang tidak diizinkan.' });
        return;
      }
      if (Object.keys(apiUpdates).length === 0 && !hasDailyBudget && !hasLifetimeBudget) {
        res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
        return;
      }
    } else if (Object.keys(updates).length > 0) {
      res.status(400).json({ error: 'Operasi hapus tidak menerima perubahan data.' });
      return;
    }

    const objectUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(objectId)}`;
    try {
      const ownerResp = await fetchMetaWithRetry(
        `${objectUrl}?fields=account_id`,
        account.token
      );
      const ownerData = (await ownerResp.json()) as {
        account_id?: string | number;
        error?: { code?: number; message?: string };
      };
      if (!ownerResp.ok || ownerData.error) {
        res.status(502).json({
          error: formatMetaApiError(ownerData, 'Gagal memverifikasi objek di Meta.'),
        });
        return;
      }
      const ownerAccountId = String(ownerData.account_id || '').replace(/^act_/, '');
      if (ownerAccountId !== accountId.slice(4)) {
        res.status(403).json({ error: 'Objek Meta tidak termasuk dalam Ad Account yang dipilih.' });
        return;
      }

      if (operation === 'delete') {
        const deleteResp = await fetchMetaWithRetry(objectUrl, account.token, { method: 'DELETE' });
        const deleteData = (await deleteResp.json()) as {
          success?: boolean;
          error?: { code?: number; message?: string };
        };
        if (!deleteResp.ok || deleteData.error || deleteData.success !== true) {
          res.status(502).json({
            error: formatMetaApiError(deleteData, 'Meta tidak mengonfirmasi penghapusan objek.'),
          });
          return;
        }
        appendAudit(
          `DELETE_${String(entityType).toUpperCase()}`,
          `${account.name} · ${objectId}`,
          getClientIp(req)
        );
        res.json({ ok: true, deleted: true });
        return;
      }

      const hasDailyBudget = updates.dailyBudget !== undefined;
      const hasLifetimeBudget = updates.lifetimeBudget !== undefined;
      if (hasDailyBudget || hasLifetimeBudget) {
        const accountUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(accountId)}?fields=currency`;
        const currencyResp = await fetchMetaWithRetry(accountUrl, account.token);
        const currencyData = (await currencyResp.json()) as {
          currency?: string;
          error?: { code?: number; message?: string };
        };
        if (!currencyResp.ok || currencyData.error || !currencyData.currency) {
          res.status(502).json({
            error: formatMetaApiError(currencyData, 'Gagal membaca mata uang Ad Account.'),
          });
          return;
        }
        const currency = currencyData.currency.toUpperCase();
        const divisor = ['IDR', 'JPY', 'KRW'].includes(currency) ? 1 : 100;
        const amount = hasDailyBudget ? updates.dailyBudget : updates.lifetimeBudget;
        const minorUnits = Math.round(amount * divisor);
        if (!Number.isSafeInteger(minorUnits) || Math.abs(minorUnits / divisor - amount) > 0.000001) {
          res.status(400).json({
            error: `Anggaran ${currency} memiliki jumlah desimal yang tidak valid.`,
          });
          return;
        }
        apiUpdates[hasDailyBudget ? 'daily_budget' : 'lifetime_budget'] = String(minorUnits);
      }

      const updateResp = await fetchMetaWithRetry(objectUrl, account.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiUpdates),
      });
      const updateData = (await updateResp.json()) as {
        success?: boolean;
        error?: { code?: number; message?: string };
      };
      if (!updateResp.ok || updateData.error || updateData.success !== true) {
        res.status(502).json({
          error: formatMetaApiError(updateData, 'Meta tidak mengonfirmasi perubahan objek.'),
        });
        return;
      }
      appendAudit(
        `UPDATE_${String(entityType).toUpperCase()}`,
        `${account.name} · ${objectId}`,
        getClientIp(req)
      );
      res.json({ ok: true, updated: true });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghubungi Meta Graph API.',
      });
    }
  });

  // Workspace Persistence API (Leads, Bookings, Settings, AI History, Audit Logs)
  app.get('/api/workspace', (_req, res) => {
    res.json(workspaceStore);
  });

  app.post('/api/workspace/sync', verifyMutationOrigin, (req, res) => {
    const body = req.body || {};
    if (Array.isArray(body.leads)) workspaceStore.leads = body.leads;
    if (Array.isArray(body.bookings)) workspaceStore.bookings = body.bookings;
    if (body.settings && typeof body.settings === 'object') {
      workspaceStore.settings = { ...workspaceStore.settings, ...body.settings };
    }
    if (Array.isArray(body.aiAnalyses)) {
      workspaceStore.aiAnalyses = body.aiAnalyses.slice(0, 20);
    }
    if (Array.isArray(body.readNotificationIds)) {
      workspaceStore.readNotificationIds = body.readNotificationIds.slice(0, 200);
    }
    saveWorkspaceStore();
    res.json({ ok: true });
  });

  app.get('/api/backup/export', (_req, res) => {
    appendAudit('EXPORT_BACKUP', 'Workspace database JSON', 'local');
    res.json({
      exportedAt: new Date().toISOString(),
      app: 'META ADS MONITOR PRO',
      workspace: workspaceStore,
    });
  });

  app.post('/api/backup/restore', verifyMutationOrigin, (req, res) => {
    const incoming = req.body?.workspace;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Format file backup tidak valid.' });
      return;
    }
    workspaceStore = {
      leads: Array.isArray(incoming.leads) ? incoming.leads : workspaceStore.leads,
      bookings: Array.isArray(incoming.bookings) ? incoming.bookings : workspaceStore.bookings,
      settings:
        incoming.settings && typeof incoming.settings === 'object'
          ? { ...defaultSettings, ...incoming.settings }
          : workspaceStore.settings,
      aiAnalyses: Array.isArray(incoming.aiAnalyses)
        ? incoming.aiAnalyses
        : workspaceStore.aiAnalyses,
      readNotificationIds: Array.isArray(incoming.readNotificationIds)
        ? incoming.readNotificationIds
        : workspaceStore.readNotificationIds,
      auditLogs: workspaceStore.auditLogs,
    };
    saveWorkspaceStore();
    appendAudit('RESTORE_BACKUP', 'Workspace database dipulihkan', getClientIp(req));
    res.json({ ok: true, workspace: workspaceStore });
  });

  app.get('/api/audit', (_req, res) => {
    res.json({ logs: workspaceStore.auditLogs });
  });

  // Server-side AI Ads Analyst (@google/genai)
  app.get('/api/ai/status', (_req, res) => {
    res.json({
      configured: Boolean(getGeminiClient()),
      model: GEMINI_MODEL,
    });
  });

  app.post('/api/ai/analyze', verifyMutationOrigin, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Layanan AI belum dikonfigurasi. Periksa GEMINI_API_KEY pada panel Settings > Secrets.',
      });
      return;
    }

    const payload = req.body || {};
    const dateRangeLabel = String(payload.dateRangeLabel || '30 Hari Terakhir');
    const currency = String(payload.currency || 'IDR');

    const systemInstruction = `Anda adalah AI Ads Analyst senior berbahasa Indonesia untuk aplikasi META ADS MONITOR PRO.
ATURAN KETAT (WAJIB DIPATUHI):
1. Gunakan HANYA angka dan fakta yang benar-benar ada pada JSON data input dari Meta Marketing API.
2. DILARANG KERAS mengarang angka, persentase, penyebab, atau kesimpulan di luar data input.
3. Jika sebuah metrik atau data bernilai 0 atau kosong / tidak tersedia (misalnya ROAS 0 karena belum ada nilai konversi, atau tidak ada data harian), tuliskan secara eksplisit "Data belum tersedia".
4. Jelaskan metrik dengan bahasa Indonesia yang jelas, ramah pemula, namun tajam secara analitis.
5. Jangan pernah menyarankan penghentian iklan otomatis tanpa persetujuan pengguna; selalu gunakan kata "pertimbangkan" atau "rekomendasi untuk ditinjau pengguna".`;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Analisis data performa Meta Ads aktual berikut (Periode: ${dateRangeLabel}, Mata Uang: ${currency}):\n${JSON.stringify(
          payload.snapshot || {},
          null,
          2
        )}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description:
                  'Ringkasan eksekutif performa iklan secara menyeluruh dalam bahasa Indonesia sederhana.',
              },
              dailySummary: {
                type: Type.STRING,
                description:
                  'Ringkasan tren harian (spend, hasil, CTR, atau nyatakan data belum tersedia jika seri harian kosong).',
              },
              costAlerts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Daftar temuan kenaikan biaya (CPC, CPM, Cost per Result) berdasarkan data aktual.',
              },
              ctrAlerts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Daftar campaign atau iklan dengan CTR rendah/menurun berdasarkan data aktual.',
              },
              topCampaigns: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Campaign dengan performa terbaik beserta angka aktualnya.',
              },
              evaluateCampaigns: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Campaign yang membutuhkan evaluasi lebih lanjut beserta metrik aktualnya.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Saran optimasi konkret berbasis data aktual untuk ditinjau pengguna.',
              },
            },
            required: [
              'summary',
              'dailySummary',
              'costAlerts',
              'ctrAlerts',
              'topCampaigns',
              'evaluateCampaigns',
              'recommendations',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const record = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        mode: 'LIVE',
        dateRangeLabel,
        currency,
        summary: parsed.summary || 'Data belum tersedia.',
        dailySummary: parsed.dailySummary || 'Data belum tersedia.',
        costAlerts: Array.isArray(parsed.costAlerts) ? parsed.costAlerts : [],
        ctrAlerts: Array.isArray(parsed.ctrAlerts) ? parsed.ctrAlerts : [],
        topCampaigns: Array.isArray(parsed.topCampaigns) ? parsed.topCampaigns : [],
        evaluateCampaigns: Array.isArray(parsed.evaluateCampaigns)
          ? parsed.evaluateCampaigns
          : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      };

      workspaceStore.aiAnalyses.unshift(record);
      if (workspaceStore.aiAnalyses.length > 20) {
        workspaceStore.aiAnalyses.length = 20;
      }
      saveWorkspaceStore();
      appendAudit('AI_ANALYST_AUDIT', `LIVE · ${dateRangeLabel}`, getClientIp(req));
      res.json({ analysis: record });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan AI Ads Analyst.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/chat', verifyMutationOrigin, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Layanan AI belum dikonfigurasi. Periksa GEMINI_API_KEY pada panel Settings > Secrets.',
      });
      return;
    }

    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const snapshot = req.body?.snapshot || {};

    if (!message) {
      res.status(400).json({ error: 'Pertanyaan tidak boleh kosong.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Data Aktual Meta Ads:\n${JSON.stringify(
          snapshot
        )}\n\nPertanyaan Pengguna:\n${message}`,
        config: {
          systemInstruction: `Anda adalah AI Ads Analyst untuk META ADS MONITOR PRO. Jawab pertanyaan pengguna dalam bahasa Indonesia yang ringkas, mudah dipahami pemula, dan 100% berdasar data JSON yang diberikan. Jika informasi tidak ada dalam data, jawab jujur bahwa "Data belum tersedia". Jangan mengarang angka.`,
        },
      });
      res.json({ reply: response.text || 'Data belum tersedia.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Ads Analyst.';
      res.status(502).json({ error: msg });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir =
      process.env.APP_DIST_DIR?.trim() || path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(
      `META ADS MONITOR PRO listening on http://${HOST}:${PORT} (${
        IS_PROD ? 'production' : 'development'
      })`
    );
  });

  if (!process.env.IS_ELECTRON_EMBEDDED) {
    const shutdown = () => {
      httpServer.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 4000).unref();
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
