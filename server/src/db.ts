import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type MediaKind = 'live' | 'vod' | 'series';

export interface CategoryRow {
  kind: MediaKind;
  id: string;
  name: string;
  sort_order: number;
  pinned: number;
  hidden: number;
  item_count: number;
}

export interface ItemRow {
  kind: MediaKind;
  id: number;
  name: string;
  category_id: string | null;
  category_name?: string | null;
  icon: string | null;
  rating: string | null;
  added: number | null;
  container_ext: string | null;
  epg_id: string | null;
  plot: string | null;
  year: string | null;
  is_favorite?: number;
  position_sec?: number | null;
  duration_sec?: number | null;
  episode_id?: number | null;
  season_num?: number | null;
  episode_num?: number | null;
  episode_title?: string | null;
  watched_at?: number | null;
}

export interface HistoryUpsert {
  kind: MediaKind;
  itemId: number;
  episodeId?: number | null;
  seasonNum?: number | null;
  episodeNum?: number | null;
  episodeTitle?: string | null;
  positionSec: number;
  durationSec: number;
}

export function normalizeForSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export class AppDb {
  readonly db: DatabaseSync;

  constructor(dataDir: string) {
    const dbPath = path.join(dataDir, 'iptv.sqlite');
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS categories (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (kind, id)
      );

      CREATE TABLE IF NOT EXISTS category_prefs (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (kind, id)
      );

      CREATE TABLE IF NOT EXISTS items (
        kind TEXT NOT NULL,
        id INTEGER NOT NULL,
        name TEXT NOT NULL,
        name_norm TEXT NOT NULL,
        category_id TEXT,
        icon TEXT,
        rating TEXT,
        added INTEGER,
        container_ext TEXT,
        epg_id TEXT,
        plot TEXT,
        year TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (kind, id)
      );

      CREATE INDEX IF NOT EXISTS idx_items_kind_cat ON items (kind, category_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_items_kind_norm ON items (kind, name_norm);
      CREATE INDEX IF NOT EXISTS idx_items_kind_added ON items (kind, added DESC);

      CREATE TABLE IF NOT EXISTS favorites (
        kind TEXT NOT NULL,
        item_id INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (kind, item_id)
      );

      CREATE TABLE IF NOT EXISTS history (
        kind TEXT NOT NULL,
        item_id INTEGER NOT NULL,
        episode_id INTEGER,
        season_num INTEGER,
        episode_num INTEGER,
        episode_title TEXT,
        position_sec REAL NOT NULL DEFAULT 0,
        duration_sec REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (kind, item_id)
      );

      CREATE TABLE IF NOT EXISTS epg_cache (
        stream_id INTEGER PRIMARY KEY,
        payload TEXT NOT NULL,
        fetched_at INTEGER NOT NULL
      );
    `);
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  setSetting(key: string, value: string): void {
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  replaceCatalog(
    kind: MediaKind,
    categories: Array<{ id: string; name: string }>,
    items: Array<{
      id: number;
      name: string;
      categoryId: string | null;
      icon: string | null;
      rating: string | null;
      added: number | null;
      containerExt: string | null;
      epgId: string | null;
      plot: string | null;
      year: string | null;
    }>
  ): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM categories WHERE kind = ?').run(kind);
      this.db.prepare('DELETE FROM items WHERE kind = ?').run(kind);

      const insCat = this.db.prepare('INSERT INTO categories (kind, id, name, sort_order) VALUES (?, ?, ?, ?)');
      for (let i = 0; i < categories.length; i++) {
        const c = categories[i];
        insCat.run(kind, c.id, c.name, i);
      }

      const insItem = this.db.prepare(`
        INSERT OR REPLACE INTO items
          (kind, id, name, name_norm, category_id, icon, rating, added, container_ext, epg_id, plot, year, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        insItem.run(
          kind,
          it.id,
          it.name,
          normalizeForSearch(it.name),
          it.categoryId,
          it.icon,
          it.rating,
          it.added,
          it.containerExt,
          it.epgId,
          it.plot,
          it.year,
          i
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getCounts(): Record<MediaKind, number> {
    const rows = this.db.prepare('SELECT kind, COUNT(*) AS cnt FROM items GROUP BY kind').all() as Array<{ kind: MediaKind; cnt: number }>;
    const counts: Record<MediaKind, number> = { live: 0, vod: 0, series: 0 };
    for (const r of rows) counts[r.kind] = Number(r.cnt);
    return counts;
  }

  listCategories(kind: MediaKind, includeHidden = false): CategoryRow[] {
    const sql = `
      SELECT
        c.kind,
        c.id,
        c.name,
        c.sort_order,
        COALESCE(p.pinned, 0) AS pinned,
        COALESCE(p.hidden, 0) AS hidden,
        COUNT(i.id) AS item_count
      FROM categories c
      LEFT JOIN category_prefs p ON p.kind = c.kind AND p.id = c.id
      LEFT JOIN items i ON i.kind = c.kind AND i.category_id = c.id
      WHERE c.kind = ?
      ${includeHidden ? '' : 'AND COALESCE(p.hidden, 0) = 0'}
      GROUP BY c.kind, c.id
      ORDER BY COALESCE(p.pinned, 0) DESC, c.sort_order ASC
    `;
    return this.db.prepare(sql).all(kind) as unknown as CategoryRow[];
  }

  setCategoryPref(kind: MediaKind, id: string, prefs: { pinned?: boolean; hidden?: boolean }): void {
    const current = this.db
      .prepare('SELECT pinned, hidden FROM category_prefs WHERE kind = ? AND id = ?')
      .get(kind, id) as { pinned: number; hidden: number } | undefined;
    const pinned = prefs.pinned !== undefined ? (prefs.pinned ? 1 : 0) : (current?.pinned ?? 0);
    const hidden = prefs.hidden !== undefined ? (prefs.hidden ? 1 : 0) : (current?.hidden ?? 0);
    this.db
      .prepare(`
        INSERT INTO category_prefs (kind, id, pinned, hidden) VALUES (?, ?, ?, ?)
        ON CONFLICT(kind, id) DO UPDATE SET pinned = excluded.pinned, hidden = excluded.hidden
      `)
      .run(kind, id, pinned, hidden);
  }

  bulkCategoryPrefs(kind: MediaKind, hiddenIds: string[], pinnedIds: string[]): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM category_prefs WHERE kind = ?').run(kind);
      const map = new Map<string, { pinned: number; hidden: number }>();
      for (const id of pinnedIds) map.set(id, { pinned: 1, hidden: 0 });
      for (const id of hiddenIds) {
        const existing = map.get(id);
        map.set(id, { pinned: existing ? existing.pinned : 0, hidden: 1 });
      }
      const stmt = this.db.prepare('INSERT INTO category_prefs (kind, id, pinned, hidden) VALUES (?, ?, ?, ?)');
      for (const [id, pref] of map) {
        stmt.run(kind, id, pref.pinned, pref.hidden);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  queryItems(opts: {
    kind: MediaKind;
    categoryId?: string;
    search?: string;
    favoritesOnly?: boolean;
    limit: number;
    offset: number;
  }): { items: ItemRow[]; total: number } {
    const where: string[] = ['i.kind = ?'];
    const params: Array<string | number> = [opts.kind];

    if (opts.categoryId && opts.categoryId !== 'all') {
      where.push('i.category_id = ?');
      params.push(opts.categoryId);
    } else if (!opts.favoritesOnly && !opts.search) {
      // Respect hidden categories in default browsing
      where.push('COALESCE(cp.hidden, 0) = 0');
    }

    if (opts.favoritesOnly) {
      where.push('f.item_id IS NOT NULL');
    }

    if (opts.search && opts.search.trim()) {
      const tokens = normalizeForSearch(opts.search).split(' ').filter(Boolean);
      for (const tok of tokens) {
        where.push('i.name_norm LIKE ?');
        params.push(`%${tok}%`);
      }
    }

    const whereSql = where.join(' AND ');
    const baseJoins = `
      FROM items i
      LEFT JOIN categories c ON c.kind = i.kind AND c.id = i.category_id
      LEFT JOIN category_prefs cp ON cp.kind = i.kind AND cp.id = i.category_id
      LEFT JOIN favorites f ON f.kind = i.kind AND f.item_id = i.id
      LEFT JOIN history h ON h.kind = i.kind AND h.item_id = i.id
    `;

    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt ${baseJoins} WHERE ${whereSql}`)
      .get(...params) as { cnt: number };

    const orderBy = opts.favoritesOnly
      ? 'f.created_at DESC'
      : opts.kind === 'live'
        ? 'COALESCE(cp.pinned, 0) DESC, i.sort_order ASC'
        : 'COALESCE(cp.pinned, 0) DESC, COALESCE(i.added, 0) DESC, i.sort_order ASC';

    const rows = this.db
      .prepare(`
        SELECT
          i.kind, i.id, i.name, i.category_id, c.name AS category_name,
          i.icon, i.rating, i.added, i.container_ext, i.epg_id, i.plot, i.year,
          CASE WHEN f.item_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite,
          h.position_sec, h.duration_sec, h.episode_id, h.season_num, h.episode_num, h.episode_title, h.updated_at AS watched_at
        ${baseJoins}
        WHERE ${whereSql}
        ORDER BY ${orderBy}
        LIMIT ? OFFSET ?
      `)
      .all(...params, opts.limit, opts.offset) as unknown as ItemRow[];

    return { items: rows, total: Number(countRow.cnt) };
  }

  getItem(kind: MediaKind, id: number): ItemRow | null {
    const row = this.db
      .prepare(`
        SELECT
          i.kind, i.id, i.name, i.category_id, c.name AS category_name,
          i.icon, i.rating, i.added, i.container_ext, i.epg_id, i.plot, i.year,
          CASE WHEN f.item_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite,
          h.position_sec, h.duration_sec, h.episode_id, h.season_num, h.episode_num, h.episode_title, h.updated_at AS watched_at
        FROM items i
        LEFT JOIN categories c ON c.kind = i.kind AND c.id = i.category_id
        LEFT JOIN favorites f ON f.kind = i.kind AND f.item_id = i.id
        LEFT JOIN history h ON h.kind = i.kind AND h.item_id = i.id
        WHERE i.kind = ? AND i.id = ?
      `)
      .get(kind, id) as unknown as ItemRow | undefined;
    return row ?? null;
  }

  toggleFavorite(kind: MediaKind, itemId: number): boolean {
    const exists = this.db
      .prepare('SELECT 1 FROM favorites WHERE kind = ? AND item_id = ?')
      .get(kind, itemId);
    if (exists) {
      this.db.prepare('DELETE FROM favorites WHERE kind = ? AND item_id = ?').run(kind, itemId);
      return false;
    }
    this.db.prepare('INSERT INTO favorites (kind, item_id, created_at) VALUES (?, ?, ?)').run(kind, itemId, Date.now());
    return true;
  }

  listFavorites(kind?: MediaKind): ItemRow[] {
    const where = kind ? 'WHERE f.kind = ?' : '';
    const params = kind ? [kind] : [];
    return this.db
      .prepare(`
        SELECT
          i.kind, i.id, i.name, i.category_id, c.name AS category_name,
          i.icon, i.rating, i.added, i.container_ext, i.epg_id, i.plot, i.year,
          1 AS is_favorite,
          h.position_sec, h.duration_sec, h.episode_id, h.season_num, h.episode_num, h.episode_title, h.updated_at AS watched_at
        FROM favorites f
        JOIN items i ON i.kind = f.kind AND i.id = f.item_id
        LEFT JOIN categories c ON c.kind = i.kind AND c.id = i.category_id
        LEFT JOIN history h ON h.kind = i.kind AND h.item_id = i.id
        ${where}
        ORDER BY f.created_at DESC
      `)
      .all(...params) as unknown as ItemRow[];
  }

  recordHistory(entry: HistoryUpsert): void {
    this.db
      .prepare(`
        INSERT INTO history (kind, item_id, episode_id, season_num, episode_num, episode_title, position_sec, duration_sec, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(kind, item_id) DO UPDATE SET
          episode_id = excluded.episode_id,
          season_num = excluded.season_num,
          episode_num = excluded.episode_num,
          episode_title = excluded.episode_title,
          position_sec = excluded.position_sec,
          duration_sec = excluded.duration_sec,
          updated_at = excluded.updated_at
      `)
      .run(
        entry.kind,
        entry.itemId,
        entry.episodeId ?? null,
        entry.seasonNum ?? null,
        entry.episodeNum ?? null,
        entry.episodeTitle ?? null,
        entry.positionSec,
        entry.durationSec,
        Date.now()
      );
  }

  listHistory(limit = 40): ItemRow[] {
    return this.db
      .prepare(`
        SELECT
          i.kind, i.id, i.name, i.category_id, c.name AS category_name,
          i.icon, i.rating, i.added, i.container_ext, i.epg_id, i.plot, i.year,
          CASE WHEN f.item_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite,
          h.position_sec, h.duration_sec, h.episode_id, h.season_num, h.episode_num, h.episode_title, h.updated_at AS watched_at
        FROM history h
        JOIN items i ON i.kind = h.kind AND i.id = h.item_id
        LEFT JOIN categories c ON c.kind = i.kind AND c.id = i.category_id
        LEFT JOIN favorites f ON f.kind = i.kind AND f.item_id = i.id
        ORDER BY h.updated_at DESC
        LIMIT ?
      `)
      .all(limit) as unknown as ItemRow[];
  }

  removeHistory(kind: MediaKind, itemId: number): void {
    this.db.prepare('DELETE FROM history WHERE kind = ? AND item_id = ?').run(kind, itemId);
  }

  getCachedEpg(streamId: number, maxAgeMs = 10 * 60 * 1000): unknown | null {
    const row = this.db
      .prepare('SELECT payload, fetched_at FROM epg_cache WHERE stream_id = ?')
      .get(streamId) as { payload: string; fetched_at: number } | undefined;
    if (!row) return null;
    if (Date.now() - row.fetched_at > maxAgeMs) return null;
    try {
      return JSON.parse(row.payload);
    } catch {
      return null;
    }
  }

  setCachedEpg(streamId: number, payload: unknown): void {
    this.db
      .prepare(`
        INSERT INTO epg_cache (stream_id, payload, fetched_at) VALUES (?, ?, ?)
        ON CONFLICT(stream_id) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at
      `)
      .run(streamId, JSON.stringify(payload), Date.now());
  }

  clearEpgCache(): void {
    this.db.prepare('DELETE FROM epg_cache').run();
  }

  close(): void {
    this.db.close();
  }
}
