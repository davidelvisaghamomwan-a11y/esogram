import { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  MapPin,
  MessageCircle,
  Music2,
  Send,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { CaptionText } from './CaptionText';
import { VerifiedBadge } from './VerifiedBadge';
import { getPostSlides } from './PostCard';
import {
  fetchComments,
  fetchPostDetail,
  formatCount,
  formatRelativeTime,
  isTruthyFlag,
  normalizeExternalUrl,
} from '../lib/api';
import type { EsogramComment, EsogramPost } from '../lib/types';

type PostDetailModalProps = {
  postId: string;
  initialPost?: EsogramPost | null;
  isReel?: boolean;
  onClose: () => void;
  onOpenUser: (username: string) => void;
  onHashtagClick: (tag: string) => void;
  onLocationClick?: (location: string) => void;
  onOpenAudio?: (audioId: string, name?: string | null, artist?: string | null) => void;
  onAuthAction: (actionLabel: string) => void;
  onShare: (post: EsogramPost, isReel?: boolean) => void;
};

export function PostDetailModal({
  postId,
  initialPost = null,
  isReel = false,
  onClose,
  onOpenUser,
  onHashtagClick,
  onLocationClick,
  onOpenAudio,
  onAuthAction,
  onShare,
}: PostDetailModalProps) {
  const [post, setPost] = useState<EsogramPost | null>(initialPost);
  const [loadingPost, setLoadingPost] = useState(!initialPost);
  const [comments, setComments] = useState<EsogramComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [slideIdx, setSlideIdx] = useState(0);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSlideIdx(0);
    setCandidateIdx(0);
    setMediaFailed(false);
  }, [postId]);

  useEffect(() => {
    setCandidateIdx(0);
    setMediaFailed(false);
  }, [slideIdx]);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    if (!initialPost) {
      setLoadingPost(true);
      fetchPostDetail(postId, controller.signal)
        .then((p) => {
          setPost(p);
          setLoadingPost(false);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setError(err instanceof Error ? err.message : 'Could not load post');
          setLoadingPost(false);
        });
    } else {
      setPost(initialPost);
      setLoadingPost(false);
    }

    setLoadingComments(true);
    fetchComments(postId, isReel, controller.signal)
      .then((list) => {
        setComments(list);
        setLoadingComments(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setComments([]);
          setLoadingComments(false);
        }
      });

    return () => controller.abort();
  }, [postId, initialPost, isReel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const slides = post ? getPostSlides(post) : [];
  const activeSlide = slides[slideIdx] || slides[0];
  const activeMediaUrl = activeSlide?.candidates[candidateIdx] || activeSlide?.url || '';

  const handleMediaError = () => {
    if (activeSlide && candidateIdx + 1 < activeSlide.candidates.length) {
      setCandidateIdx((i) => i + 1);
    } else {
      setMediaFailed(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close post"
        className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/50 hover:bg-black/75 text-white cursor-pointer"
      >
        <X size={20} />
      </button>

      <div
        className="w-full h-full sm:h-[86vh] sm:max-h-[760px] sm:max-w-[1040px] bg-[var(--elevated)] sm:rounded-lg overflow-hidden border border-[var(--border)] flex flex-col md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left: Media */}
        <div className="relative bg-black md:flex-1 h-[48vh] md:h-full flex items-center justify-center shrink-0">
          {loadingPost ? (
            <div className="w-full h-full skeleton-shimmer opacity-25" />
          ) : error ? (
            <div className="text-white/75 text-sm px-6 text-center">{error}</div>
          ) : activeSlide && activeMediaUrl && !mediaFailed ? (
            activeSlide.isVideo ? (
              <video
                key={activeMediaUrl}
                src={activeMediaUrl}
                poster={activeSlide.poster || undefined}
                controls
                playsInline
                autoPlay
                loop
                onError={handleMediaError}
                className="w-full h-full object-contain"
              />
            ) : (
              <img
                key={activeMediaUrl}
                src={activeMediaUrl}
                alt={post?.caption || 'Esogram post'}
                onError={handleMediaError}
                className="w-full h-full object-contain"
              />
            )
          ) : (
            <div className="text-white/60 text-sm">
              {mediaFailed ? 'Media unavailable' : 'No media available'}
            </div>
          )}

          {slides.length > 1 && (
            <>
              {slideIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => i - 1)}
                  aria-label="Previous slide"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 text-black flex items-center justify-center shadow cursor-pointer"
                >
                  <ChevronLeft size={18} />
                </button>
              )}
              {slideIdx < slides.length - 1 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => i + 1)}
                  aria-label="Next slide"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 text-black flex items-center justify-center shadow cursor-pointer"
                >
                  <ChevronRight size={18} />
                </button>
              )}
              <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5">
                {slides.map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 h-1.5 rounded-full ${
                      idx === slideIdx ? 'bg-white' : 'bg-white/40'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right: Details & Comments */}
        <div className="md:w-[370px] flex flex-col flex-1 min-h-0 bg-[var(--elevated)] border-t md:border-t-0 md:border-l border-[var(--border)]">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] shrink-0">
            {post ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUser(post.username);
                  }}
                  className="shrink-0 cursor-pointer"
                >
                  <Avatar src={post.avatar_url} username={post.username} size={34} />
                </button>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUser(post.username);
                    }}
                    className="flex items-center gap-1 text-sm font-semibold text-[var(--text)] truncate cursor-pointer hover:opacity-75"
                  >
                    <span className="truncate">{post.username}</span>
                    {isTruthyFlag(post.is_verified) ? <VerifiedBadge size={13} /> : null}
                  </button>
                  <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] truncate">
                    {post.location_name && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onLocationClick?.(post.location_name!);
                        }}
                        className="inline-flex items-center gap-0.5 truncate hover:text-[var(--text)] cursor-pointer"
                      >
                        <MapPin size={10} />
                        {post.location_name}
                      </button>
                    )}
                    {(post.audio?.name || post.audio?.title) &&
                      (post.audio?.id && onOpenAudio ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAudio(
                              post.audio!.id!,
                              post.audio!.name || post.audio!.title,
                              post.audio!.artist
                            );
                          }}
                          className="inline-flex items-center gap-0.5 truncate hover:text-[var(--text)] cursor-pointer"
                        >
                          <Music2 size={10} />
                          <span className="truncate">
                            {post.audio!.name || post.audio!.title}
                          </span>
                        </button>
                      ) : null)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-8 w-32 rounded skeleton-shimmer" />
            )}
          </div>

          {/* Caption + Comments */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {post && (post.caption || post.title || (post.tagged_users && post.tagged_users.length > 0)) && (
              <div className="flex gap-2.5">
                <Avatar src={post.avatar_url} username={post.username} size={30} />
                <div className="text-[13px] leading-snug text-[var(--text)] min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUser(post.username);
                    }}
                    className="font-semibold mr-1.5 hover:opacity-70 cursor-pointer"
                  >
                    {post.username}
                  </button>
                  <CaptionText
                    text={post.caption || post.title}
                    onUserClick={(u) => {
                      onClose();
                      onOpenUser(u);
                    }}
                    onHashtagClick={(t) => {
                      onClose();
                      onHashtagClick(t);
                    }}
                  />
                  {Array.isArray(post.tagged_users) && post.tagged_users.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {post.tagged_users.map((tu, idx) =>
                        tu.username ? (
                          <button
                            key={tu.username + idx}
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenUser(tu.username!);
                            }}
                            className="text-xs px-2 py-0.5 rounded-full bg-[var(--surface-alt)] text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            @{tu.username}
                          </button>
                        ) : null
                      )}
                    </div>
                  )}
                  {(() => {
                    const safeLink = normalizeExternalUrl(post.link_url);
                    if (!safeLink) return null;
                    return (
                      <div className="mt-2">
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline break-all"
                        >
                          <ExternalLink size={11} className="shrink-0" />
                          {safeLink}
                        </a>
                      </div>
                    );
                  })()}
                  <div className="text-[11px] text-[var(--text-muted)] mt-1">
                    {formatRelativeTime(post.created_at)}
                  </div>
                </div>
              </div>
            )}

            {loadingComments ? (
              <div className="space-y-3 pt-1">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="flex gap-2.5 items-center">
                    <div className="w-7 h-7 rounded-full skeleton-shimmer shrink-0" />
                    <div className="h-3.5 w-44 rounded skeleton-shimmer" />
                  </div>
                ))}
              </div>
            ) : comments.length === 0 ? (
              <div className="text-center py-8 text-xs text-[var(--text-muted)]">
                No comments yet.
              </div>
            ) : (
              comments.map((c) => {
                const cUser = c.username || 'user';
                const cBody = c.body || c.text || c.content || '';
                return (
                  <div key={c.id} className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenUser(cUser);
                      }}
                      className="cursor-pointer shrink-0"
                    >
                      <Avatar src={c.avatar_url} username={cUser} size={30} />
                    </button>
                    <div className="text-[13px] leading-snug text-[var(--text)] min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenUser(cUser);
                        }}
                        className="font-semibold mr-1.5 hover:opacity-70 cursor-pointer"
                      >
                        {cUser}
                      </button>
                      <CaptionText
                        text={cBody}
                        onUserClick={(u) => {
                          onClose();
                          onOpenUser(u);
                        }}
                        onHashtagClick={(t) => {
                          onClose();
                          onHashtagClick(t);
                        }}
                      />
                      <div className="text-[11px] text-[var(--text-muted)] mt-1 flex items-center gap-3">
                        <span>{formatRelativeTime(c.created_at)}</span>
                        {Number(c.like_count ?? c.likes ?? 0) > 0 && (
                          <span>{formatCount(c.like_count ?? c.likes)} likes</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer actions */}
          {post && (
            <div className="border-t border-[var(--border)] px-4 py-3 space-y-2 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onAuthAction('like posts')}
                    aria-label="Like"
                    className="cursor-pointer hover:opacity-60"
                  >
                    <Heart size={22} className="text-[var(--text)]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAuthAction('comment on posts')}
                    aria-label="Comment"
                    className="cursor-pointer hover:opacity-60"
                  >
                    <MessageCircle size={21} className="text-[var(--text)]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onShare(post, isReel)}
                    aria-label="Share"
                    className="cursor-pointer hover:opacity-60"
                  >
                    <Send size={20} className="text-[var(--text)]" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onAuthAction('save posts')}
                  aria-label="Save"
                  className="cursor-pointer hover:opacity-60"
                >
                  <Bookmark size={21} className="text-[var(--text)]" />
                </button>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text)] tabular-nums">
                  {formatCount(post.like_count)} likes
                  {Number(post.view_count ?? 0) > 0
                    ? ` · ${formatCount(post.view_count)} views`
                    : ''}
                </span>
                <span className="text-[var(--text-muted)]">
                  {formatRelativeTime(post.created_at)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
