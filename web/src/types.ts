export type MediaKind = 'live' | 'vod' | 'series';

export type NavSection = 'live' | 'vod' | 'series' | 'saved';

export interface Category {
  kind: MediaKind;
  id: string;
  name: string;
  sort_order: number;
  pinned: number;
  hidden: number;
  item_count: number;
}

export interface MediaItem {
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

export interface EpgProgram {
  id: string;
  title: string;
  description: string;
  start: string;
  end: string;
  startTs: number;
  stopTs: number;
}

export interface SeriesEpisode {
  id: number;
  episodeNum: number;
  seasonNum: number;
  title: string;
  containerExt: string;
  plot: string | null;
  duration: string | null;
  image: string | null;
}

export interface SeriesSeason {
  seasonNumber: number;
  episodes: SeriesEpisode[];
}

export interface SeriesDetailResponse {
  item: MediaItem | null;
  info: {
    name?: string;
    plot?: string;
    cast?: string;
    genre?: string;
    releaseDate?: string;
    rating?: string;
    cover?: string;
  } | null;
  seasons: SeriesSeason[];
}

export interface ServerStatus {
  configured: boolean;
  profile: {
    name: string;
    url: string;
    username: string;
    userAgent: string;
  };
  counts: Record<MediaKind, number>;
  sync: {
    running: boolean;
    lastSyncedAt: number | null;
    lastError: string | null;
    resolvedOrigin: string | null;
  };
  account: {
    status?: string;
    expDate?: number | null;
    activeConnections?: number;
    maxConnections?: number;
    allowedFormats?: string[];
    timezone?: string | null;
    error?: string;
  } | null;
}

export interface ActivePlayback {
  kind: MediaKind;
  item: MediaItem;
  streamUrl: string;
  title: string;
  subtitle?: string;
  episode?: SeriesEpisode;
  startPositionSec?: number;
}
