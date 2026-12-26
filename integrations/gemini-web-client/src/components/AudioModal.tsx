import { useEffect, useRef, useState } from 'react';
import { Music2, Pause, Play, X } from 'lucide-react';
import {
  fetchAudioDetail,
  formatCount,
  getAudioStreamUrl,
  resolveMediaUrl,
  resolvePosterUrl,
} from '../lib/api';
import type { EsogramAudioDetail, EsogramPost, EsogramReel } from '../lib/types';

type AudioModalProps = {
  audioId: string;
  initialName?: string | null;
  initialArtist?: string | null;
  onClose: () => void;
  onOpenReel: (post: EsogramPost) => void;
};

function audioReelToPost(reel: EsogramReel): EsogramPost {
  return {
    id: reel.id,
    user_id: reel.user_id,
    username: reel.username,
    avatar_url: reel.avatar_url,
    is_verified: reel.is_verified,
    ai_generated: reel.ai_generated,
    image_url: reel.video_url || reel.low_url,
    poster_url: resolvePosterUrl(reel.poster_url) || null,
    media_type: 'video',
    caption: reel.caption || reel.title,
    created_at: reel.created_at,
    like_count: reel.likes,
    view_count: reel.views,
    comments: reel.comments,
    audio: reel.audio_id
      ? { id: reel.audio_id, name: reel.audio_name, artist: reel.audio_artist }
      : null,
  };
}

export function AudioModal({
  audioId,
  initialName,
  initialArtist,
  onClose,
  onOpenReel,
}: AudioModalProps) {
  const [audio, setAudio] = useState<EsogramAudioDetail | null>(null);
  const [reels, setReels] = useState<EsogramReel[]>([]);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setStreamError(false);
    fetchAudioDetail(audioId, controller.signal)
      .then((res) => {
        setAudio(res.audio);
        setReels(res.reels);
        setLoading(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [audioId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const title = audio?.name || initialName || 'Original audio';
  const artist = audio?.artist || initialArtist || '';
  const artwork = resolveMediaUrl(audio?.artworkUrl);
  const streamUrl = audio?.streamUrl ? resolveMediaUrl(audio.streamUrl) : getAudioStreamUrl(audioId);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || streamError) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => setStreamError(true));
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[520px] max-h-[82vh] bg-[var(--elevated)] border border-[var(--border)] rounded-xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <Music2 size={16} />
            Audio
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio"
            className="p-1 rounded-full hover:bg-[var(--surface-alt)] text-[var(--text)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 flex items-center gap-4 border-b border-[var(--border)] shrink-0">
          <div className="w-16 h-16 rounded-lg overflow-hidden esogram-gradient-bg flex items-center justify-center text-white shrink-0">
            {artwork ? (
              <img src={artwork} alt={title} className="w-full h-full object-cover" />
            ) : (
              <Music2 size={24} />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text)] truncate">{title}</h2>
            {artist && <p className="text-xs text-[var(--text-muted)] truncate">{artist}</p>}
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              {reels.length > 0
                ? `${formatCount(reels.length)} reels using this sound`
                : loading
                ? 'Loading reels...'
                : streamError
                ? 'Preview unavailable'
                : 'Tap play to preview'}
            </p>
          </div>
          <button
            type="button"
            onClick={togglePlay}
            disabled={streamError}
            aria-label={playing ? 'Pause audio' : 'Play audio'}
            className="w-10 h-10 rounded-full bg-[var(--accent)] text-white flex items-center justify-center hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
          >
            {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
          </button>
          <audio
            ref={audioRef}
            src={streamUrl}
            preload="none"
            onEnded={() => setPlaying(false)}
            onError={() => {
              setPlaying(false);
              setStreamError(true);
            }}
          />
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="grid grid-cols-3 gap-1">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="aspect-[3/4] rounded skeleton-shimmer" />
              ))}
            </div>
          ) : reels.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              No public reels linked to this audio yet.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1">
              {reels.map((r) => {
                const poster = resolvePosterUrl(r.poster_url);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenReel(audioReelToPost(r));
                    }}
                    className="relative aspect-[3/4] rounded overflow-hidden bg-black group cursor-pointer"
                  >
                    {poster ? (
                      <img
                        src={poster}
                        alt={r.caption || r.username}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-white/60 text-xs">
                        Reel
                      </div>
                    )}
                    <Play
                      size={14}
                      className="absolute top-2 right-2 text-white fill-white drop-shadow"
                    />
                    <span className="absolute bottom-1.5 left-1.5 text-[10px] font-semibold text-white drop-shadow">
                      @{r.username}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
