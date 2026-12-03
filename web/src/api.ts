import type {
  Category,
  EpgProgram,
  MediaItem,
  MediaKind,
  SeriesDetailResponse,
  ServerStatus,
} from './types';

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export function proxyImageUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return `/stream/img?u=${encodeURIComponent(trimmed)}`;
  }
  return null;
}

export function buildStreamUrl(kind: MediaKind, id: number, ext?: string | null): string {
  if (kind === 'live') return `/stream/live/${id}.m3u8`;
  const cleanExt = (ext || 'mp4').replace(/[^a-zA-Z0-9]/g, '') || 'mp4';
  return `/stream/${kind}/${id}.${cleanExt}`;
}

export const api = {
  getStatus: () => json<ServerStatus>('/api/status'),

  saveSettings: (payload: {
    url: string;
    username: string;
    password?: string;
    name?: string;
    userAgent?: string;
  }) => json<{ ok: boolean }>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),

  syncCatalog: () => json<{ ok: boolean; counts: Record<MediaKind, number>; syncedAt: number }>('/api/sync', { method: 'POST' }),

  getCategories: (kind: MediaKind, includeHidden = false) =>
    json<{ categories: Category[] }>(`/api/categories?kind=${kind}&includeHidden=${includeHidden ? '1' : '0'}`),

  saveCategoryPrefs: (kind: MediaKind, hiddenIds: string[], pinnedIds: string[]) =>
    json<{ ok: boolean; categories: Category[] }>(`/api/categories/${kind}/prefs`, {
      method: 'PUT',
      body: JSON.stringify({ hiddenIds, pinnedIds }),
    }),

  getItems: (params: {
    kind: MediaKind;
    categoryId?: string;
    search?: string;
    favorites?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams({ kind: params.kind });
    if (params.categoryId) qs.set('categoryId', params.categoryId);
    if (params.search) qs.set('search', params.search);
    if (params.favorites) qs.set('favorites', '1');
    qs.set('limit', String(params.limit ?? 100));
    qs.set('offset', String(params.offset ?? 0));
    return json<{ items: MediaItem[]; total: number; limit: number; offset: number }>(`/api/items?${qs.toString()}`);
  },

  getEpg: (streamId: number) => json<{ streamId: number; programs: EpgProgram[] }>(`/api/epg/${streamId}`),

  getSeriesDetail: (seriesId: number) => json<SeriesDetailResponse>(`/api/series/${seriesId}`),

  getVodDetail: (vodId: number) =>
    json<{ item: MediaItem | null; info: { info?: { plot?: string; genre?: string; cast?: string; duration?: string; releasedate?: string; rating?: string } } | null }>(
      `/api/vod/${vodId}`
    ),

  getFavorites: (kind?: MediaKind) =>
    json<{ items: MediaItem[] }>(kind ? `/api/favorites?kind=${kind}` : '/api/favorites'),

  toggleFavorite: (kind: MediaKind, id: number) =>
    json<{ ok: boolean; isFavorite: boolean }>(`/api/favorites/${kind}/${id}`, { method: 'POST' }),

  getHistory: (limit = 40) => json<{ items: MediaItem[] }>(`/api/history?limit=${limit}`),

  recordHistory: (payload: {
    kind: MediaKind;
    itemId: number;
    episodeId?: number | null;
    seasonNum?: number | null;
    episodeNum?: number | null;
    episodeTitle?: string | null;
    positionSec: number;
    durationSec: number;
  }) => json<{ ok: boolean }>('/api/history', { method: 'POST', body: JSON.stringify(payload) }),

  removeHistory: (kind: MediaKind, id: number) =>
    json<{ ok: boolean }>(`/api/history/${kind}/${id}`, { method: 'DELETE' }),
};
