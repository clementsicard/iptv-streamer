import { useCallback, useEffect, useRef, useState } from 'react';
import { Pin, Search, SlidersHorizontal, Star, Tv } from 'lucide-react';
import type { ActivePlayback, Category, EpgProgram, MediaItem } from '../types';
import { api, buildStreamUrl, proxyImageUrl } from '../api';
import { VideoPlayer } from './VideoPlayer';

interface LiveViewProps {
  categories: Category[];
  categoriesVersion: number;
  initialChannel?: MediaItem | null;
  onOpenCategoryManager: () => void;
  onFavoriteChanged: () => void;
}

export function LiveView({
  categories,
  categoriesVersion,
  initialChannel,
  onOpenCategoryManager,
  onFavoriteChanged,
}: LiveViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [channels, setChannels] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [current, setCurrent] = useState<MediaItem | null>(initialChannel ?? null);
  const [epg, setEpg] = useState<EpgProgram[]>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialChannel && initialChannel.kind === 'live') {
      setCurrent(initialChannel);
    }
  }, [initialChannel]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 180);
    return () => clearTimeout(t);
  }, [search]);

  // Global "/" shortcut focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadChannels = useCallback(
    async (offset = 0, append = false) => {
      setLoading(true);
      try {
        const res = await api.getItems({
          kind: 'live',
          categoryId: favoritesOnly ? undefined : selectedCategory,
          search: debouncedSearch || undefined,
          favorites: favoritesOnly,
          limit: 120,
          offset,
        });
        setTotal(res.total);
        setChannels((prev) => (append ? [...prev, ...res.items] : res.items));
      } finally {
        setLoading(false);
      }
    },
    [selectedCategory, debouncedSearch, favoritesOnly, categoriesVersion]
  );

  useEffect(() => {
    void loadChannels(0, false);
  }, [loadChannels]);

  useEffect(() => {
    if (!current) {
      setEpg([]);
      return;
    }
    let cancelled = false;
    api
      .getEpg(current.id)
      .then((res) => {
        if (!cancelled) setEpg(res.programs);
      })
      .catch(() => {
        if (!cancelled) setEpg([]);
      });
    return () => {
      cancelled = true;
    };
  }, [current?.id]);

  const currentIdx = current ? channels.findIndex((c) => c.id === current.id) : -1;

  const zap = useCallback(
    (delta: number) => {
      if (channels.length === 0) return;
      if (currentIdx === -1) {
        setCurrent(channels[0]);
        return;
      }
      const nextIdx = (currentIdx + delta + channels.length) % channels.length;
      setCurrent(channels[nextIdx]);
    },
    [channels, currentIdx]
  );

  const toggleFavorite = async (item: MediaItem) => {
    const res = await api.toggleFavorite('live', item.id);
    setChannels((prev) =>
      prev.map((c) => (c.id === item.id ? { ...c, is_favorite: res.isFavorite ? 1 : 0 } : c))
    );
    setCurrent((prev) =>
      prev && prev.id === item.id ? { ...prev, is_favorite: res.isFavorite ? 1 : 0 } : prev
    );
    onFavoriteChanged();
  };

  const playback: ActivePlayback | null = current
    ? {
        kind: 'live',
        item: current,
        streamUrl: buildStreamUrl('live', current.id, 'm3u8'),
        title: current.name,
        subtitle: current.category_name || undefined,
      }
    : null;

  return (
    <div className="live-layout">
      <div className="live-stage">
        <VideoPlayer
          playback={playback}
          epg={epg}
          isFavorite={Boolean(current?.is_favorite)}
          onToggleFavorite={current ? () => void toggleFavorite(current) : undefined}
          onPrev={channels.length > 1 ? () => zap(-1) : undefined}
          onNext={channels.length > 1 ? () => zap(1) : undefined}
        />
      </div>

      <aside className="channel-rail" aria-label="Live channels">
        <div className="rail-controls">
          <div className="search-field">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search live channels (/)"
              aria-label="Search live channels"
            />
          </div>

          <div className="rail-filter-row">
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
              aria-label="Channel category"
            >
              <option value="all">All categories ({total.toLocaleString()})</option>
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

          {categories.some((c) => c.pinned) && !favoritesOnly && (
            <div className="pinned-strip" aria-label="Pinned categories">
              <button
                type="button"
                className={`chip ${selectedCategory === 'all' ? 'is-active' : ''}`}
                onClick={() => setSelectedCategory('all')}
              >
                All
              </button>
              {categories
                .filter((c) => c.pinned)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`chip ${selectedCategory === c.id ? 'is-active' : ''}`}
                    onClick={() => setSelectedCategory(c.id)}
                  >
                    <Pin size={11} />
                    {c.name}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="channel-list" role="list">
          {loading && channels.length === 0 ? (
            <div className="skeleton-list" aria-busy="true">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="skeleton-row" />
              ))}
            </div>
          ) : channels.length === 0 ? (
            <div className="state-box">
              <p>No channels match this filter.</p>
              {(search || favoritesOnly || selectedCategory !== 'all') && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSearch('');
                    setFavoritesOnly(false);
                    setSelectedCategory('all');
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <>
              {channels.map((ch, idx) => {
                const active = current?.id === ch.id;
                const logo = proxyImageUrl(ch.icon);
                return (
                  <div
                    key={ch.id}
                    role="listitem"
                    className={`channel-row ${active ? 'is-playing' : ''} ${idx >= 12 ? 'deferred' : ''}`}
                  >
                    <button
                      type="button"
                      className="channel-main"
                      onClick={() => setCurrent(ch)}
                      aria-current={active ? 'true' : undefined}
                    >
                      <span className="channel-logo">
                        {logo ? (
                          <img src={logo} alt="" loading="lazy" decoding="async" />
                        ) : (
                          <Tv size={15} aria-hidden="true" />
                        )}
                      </span>
                      <span className="channel-text">
                        <span className="channel-name">{ch.name}</span>
                        {ch.category_name && <span className="channel-cat">{ch.category_name}</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`fav-btn ${ch.is_favorite ? 'is-active' : ''}`}
                      onClick={() => void toggleFavorite(ch)}
                      aria-label={ch.is_favorite ? `Remove ${ch.name} from favorites` : `Add ${ch.name} to favorites`}
                    >
                      <Star size={14} fill={ch.is_favorite ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                );
              })}

              {channels.length < total && (
                <div className="load-more-wrap">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={loading}
                    onClick={() => void loadChannels(channels.length, true)}
                  >
                    {loading ? 'Loading…' : `Load more (${channels.length} / ${total.toLocaleString()})`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
