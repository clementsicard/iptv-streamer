import { getXtreamConfig, type XtreamConfig } from './config.js';
import type { AppDb } from './db.js';

export interface XtreamAuthInfo {
  user_info?: {
    username: string;
    status: string;
    auth: number;
    exp_date?: string;
    active_cons?: string;
    max_connections?: string;
    allowed_output_formats?: string[];
  };
  server_info?: {
    url: string;
    port: string;
    https_port?: string;
    server_protocol?: string;
    timezone?: string;
  };
}

export interface EpgProgram {
  id: string;
  title: string;
  description: string;
  start: string;
  end: string;
  startTs: number;
  stopTs: number;
}

export interface SyncState {
  running: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
  resolvedOrigin: string | null;
}

function decodeBase64Safe(val?: string | null): string {
  if (!val) return '';
  try {
    return Buffer.from(val, 'base64').toString('utf8').trim();
  } catch {
    return val;
  }
}

export class XtreamClient {
  private resolvedOrigin: string | null = null;
  private resolvedForUrl: string | null = null;
  readonly syncState: SyncState = {
    running: false,
    lastSyncedAt: null,
    lastError: null,
    resolvedOrigin: null,
  };

  constructor(private readonly db: AppDb) {
    const saved = db.getSetting('last_synced_at');
    if (saved) this.syncState.lastSyncedAt = Number(saved);
  }

  getConfig(): XtreamConfig {
    return getXtreamConfig(this.db);
  }

  resetResolvedOrigin(): void {
    this.resolvedOrigin = null;
    this.resolvedForUrl = null;
    this.syncState.resolvedOrigin = null;
  }

  private getEffectiveBaseUrl(cfg: XtreamConfig): string {
    if (this.resolvedOrigin && this.resolvedForUrl === cfg.url) {
      return this.resolvedOrigin;
    }
    return cfg.url;
  }

  async fetchJson<T>(action?: string, extraParams?: Record<string, string | number>, timeoutMs = 30000): Promise<T> {
    const cfg = this.getConfig();
    if (!cfg.url || !cfg.username || !cfg.password) {
      throw new Error('Xtream credentials are not configured');
    }

    const base = this.getEffectiveBaseUrl(cfg);
    const params = new URLSearchParams({
      username: cfg.username,
      password: cfg.password,
    });
    if (action) params.set('action', action);
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        params.set(k, String(v));
      }
    }

    const url = `${base}/player_api.php?${params.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': cfg.userAgent,
          Accept: 'application/json, text/plain, */*',
        },
        redirect: 'follow',
        signal: controller.signal,
      });

      // Cache final redirected origin so subsequent calls avoid multi-hop redirects
      if (res.url) {
        try {
          const finalUrl = new URL(res.url);
          this.resolvedOrigin = finalUrl.origin;
          this.resolvedForUrl = cfg.url;
          this.syncState.resolvedOrigin = finalUrl.origin;
        } catch {
          // ignore malformed URL
        }
      }

      if (!res.ok) {
        throw new Error(`Xtream API HTTP ${res.status} (${action ?? 'auth'})`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async getAuthInfo(): Promise<XtreamAuthInfo> {
    return this.fetchJson<XtreamAuthInfo>(undefined, undefined, 15000);
  }

  buildStreamUrl(kind: 'live' | 'vod' | 'series', id: number | string, ext: string): string {
    const cfg = this.getConfig();
    const base = this.getEffectiveBaseUrl(cfg);
    const prefix = kind === 'live' ? 'live' : kind === 'vod' ? 'movie' : 'series';
    return `${base}/${prefix}/${encodeURIComponent(cfg.username)}/${encodeURIComponent(cfg.password)}/${id}.${ext}`;
  }

  async syncCatalog(): Promise<{ live: number; vod: number; series: number }> {
    if (this.syncState.running) {
      return this.db.getCounts();
    }
    const cfg = this.getConfig();
    if (!cfg.url || !cfg.username || !cfg.password) {
      throw new Error('Xtream credentials not configured');
    }

    this.syncState.running = true;
    this.syncState.lastError = null;
    try {
      // Warm up resolved origin first via auth
      await this.getAuthInfo();

      const [liveCats, vodCats, seriesCats, liveStreams, vodStreams, seriesList] = await Promise.all([
        this.fetchJson<Array<{ category_id: string; category_name: string }>>('get_live_categories', undefined, 30000),
        this.fetchJson<Array<{ category_id: string; category_name: string }>>('get_vod_categories', undefined, 30000),
        this.fetchJson<Array<{ category_id: string; category_name: string }>>('get_series_categories', undefined, 30000),
        this.fetchJson<Array<Record<string, unknown>>>('get_live_streams', undefined, 60000),
        this.fetchJson<Array<Record<string, unknown>>>('get_vod_streams', undefined, 60000),
        this.fetchJson<Array<Record<string, unknown>>>('get_series', undefined, 60000),
      ]);

      this.db.replaceCatalog(
        'live',
        (Array.isArray(liveCats) ? liveCats : []).map((c) => ({
          id: String(c.category_id),
          name: String(c.category_name || 'Uncategorized').trim(),
        })),
        (Array.isArray(liveStreams) ? liveStreams : []).map((s) => ({
          id: Number(s.stream_id),
          name: String(s.name || `Channel ${s.stream_id}`).trim(),
          categoryId: s.category_id != null ? String(s.category_id) : null,
          icon: s.stream_icon ? String(s.stream_icon) : null,
          rating: null,
          added: s.added ? Number(s.added) || null : null,
          containerExt: 'm3u8',
          epgId: s.epg_channel_id ? String(s.epg_channel_id) : null,
          plot: null,
          year: null,
        }))
      );

      this.db.replaceCatalog(
        'vod',
        (Array.isArray(vodCats) ? vodCats : []).map((c) => ({
          id: String(c.category_id),
          name: String(c.category_name || 'Uncategorized').trim(),
        })),
        (Array.isArray(vodStreams) ? vodStreams : []).map((s) => ({
          id: Number(s.stream_id),
          name: String(s.name || `Movie ${s.stream_id}`).trim(),
          categoryId: s.category_id != null ? String(s.category_id) : null,
          icon: s.stream_icon ? String(s.stream_icon) : null,
          rating: s.rating ? String(s.rating) : null,
          added: s.added ? Number(s.added) || null : null,
          containerExt: s.container_extension ? String(s.container_extension) : 'mp4',
          epgId: null,
          plot: null,
          year: extractYear(String(s.name || '')),
        }))
      );

      this.db.replaceCatalog(
        'series',
        (Array.isArray(seriesCats) ? seriesCats : []).map((c) => ({
          id: String(c.category_id),
          name: String(c.category_name || 'Uncategorized').trim(),
        })),
        (Array.isArray(seriesList) ? seriesList : []).map((s) => ({
          id: Number(s.series_id),
          name: String(s.name || `Series ${s.series_id}`).trim(),
          categoryId: s.category_id != null ? String(s.category_id) : null,
          icon: s.cover ? String(s.cover) : null,
          rating: s.rating ? String(s.rating) : null,
          added: s.last_modified ? Number(s.last_modified) || null : null,
          containerExt: null,
          epgId: null,
          plot: s.plot ? String(s.plot) : null,
          year: s.releaseDate ? String(s.releaseDate).slice(0, 4) : extractYear(String(s.name || '')),
        }))
      );

      const now = Date.now();
      this.syncState.lastSyncedAt = now;
      this.db.setSetting('last_synced_at', String(now));
      return this.db.getCounts();
    } catch (err) {
      this.syncState.lastError = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      this.syncState.running = false;
    }
  }

  async getShortEpg(streamId: number): Promise<EpgProgram[]> {
    const cached = this.db.getCachedEpg(streamId) as EpgProgram[] | null;
    if (cached) return cached;

    try {
      const data = await this.fetchJson<{ epg_listings?: Array<Record<string, unknown>> }>(
        'get_short_epg',
        { stream_id: streamId, limit: 6 },
        10000
      );
      const programs: EpgProgram[] = (data.epg_listings || []).map((e) => ({
        id: String(e.id || `${streamId}-${e.start_timestamp}`),
        title: decodeBase64Safe(String(e.title || '')),
        description: decodeBase64Safe(String(e.description || '')),
        start: String(e.start || ''),
        end: String(e.end || ''),
        startTs: Number(e.start_timestamp || 0),
        stopTs: Number(e.stop_timestamp || 0),
      }));
      this.db.setCachedEpg(streamId, programs);
      return programs;
    } catch {
      return [];
    }
  }

  async getSeriesInfo(seriesId: number): Promise<unknown> {
    return this.fetchJson('get_series_info', { series_id: seriesId }, 20000);
  }

  async getVodInfo(vodId: number): Promise<unknown> {
    return this.fetchJson('get_vod_info', { vod_id: vodId }, 20000);
  }
}

function extractYear(title: string): string | null {
  const m = title.match(/\b(19\d{2}|20\d{2})\b/);
  return m ? m[1] : null;
}
