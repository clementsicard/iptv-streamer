import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { ServerStatus } from '../types';
import { api } from '../api';
import { useModalDialog } from '../hooks/useDialog';

interface SettingsDialogProps {
  open: boolean;
  status: ServerStatus | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function SettingsDialog({ open, status, onClose, onUpdated }: SettingsDialogProps) {
  const dialogRef = useModalDialog(open, onClose);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [userAgent, setUserAgent] = useState('IPTVSmartersPlayer');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !status) return;
    setName(status.profile.name || '');
    setUrl(status.profile.url || '');
    setUsername(status.profile.username || '');
    setPassword('');
    setUserAgent(status.profile.userAgent || 'IPTVSmartersPlayer');
    setMessage(null);
    setError(null);
  }, [open, status]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await api.saveSettings({
        name,
        url,
        username,
        password: password || undefined,
        userAgent,
      });
      setMessage('Credentials saved. Triggering catalog sync…');
      setSyncing(true);
      await api.syncCatalog();
      setMessage('Synced successfully.');
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
      setSyncing(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.syncCatalog();
      setMessage(
        `Catalog updated: ${res.counts.live.toLocaleString()} live, ${res.counts.vod.toLocaleString()} movies, ${res.counts.series.toLocaleString()} series.`
      );
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const expText = status?.account?.expDate
    ? new Date(status.account.expDate * 1000).toLocaleDateString()
    : 'Unknown';

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby="settings-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <div>
          <h1 id="settings-dialog-title" className="modal-title">
            Server & Provider
          </h1>
          <p className="modal-subtitle">
            Credentials stay on your homelab server and power both this web app and Android TV.
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      {status && (
        <div className="status-grid">
          <div className="status-cell">
            <span className="status-label">Account</span>
            <span className="status-val">{status.account?.status || (status.configured ? 'Configured' : 'Not set')}</span>
          </div>
          <div className="status-cell">
            <span className="status-label">Connections</span>
            <span className="status-val">
              {status.account?.activeConnections ?? 0} / {status.account?.maxConnections ?? 1}
            </span>
          </div>
          <div className="status-cell">
            <span className="status-label">Expires</span>
            <span className="status-val">{expText}</span>
          </div>
          <div className="status-cell">
            <span className="status-label">Catalog</span>
            <span className="status-val">
              {status.counts.live.toLocaleString()} · {status.counts.vod.toLocaleString()} · {status.counts.series.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      <form className="settings-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Profile name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </label>
        <label className="field">
          <span>Server URL</span>
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://host:2095" required />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Username</span>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank to keep current"
            />
          </label>
        </div>
        <label className="field">
          <span>Player User-Agent</span>
          <input type="text" value={userAgent} onChange={(e) => setUserAgent(e.target.value)} required />
        </label>

        {message && <p className="form-feedback form-ok">{message}</p>}
        {error && <p className="form-feedback form-err">{error}</p>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={handleSync} disabled={syncing || saving}>
            <RefreshCw size={14} className={syncing ? 'spin' : ''} />
            {syncing ? 'Syncing…' : 'Sync catalog now'}
          </button>
          <div className="modal-footer-btns">
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || syncing}>
              {saving ? 'Saving…' : 'Save & sync'}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
