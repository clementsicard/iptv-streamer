import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Film, RefreshCw, Settings, Tv, Tv2 } from 'lucide-react';
import type { Category, MediaItem, MediaKind, NavSection, ServerStatus } from './types';
import { api } from './api';
import { LiveView } from './components/LiveView';
import { CatalogView } from './components/CatalogView';
import { SavedView } from './components/SavedView';
import { CategoryDialog } from './components/CategoryDialog';
import { SettingsDialog } from './components/SettingsDialog';

export function App() {
  const [section, setSection] = useState<NavSection>('live');
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [categories, setCategories] = useState<Record<MediaKind, Category[]>>({
    live: [],
    vod: [],
    series: [],
  });
  const [catVersion, setCatVersion] = useState(0);
  const [savedVersion, setSavedVersion] = useState(0);

  const [pendingItem, setPendingItem] = useState<MediaItem | null>(null);
  const [catModalKind, setCatModalKind] = useState<MediaKind | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const refreshStatusAndCategories = useCallback(async () => {
    const [st, liveCats, vodCats, seriesCats] = await Promise.all([
      api.getStatus(),
      api.getCategories('live'),
      api.getCategories('vod'),
      api.getCategories('series'),
    ]);
    setStatus(st);
    setCategories({
      live: liveCats.categories,
      vod: vodCats.categories,
      series: seriesCats.categories,
    });
    setCatVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    void refreshStatusAndCategories();
  }, [refreshStatusAndCategories]);

  // Poll briefly while initial background catalog sync is in progress
  useEffect(() => {
    if (!status) return;
    const empty = status.counts.live + status.counts.vod + status.counts.series === 0;
    if (!status.sync.running && !empty) return;
    const t = setTimeout(() => {
      void refreshStatusAndCategories();
    }, 2500);
    return () => clearTimeout(t);
  }, [status, refreshStatusAndCategories]);

  const handleOpenSavedItem = (item: MediaItem) => {
    setPendingItem(item);
    setSection(item.kind);
  };

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Tv; count?: number }> = [
    { id: 'live', label: 'Live TV', icon: Tv, count: status?.counts.live },
    { id: 'vod', label: 'Movies', icon: Film, count: status?.counts.vod },
    { id: 'series', label: 'Series', icon: Tv2, count: status?.counts.series },
    { id: 'saved', label: 'Saved', icon: Bookmark },
  ];

  const isSyncing = Boolean(status?.sync.running);

  return (
    <div className="app-shell">
      <nav className="app-nav" aria-label="Primary navigation">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Tv size={17} />
          </span>
          <div className="brand-text">
            <span className="brand-name">Tuner</span>
            <span className="brand-sub">{status?.profile.name || 'IPTV'}</span>
          </div>
        </div>

        <div className="nav-links">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${active ? 'is-active' : ''}`}
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.count !== undefined && item.count > 0 && (
                  <span className="nav-count">{item.count.toLocaleString()}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="nav-footer">
          {isSyncing && (
            <div className="sync-indicator" role="status">
              <RefreshCw size={13} className="spin" />
              <span>Syncing catalog…</span>
            </div>
          )}
          <button
            type="button"
            className="nav-btn"
            onClick={() => setSettingsOpen(true)}
            aria-label="Server settings"
          >
            <Settings size={18} />
            <span>Settings</span>
          </button>
        </div>
      </nav>

      <main className="app-main">
        {section === 'live' && (
          <LiveView
            categories={categories.live}
            categoriesVersion={catVersion}
            initialChannel={pendingItem?.kind === 'live' ? pendingItem : null}
            onOpenCategoryManager={() => setCatModalKind('live')}
            onFavoriteChanged={() => setSavedVersion((v) => v + 1)}
          />
        )}

        {(section === 'vod' || section === 'series') && (
          <CatalogView
            kind={section}
            categories={categories[section]}
            categoriesVersion={catVersion}
            initialItem={pendingItem?.kind === section ? pendingItem : null}
            onClearInitialItem={() => setPendingItem(null)}
            onOpenCategoryManager={() => setCatModalKind(section)}
            onFavoriteChanged={() => setSavedVersion((v) => v + 1)}
          />
        )}

        {section === 'saved' && (
          <SavedView
            refreshNonce={savedVersion}
            onSelectItem={handleOpenSavedItem}
          />
        )}
      </main>

      <CategoryDialog
        open={catModalKind !== null}
        kind={catModalKind ?? 'live'}
        onClose={() => setCatModalKind(null)}
        onSaved={() => void refreshStatusAndCategories()}
      />

      <SettingsDialog
        open={settingsOpen}
        status={status}
        onClose={() => setSettingsOpen(false)}
        onUpdated={() => void refreshStatusAndCategories()}
      />
    </div>
  );
}
