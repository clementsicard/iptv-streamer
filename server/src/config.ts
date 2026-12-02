import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AppDb } from './db.js';

export interface XtreamConfig {
  url: string;
  username: string;
  password: string;
  name: string;
  userAgent: string;
}

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  syncIntervalMinutes: number;
  proxySecret: string;
  webDistDir: string;
}

export function loadDotEnv(cwd = process.cwd()): void {
  const candidates = [path.resolve(cwd, '.env'), path.resolve(cwd, '..', '.env')];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
    break;
  }
}

export function getServerConfig(): ServerConfig {
  const cwd = process.cwd();
  const dataDir = path.resolve(cwd, process.env.DATA_DIR || (fs.existsSync(path.join(cwd, 'server')) ? './data' : '../data'));
  fs.mkdirSync(dataDir, { recursive: true });

  const webCandidates = [
    path.resolve(cwd, 'web', 'dist'),
    path.resolve(cwd, '..', 'web', 'dist'),
    path.resolve(cwd, 'public'),
  ];
  const webDistDir = webCandidates.find((p) => fs.existsSync(p)) || webCandidates[0];

  return {
    port: Number(process.env.PORT || 8090),
    host: process.env.HOST || '0.0.0.0',
    dataDir,
    syncIntervalMinutes: Math.max(15, Number(process.env.SYNC_INTERVAL_MINUTES || 360)),
    proxySecret: process.env.PROXY_SECRET || crypto.randomBytes(32).toString('hex'),
    webDistDir,
  };
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getXtreamConfig(db: AppDb): XtreamConfig {
  const url = normalizeBaseUrl(db.getSetting('xtream_url') ?? process.env.XTREAM_URL ?? '');
  const username = (db.getSetting('xtream_username') ?? process.env.XTREAM_USERNAME ?? '').trim();
  const password = (db.getSetting('xtream_password') ?? process.env.XTREAM_PASSWORD ?? '').trim();
  const name = (db.getSetting('xtream_name') ?? process.env.XTREAM_NAME ?? username) || 'IPTV';
  const userAgent = (db.getSetting('xtream_user_agent') ?? process.env.XTREAM_USER_AGENT ?? 'IPTVSmartersPlayer').trim() || 'IPTVSmartersPlayer';
  return { url, username, password, name, userAgent };
}

export function saveXtreamConfig(db: AppDb, cfg: Partial<XtreamConfig>): XtreamConfig {
  if (cfg.url !== undefined) db.setSetting('xtream_url', normalizeBaseUrl(cfg.url));
  if (cfg.username !== undefined) db.setSetting('xtream_username', cfg.username.trim());
  if (cfg.password !== undefined) db.setSetting('xtream_password', cfg.password.trim());
  if (cfg.name !== undefined) db.setSetting('xtream_name', cfg.name.trim());
  if (cfg.userAgent !== undefined) db.setSetting('xtream_user_agent', cfg.userAgent.trim() || 'IPTVSmartersPlayer');
  return getXtreamConfig(db);
}
