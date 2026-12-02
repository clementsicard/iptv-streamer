import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ActivePlayback, EpgProgram } from '../types';
import { api } from '../api';

interface VideoPlayerProps {
  playback: ActivePlayback | null;
  epg?: EpgProgram[];
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose?: () => void;
  onProgress?: (positionSec: number, durationSec: number) => void;
  compact?: boolean;
}

export function VideoPlayer({
  playback,
  epg = [],
  isFavorite = false,
  onToggleFavorite,
  onPrev,
  onNext,
  onClose,
  onProgress,
  compact = false,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastSavedRef = useRef<number>(0);

  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copied, setCopied] = useState(false);

  const isLive = playback?.kind === 'live';

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playback) {
      setStatus('idle');
      return;
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setStatus('loading');
    setErrorMsg(null);
    lastSavedRef.current = 0;

    const url = playback.streamUrl;
    const isHls = url.endsWith('.m3u8');

    const tryPlay = () => {
      video.play().catch(() => {
        // Autoplay with sound may be blocked on first load; retry muted cleanly
        video.muted = true;
        setMuted(true);
        video.play().catch(() => {
          setStatus('paused');
        });
      });
    };

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 20,
        liveSyncDurationCount: 3,
        manifestLoadingMaxRetry: 4,
        levelLoadingMaxRetry: 4,
        fragLoadingMaxRetry: 4,
      });
      hlsRef.current = hls;

      let mediaErrorRecoveries = 0;
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        tryPlay();
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setStatus('loading');
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaErrorRecoveries < 2) {
          mediaErrorRecoveries += 1;
          hls.recoverMediaError();
        } else {
          setStatus('error');
          setErrorMsg(
            data.response?.code
              ? `Stream returned HTTP ${data.response.code}. The channel may be temporarily offline.`
              : 'Unable to decode this live stream in the browser.'
          );
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);
    } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
      // Native Safari / iOS HLS
      video.src = url;
      video.load();
      tryPlay();
    } else {
      // VOD / Series progressive stream
      video.src = url;
      video.load();
      const seekTo = playback.startPositionSec || 0;
      const onLoadedMetadata = () => {
        if (seekTo > 5 && Number.isFinite(video.duration) && seekTo < video.duration - 10) {
          video.currentTime = seekTo;
        }
        tryPlay();
      };
      video.addEventListener('loadedmetadata', onLoadedMetadata, { once: true });
    }

    // Record watch start immediately for live channels & VOD
    api
      .recordHistory({
        kind: playback.kind,
        itemId: playback.item.id,
        episodeId: playback.episode?.id ?? null,
        seasonNum: playback.episode?.seasonNum ?? null,
        episodeNum: playback.episode?.episodeNum ?? null,
        episodeTitle: playback.episode?.title ?? null,
        positionSec: playback.startPositionSec ?? 0,
        durationSec: playback.item.duration_sec ?? 0,
      })
      .catch(() => {});

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [playback?.streamUrl, playback?.item.id, playback?.episode?.id, reloadNonce]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playback) return;

    const onPlaying = () => setStatus('playing');
    const onPause = () => setStatus((prev) => (prev === 'error' ? prev : 'paused'));
    const onWaiting = () => setStatus((prev) => (prev === 'error' ? prev : 'loading'));
    const onVolume = () => setMuted(video.muted || video.volume === 0);
    const onError = () => {
      setStatus('error');
      setErrorMsg(
        playback.kind === 'live'
          ? 'Stream could not be played. Try reloading or switching channels.'
          : 'This file codec (e.g. MKV/HEVC/AC3) may not be supported by this browser. Copy the stream URL to open in VLC/IINA, or watch on Android TV.'
      );
    };
    const onTimeUpdate = () => {
      if (playback.kind === 'live') return;
      const now = Date.now();
      if (now - lastSavedRef.current < 10000) return;
      if (!Number.isFinite(video.currentTime) || video.currentTime < 2) return;
      lastSavedRef.current = now;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      onProgress?.(video.currentTime, dur);
      api
        .recordHistory({
          kind: playback.kind,
          itemId: playback.item.id,
          episodeId: playback.episode?.id ?? null,
          seasonNum: playback.episode?.seasonNum ?? null,
          episodeNum: playback.episode?.episodeNum ?? null,
          episodeTitle: playback.episode?.title ?? null,
          positionSec: video.currentTime,
          durationSec: dur,
        })
        .catch(() => {});
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('volumechange', onVolume);
    video.addEventListener('error', onError);
    video.addEventListener('timeupdate', onTimeUpdate);

    return () => {
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('volumechange', onVolume);
      video.removeEventListener('error', onError);
      video.removeEventListener('timeupdate', onTimeUpdate);
    };
  }, [playback, onProgress]);

  // Keyboard shortcuts when not typing in an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const video = videoRef.current;
      if (!video || !playback) return;

      if (e.key === 'm' || e.key === 'M') {
        video.muted = !video.muted;
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === ' ') {
        e.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
      } else if (e.key === '[' && onPrev) {
        onPrev();
      } else if (e.key === ']' && onNext) {
        onNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playback, onPrev, onNext]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const togglePip = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      // ignore unsupported PiP state
    }
  };

  const toggleFullscreen = () => {
    const target = stageRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (target.requestFullscreen) {
      void target.requestFullscreen();
    } else if (videoRef.current && 'webkitEnterFullscreen' in videoRef.current) {
      (videoRef.current as HTMLVideoElement & { webkitEnterFullscreen: () => void }).webkitEnterFullscreen();
    }
  };

  const copyStreamUrl = async () => {
    if (!playback) return;
    const full = new URL(playback.streamUrl, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const nowProgram = epg[0];
  const nextProgram = epg[1];

  return (
    <section className={`player-panel ${compact ? 'player-compact' : ''}`} aria-label="Video player">
      <div className="player-stage" ref={stageRef}>
        {playback ? (
          <>
            <video
              ref={videoRef}
              className="player-video"
              controls
              playsInline
              autoPlay
            />

            {status === 'loading' && (
              <div className="player-overlay" role="status" aria-live="polite">
                <div className="spinner" aria-hidden="true" />
                <span>Tuning {playback.title}…</span>
              </div>
            )}

            {status === 'error' && (
              <div className="player-overlay player-error" role="alert">
                <p>{errorMsg}</p>
                <div className="player-error-actions">
                  <button type="button" className="btn btn-primary" onClick={() => setReloadNonce((n) => n + 1)}>
                    <RefreshCw size={15} />
                    Retry
                  </button>
                  <button type="button" className="btn" onClick={copyStreamUrl}>
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? 'Copied URL' : 'Copy URL for VLC'}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="player-empty">
            <p className="player-empty-title">Select a channel to start watching</p>
            <p className="player-empty-hint">
              Press <kbd>/</kbd> to search across all channels, or pin your favorite categories to filter out clutter.
            </p>
          </div>
        )}
      </div>

      {playback && (
        <div className="player-bar">
          <div className="player-meta">
            <div className="player-title-row">
              {isLive && <span className="live-dot" aria-label="Live" />}
              <h2 className="player-title">{playback.title}</h2>
            </div>
            {playback.subtitle && <p className="player-subtitle">{playback.subtitle}</p>}
          </div>

          <div className="player-actions">
            {onPrev && (
              <button type="button" className="icon-btn" onClick={onPrev} title="Previous channel ([)" aria-label="Previous channel">
                <ChevronLeft size={18} />
              </button>
            )}
            {onNext && (
              <button type="button" className="icon-btn" onClick={onNext} title="Next channel (])" aria-label="Next channel">
                <ChevronRight size={18} />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={togglePlay} title="Play / Pause (Space)" aria-label="Play or pause">
              {status === 'playing' ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button type="button" className="icon-btn" onClick={toggleMute} title="Mute (M)" aria-label={muted ? 'Unmute' : 'Mute'}>
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button type="button" className="icon-btn" onClick={() => setReloadNonce((n) => n + 1)} title="Reload stream" aria-label="Reload stream">
              <RefreshCw size={16} />
            </button>
            {onToggleFavorite && (
              <button
                type="button"
                className={`icon-btn ${isFavorite ? 'is-active' : ''}`}
                onClick={onToggleFavorite}
                title={isFavorite ? 'Remove favorite' : 'Add favorite'}
                aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}
              >
                <Star size={17} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={copyStreamUrl} title="Copy stream URL for VLC/IINA" aria-label="Copy stream URL">
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
            {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
              <button type="button" className="icon-btn hide-mobile" onClick={togglePip} title="Picture-in-Picture" aria-label="Picture in Picture">
                <PictureInPicture2 size={16} />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={toggleFullscreen} title="Fullscreen (F)" aria-label="Fullscreen">
              <Maximize2 size={16} />
            </button>
            {onClose && (
              <button type="button" className="icon-btn" onClick={onClose} title="Close player" aria-label="Close player">
                <X size={18} />
              </button>
            )}
          </div>
        </div>
      )}

      {playback && isLive && (nowProgram || nextProgram) && (
        <div className="epg-strip" aria-label="Program guide">
          {nowProgram && (
            <div className="epg-slot">
              <span className="epg-label">Now</span>
              <span className="epg-time">{formatEpgTime(nowProgram.start, nowProgram.end)}</span>
              <span className="epg-name">{nowProgram.title}</span>
            </div>
          )}
          {nextProgram && (
            <div className="epg-slot epg-next">
              <span className="epg-label">Next</span>
              <span className="epg-time">{formatEpgTime(nextProgram.start, nextProgram.end)}</span>
              <span className="epg-name">{nextProgram.title}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function formatEpgTime(start: string, end: string): string {
  const s = start.split(' ')[1]?.slice(0, 5) || '';
  const e = end.split(' ')[1]?.slice(0, 5) || '';
  return s && e ? `${s}–${e}` : s || '';
}
