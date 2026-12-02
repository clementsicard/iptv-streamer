import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Film, Play, Search, SlidersHorizontal, Star, Tv2 } from 'lucide-react';
import type { ActivePlayback, Category, MediaItem, SeriesDetailResponse, SeriesEpisode } from '../types';
import { api, buildStreamUrl, proxyImageUrl } from '../api';
import { VideoPlayer } from './VideoPlayer';

interface CatalogViewProps {
  kind: 'vod' | 'series';
  categories: Category[];
  categoriesVersion: number;
  initialItem?: MediaItem | null;
  onClearInitialItem?: () => void;
  onOpenCategoryManager: () => void;
  onFavoriteChanged: () => void;
}

export function CatalogView({
  kind,
  categories,
  categoriesVersion,
  initialItem,
  onClearInitialItem,
  onOpenCategoryManager,
  onFavoriteChanged,
}: CatalogViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailResponse | null>(null);
  const [vodPlot, setVodPlot] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeSeason, setActiveSeason] = useState<number>(1);
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelected(null);
    setPlayback(null);
    setSeriesDetail(null);
    setVodPlot(null);
    setSelectedCategory('all');
    setSearch('');
    setDebouncedSearch('');
    setFavoritesOnly(false);
  }, [kind]);

  useEffect(() => {
    if (initialItem && initialItem.kind === kind) {
      void openItem(initialItem);
      onClearInitialItem?.();
    }
  }, [initialItem, kind]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadItems = useCallback(
    async (offset = 0, append = false) => {
      setLoading(true);
      try {
        const res = await api.getItems({
          kind,
          categoryId: favoritesOnly ? undefined : selectedCategory,
          search: debouncedSearch || undefined,
          favorites: favoritesOnly,
          limit: 60,
          offset,
        });
        setTotal(res.total);
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      } finally {
        setLoading(false);
      }
    },
    [kind, selectedCategory, debouncedSearch, favoritesOnly, categoriesVersion]
  );

  useEffect(() => {
    void loadItems(0, false);
  }, [loadItems]);

  const openItem = async (item: MediaItem) => {
    setSelected(item);
    setPlayback(null);
    setSeriesDetail(null);
    setVodPlot(item.plot || null);
    setDetailLoading(true);
    try {
      if (kind === 'series') {
        const detail = await api.getSeriesDetail(item.id);
        setSeriesDetail(detail);
        const preferredSeason = item.season_num || detail.seasons[0]?.seasonNumber || 1;
        setActiveSeason(preferredSeason);
      } else {
        const detail = await api.getVodDetail(item.id);
        setVodPlot(detail.info?.info?.plot || item.plot || null);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const playMovie = (item: MediaItem, resume = true) => {
    setPlayback({
      kind: 'vod',
      item,
      streamUrl: buildStreamUrl('vod', item.id, item.container_ext || 'mp4'),
      title: item.name,
      subtitle: [item.year, item.category_name].filter(Boolean).join(' · '),
      startPositionSec: resume ? item.position_sec || 0 : 0,
    });
  };

  const playEpisode = (item: MediaItem, ep: SeriesEpisode, resume = true) => {
    const startSec = resume && item.episode_id === ep.id ? item.position_sec || 0 : 0;
    setPlayback({
      kind: 'series',
      item,
      episode: ep,
      streamUrl: buildStreamUrl('series', ep.id, ep.containerExt),
      title: `${item.name} — S${String(ep.seasonNum).padStart(2, '0')}E${String(ep.episodeNum).padStart(2, '0')}`,
      subtitle: ep.title,
      startPositionSec: startSec,
    });
  };

  const toggleFavorite = async (item: MediaItem) => {
    const res = await api.toggleFavorite(kind, item.id);
    const val = res.isFavorite ? 1 : 0;
    setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, is_favorite: val } : it)));
    setSelected((prev) => (prev && prev.id === item.id ? { ...prev, is_favorite: val } : prev));
    onFavoriteChanged();
  };

  if (selected) {
    const poster = proxyImageUrl(selected.icon || seriesDetail?.info?.cover);
    const currentSeason = seriesDetail?.seasons.find((s) => s.seasonNumber === activeSeason);
    const resumePct =
      selected.position_sec && selected.duration_sec && selected.duration_sec > 30
        ? Math.min(100, Math.round((selected.position_sec / selected.duration_sec) * 100))
        : 0;

    return (
      <div className="detail-view">
        <div className="detail-topbar">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setSelected(null);
              setPlayback(null);
            }}
          >
            <ArrowLeft size={15} />
            Back to {kind === 'vod' ? 'Movies' : 'Series'}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${selected.is_favorite ? 'btn-accent' : ''}`}
            onClick={() => void toggleFavorite(selected)}
          >
            <Star size={14} fill={selected.is_favorite ? 'currentColor' : 'none'} />
            {selected.is_favorite ? 'Saved' : 'Save'}
          </button>
        </div>

        {playback && (
          <div className="detail-player-wrap">
            <VideoPlayer
              playback={playback}
              isFavorite={Boolean(selected.is_favorite)}
              onToggleFavorite={() => void toggleFavorite(selected)}
              onClose={() => setPlayback(null)}
            />
          </div>
        )}

        <div className="detail-hero">
          <div className="detail-poster">
            {poster ? (
              <img src={poster} alt={selected.name} />
            ) : (
              <div className="poster-fallback">
                {kind === 'vod' ? <Film size={30} /> : <Tv2 size={30} />}
              </div>
            )}
          </div>
          <div className="detail-info">
            <h1 className="detail-title">{selected.name}</h1>
            <div className="detail-meta">
              {selected.year && <span>{selected.year}</span>}
              {selected.rating && <span>★ {selected.rating}</span>}
              {selected.category_name && <span>{selected.category_name}</span>}
              {selected.container_ext && <span className="mono-tag">{selected.container_ext.toUpperCase()}</span>}
            </div>
            {(vodPlot || seriesDetail?.info?.plot) && (
              <p className="detail-plot">{vodPlot || seriesDetail?.info?.plot}</p>
            )}

            {kind === 'vod' && (
              <div className="detail-actions">
                <button type="button" className="btn btn-primary" onClick={() => playMovie(selected, true)}>
                  <Play size={16} fill="currentColor" />
                  {resumePct > 3 ? `Resume (${resumePct}%)` : 'Play movie'}
                </button>
                {resumePct > 3 && (
                  <button type="button" className="btn" onClick={() => playMovie(selected, false)}>
                    Start over
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {kind === 'series' && (
          <div className="episodes-section">
            {detailLoading ? (
              <div className="state-box">Loading seasons and episodes…</div>
            ) : !seriesDetail || seriesDetail.seasons.length === 0 ? (
              <div className="state-box">No episodes available for this series.</div>
            ) : (
              <>
                <div className="season-tabs" role="tablist" aria-label="Seasons">
                  {seriesDetail.seasons.map((s) => (
                    <button
                      key={s.seasonNumber}
                      type="button"
                      role="tab"
                      aria-selected={activeSeason === s.seasonNumber}
                      className={`chip ${activeSeason === s.seasonNumber ? 'is-active' : ''}`}
                      onClick={() => setActiveSeason(s.seasonNumber)}
                    >
                      Season {s.seasonNumber} ({s.episodes.length})
                    </button>
                  ))}
                </div>

                <div className="episode-list">
                  {(currentSeason?.episodes || []).map((ep) => {
                    const isCurrent = playback?.episode?.id === ep.id;
                    const isResume = selected.episode_id === ep.id && (selected.position_sec || 0) > 10;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        className={`episode-row ${isCurrent ? 'is-playing' : ''}`}
                        onClick={() => playEpisode(selected, ep, true)}
                      >
                        <span className="episode-num">E{String(ep.episodeNum).padStart(2, '0')}</span>
                        <span className="episode-body">
                          <span className="episode-title">
                            {ep.title}
                            {isResume && <span className="resume-tag">Resume</span>}
                          </span>
                          {ep.plot && <span className="episode-plot">{ep.plot}</span>}
                        </span>
                        <span className="episode-meta">
                          {ep.duration || ep.containerExt.toUpperCase()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="catalog-view">
      <div className="catalog-toolbar">
        <div className="search-field">
          <Search size={15} aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${kind === 'vod' ? 'movies' : 'series'} (/)`}
            aria-label={`Search ${kind === 'vod' ? 'movies' : 'series'}`}
          />
        </div>

        <button
          type="button"
          className={`chip ${favoritesOnly ? 'is-active' : ''}`}
          onClick={() => setFavoritesOnly((v) => !v)}
          aria-pressed={favoritesOnly}
        >
          <Star size={13} fill={favoritesOnly ? 'currentColor' : 'none'} />
          Favorites
        </button>

        <select
          className="cat-select"
          value={selectedCategory}
          disabled={favoritesOnly}
          onChange={(e) => setSelectedCategory(e.target.value)}
          aria-label="Category"
        >
          <option value="all">All visible ({total.toLocaleString()})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.pinned ? '★ ' : ''}
              {c.name} ({c.item_count})
            </option>
          ))}
        </select>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenCategoryManager}
          title="Pin or hide categories"
          aria-label="Manage categories"
        >
          <SlidersHorizontal size={15} />
        </button>
      </div>

      {loading && items.length === 0 ? (
        <div className="poster-grid" aria-busy="true">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="poster-skeleton" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="state-box">
          <p>No {kind === 'vod' ? 'movies' : 'series'} found.</p>
        </div>
      ) : (
        <>
          <div className="poster-grid">
            {items.map((item, idx) => {
              const poster = proxyImageUrl(item.icon);
              const progress =
                item.position_sec && item.duration_sec && item.duration_sec > 30
                  ? Math.min(100, Math.round((item.position_sec / item.duration_sec) * 100))
                  : 0;

              return (
                <article key={item.id} className={`poster-card ${idx >= 12 ? 'deferred' : ''}`}>
                  <button type="button" className="poster-trigger" onClick={() => void openItem(item)}>
                    <div className="poster-frame">
                      {poster ? (
                        <img
                          src={poster}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="poster-fallback">
                          {kind === 'vod' ? <Film size={24} /> : <Tv2 size={24} />}
                        </div>
                      )}
                      {progress > 2 && (
                        <div className="progress-bar" aria-label={`${progress}% watched`}>
                          <div className="progress-fill" style={{ width: `${progress}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="poster-meta">
                      <h3 className="poster-title">{item.name}</h3>
                      <span className="poster-sub">
                        {[item.year, item.rating ? `★ ${item.rating}` : null].filter(Boolean).join(' · ') ||
                          item.category_name ||
                          ''}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`poster-fav ${item.is_favorite ? 'is-active' : ''}`}
                    onClick={() => void toggleFavorite(item)}
                    aria-label={item.is_favorite ? `Remove ${item.name} from favorites` : `Save ${item.name}`}
                  >
                    <Star size={14} fill={item.is_favorite ? 'currentColor' : 'none'} />
                  </button>
                </article>
              );
            })}
          </div>

          {items.length < total && (
            <div className="load-more-wrap">
              <button
                type="button"
                className="btn"
                disabled={loading}
                onClick={() => void loadItems(items.length, true)}
              >
                {loading ? 'Loading…' : `Load more (${items.length} / ${total.toLocaleString()})`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
