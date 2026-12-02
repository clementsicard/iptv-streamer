import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Pin, Search, X } from 'lucide-react';
import type { Category, MediaKind } from '../types';
import { api } from '../api';
import { useModalDialog } from '../hooks/useDialog';

interface CategoryDialogProps {
  open: boolean;
  kind: MediaKind;
  onClose: () => void;
  onSaved: () => void;
}

export function CategoryDialog({ open, kind, onClose, onSaved }: CategoryDialogProps) {
  const dialogRef = useModalDialog(open, onClose);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setQuery('');
    api
      .getCategories(kind, true)
      .then(({ categories: list }) => {
        setCategories(list);
        setPinnedIds(new Set(list.filter((c) => c.pinned).map((c) => c.id)));
        setHiddenIds(new Set(list.filter((c) => c.hidden).map((c) => c.id)));
      })
      .finally(() => setLoading(false));
  }, [open, kind]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, query]);

  const togglePin = (id: string) => {
    setPinnedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else {
        next.add(id);
        setHiddenIds((h) => {
          const nh = new Set(h);
          nh.delete(id);
          return nh;
        });
      }
      return next;
    });
  };

  const toggleHide = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else {
        next.add(id);
        setPinnedIds((p) => {
          const np = new Set(p);
          np.delete(id);
          return np;
        });
      }
      return next;
    });
  };

  const hideUnpinned = () => {
    const next = new Set<string>();
    for (const c of categories) {
      if (!pinnedIds.has(c.id)) next.add(c.id);
    }
    setHiddenIds(next);
  };

  const showAll = () => {
    setHiddenIds(new Set());
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.saveCategoryPrefs(kind, Array.from(hiddenIds), Array.from(pinnedIds));
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const kindLabel = kind === 'live' ? 'Live TV' : kind === 'vod' ? 'Movies' : 'Series';

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog modal-wide"
      aria-labelledby="cat-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <div>
          <h1 id="cat-dialog-title" className="modal-title">
            Manage {kindLabel} Categories
          </h1>
          <p className="modal-subtitle">
            Pin categories to keep them at the top. Hide groups you never watch—syncs with Android TV too.
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="modal-toolbar">
        <div className="search-field">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter categories…"
            aria-label="Filter categories"
            autoFocus
          />
        </div>
        <div className="modal-toolbar-actions">
          <button type="button" className="btn btn-sm" onClick={hideUnpinned} disabled={pinnedIds.size === 0}>
            Keep only pinned ({pinnedIds.size})
          </button>
          <button type="button" className="btn btn-sm" onClick={showAll}>
            Show all
          </button>
        </div>
      </div>

      <div className="cat-manager-list">
        {loading ? (
          <div className="state-box">Loading categories…</div>
        ) : (
          filtered.map((c) => {
            const pinned = pinnedIds.has(c.id);
            const hidden = hiddenIds.has(c.id);
            return (
              <div key={c.id} className={`cat-manager-row ${hidden ? 'is-hidden' : ''}`}>
                <div className="cat-manager-name">
                  <span>{c.name}</span>
                  <span className="count-pill">{c.item_count}</span>
                </div>
                <div className="cat-manager-actions">
                  <button
                    type="button"
                    className={`btn btn-sm ${pinned ? 'btn-accent' : ''}`}
                    onClick={() => togglePin(c.id)}
                    aria-pressed={pinned}
                  >
                    <Pin size={13} />
                    {pinned ? 'Pinned' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${hidden ? 'btn-muted' : ''}`}
                    onClick={() => toggleHide(c.id)}
                    aria-pressed={hidden}
                  >
                    {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                    {hidden ? 'Hidden' : 'Visible'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="modal-footer">
        <span className="modal-stat">
          {categories.length - hiddenIds.size} visible · {pinnedIds.size} pinned
        </span>
        <div className="modal-footer-btns">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
