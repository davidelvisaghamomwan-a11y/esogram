import { useEffect, useState } from 'react';
import { Eye, Hash, Heart, Layers, Play, Search, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import {
  fetchExplorePosts,
  fetchHashtagPosts,
  fetchSearch,
  formatCount,
  getPostThumbCandidates,
  isTruthyFlag,
  isVideoMedia,
} from '../lib/api';
import type { EsogramPost, EsogramUserSummary } from '../lib/types';

function ExploreTile({
  post,
  onOpenPost,
}: {
  post: EsogramPost;
  onOpenPost: (post: EsogramPost) => void;
}) {
  const candidates = getPostThumbCandidates(post);
  const [idx, setIdx] = useState(0);
  const [exhausted, setExhausted] = useState(candidates.length === 0);

  if (exhausted) return null;

  const src = candidates[idx];
  const isVideo = isVideoMedia(post.media_type, post.image_url);
  const isCarousel = Array.isArray(post.carousel) && post.carousel.length > 1;

  const handleError = () => {
    if (idx + 1 < candidates.length) {
      setIdx((i) => i + 1);
    } else {
      setExhausted(true);
    }
  };

  return (
    <button
      type="button"
      onClick={() => onOpenPost(post)}
      className="relative aspect-square bg-[var(--skeleton)] overflow-hidden group cursor-pointer block"
    >
      {!isVideoMedia(undefined, src) ? (
        <img
          src={src}
          alt={post.caption || post.username}
          loading="lazy"
          onError={handleError}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <video
          src={src}
          muted
          playsInline
          preload="metadata"
          onError={handleError}
          className="w-full h-full object-cover"
        />
      )}

      {isVideo ? (
        <Play size={16} className="absolute top-2 right-2 text-white fill-white drop-shadow" />
      ) : isCarousel ? (
        <Layers size={15} className="absolute top-2 right-2 text-white drop-shadow" />
      ) : null}

      <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-xs sm:text-sm font-semibold">
        <span className="inline-flex items-center gap-1">
          <Heart size={15} className="fill-white" />
          {formatCount(post.like_count)}
        </span>
        {Number(post.view_count ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1">
            <Eye size={15} />
            {formatCount(post.view_count)}
          </span>
        )}
      </div>
    </button>
  );
}

type ExploreViewProps = {
  initialHashtag?: string | null;
  initialQuery?: string | null;
  onClearHashtag?: () => void;
  onHashtagChange?: (tag: string | null) => void;
  onOpenPost: (post: EsogramPost) => void;
  onOpenUser: (username: string) => void;
};

export function ExploreView({
  initialHashtag,
  initialQuery,
  onClearHashtag,
  onHashtagChange,
  onOpenPost,
  onOpenUser,
}: ExploreViewProps) {
  const [query, setQuery] = useState(
    initialHashtag ? `#${initialHashtag}` : initialQuery || ''
  );
  const [activeTag, setActiveTag] = useState<string | null>(initialHashtag || null);
  const [explorePosts, setExplorePosts] = useState<EsogramPost[]>([]);
  const [tagPosts, setTagPosts] = useState<EsogramPost[]>([]);
  const [users, setUsers] = useState<EsogramUserSummary[]>([]);
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [searchPosts, setSearchPosts] = useState<EsogramPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialHashtag) {
      setActiveTag(initialHashtag);
      setQuery(`#${initialHashtag}`);
    } else if (initialQuery) {
      setActiveTag(null);
      setQuery(initialQuery);
    }
  }, [initialHashtag, initialQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchExplorePosts(controller.signal)
      .then((posts) => {
        setExplorePosts(posts);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load Explore');
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!activeTag) {
      setTagPosts([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    fetchHashtagPosts(activeTag, controller.signal)
      .then((posts) => {
        setTagPosts(posts);
        setSearching(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTagPosts([]);
          setSearching(false);
        }
      });
    return () => controller.abort();
  }, [activeTag]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || (activeTag && trimmed === `#${activeTag}`)) {
      setUsers([]);
      setHashtags([]);
      setSearchPosts([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      fetchSearch(trimmed.replace(/^#/, ''), controller.signal)
        .then((res) => {
          setUsers(res.users);
          setHashtags(res.hashtags);
          setSearchPosts(res.posts);
          setSearching(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, activeTag]);

  const trimmed = query.trim();
  const showSearchResults = Boolean(trimmed) && !(activeTag && trimmed === `#${activeTag}`);
  const gridPosts = activeTag ? tagPosts : showSearchResults ? searchPosts : explorePosts;

  const clearSearch = () => {
    setQuery('');
    setActiveTag(null);
    setUsers([]);
    setHashtags([]);
    setSearchPosts([]);
    onClearHashtag?.();
  };

  const selectHashtag = (tag: string) => {
    const clean = tag.replace(/^#/, '');
    setActiveTag(clean);
    setQuery(`#${clean}`);
    onHashtagChange?.(clean);
  };

  return (
    <div className="max-w-[935px] mx-auto pb-20 md:pb-10 px-0 sm:px-4">
      <div className="sticky top-0 z-20 bg-[var(--bg)]/95 backdrop-blur-sm px-3 sm:px-0 py-3 border-b border-[var(--border)] sm:border-b-0">
        <div className="relative flex items-center">
          <Search
            size={16}
            className="absolute left-3.5 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (activeTag) {
                setActiveTag(null);
                onClearHashtag?.();
              }
            }}
            placeholder="Search people, hashtags, or posts..."
            className="w-full pl-10 pr-9 py-2 rounded-lg text-sm bg-[var(--search-bg)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
          />
          {query && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="absolute right-2.5 p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {activeTag && (
        <div className="flex items-center justify-between px-3 sm:px-0 py-3 border-b border-[var(--border)] mb-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full border border-[var(--border)] flex items-center justify-center bg-[var(--surface-alt)]">
              <Hash size={18} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">#{activeTag}</h2>
              <p className="text-xs text-[var(--text-muted)]">
                {searching ? 'Loading posts...' : `${tagPosts.length} posts`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearSearch}
            className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {showSearchResults && (users.length > 0 || hashtags.length > 0) && (
        <div className="px-3 sm:px-0 pb-4 space-y-3 border-b border-[var(--border)] mb-3">
          {users.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wide px-1">
                Accounts
              </p>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {users.slice(0, 6).map((u) => (
                  <button
                    key={u.id || u.username}
                    type="button"
                    onClick={() => onOpenUser(u.username)}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-[var(--surface-alt)] text-left cursor-pointer transition-colors"
                  >
                    <Avatar src={u.avatar_url} username={u.username} size={42} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-sm font-semibold text-[var(--text)] truncate">
                        <span className="truncate">{u.username}</span>
                        {isTruthyFlag(u.is_verified) ? <VerifiedBadge size={13} /> : null}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {u.display_name || u.name || u.bio || ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {hashtags.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {hashtags.slice(0, 10).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => selectHashtag(tag)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-[var(--search-bg)] text-[var(--text)] hover:opacity-80 cursor-pointer"
                >
                  <Hash size={12} className="text-[var(--text-muted)]" />
                  {tag.replace(/^#/, '')}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(loading && !showSearchResults && !activeTag) || (searching && gridPosts.length === 0) ? (
        <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="aspect-square skeleton-shimmer" />
          ))}
        </div>
      ) : error && !showSearchResults ? (
        <div className="text-center py-16 px-4 text-sm text-[var(--text-muted)]">
          <p>{error}</p>
        </div>
      ) : gridPosts.length === 0 ? (
        <div className="text-center py-16 px-4 text-sm text-[var(--text-muted)]">
          {activeTag
            ? `No posts found for #${activeTag}.`
            : showSearchResults
            ? 'No matching posts found.'
            : 'No explore posts available right now.'}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
          {gridPosts.map((post) => (
            <ExploreTile key={post.id} post={post} onOpenPost={onOpenPost} />
          ))}
        </div>
      )}
    </div>
  );
}
