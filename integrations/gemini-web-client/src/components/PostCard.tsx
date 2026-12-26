import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  MessageCircle,
  Music2,
  Play,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { CaptionText } from './CaptionText';
import { VerifiedBadge } from './VerifiedBadge';
import {
  formatCount,
  formatRelativeTime,
  isTruthyFlag,
  isVideoMedia,
  resolveMediaUrl,
  resolvePosterUrl,
} from '../lib/api';
import type { EsogramPost } from '../lib/types';

export type MediaSlide = {
  url: string;
  candidates: string[];
  poster?: string;
  isVideo: boolean;
};

function dedupeUrls(list: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const u = resolveMediaUrl(raw);
    if (u && !seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

export function getPostSlides(post: EsogramPost): MediaSlide[] {
  const primaryPoster = resolvePosterUrl(post.poster_url || post.thumb_url);
  const topCandidates = dedupeUrls([
    post.image_url,
    post.low_url,
    post.preview_url,
    post.thumb_url,
    post.poster_url,
  ]);
  const primarySlide: MediaSlide | null =
    topCandidates.length > 0
      ? {
          url: topCandidates[0],
          candidates: topCandidates,
          poster: primaryPoster || undefined,
          isVideo: isVideoMedia(post.media_type, topCandidates[0]),
        }
      : null;

  if (Array.isArray(post.carousel) && post.carousel.length > 0) {
    const slides: MediaSlide[] = [];
    for (let i = 0; i < post.carousel.length; i++) {
      const s = post.carousel[i];
      const slideUrls = dedupeUrls([s.image_url, s.preview_url, s.thumb_url, s.poster_url]);
      const usableUrls =
        primarySlide && slideUrls.every((u) => u.includes('/api/ai/character-media/post/'))
          ? []
          : slideUrls;
      const candidates =
        i === 0 ? dedupeUrls([...usableUrls, ...topCandidates]) : usableUrls;
      if (candidates.length === 0) continue;
      const poster = resolvePosterUrl(s.poster_url || s.thumb_url) || (i === 0 ? primaryPoster : '');
      slides.push({
        url: candidates[0],
        candidates,
        poster: poster || undefined,
        isVideo: isVideoMedia(s.media_type || (i === 0 ? post.media_type : undefined), candidates[0]),
      });
    }
    if (slides.length > 0) return slides;
  }

  return primarySlide ? [primarySlide] : [];
}

type PostCardProps = {
  post: EsogramPost;
  onOpenPost: (post: EsogramPost) => void;
  onOpenUser: (username: string) => void;
  onHashtagClick: (tag: string) => void;
  onLocationClick?: (location: string) => void;
  onOpenAudio?: (audioId: string, name?: string | null, artist?: string | null) => void;
  onAuthAction: (actionLabel: string) => void;
  onToggleLike?: (post: EsogramPost) => void;
  onToggleSave?: (post: EsogramPost) => void;
  onShare: (post: EsogramPost) => void;
};

export function PostCard({
  post,
  onOpenPost,
  onOpenUser,
  onHashtagClick,
  onLocationClick,
  onOpenAudio,
  onAuthAction,
  onToggleLike,
  onToggleSave,
  onShare,
}: PostCardProps) {
  const allSlides = getPostSlides(post);
  const [brokenSlideKeys, setBrokenSlideKeys] = useState<Set<string>>(() => new Set());
  const slides = allSlides.filter((s) => !brokenSlideKeys.has(s.url));
  const [slideIdx, setSlideIdx] = useState(0);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const safeSlideIdx = slides.length > 0 ? Math.min(slideIdx, slides.length - 1) : 0;
  const activeSlide = slides[safeSlideIdx];
  const activeMediaUrl = activeSlide?.candidates[candidateIdx] || activeSlide?.url || '';
  const isVerified = isTruthyFlag(post.is_verified);
  const isAiCharacter = isTruthyFlag(post.is_ai);
  const isAiGenerated = isTruthyFlag(post.ai_generated);
  const liked = isTruthyFlag(post.liked_by_me);
  const saved = isTruthyFlag(post.saved_by_me);
  const audioLabel = post.audio?.title || post.audio?.name || '';
  const captionText = (post.caption || post.title || '').trim();

  useEffect(() => {
    setBrokenSlideKeys(new Set());
    setSlideIdx(0);
    setCandidateIdx(0);
  }, [post.id]);

  useEffect(() => {
    setCandidateIdx(0);
  }, [safeSlideIdx, activeSlide?.url]);

  const handleMediaError = () => {
    if (activeSlide && candidateIdx + 1 < activeSlide.candidates.length) {
      setCandidateIdx((i) => i + 1);
    } else if (activeSlide) {
      setBrokenSlideKeys((prev) => {
        if (prev.has(activeSlide.url)) return prev;
        const next = new Set(prev);
        next.add(activeSlide.url);
        return next;
      });
      setCandidateIdx(0);
    }
  };

  useEffect(() => {
    if (!activeSlide?.isVideo || !containerRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const v = videoRef.current;
        if (!v) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
          v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        } else {
          v.pause();
          setPlaying(false);
        }
      },
      { threshold: [0.25, 0.55] }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [activeSlide?.isVideo, activeMediaUrl]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  if (!activeSlide || !activeMediaUrl) {
    return null;
  }

  return (
    <article className="border-b border-[var(--border)] pb-4 pt-3">
      {/* Header */}
      <header className="flex items-center justify-between px-3 sm:px-0 mb-2.5 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onOpenUser(post.username)}
            aria-label={`View ${post.username}`}
            className="shrink-0 cursor-pointer"
          >
            <Avatar src={post.avatar_url} username={post.username} size={34} />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => onOpenUser(post.username)}
                className="text-[13.5px] font-semibold text-[var(--text)] hover:opacity-70 truncate cursor-pointer"
              >
                {post.username}
              </button>
              {isVerified ? <VerifiedBadge size={13} /> : null}
              {isAiGenerated && !isAiCharacter ? (
                <span className="ml-1 text-[10px] font-medium text-[var(--text-muted)] border border-[var(--border)] rounded px-1 py-px leading-tight shrink-0">
                  AI
                </span>
              ) : null}
            </div>

            {(post.location_name || audioLabel) && (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                {post.location_name && (
                  <button
                    type="button"
                    onClick={() => onLocationClick?.(post.location_name!)}
                    className="inline-flex items-center gap-0.5 truncate hover:text-[var(--text)] cursor-pointer"
                  >
                    <MapPin size={10} className="shrink-0" />
                    <span className="truncate">{post.location_name}</span>
                  </button>
                )}
                {post.location_name && audioLabel && <span aria-hidden="true">·</span>}
                {audioLabel &&
                  (post.audio?.id && onOpenAudio ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAudio(post.audio!.id!, audioLabel, post.audio?.artist)
                      }
                      className="inline-flex items-center gap-1 truncate hover:text-[var(--text)] cursor-pointer"
                    >
                      <Music2 size={10} className="shrink-0" />
                      <span className="truncate">{audioLabel}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 truncate">
                      <Music2 size={10} className="shrink-0" />
                      <span className="truncate">{audioLabel}</span>
                    </span>
                  ))}
              </div>
            )}
          </div>
        </div>

        {post.created_at && (
          <time className="text-xs text-[var(--text-muted)] shrink-0">
            {formatRelativeTime(post.created_at)}
          </time>
        )}
      </header>

      {/* Media */}
      {activeSlide && (
        <div
          ref={containerRef}
          className="relative w-full sm:rounded-md overflow-hidden bg-black aspect-[4/5] max-h-[640px] flex items-center justify-center"
        >
          {activeSlide.isVideo ? (
            <>
              <video
                ref={videoRef}
                key={activeMediaUrl}
                src={activeMediaUrl}
                poster={activeSlide.poster || undefined}
                playsInline
                loop
                muted={muted}
                preload="metadata"
                onClick={togglePlay}
                onError={handleMediaError}
                className="w-full h-full object-contain cursor-pointer"
              />
              {!playing && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label="Play video"
                  className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/65 cursor-pointer"
                >
                  <Play size={26} className="fill-white ml-0.5" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMuted((m) => !m);
                }}
                aria-label={muted ? 'Unmute video' : 'Mute video'}
                className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
              >
                {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
            </>
          ) : (
            <img
              key={activeMediaUrl}
              src={activeMediaUrl}
              alt={post.caption || `Post by ${post.username}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onClick={() => onOpenPost(post)}
              onError={handleMediaError}
              className="w-full h-full object-cover cursor-pointer"
            />
          )}

          {slides.length > 1 && (
            <>
              {safeSlideIdx > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlideIdx((i) => Math.max(0, Math.min(i, slides.length - 1) - 1));
                  }}
                  aria-label="Previous slide"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/85 text-black flex items-center justify-center shadow hover:bg-white cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
              )}
              {safeSlideIdx < slides.length - 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlideIdx((i) => Math.min(slides.length - 1, Math.min(i, slides.length - 1) + 1));
                  }}
                  aria-label="Next slide"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/85 text-black flex items-center justify-center shadow hover:bg-white cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              )}
              <div className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-medium tabular-nums">
                {safeSlideIdx + 1}/{slides.length}
              </div>
              <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5 pointer-events-none">
                {slides.map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${
                      idx === safeSlideIdx ? 'bg-white' : 'bg-white/45'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between px-3 sm:px-0 pt-2.5 pb-1.5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => (onToggleLike ? onToggleLike(post) : onAuthAction('like posts'))}
            aria-label={liked ? 'Unlike' : 'Like'}
            aria-pressed={liked}
            className="hover:opacity-60 transition-opacity cursor-pointer"
          >
            <Heart
              size={23}
              className={liked ? 'fill-[var(--heart)] text-[var(--heart)]' : 'text-[var(--text)]'}
            />
          </button>
          <button
            type="button"
            onClick={() => onOpenPost(post)}
            aria-label="Comments"
            className="hover:opacity-60 transition-opacity cursor-pointer"
          >
            <MessageCircle size={22} className="text-[var(--text)]" />
          </button>
          <button
            type="button"
            onClick={() => onShare(post)}
            aria-label="Share"
            className="hover:opacity-60 transition-opacity cursor-pointer"
          >
            <Send size={21} className="text-[var(--text)]" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => (onToggleSave ? onToggleSave(post) : onAuthAction('save posts'))}
          aria-label={saved ? 'Remove from saved' : 'Save'}
          aria-pressed={saved}
          className="hover:opacity-60 transition-opacity cursor-pointer"
        >
          <Bookmark
            size={22}
            className={saved ? 'fill-[var(--text)] text-[var(--text)]' : 'text-[var(--text)]'}
          />
        </button>
      </div>

      {/* Engagement & Caption */}
      <div className="px-3 sm:px-0 space-y-1 text-[13.5px]">
        <div className="flex items-center gap-2 font-semibold text-[var(--text)] tabular-nums">
          <span>{formatCount(post.like_count)} likes</span>
          {Number(post.view_count ?? 0) > 0 && (
            <span className="text-[var(--text-muted)] font-normal text-xs">
              · {formatCount(post.view_count)} views
            </span>
          )}
        </div>

        {captionText && (
          <div className="leading-snug text-[var(--text)] break-words">
            <button
              type="button"
              onClick={() => onOpenUser(post.username)}
              className="font-semibold mr-1.5 hover:opacity-70 cursor-pointer"
            >
              {post.username}
            </button>
            <CaptionText
              text={captionText}
              onUserClick={onOpenUser}
              onHashtagClick={onHashtagClick}
            />
          </div>
        )}

        {Number(post.comments ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => onOpenPost(post)}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer pt-0.5 block"
          >
            View all {formatCount(post.comments)} comments
          </button>
        )}
      </div>
    </article>
  );
}
