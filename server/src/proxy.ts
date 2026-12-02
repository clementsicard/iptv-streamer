import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { XtreamClient } from './xtream.js';

interface ActiveStream {
  id: string;
  controller: AbortController;
  startedAt: number;
}

export class StreamProxy {
  private activeLiveStream: ActiveStream | null = null;

  constructor(
    private readonly xtream: XtreamClient,
    private readonly secret: string
  ) {}

  signUrl(targetUrl: string): string {
    const encoded = Buffer.from(targetUrl, 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url').slice(0, 24);
    return `/stream/hls?u=${encoded}&s=${sig}`;
  }

  verifySignedUrl(encoded?: string, sig?: string): string | null {
    if (!encoded || !sig) return null;
    const expected = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url').slice(0, 24);
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const url = Buffer.from(encoded, 'base64url').toString('utf8');
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return url;
    } catch {
      return null;
    }
  }

  rewriteM3u8(body: string, baseUrl: string): string {
    return body
      .split(/\r?\n/)
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          // Rewrite URI="..." attributes inside tags like #EXT-X-KEY or #EXT-X-MAP
          return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
            try {
              const abs = new URL(rawUri, baseUrl).toString();
              return `URI="${this.signUrl(abs)}"`;
            } catch {
              return `URI="${rawUri}"`;
            }
          });
        }
        try {
          const abs = new URL(trimmed, baseUrl).toString();
          return this.signUrl(abs);
        } catch {
          return line;
        }
      })
      .join('\n');
  }

  private replaceActiveLive(streamKey: string): AbortController {
    if (this.activeLiveStream && this.activeLiveStream.id !== streamKey) {
      try {
        this.activeLiveStream.controller.abort();
      } catch {
        // ignore
      }
      this.activeLiveStream = null;
    }
    const controller = new AbortController();
    this.activeLiveStream = { id: streamKey, controller, startedAt: Date.now() };
    return controller;
  }

  register(app: FastifyInstance): void {
    // 1. Live HLS manifest proxy: /stream/live/:id.m3u8
    app.get('/stream/live/:file', async (req: FastifyRequest<{ Params: { file: string } }>, reply: FastifyReply) => {
      const file = req.params.file;
      const m = file.match(/^(\d+)\.(m3u8|ts)$/);
      if (!m) return reply.code(400).send({ error: 'Invalid stream format' });

      const streamId = m[1];
      const ext = m[2];
      const cfg = this.xtream.getConfig();
      const upstreamUrl = this.xtream.buildStreamUrl('live', streamId, ext);

      if (ext === 'm3u8') {
        // Abort any open long-lived TS stream for another channel
        if (this.activeLiveStream && this.activeLiveStream.id !== `live:${streamId}`) {
          try {
            this.activeLiveStream.controller.abort();
          } catch {
            // ignore
          }
          this.activeLiveStream = null;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const res = await fetch(upstreamUrl, {
            headers: { 'User-Agent': cfg.userAgent },
            redirect: 'follow',
            signal: controller.signal,
          });
          if (!res.ok) {
            return reply.code(res.status === 404 ? 404 : 502).send({ error: `Upstream HTTP ${res.status}` });
          }
          const finalUrl = res.url || upstreamUrl;
          const text = await res.text();
          const rewritten = this.rewriteM3u8(text, finalUrl);
          return reply
            .header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8')
            .header('Cache-Control', 'no-store, no-cache, must-revalidate')
            .send(rewritten);
        } catch (err) {
          return reply.code(502).send({ error: err instanceof Error ? err.message : 'Upstream fetch failed' });
        } finally {
          clearTimeout(timer);
        }
      }

      // Continuous MPEG-TS stream (for Android TV / VLC fallback)
      const controller = this.replaceActiveLive(`live:${streamId}`);
      req.raw.on('close', () => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
        if (this.activeLiveStream?.controller === controller) {
          this.activeLiveStream = null;
        }
      });

      try {
        const res = await fetch(upstreamUrl, {
          headers: { 'User-Agent': cfg.userAgent },
          redirect: 'follow',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          return reply.code(502).send({ error: `Upstream HTTP ${res.status}` });
        }
        reply.header('Content-Type', 'video/mp2t');
        reply.header('Cache-Control', 'no-store');
        return reply.send(Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream));
      } catch {
        if (!reply.sent) return reply.code(502).send({ error: 'Stream closed' });
      }
    });

    // 2. Signed HLS sub-playlist or segment proxy: /stream/hls?u=...&s=...
    app.get('/stream/hls', async (req: FastifyRequest<{ Querystring: { u?: string; s?: string } }>, reply: FastifyReply) => {
      const targetUrl = this.verifySignedUrl(req.query.u, req.query.s);
      if (!targetUrl) return reply.code(403).send({ error: 'Invalid stream signature' });

      const cfg = this.xtream.getConfig();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      req.raw.on('close', () => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
      });

      try {
        const res = await fetch(targetUrl, {
          headers: { 'User-Agent': cfg.userAgent },
          redirect: 'follow',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          return reply.code(res.status === 404 ? 404 : 502).send({ error: `Segment HTTP ${res.status}` });
        }

        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const finalUrl = res.url || targetUrl;
        const isManifest =
          ct.includes('mpegurl') ||
          finalUrl.split('?')[0].toLowerCase().endsWith('.m3u8');

        if (isManifest) {
          const text = await res.text();
          const rewritten = this.rewriteM3u8(text, finalUrl);
          return reply
            .header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8')
            .header('Cache-Control', 'no-store')
            .send(rewritten);
        }

        // IPTV CDNs sometimes serve MPEG-TS segments with .js / text/plain content types
        const effectiveCt =
          ct && !ct.includes('javascript') && !ct.includes('text/plain') && !ct.includes('text/html')
            ? ct
            : 'video/mp2t';

        reply.header('Content-Type', effectiveCt);
        reply.header('Cache-Control', 'public, max-age=30');
        const contentLength = res.headers.get('content-length');
        if (contentLength) reply.header('Content-Length', contentLength);
        return reply.send(Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream));
      } catch (err) {
        if (!reply.sent) {
          return reply.code(502).send({ error: err instanceof Error ? err.message : 'Segment proxy failed' });
        }
      } finally {
        clearTimeout(timer);
      }
    });

    // 3. VOD and Series progressive proxy with HTTP Range support
    const handleProgressive = async (
      kind: 'vod' | 'series',
      req: FastifyRequest<{ Params: { file: string } }>,
      reply: FastifyReply
    ) => {
      const m = req.params.file.match(/^(\d+)\.([a-zA-Z0-9]{2,5})$/);
      if (!m) return reply.code(400).send({ error: 'Invalid media identifier' });

      const [, mediaId, ext] = m;
      const cfg = this.xtream.getConfig();
      const upstreamUrl = this.xtream.buildStreamUrl(kind, mediaId, ext);

      const headers: Record<string, string> = { 'User-Agent': cfg.userAgent };
      if (req.headers.range) headers['Range'] = req.headers.range;

      const controller = new AbortController();
      req.raw.on('close', () => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
      });

      try {
        const res = await fetch(upstreamUrl, {
          headers,
          redirect: 'follow',
          signal: controller.signal,
        });

        if (!res.ok && res.status !== 206) {
          return reply.code(res.status === 404 ? 404 : 502).send({ error: `Media HTTP ${res.status}` });
        }
        if (!res.body) return reply.code(502).send({ error: 'Empty upstream body' });

        reply.code(res.status);
        const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
        for (const h of passHeaders) {
          const val = res.headers.get(h);
          if (val) reply.header(h, val);
        }
        if (!res.headers.get('accept-ranges')) {
          reply.header('Accept-Ranges', 'bytes');
        }
        return reply.send(Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream));
      } catch (err) {
        if (!reply.sent) {
          return reply.code(502).send({ error: err instanceof Error ? err.message : 'Media proxy failed' });
        }
      }
    };

    app.get('/stream/vod/:file', (req: FastifyRequest<{ Params: { file: string } }>, reply) =>
      handleProgressive('vod', req, reply)
    );
    app.get('/stream/series/:file', (req: FastifyRequest<{ Params: { file: string } }>, reply) =>
      handleProgressive('series', req, reply)
    );

    // 4. Image proxy for HTTP logos/posters (avoids HTTPS mixed content over Tailscale Serve)
    app.get('/stream/img', async (req: FastifyRequest<{ Querystring: { u?: string } }>, reply: FastifyReply) => {
      const raw = req.query.u;
      if (!raw) return reply.code(400).send();
      let parsed: URL;
      try {
        parsed = new URL(raw);
      } catch {
        return reply.code(400).send();
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return reply.code(400).send();
      }
      // Block local/private targets
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host.startsWith('127.') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        host === '::1' ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
      ) {
        return reply.code(403).send();
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(parsed.toString(), {
          headers: { 'User-Agent': this.xtream.getConfig().userAgent },
          redirect: 'follow',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return reply.code(404).send();
        const ct = res.headers.get('content-type') || 'image/jpeg';
        if (!ct.startsWith('image/')) return reply.code(415).send();
        reply.header('Content-Type', ct);
        reply.header('Cache-Control', 'public, max-age=86400');
        return reply.send(Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream));
      } catch {
        return reply.code(404).send();
      } finally {
        clearTimeout(timer);
      }
    });
  }
}
