import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import {
  formatRelativeTime,
  isVideoMedia,
  normalizeExternalUrl,
  resolveMediaUrl,
} from '../lib/api';
import type { EsogramStory, StoryGroup } from '../lib/types';

function isAiCharacterStory(story?: EsogramStory | null): boolean {
  if (!story) return false;
  if (story.is_ai) return true;
  const urls = [story.media_url, story.thumbnail_url, story.avatar_url];
  return urls.some(
    (u) => typeof u === 'string' && /\/media\/ai-(character|scheduled)\//i.test(u)
  );
}

type StoryViewerProps = {
  groups: StoryGroup[];
  initialGroupIndex: number;
  onClose: () => void;
  onMarkSeen: (userId: string) => void;
  onOpenUser: (username: string) => void;
};

export function StoryViewer({
  groups,
  initialGroupIndex,
  onClose,
  onMarkSeen,
  onOpenUser,
}: StoryViewerProps) {
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [itemIdx, setItemIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [mediaFailed, setMediaFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const group = groups[groupIdx];
  const story = group?.items[itemIdx];
  const mediaUrl = resolveMediaUrl(story?.media_url);
  const posterUrl = resolveMediaUrl(story?.thumbnail_url);
  const safeLink = normalizeExternalUrl(story?.link_url);
  const displayCaption = story && !isAiCharacterStory(story) ? story.caption : null;
  const isVideo = isVideoMedia(story?.media_type, mediaUrl);
  const durationMs = Math.min(Math.max((story?.duration ?? 6) * 1000, 4000), 18000);

  useEffect(() => {
    setMediaFailed(false);
  }, [story?.id]);

  useEffect(() => {
    if (group) {
      onMarkSeen(group.userId || group.username);
    }
  }, [group, onMarkSeen]);

  const goNext = useCallback(() => {
    if (!group) return onClose();
    if (itemIdx < group.items.length - 1) {
      setItemIdx((i) => i + 1);
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1);
      setItemIdx(0);
    } else {
      onClose();
    }
  }, [group, groupIdx, groups.length, itemIdx, onClose]);

  const goPrev = useCallback(() => {
    if (itemIdx > 0) {
      setItemIdx((i) => i - 1);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setItemIdx(Math.max(0, prevGroup.items.length - 1));
    }
  }, [groupIdx, groups, itemIdx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose]);

  useEffect(() => {
    if (!story || paused || isVideo) return;
    const timer = window.setTimeout(goNext, durationMs);
    return () => window.clearTimeout(timer);
  }, [story, paused, isVideo, durationMs, goNext]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [muted, paused, mediaUrl]);

  if (!group || !story) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${group.username}'s story`}
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close stories"
        className="absolute top-4 right-4 z-30 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
      >
        <X size={22} />
      </button>

      {groupIdx > 0 || itemIdx > 0 ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          aria-label="Previous story"
          className="hidden sm:flex absolute left-4 lg:left-10 z-30 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft size={22} />
        </button>
      ) : null}

      <div
        className="relative w-full h-full sm:w-[400px] sm:h-[88vh] sm:max-h-[760px] sm:rounded-xl overflow-hidden bg-[#111] flex flex-col justify-between"
        onClick={(e) => e.stopPropagation()}
        style={
          story.background_color && !mediaUrl
            ? { backgroundColor: story.background_color }
            : undefined
        }
      >
        {/* Top gradient & progress */}
        <div className="absolute top-0 inset-x-0 z-20 p-3 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
          <div className="flex gap-1 mb-3">
            {group.items.map((item, idx) => (
              <div
                key={item.id}
                className="h-[2.5px] flex-1 rounded-full bg-white/30 overflow-hidden"
              >
                {idx < itemIdx ? (
                  <div className="h-full w-full bg-white" />
                ) : idx === itemIdx ? (
                  <div
                    key={`${story.id}-${paused ? 'p' : 'r'}`}
                    className="h-full w-full bg-white animate-story-progress"
                    style={{
                      animationDuration: `${durationMs}ms`,
                      animationPlayState: paused ? 'paused' : 'running',
                    }}
                  />
                ) : null}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUser(group.username);
              }}
              className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
            >
              <Avatar src={group.avatarUrl} username={group.username} size={34} />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-white text-sm font-semibold truncate">
                  <span className="truncate">{group.username}</span>
                  {group.isVerified ? <VerifiedBadge size={13} /> : null}
                  <span className="text-white/70 font-normal text-xs ml-1 shrink-0">
                    {formatRelativeTime(story.created_at)}
                  </span>
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {isVideo ? (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="p-1.5 rounded-full hover:bg-white/15 text-white cursor-pointer"
                >
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play' : 'Pause'}
                className="p-1.5 rounded-full hover:bg-white/15 text-white cursor-pointer"
              >
                {paused ? <Play size={18} /> : <Pause size={18} />}
              </button>
            </div>
          </div>
        </div>

        {/* Media */}
        <div className="w-full h-full flex items-center justify-center bg-black relative">
          {!mediaFailed && isVideo && mediaUrl ? (
            <video
              ref={videoRef}
              key={story.id}
              src={mediaUrl}
              poster={posterUrl || undefined}
              playsInline
              autoPlay
              muted={muted}
              onEnded={goNext}
              onError={() => setMediaFailed(true)}
              className="w-full h-full object-contain"
            />
          ) : !mediaFailed && mediaUrl ? (
            <img
              key={story.id}
              src={mediaUrl}
              alt={displayCaption || `${group.username}'s story`}
              onError={() => setMediaFailed(true)}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="px-6 text-center text-white space-y-2">
              <p className="text-lg font-semibold">
                {displayCaption || `@${group.username}'s story`}
              </p>
              {mediaFailed && (
                <p className="text-xs text-white/60">Media unavailable</p>
              )}
            </div>
          )}

          {/* Tap zones */}
          <div className="absolute inset-0 z-10 flex">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous"
              className="w-1/3 h-full cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label="Toggle pause"
              className="w-1/3 h-full cursor-pointer"
            />
            <button
              type="button"
              onClick={goNext}
              aria-label="Next"
              className="w-1/3 h-full cursor-pointer"
            />
          </div>
        </div>

        {/* Bottom caption / link */}
        {(displayCaption || safeLink) && (
          <div className="absolute bottom-0 inset-x-0 z-20 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white space-y-2">
            {displayCaption && !mediaFailed && <p className="text-sm leading-snug">{displayCaption}</p>}
            {safeLink && (
              <a
                href={safeLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-black text-xs font-semibold hover:opacity-90"
              >
                <ExternalLink size={12} />
                Open link
              </a>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goNext();
        }}
        aria-label="Next story"
        className="hidden sm:flex absolute right-4 lg:right-10 z-30 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 items-center justify-center text-white cursor-pointer"
      >
        <ChevronRight size={22} />
      </button>
    </div>
  );
}
