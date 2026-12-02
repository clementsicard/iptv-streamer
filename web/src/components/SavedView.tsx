import { useEffect, useState } from 'react';
import { Clock, Film, Star, Trash2, Tv, Tv2 } from 'lucide-react';
import type { MediaItem } from '../types';
import { api, proxyImageUrl } from '../api';

interface SavedViewProps {
  refreshNonce: number;
  onSelectItem: (item: MediaItem) => void;
}

export function SavedView({ refreshNonce, onSelectItem }: SavedViewProps) {
  const [history, setHistory] = useState<MediaItem[]>([]);
  const [favorites, setFavorites] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [h, f] = await Promise.all([api.getHistory(30), api.getFavorites()]);
      setHistory(h.items);
      setFavorites(f.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshNonce]);

  const removeHistoryItem = async (item: MediaItem) => {
    await api.removeHistory(item.kind, item.id);
    setHistory((prev) => prev.filter((x) => !(x.kind === item.kind && x.id === item.id)));
  };

  const removeFavorite = async (item: MediaItem) => {
    await api.toggleFavorite(item.kind, item.id);
    setFavorites((prev) => prev.filter((x) => !(x.kind === item.kind && x.id === item.id)));
  };

  if (loading) {
    return <div className="state-box">Loading saved items…</div>;
  }

  return (
    <div className="saved-view">
      <section className="saved-section">
        <div className="section-head">
          <h2>
            <Clock size={16} />
            Continue Watching & Recent
          </h2>
          <span className="section-count">{history.length}</span>
        </div>

        {history.length === 0 ? (
          <p className="empty-inline">
            Channels, movies, and episodes you watch on your phone, laptop, or Android TV appear here automatically.
          </p>
        ) : (
          <div className="saved-grid">
            {history.map((item) => {
              const img = proxyImageUrl(item.icon);
              const pct =
                item.position_sec && item.duration_sec && item.duration_sec > 30
                  ? Math.min(100, Math.round((item.position_sec / item.duration_sec) * 100))
                  : 0;
              return (
                <div key={`${item.kind}-${item.id}`} className="saved-row">
                  <button type="button" className="saved-row-main" onClick={() => onSelectItem(item)}>
                    <span className="channel-logo">
                      {img ? (
                        <img src={img} alt="" loading="lazy" />
                      ) : item.kind === 'live' ? (
                        <Tv size={15} />
                      ) : item.kind === 'vod' ? (
                        <Film size={15} />
                      ) : (
                        <Tv2 size={15} />
                      )}
                    </span>
                    <span className="channel-text">
                      <span className="channel-name">{item.name}</span>
                      <span className="channel-cat">
                        {item.kind === 'live'
                          ? 'Live TV'
                          : item.kind === 'series' && item.season_num
                            ? `S${String(item.season_num).padStart(2, '0')}E${String(item.episode_num || 1).padStart(2, '0')} · ${pct}%`
                            : pct > 0
                              ? `Movie · ${pct}% watched`
                              : 'Movie'}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void removeHistoryItem(item)}
                    aria-label={`Remove ${item.name} from history`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="saved-section">
        <div className="section-head">
          <h2>
            <Star size={16} />
            Favorites
          </h2>
          <span className="section-count">{favorites.length}</span>
        </div>

        {favorites.length === 0 ? (
          <p className="empty-inline">Star any channel, movie, or series to pin it across all your devices.</p>
        ) : (
          <div className="saved-grid">
            {favorites.map((item) => {
              const img = proxyImageUrl(item.icon);
              return (
                <div key={`${item.kind}-${item.id}`} className="saved-row">
                  <button type="button" className="saved-row-main" onClick={() => onSelectItem(item)}>
                    <span className="channel-logo">
                      {img ? (
                        <img src={img} alt="" loading="lazy" />
                      ) : item.kind === 'live' ? (
                        <Tv size={15} />
                      ) : item.kind === 'vod' ? (
                        <Film size={15} />
                      ) : (
                        <Tv2 size={15} />
                      )}
                    </span>
                    <span className="channel-text">
                      <span className="channel-name">{item.name}</span>
                      <span className="channel-cat">
                        {item.kind.toUpperCase()} {item.category_name ? `· ${item.category_name}` : ''}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="fav-btn is-active"
                    onClick={() => void removeFavorite(item)}
                    aria-label={`Remove ${item.name} from favorites`}
                  >
                    <Star size={14} fill="currentColor" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
