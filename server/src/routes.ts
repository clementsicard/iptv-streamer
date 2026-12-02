import type { FastifyInstance, FastifyRequest } from 'fastify';
import { getXtreamConfig, saveXtreamConfig } from './config.js';
import type { AppDb, MediaKind } from './db.js';
import type { XtreamClient } from './xtream.js';

function isMediaKind(v: string): v is MediaKind {
  return v === 'live' || v === 'vod' || v === 'series';
}

export function registerApiRoutes(app: FastifyInstance, db: AppDb, xtream: XtreamClient): void {
  app.get('/api/health', async () => ({
    ok: true,
    counts: db.getCounts(),
    sync: xtream.syncState,
  }));

  app.get('/api/status', async () => {
    const cfg = getXtreamConfig(db);
    const configured = Boolean(cfg.url && cfg.username && cfg.password);
    let account: Record<string, unknown> | null = null;
    if (configured) {
      try {
        const info = await xtream.getAuthInfo();
        account = {
          status: info.user_info?.status ?? 'Unknown',
          expDate: info.user_info?.exp_date ? Number(info.user_info.exp_date) : null,
          activeConnections: Number(info.user_info?.active_cons ?? 0),
          maxConnections: Number(info.user_info?.max_connections ?? 1),
          allowedFormats: info.user_info?.allowed_output_formats ?? ['m3u8', 'ts'],
          timezone: info.server_info?.timezone ?? null,
        };
      } catch (err) {
        account = { error: err instanceof Error ? err.message : 'Unable to reach provider' };
      }
    }
    return {
      configured,
      profile: {
        name: cfg.name,
        url: cfg.url,
        username: cfg.username,
        userAgent: cfg.userAgent,
      },
      counts: db.getCounts(),
      sync: xtream.syncState,
      account,
    };
  });

  app.put('/api/settings', async (req: FastifyRequest<{ Body: Record<string, string> }>) => {
    const body = req.body || {};
    const updated = saveXtreamConfig(db, {
      url: body.url,
      username: body.username,
      password: body.password || undefined,
      name: body.name,
      userAgent: body.userAgent,
    });
    xtream.resetResolvedOrigin();
    return {
      ok: true,
      profile: {
        name: updated.name,
        url: updated.url,
        username: updated.username,
        userAgent: updated.userAgent,
      },
    };
  });

  app.post('/api/sync', async (_req, reply) => {
    try {
      const counts = await xtream.syncCatalog();
      return { ok: true, counts, syncedAt: xtream.syncState.lastSyncedAt };
    } catch (err) {
      return reply.code(502).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  });

  app.get('/api/categories', async (req: FastifyRequest<{ Querystring: { kind?: string; includeHidden?: string } }>, reply) => {
    const kind = req.query.kind || 'live';
    if (!isMediaKind(kind)) return reply.code(400).send({ error: 'Invalid kind' });
    const includeHidden = req.query.includeHidden === '1' || req.query.includeHidden === 'true';
    return { categories: db.listCategories(kind, includeHidden) };
  });

  app.patch('/api/categories/:kind/:id', async (
    req: FastifyRequest<{ Params: { kind: string; id: string }; Body: { pinned?: boolean; hidden?: boolean } }>,
    reply
  ) => {
    if (!isMediaKind(req.params.kind)) return reply.code(400).send({ error: 'Invalid kind' });
    db.setCategoryPref(req.params.kind, req.params.id, req.body || {});
    return { ok: true };
  });

  app.put('/api/categories/:kind/prefs', async (
    req: FastifyRequest<{ Params: { kind: string }; Body: { hiddenIds?: string[]; pinnedIds?: string[] } }>,
    reply
  ) => {
    if (!isMediaKind(req.params.kind)) return reply.code(400).send({ error: 'Invalid kind' });
    db.bulkCategoryPrefs(req.params.kind, req.body?.hiddenIds || [], req.body?.pinnedIds || []);
    return { ok: true, categories: db.listCategories(req.params.kind, true) };
  });

  app.get('/api/items', async (
    req: FastifyRequest<{
      Querystring: {
        kind?: string;
        categoryId?: string;
        search?: string;
        favorites?: string;
        limit?: string;
        offset?: string;
      };
    }>,
    reply
  ) => {
    const kind = req.query.kind || 'live';
    if (!isMediaKind(kind)) return reply.code(400).send({ error: 'Invalid kind' });
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 80)));
    const offset = Math.max(0, Number(req.query.offset || 0));
    const result = db.queryItems({
      kind,
      categoryId: req.query.categoryId,
      search: req.query.search,
      favoritesOnly: req.query.favorites === '1' || req.query.favorites === 'true',
      limit,
      offset,
    });
    return {
      ...result,
      limit,
      offset,
    };
  });

  app.get('/api/items/:kind/:id', async (req: FastifyRequest<{ Params: { kind: string; id: string } }>, reply) => {
    if (!isMediaKind(req.params.kind)) return reply.code(400).send({ error: 'Invalid kind' });
    const item = db.getItem(req.params.kind, Number(req.params.id));
    if (!item) return reply.code(404).send({ error: 'Not found' });
    return { item };
  });

  app.get('/api/epg/:streamId', async (req: FastifyRequest<{ Params: { streamId: string } }>) => {
    const streamId = Number(req.params.streamId);
    const programs = await xtream.getShortEpg(streamId);
    return { streamId, programs };
  });

  app.get('/api/vod/:id', async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
    try {
      const id = Number(req.params.id);
      const [item, info] = await Promise.all([
        Promise.resolve(db.getItem('vod', id)),
        xtream.getVodInfo(id).catch(() => null),
      ]);
      return { item, info };
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : 'Failed to load movie info' });
    }
  });

  app.get('/api/series/:id', async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
    try {
      const id = Number(req.params.id);
      const [item, raw] = await Promise.all([
        Promise.resolve(db.getItem('series', id)),
        xtream.getSeriesInfo(id) as Promise<Record<string, unknown>>,
      ]);
      const episodesObj = (raw?.episodes as Record<string, Array<Record<string, unknown>>>) || {};
      const seasons = Object.keys(episodesObj)
        .sort((a, b) => Number(a) - Number(b))
        .map((seasonKey) => ({
          seasonNumber: Number(seasonKey),
          episodes: (episodesObj[seasonKey] || []).map((ep) => ({
            id: Number(ep.id),
            episodeNum: Number(ep.episode_num || 0),
            seasonNum: Number(ep.season || seasonKey),
            title: String(ep.title || `Episode ${ep.episode_num}`),
            containerExt: String(ep.container_extension || 'mp4'),
            plot: (ep.info as Record<string, unknown> | undefined)?.plot
              ? String((ep.info as Record<string, unknown>).plot)
              : null,
            duration: (ep.info as Record<string, unknown> | undefined)?.duration
              ? String((ep.info as Record<string, unknown>).duration)
              : null,
            image: (ep.info as Record<string, unknown> | undefined)?.movie_image
              ? String((ep.info as Record<string, unknown>).movie_image)
              : null,
          })),
        }));
      return {
        item,
        info: raw?.info ?? null,
        seasons,
      };
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : 'Failed to load series info' });
    }
  });

  app.get('/api/favorites', async (req: FastifyRequest<{ Querystring: { kind?: string } }>, reply) => {
    if (req.query.kind && !isMediaKind(req.query.kind)) {
      return reply.code(400).send({ error: 'Invalid kind' });
    }
    return { items: db.listFavorites(req.query.kind as MediaKind | undefined) };
  });

  app.post('/api/favorites/:kind/:id', async (req: FastifyRequest<{ Params: { kind: string; id: string } }>, reply) => {
    if (!isMediaKind(req.params.kind)) return reply.code(400).send({ error: 'Invalid kind' });
    const isFavorite = db.toggleFavorite(req.params.kind, Number(req.params.id));
    return { ok: true, isFavorite };
  });

  app.get('/api/history', async (req: FastifyRequest<{ Querystring: { limit?: string } }>) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 40)));
    return { items: db.listHistory(limit) };
  });

  app.post('/api/history', async (
    req: FastifyRequest<{
      Body: {
        kind: MediaKind;
        itemId: number;
        episodeId?: number | null;
        seasonNum?: number | null;
        episodeNum?: number | null;
        episodeTitle?: string | null;
        positionSec?: number;
        durationSec?: number;
      };
    }>,
    reply
  ) => {
    const b = req.body;
    if (!b || !isMediaKind(b.kind) || !Number.isFinite(Number(b.itemId))) {
      return reply.code(400).send({ error: 'Invalid history payload' });
    }
    db.recordHistory({
      kind: b.kind,
      itemId: Number(b.itemId),
      episodeId: b.episodeId ? Number(b.episodeId) : null,
      seasonNum: b.seasonNum ? Number(b.seasonNum) : null,
      episodeNum: b.episodeNum ? Number(b.episodeNum) : null,
      episodeTitle: b.episodeTitle ?? null,
      positionSec: Math.max(0, Number(b.positionSec || 0)),
      durationSec: Math.max(0, Number(b.durationSec || 0)),
    });
    return { ok: true };
  });

  app.delete('/api/history/:kind/:id', async (req: FastifyRequest<{ Params: { kind: string; id: string } }>, reply) => {
    if (!isMediaKind(req.params.kind)) return reply.code(400).send({ error: 'Invalid kind' });
    db.removeHistory(req.params.kind, Number(req.params.id));
    return { ok: true };
  });
}
