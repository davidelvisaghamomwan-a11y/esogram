import { useEffect, useState } from 'react';
import { Bookmark, Grid3X3, Layers, Play, Tag, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { CaptionText } from './CaptionText';
import { VerifiedBadge } from './VerifiedBadge';
import {
  fetchFollowList,
  fetchSavedPosts,
  fetchTaggedPosts,
  fetchUserPosts,
  fetchUserProfile,
  formatCount,
  isTruthyFlag,
  isVideoMedia,
  resolveMediaUrl,
  setUserFollowing,
} from '../lib/api';
import type {
  EsogramPost,
  EsogramProfile,
  EsogramProfilePostItem,
  EsogramUserSummary,
} from '../lib/types';

type ProfileViewProps = {
  username: string;
  currentUsername?: string | null;
  authUid?: string | null;
  onOpenPostById: (postId: string, initialPost?: EsogramPost | null) => void;
  onOpenUser: (username: string) => void;
  onHashtagClick: (tag: string) => void;
  onAuthAction: (actionLabel: string) => void;
  onNotify?: (message: string) => void;
};

export function ProfileView({
  username,
  currentUsername = null,
  authUid = null,
  onOpenPostById,
  onOpenUser,
  onHashtagClick,
  onAuthAction,
  onNotify,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<EsogramProfile | null>(null);
  const [posts, setPosts] = useState<EsogramProfilePostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [tagged, setTagged] = useState<EsogramPost[]>([]);
  const [savedPosts, setSavedPosts] = useState<EsogramPost[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [tab, setTab] = useState<'posts' | 'tagged' | 'saved'>('posts');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [followModal, setFollowModal] = useState<'followers' | 'following' | null>(null);
  const [followUsers, setFollowUsers] = useState<EsogramUserSummary[]>([]);
  const [loadingFollow, setLoadingFollow] = useState(false);
  const [brokenPostIds, setBrokenPostIds] = useState<Set<string>>(() => new Set());

  const isOwnProfile = Boolean(
    currentUsername && profile && currentUsername.toLowerCase() === profile.username.toLowerCase()
  );

  const markPostBroken = (id: string) => {
    setBrokenPostIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setTab('posts');
    setBrokenPostIds(new Set());

    Promise.all([
      fetchUserProfile(username, controller.signal),
      fetchUserPosts(username, null, controller.signal),
      fetchTaggedPosts(username, controller.signal).catch(() => []),
    ])
      .then(([prof, postsRes, taggedRes]) => {
        setProfile(prof);
        setPosts(postsRes.items);
        setNextCursor(postsRes.nextCursor);
        setTagged(taggedRes);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Profile not found');
        setLoading(false);
      });

    return () => controller.abort();
  }, [username, authUid]);

  useEffect(() => {
    if (tab !== 'saved' || !isOwnProfile || !authUid) return;
    const controller = new AbortController();
    setLoadingSaved(true);
    fetchSavedPosts(controller.signal)
      .then((list) => {
        setSavedPosts(list);
        setLoadingSaved(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSavedPosts([]);
          setLoadingSaved(false);
        }
      });
    return () => controller.abort();
  }, [tab, isOwnProfile, authUid]);

  const handleToggleFollow = async () => {
    if (!profile || followBusy) return;
    if (!authUid) {
      onAuthAction(`follow @${profile.username}`);
      return;
    }
    const nextFollowing = !isTruthyFlag(profile.isFollowing);
    const delta = nextFollowing ? 1 : -1;
    const previous = profile;
    setProfile({
      ...profile,
      isFollowing: nextFollowing,
      followersCount: Math.max(0, Number(profile.followersCount ?? 0) + delta),
    });
    setFollowBusy(true);
    try {
      await setUserFollowing(profile.id, nextFollowing);
    } catch (err) {
      setProfile(previous);
      onNotify?.(err instanceof Error ? err.message : 'Could not update follow status');
    } finally {
      setFollowBusy(false);
    }
  };

  useEffect(() => {
    if (!followModal) return;
    const controller = new AbortController();
    setLoadingFollow(true);
    fetchFollowList(username, followModal, controller.signal)
      .then((res) => {
        setFollowUsers(res.users);
        setLoadingFollow(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFollowUsers([]);
          setLoadingFollow(false);
        }
      });
    return () => controller.abort();
  }, [followModal, username]);

  const loadMorePosts = () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    fetchUserPosts(username, nextCursor)
      .then((res) => {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
        });
        setNextCursor(res.nextCursor);
        setLoadingMore(false);
      })
      .catch(() => setLoadingMore(false));
  };

  if (loading) {
    return (
      <div className="max-w-[935px] mx-auto px-4 py-8 space-y-8">
        <div className="flex items-center gap-8">
          <div className="w-24 h-24 sm:w-36 sm:h-36 rounded-full skeleton-shimmer shrink-0" />
          <div className="space-y-3 flex-1">
            <div className="h-5 w-44 rounded skeleton-shimmer" />
            <div className="h-4 w-64 rounded skeleton-shimmer" />
            <div className="h-4 w-48 rounded skeleton-shimmer" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="aspect-square skeleton-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="max-w-[600px] mx-auto px-4 py-20 text-center space-y-2">
        <h2 className="text-lg font-semibold text-[var(--text)]">User unavailable</h2>
        <p className="text-sm text-[var(--text-muted)]">{error || `@${username} was not found.`}</p>
      </div>
    );
  }

  return (
    <div className="max-w-[935px] mx-auto pb-20 md:pb-12 px-0 sm:px-6 pt-5 sm:pt-8">
      {/* Header */}
      <header className="px-4 sm:px-0 flex flex-col sm:flex-row sm:items-start gap-6 sm:gap-12 pb-6 sm:pb-10 border-b border-[var(--border)]">
        <div className="flex items-center gap-6 sm:block">
          <Avatar src={profile.avatarUrl} username={profile.username} size={86} className="sm:hidden" />
          <Avatar src={profile.avatarUrl} username={profile.username} size={142} className="hidden sm:block" />

          {/* Mobile stats */}
          <div className="flex sm:hidden items-center justify-around flex-1 text-center">
            <div>
              <div className="font-semibold text-[var(--text)] tabular-nums">
                {formatCount(profile.postsCount)}
              </div>
              <div className="text-xs text-[var(--text-muted)]">posts</div>
            </div>
            <button
              type="button"
              onClick={() => setFollowModal('followers')}
              className="cursor-pointer"
            >
              <div className="font-semibold text-[var(--text)] tabular-nums">
                {formatCount(profile.followersCount)}
              </div>
              <div className="text-xs text-[var(--text-muted)]">followers</div>
            </button>
            <button
              type="button"
              onClick={() => setFollowModal('following')}
              className="cursor-pointer"
            >
              <div className="font-semibold text-[var(--text)] tabular-nums">
                {formatCount(profile.followingCount)}
              </div>
              <div className="text-xs text-[var(--text-muted)]">following</div>
            </button>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-3.5">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-semibold text-[var(--text)] flex items-center gap-1.5">
              {profile.username}
              {isTruthyFlag(profile.isVerified) ? <VerifiedBadge size={17} /> : null}
            </h1>
            {!isOwnProfile && (
              <button
                type="button"
                onClick={() => void handleToggleFollow()}
                disabled={followBusy}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-opacity cursor-pointer disabled:opacity-60 ${
                  isTruthyFlag(profile.isFollowing)
                    ? 'bg-[var(--surface-alt)] text-[var(--text)] border border-[var(--border)] hover:opacity-80'
                    : 'bg-[var(--accent)] text-white hover:opacity-90'
                }`}
              >
                {isTruthyFlag(profile.isFollowing) ? 'Following' : 'Follow'}
              </button>
            )}
          </div>

          {/* Desktop stats */}
          <div className="hidden sm:flex items-center gap-8 text-sm">
            <span>
              <strong className="font-semibold tabular-nums">
                {formatCount(profile.postsCount)}
              </strong>{' '}
              <span className="text-[var(--text-muted)]">posts</span>
            </span>
            <button
              type="button"
              onClick={() => setFollowModal('followers')}
              className="cursor-pointer hover:opacity-70"
            >
              <strong className="font-semibold tabular-nums">
                {formatCount(profile.followersCount)}
              </strong>{' '}
              <span className="text-[var(--text-muted)]">followers</span>
            </button>
            <button
              type="button"
              onClick={() => setFollowModal('following')}
              className="cursor-pointer hover:opacity-70"
            >
              <strong className="font-semibold tabular-nums">
                {formatCount(profile.followingCount)}
              </strong>{' '}
              <span className="text-[var(--text-muted)]">following</span>
            </button>
          </div>

          <div className="space-y-1 text-sm">
            {profile.displayName && (
              <div className="font-semibold text-[var(--text)]">{profile.displayName}</div>
            )}
            {profile.bio && (
              <p className="text-[var(--text)] whitespace-pre-line leading-snug max-w-lg">
                <CaptionText
                  text={profile.bio}
                  onUserClick={onOpenUser}
                  onHashtagClick={onHashtagClick}
                />
              </p>
            )}
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex items-center justify-center gap-12 border-b border-[var(--border)]">
        <button
          type="button"
          onClick={() => setTab('posts')}
          className={`flex items-center gap-1.5 py-3 text-xs font-semibold uppercase tracking-wider border-t -mt-px cursor-pointer ${
            tab === 'posts'
              ? 'border-[var(--text)] text-[var(--text)]'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <Grid3X3 size={14} />
          Posts
        </button>
        <button
          type="button"
          onClick={() => setTab('tagged')}
          className={`flex items-center gap-1.5 py-3 text-xs font-semibold uppercase tracking-wider border-t -mt-px cursor-pointer ${
            tab === 'tagged'
              ? 'border-[var(--text)] text-[var(--text)]'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <Tag size={14} />
          Tagged
        </button>
        {isOwnProfile && (
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`flex items-center gap-1.5 py-3 text-xs font-semibold uppercase tracking-wider border-t -mt-px cursor-pointer ${
              tab === 'saved'
                ? 'border-[var(--text)] text-[var(--text)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Bookmark size={14} />
            Saved
          </button>
        )}
      </div>

      {/* Grid */}
      {tab === 'posts' ? (
        posts.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--text-muted)]">
            No posts yet.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-0.5 sm:gap-1 mt-0.5">
              {posts
                .filter((item) => !brokenPostIds.has(item.id) && Boolean(resolveMediaUrl(item.thumbUrl)))
                .map((item) => {
                  const thumb = resolveMediaUrl(item.thumbUrl);
                  const isVideo = isVideoMedia(item.type, thumb);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenPostById(item.id)}
                      className="relative aspect-square bg-[var(--skeleton)] overflow-hidden group cursor-pointer block"
                    >
                      <img
                        src={thumb}
                        alt={`Post by ${profile.username}`}
                        loading="lazy"
                        onError={() => markPostBroken(item.id)}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {isVideo ? (
                        <Play
                          size={16}
                          className="absolute top-2 right-2 text-white fill-white drop-shadow"
                        />
                      ) : item.carousel ? (
                        <Layers size={15} className="absolute top-2 right-2 text-white drop-shadow" />
                      ) : null}
                    </button>
                  );
                })}
            </div>
            {nextCursor && (
              <div className="flex justify-center mt-6">
                <button
                  type="button"
                  onClick={loadMorePosts}
                  disabled={loadingMore}
                  className="px-5 py-2 rounded-lg text-sm font-medium border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-alt)] text-[var(--text)] disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore ? 'Loading...' : 'Load more posts'}
                </button>
              </div>
            )}
          </>
        )
      ) : tab === 'saved' ? (
        loadingSaved ? (
          <div className="grid grid-cols-3 gap-0.5 sm:gap-1 mt-0.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="aspect-square skeleton-shimmer" />
            ))}
          </div>
        ) : savedPosts.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--text-muted)]">
            No saved posts yet.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-0.5 sm:gap-1 mt-0.5">
            {savedPosts
              .filter(
                (post) =>
                  !brokenPostIds.has(post.id) &&
                  Boolean(resolveMediaUrl(post.thumb_url || post.poster_url || post.image_url))
              )
              .map((post) => {
                const thumb = resolveMediaUrl(post.thumb_url || post.poster_url || post.image_url);
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => onOpenPostById(post.id, post)}
                    className="relative aspect-square bg-[var(--skeleton)] overflow-hidden group cursor-pointer block"
                  >
                    {!isVideoMedia(undefined, thumb) ? (
                      <img
                        src={thumb}
                        alt={post.caption || post.username}
                        loading="lazy"
                        onError={() => markPostBroken(post.id)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <video
                        src={thumb}
                        muted
                        playsInline
                        preload="metadata"
                        onError={() => markPostBroken(post.id)}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </button>
                );
              })}
          </div>
        )
      ) : tagged.length === 0 ? (
        <div className="py-16 text-center text-sm text-[var(--text-muted)]">
          No tagged posts yet.
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-0.5 sm:gap-1 mt-0.5">
          {tagged
            .filter(
              (post) =>
                !brokenPostIds.has(post.id) &&
                Boolean(resolveMediaUrl(post.thumb_url || post.poster_url || post.image_url))
            )
            .map((post) => {
              const thumb = resolveMediaUrl(post.thumb_url || post.poster_url || post.image_url);
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onOpenPostById(post.id, post)}
                  className="relative aspect-square bg-[var(--skeleton)] overflow-hidden group cursor-pointer block"
                >
                  {!isVideoMedia(undefined, thumb) ? (
                    <img
                      src={thumb}
                      alt={post.caption || post.username}
                      loading="lazy"
                      onError={() => markPostBroken(post.id)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <video
                      src={thumb}
                      muted
                      playsInline
                      preload="metadata"
                      onError={() => markPostBroken(post.id)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </button>
              );
            })}
        </div>
      )}

      {/* Followers / Following modal */}
      {followModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setFollowModal(null)}
        >
          <div
            className="w-full max-w-[400px] max-h-[70vh] bg-[var(--elevated)] rounded-xl border border-[var(--border)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
              <h3 className="text-sm font-semibold capitalize text-[var(--text)]">
                {followModal}
              </h3>
              <button
                type="button"
                onClick={() => setFollowModal(null)}
                aria-label="Close"
                className="p-1 rounded-full hover:bg-[var(--surface-alt)] text-[var(--text)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loadingFollow ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2">
                    <div className="w-10 h-10 rounded-full skeleton-shimmer" />
                    <div className="h-3.5 w-32 rounded skeleton-shimmer" />
                  </div>
                ))
              ) : followUsers.length === 0 ? (
                <p className="text-center py-8 text-xs text-[var(--text-muted)]">
                  No users to show.
                </p>
              ) : (
                followUsers.map((u) => (
                  <button
                    key={u.id || u.username}
                    type="button"
                    onClick={() => {
                      setFollowModal(null);
                      onOpenUser(u.username);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-[var(--surface-alt)] text-left cursor-pointer"
                  >
                    <Avatar src={u.avatar_url} username={u.username} size={40} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text)] flex items-center gap-1 truncate">
                        <span className="truncate">{u.username}</span>
                        {isTruthyFlag(u.is_verified) ? <VerifiedBadge size={13} /> : null}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {u.name || u.display_name || ''}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
