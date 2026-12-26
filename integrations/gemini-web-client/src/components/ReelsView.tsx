import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Play,
  RotateCcw,
  Send,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { CaptionText } from './CaptionText';
import { VerifiedBadge } from './VerifiedBadge';
import {
  fetchReels,
  formatCount,
  isTruthyFlag,
  resolveMediaUrl,
  resolvePosterUrl,
  sendRankingSignal,
  setPostLiked,
  setPostSaved,
} from '../lib/api';
import {
  createWebReelWatchTracker,
  rankReelsForYou,
  recordLocalReelSignal,
  resetReelsTaste,
  type RankingSignalPayload,
} from '../lib/reelsRanking';
import type { EsogramPost, EsogramReel } from '../lib/types';

function reelToPost(reel: EsogramReel): EsogramPost {
  return {
    id: reel.id,
    user_id: reel.user_id,
    username: reel.username,
    avatar_url: reel.avatar_url,
    is_verified: reel.is_verified,
    ai_generated: reel.ai_generated,
    image_url: reel.video_url || reel.low_url,
    low_url: reel.low_url,
    poster_url: resolvePosterUrl(reel.poster_url) || null,
    media_type: 'video',
    caption: reel.caption || reel.title,
    created_at: reel.created_at,
    like_count: reel.likes,
    view_count: reel.views,
    comments: reel.comments,
    liked_by_me: reel.liked_by_me,
    saved_by_me: reel.saved_by_me,
    audio: reel.audio_name
      ? { id: reel.audio_id, name: reel.audio_name, artist: reel.audio_artist }
      : null,
  };
}

type SignalEmitter = (reel: EsogramReel, payload: RankingSignalPayload) => void;

type ReelSlideProps = {
  reel: EsogramReel;
  muted: boolean;
  onToggleMute: () => void;
  onOpenUser: (username: string) => void;
  onHashtagClick: (tag: string) => void;
  onOpenAudio?: (audioId: string, name?: string | null, artist?: string | null) => void;
  onOpenComments: (reel: EsogramReel) => void;
  onToggleLike: (reel: EsogramReel) => void;
  onToggleSave: (reel: EsogramReel) => void;
  onShare: (reel: EsogramReel) => void;
  onSignal: SignalEmitter;
  onInterested: (reel: EsogramReel) => void;
  onNotInterested: (reel: EsogramReel) => void;
  onResetTaste: () => void;
};

function ReelSlide({
  reel,
  muted,
  onToggleMute,
  onOpenUser,
  onHashtagClick,
  onOpenAudio,
  onOpenComments,
  onToggleLike,
  onToggleSave,
  onShare,
  onSignal,
  onInterested,
  onNotInterested,
  onResetTaste,
}: ReelSlideProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackerRef = useRef<ReturnType<typeof createWebReelWatchTracker> | null>(null);
  const activeRef = useRef(false);
  const reelRef = useRef(reel);
  reelRef.current = reel;

  const [playing, setPlaying] = useState(false);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const candidates = [reel.video_url, reel.low_url]
    .map((u) => resolveMediaUrl(u))
    .filter((u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i);
  const videoSrc = candidates[candidateIdx] || '';
  const posterSrc = resolvePosterUrl(reel.poster_url);
  const musicText = [reel.audio_name, reel.audio_artist].filter(Boolean).join(' · ');

  const flushWatch = useCallback(() => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    const summary = tracker.flush();
    trackerRef.current = null;
    if (!summary) return;
    const current = reelRef.current;
    if (summary.skipped) {
      onSignal(current, {
        postId: current.id,
        creatorId: current.user_id,
        signal: 'skip',
        value: summary.watchSeconds,
        durationS: summary.durationSeconds,
        completionRate: summary.completionRate,
        skipped: true,
      });
      return;
    }
    onSignal(current, {
      postId: current.id,
      creatorId: current.user_id,
      signal: 'watch',
      value: summary.watchSeconds,
      durationS: summary.durationSeconds,
      completionRate: summary.completionRate,
      rewatchCount: summary.rewatchCount,
      skipped: false,
    });
    if (summary.rewatchCount > 0) {
      onSignal(current, {
        postId: current.id,
        creatorId: current.user_id,
        signal: 'rewatch',
        value: summary.rewatchCount,
        rewatchCount: summary.rewatchCount,
        durationS: summary.durationSeconds,
      });
    }
  }, [onSignal]);

  useEffect(() => {
    setCandidateIdx(0);
    setVideoFailed(false);
    setRetryCount(0);
    setMenuOpen(false);
  }, [reel.id]);

  // Sample active playback watch time, completion rate, and loops/rewatches.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!activeRef.current) return;
      const v = videoRef.current;
      const tracker = trackerRef.current;
      if (!v || !tracker) return;
      tracker.sample(v.currentTime, v.duration, !v.paused && !v.ended);
      if (tracker.shouldEmitComplete()) {
        const current = reelRef.current;
        onSignal(current, {
          postId: current.id,
          creatorId: current.user_id,
          signal: 'complete',
          value: v.duration || 0,
          durationS: v.duration || 0,
          completionRate: 1,
        });
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [onSignal]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && activeRef.current) {
        flushWatch();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [flushWatch]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const v = videoRef.current;
        const isActive = entry.isIntersecting && entry.intersectionRatio >= 0.6;
        if (isActive && !activeRef.current) {
          activeRef.current = true;
          const tracker = createWebReelWatchTracker();
          tracker.start();
          trackerRef.current = tracker;
          const current = reelRef.current;
          onSignal(current, {
            postId: current.id,
            creatorId: current.user_id,
            signal: 'impression',
          });
          if (v && !videoFailed && videoSrc) {
            v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
          }
        } else if (!isActive && activeRef.current) {
          activeRef.current = false;
          setMenuOpen(false);
          if (v) {
            trackerRef.current?.sample(v.currentTime, v.duration, !v.paused && !v.ended);
            v.pause();
            setPlaying(false);
          }
          flushWatch();
        }
      },
      { threshold: [0.3, 0.6] }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (activeRef.current) {
        activeRef.current = false;
        flushWatch();
      }
    };
  }, [videoFailed, videoSrc, retryCount, onSignal, flushWatch]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  const togglePlay = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const v = videoRef.current;
    if (!v || videoFailed) return;
    if (v.paused) {
      v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const handleVideoError = () => {
    if (candidateIdx + 1 < candidates.length) {
      setCandidateIdx((i) => i + 1);
      setPlaying(false);
      return;
    }
    setPlaying(false);
    setVideoFailed(true);
  };

  const handleRetry = () => {
    setCandidateIdx(0);
    setVideoFailed(false);
    setRetryCount((c) => c + 1);
  };

  const markEngagedAnd = (fn: () => void) => {
    trackerRef.current?.markEngaged();
    fn();
  };

  return (
    <div
      ref={containerRef}
      className="snap-center snap-always h-full w-full flex items-center justify-center py-0 sm:py-3"
    >
      <div className="relative h-full w-full sm:w-auto sm:aspect-[9/16] sm:max-w-[420px] sm:rounded-xl overflow-hidden bg-black shadow-2xl">
        {!videoFailed && videoSrc ? (
          <video
            key={`${videoSrc}-${retryCount}`}
            ref={videoRef}
            src={videoSrc}
            poster={posterSrc || undefined}
            playsInline
            loop
            muted={muted}
            preload="metadata"
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              trackerRef.current?.sample(v.currentTime, v.duration, !v.paused && !v.ended);
            }}
            onError={handleVideoError}
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
            <p className="text-sm font-medium">This video couldn&apos;t be played.</p>
            <p className="text-xs text-white/55">
              It may be unavailable or encoded in a format your browser doesn&apos;t support.
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="px-4 py-1.5 rounded-full text-xs font-semibold bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {!playing && !videoFailed && videoSrc && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Play reel"
            className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
          >
            <Play size={28} className="fill-white ml-1" />
          </button>
        )}

        {/* Top mute control */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute reels' : 'Mute reels'}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-black/55 text-white hover:bg-black/75 cursor-pointer"
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>

        {/* Bottom gradient + creator info */}
        <div className="absolute bottom-0 inset-x-0 z-10 p-4 pr-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white space-y-2">
          <button
            type="button"
            onClick={() =>
              markEngagedAnd(() => {
                onSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'profile_tap' });
                onOpenUser(reel.username);
              })
            }
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <Avatar src={reel.avatar_url} username={reel.username} size={34} />
            <span className="font-semibold text-sm flex items-center gap-1">
              {reel.username}
              {isTruthyFlag(reel.is_verified) ? <VerifiedBadge size={13} /> : null}
            </span>
          </button>

          {(reel.caption || reel.title) && (
            <p className="text-[13px] leading-snug text-white/95 line-clamp-3">
              <CaptionText
                text={reel.caption || reel.title}
                onUserClick={(u) =>
                  markEngagedAnd(() => {
                    onSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'profile_tap' });
                    onOpenUser(u);
                  })
                }
                onHashtagClick={onHashtagClick}
              />
            </p>
          )}

          {musicText &&
            (reel.audio_id && onOpenAudio ? (
              <button
                type="button"
                onClick={() =>
                  markEngagedAnd(() => {
                    onSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'audio_tap' });
                    onOpenAudio(reel.audio_id!, reel.audio_name, reel.audio_artist);
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs text-white/90 bg-white/15 hover:bg-white/25 backdrop-blur-sm px-2.5 py-1 rounded-full max-w-full truncate cursor-pointer"
              >
                <Music2 size={12} className="shrink-0" />
                <span className="truncate">{musicText}</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs text-white/85 bg-white/15 backdrop-blur-sm px-2.5 py-1 rounded-full max-w-full truncate">
                <Music2 size={12} className="shrink-0" />
                <span className="truncate">{musicText}</span>
              </div>
            ))}
        </div>

        {/* Right action rail */}
        <div className="absolute right-3 bottom-16 sm:bottom-6 z-20 flex flex-col items-center gap-4 text-white">
          <button
            type="button"
            onClick={() => markEngagedAnd(() => onToggleLike(reel))}
            aria-label={isTruthyFlag(reel.liked_by_me) ? 'Unlike reel' : 'Like reel'}
            className="flex flex-col items-center gap-1 cursor-pointer hover:opacity-80"
          >
            <Heart
              size={26}
              className={isTruthyFlag(reel.liked_by_me) ? 'fill-[#FF3040] text-[#FF3040]' : ''}
            />
            <span className="text-[11px] font-medium tabular-nums">{formatCount(reel.likes)}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              markEngagedAnd(() => {
                onSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'comment' });
                onOpenComments(reel);
              })
            }
            className="flex flex-col items-center gap-1 cursor-pointer hover:opacity-80"
          >
            <MessageCircle size={25} />
            <span className="text-[11px] font-medium tabular-nums">
              {formatCount(reel.comments)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => markEngagedAnd(() => onToggleSave(reel))}
            aria-label={isTruthyFlag(reel.saved_by_me) ? 'Unsave reel' : 'Save reel'}
            className="flex flex-col items-center gap-1 cursor-pointer hover:opacity-80"
          >
            <Bookmark
              size={24}
              className={isTruthyFlag(reel.saved_by_me) ? 'fill-white' : ''}
            />
            <span className="text-[11px] font-medium tabular-nums">{formatCount(reel.saves)}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              markEngagedAnd(() => {
                onSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'share' });
                onShare(reel);
              })
            }
            className="flex flex-col items-center gap-1 cursor-pointer hover:opacity-80"
          >
            <Send size={22} />
            <span className="text-[11px] font-medium tabular-nums">
              {Number(reel.views ?? 0) > 0 ? formatCount(reel.views) : 'Share'}
            </span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="More reel options"
              aria-expanded={menuOpen}
              className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            >
              <MoreHorizontal size={22} />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-10 bottom-0 w-48 rounded-xl bg-[#1C1C1E]/95 backdrop-blur-md border border-white/15 shadow-2xl overflow-hidden text-left"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    markEngagedAnd(() => onInterested(reel));
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-medium text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                >
                  <ThumbsUp size={15} />
                  Interested
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNotInterested(reel);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-medium text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer border-t border-white/10"
                >
                  <ThumbsDown size={15} />
                  Not interested
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onResetTaste();
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-medium text-white/75 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer border-t border-white/10"
                >
                  <RotateCcw size={14} />
                  Reset feed taste
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type ReelsViewProps = {
  isSignedIn?: boolean;
  authUid?: string | null;
  onOpenUser: (username: string) => void;
  onHashtagClick: (tag: string) => void;
  onOpenAudio?: (audioId: string, name?: string | null, artist?: string | null) => void;
  onOpenReelDetail: (post: EsogramPost) => void;
  onAuthAction: (actionLabel: string) => void;
  onNotify?: (message: string) => void;
  onShare: (post: EsogramPost, isReel?: boolean) => void;
};

export function ReelsView({
  isSignedIn = false,
  authUid = null,
  onOpenUser,
  onHashtagClick,
  onOpenAudio,
  onOpenReelDetail,
  onAuthAction,
  onNotify,
  onShare,
}: ReelsViewProps) {
  const [reels, setReels] = useState<EsogramReel[]>([]);
  const [rawPool, setRawPool] = useState<EsogramReel[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const emitSignal = useCallback<SignalEmitter>(
    (reel, payload) => {
      recordLocalReelSignal(reel, payload);
      if (isSignedIn) {
        sendRankingSignal(payload);
      }
    },
    [isSignedIn]
  );

  // Pull up to 2 pages on initial load so the ranking & diversity pass has a real candidate pool.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchReels(1, 10, controller.signal)
      .then(async (first) => {
        let pool = first.reels;
        let cursor = first.nextCursor;
        if (cursor) {
          const second = await fetchReels(cursor, 10, controller.signal).catch(() => null);
          if (second) {
            const seen = new Set(pool.map((r) => r.id));
            pool = [...pool, ...second.reels.filter((r) => !seen.has(r.id))];
            cursor = second.nextCursor;
          }
        }
        if (controller.signal.aborted) return;
        setRawPool(pool);
        setReels(rankReelsForYou(pool, 0));
        setNextCursor(cursor);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load Reels');
        setLoading(false);
      });
    return () => controller.abort();
  }, [authUid]);

  const handleToggleLike = useCallback(
    async (reel: EsogramReel) => {
      if (!isSignedIn) {
        onAuthAction('like reels');
        return;
      }
      const nextLiked = !isTruthyFlag(reel.liked_by_me);
      const delta = nextLiked ? 1 : -1;
      emitSignal(reel, {
        postId: reel.id,
        creatorId: reel.user_id,
        signal: nextLiked ? 'like' : 'unlike',
      });
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id
            ? { ...r, liked_by_me: nextLiked, likes: Math.max(0, Number(r.likes ?? 0) + delta) }
            : r
        )
      );
      try {
        await setPostLiked(reel.id, nextLiked);
      } catch (err) {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id
              ? { ...r, liked_by_me: !nextLiked, likes: Math.max(0, Number(r.likes ?? 0) - delta) }
              : r
          )
        );
        onNotify?.(err instanceof Error ? err.message : 'Could not update like');
      }
    },
    [isSignedIn, onAuthAction, onNotify, emitSignal]
  );

  const handleToggleSave = useCallback(
    async (reel: EsogramReel) => {
      if (!isSignedIn) {
        onAuthAction('save reels');
        return;
      }
      const nextSaved = !isTruthyFlag(reel.saved_by_me);
      const delta = nextSaved ? 1 : -1;
      emitSignal(reel, {
        postId: reel.id,
        creatorId: reel.user_id,
        signal: nextSaved ? 'save' : 'unsave',
      });
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id
            ? { ...r, saved_by_me: nextSaved, saves: Math.max(0, Number(r.saves ?? 0) + delta) }
            : r
        )
      );
      try {
        await setPostSaved(reel.id, nextSaved);
        onNotify?.(nextSaved ? 'Saved' : 'Removed from saved');
      } catch (err) {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id
              ? { ...r, saved_by_me: !nextSaved, saves: Math.max(0, Number(r.saves ?? 0) - delta) }
              : r
          )
        );
        onNotify?.(err instanceof Error ? err.message : 'Could not save reel');
      }
    },
    [isSignedIn, onAuthAction, onNotify, emitSignal]
  );

  const handleInterested = useCallback(
    (reel: EsogramReel) => {
      emitSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'interested' });
      onNotify?.('More reels like this in your feed');
    },
    [emitSignal, onNotify]
  );

  const handleNotInterested = useCallback(
    (reel: EsogramReel) => {
      emitSignal(reel, { postId: reel.id, creatorId: reel.user_id, signal: 'not_interested' });
      setReels((prev) => {
        const idx = prev.findIndex((r) => r.id === reel.id);
        const remaining = prev.filter((r) => r.id !== reel.id);
        return rankReelsForYou(remaining, Math.max(0, idx));
      });
      onNotify?.('We’ll show fewer reels like this');
    },
    [emitSignal, onNotify]
  );

  const handleResetTaste = useCallback(() => {
    resetReelsTaste();
    setReels(rankReelsForYou(rawPool, 0));
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    onNotify?.('Reels recommendations reset');
  }, [rawPool, onNotify]);

  const loadMore = useCallback(() => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    fetchReels(nextCursor, 10)
      .then((res) => {
        setRawPool((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...res.reels.filter((r) => !seen.has(r.id))];
        });
        setReels((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          const fresh = res.reels.filter((r) => !seen.has(r.id));
          if (fresh.length === 0) return prev;
          return rankReelsForYou([...prev, ...fresh], prev.length);
        });
        setNextCursor(res.nextCursor);
        setLoadingMore(false);
      })
      .catch(() => setLoadingMore(false));
  }, [nextCursor, loadingMore]);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || !nextCursor || loadingMore) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < el.clientHeight * 1.5) {
      loadMore();
    }
  };

  if (loading) {
    return (
      <div className="h-[calc(100dvh-56px)] md:h-[100dvh] flex items-center justify-center bg-[var(--bg)]">
        <div className="w-full max-w-[380px] h-[82vh] rounded-xl skeleton-shimmer" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-[calc(100dvh-56px)] md:h-[100dvh] flex items-center justify-center text-sm text-[var(--text-muted)] px-6 text-center">
        {error}
      </div>
    );
  }

  if (reels.length === 0) {
    return (
      <div className="h-[calc(100dvh-56px)] md:h-[100dvh] flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
        <p>No reels available right now.</p>
        {rawPool.length > 0 && (
          <button
            type="button"
            onClick={handleResetTaste}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent)] text-white cursor-pointer"
          >
            Reset feed taste
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={scrollerRef}
      onScroll={handleScroll}
      className="h-[calc(100dvh-56px)] md:h-[100dvh] overflow-y-scroll snap-y snap-mandatory no-scrollbar bg-black sm:bg-[var(--bg)]"
    >
      {reels.map((reel) => (
        <ReelSlide
          key={reel.id}
          reel={reel}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onOpenUser={onOpenUser}
          onHashtagClick={onHashtagClick}
          onOpenAudio={onOpenAudio}
          onOpenComments={(r) => onOpenReelDetail(reelToPost(r))}
          onToggleLike={handleToggleLike}
          onToggleSave={handleToggleSave}
          onShare={(r) => onShare(reelToPost(r), true)}
          onSignal={emitSignal}
          onInterested={handleInterested}
          onNotInterested={handleNotInterested}
          onResetTaste={handleResetTaste}
        />
      ))}
    </div>
  );
}
