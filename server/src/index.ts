import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { getServerConfig, getXtreamConfig, loadDotEnv } from './config.js';
import { AppDb } from './db.js';
import { XtreamClient } from './xtream.js';
import { StreamProxy } from './proxy.js';
import { registerApiRoutes } from './routes.js';

loadDotEnv();
const cfg = getServerConfig();
const db = new AppDb(cfg.dataDir);
const xtream = new XtreamClient(db);
const proxy = new StreamProxy(xtream, cfg.proxySecret);

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
  },
});

app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
  const str = typeof body === 'string' ? body : body.toString('utf8');
  if (!str || !str.trim()) return done(null, {});
  try {
    done(null, JSON.parse(str));
  } catch (err) {
    done(err as Error, undefined);
  }
});

await app.register(cors, {
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

registerApiRoutes(app, db, xtream);
proxy.register(app);

// Serve built web SPA if present
if (fs.existsSync(cfg.webDistDir)) {
  await app.register(fastifyStatic, {
    root: cfg.webDistDir,
    prefix: '/',
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || req.url.startsWith('/stream/')) {
      return reply.code(404).send({ error: 'Not found' });
    }
    const indexHtml = path.join(cfg.webDistDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      return reply.type('text/html; charset=utf-8').send(fs.createReadStream(indexHtml));
    }
    return reply.code(404).send({ error: 'Web UI not built' });
  });
}

// Initial background sync if catalog is empty and credentials exist
const startSyncIfNeeded = async () => {
  const xcfg = getXtreamConfig(db);
  if (!xcfg.url || !xcfg.username || !xcfg.password) return;
  const counts = db.getCounts();
  const total = counts.live + counts.vod + counts.series;
  const lastSync = xtream.syncState.lastSyncedAt || 0;
  const stale = Date.now() - lastSync > cfg.syncIntervalMinutes * 60 * 1000;
  if (total === 0 || stale) {
    app.log.info('Starting catalog sync from Xtream provider...');
    try {
      const updated = await xtream.syncCatalog();
      app.log.info({ updated }, 'Catalog sync complete');
    } catch (err) {
      app.log.error({ err }, 'Background catalog sync failed');
    }
  }
};

const syncTimer = setInterval(() => {
  void startSyncIfNeeded();
}, cfg.syncIntervalMinutes * 60 * 1000);
syncTimer.unref();

const shutdown = async () => {
  clearInterval(syncTimer);
  await app.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: cfg.port, host: cfg.host });
app.log.info(`IPTV Streamer listening on http://${cfg.host}:${cfg.port}`);
void startSyncIfNeeded();
