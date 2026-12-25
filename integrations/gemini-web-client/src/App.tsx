import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Compass,
  Film,
  Hash,
  Home,
  LogIn,
  Moon,
  RefreshCw,
  Sun,
  User,
} from 'lucide-react';
import { AudioModal } from './components/AudioModal';
import { AuthModal } from './components/AuthModal';
import { Avatar } from './components/Avatar';
import { ExploreView } from './components/ExploreView';
import { PostCard } from './components/PostCard';
import { PostDetailModal } from './components/PostDetailModal';
import { ProfileView } from './components/ProfileView';
import { ReelsView } from './components/ReelsView';
import { StoriesTray } from './components/StoriesTray';
import { StoryViewer } from './components/StoryViewer';
import { VerifiedBadge } from './components/VerifiedBadge';
import logoMarkBlack from './assets/images/logo-mark-black.png';
import logoMarkWhite from './assets/images/logo-mark-white.png';
import {
  buildShareUrl,
  fetchHomeFeed,
  fetchSuggestedCreators,
  fetchSuggestions,
  groupStoriesByUser,
  isTruthyFlag,
  setPostLiked,
  setPostSaved,
  setUserFollowing,
} from './lib/api';
import { DEFAULT_PROFILE_USERNAME } from './lib/config';
import {
  completeFacebookRedirectSignIn,
  loadStoredSession,
  refreshWebSession,
  subscribeWebAuth,
  type WebAuthSession,
} from './lib/firebaseAuth';
import {
  enableWebPushNotifications,
  getWebPushPermissionState,
  type WebPushStatus,
} from './lib/webPush';
import type { EsogramPost, EsogramStory, EsogramUserSummary, NavTab } from './lib/types';

type OpenPostState = {
  id: string;
  initialPost?: EsogramPost | null;
  isReel?: boolean;
};

type OpenAudioState = {
  id: string;
  name?: string | null;
  artist?: string | null;
};

function readInitialRoute(): {
  tab: NavTab;
  username: string;
  hashtag: string | null;
  query: string | null;
  post: OpenPostState | null;
  audio: OpenAudioState | null;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawTab = params.get('tab');
    const user = params.get('user')?.replace(/^@/, '').trim() || '';
    const tag = params.get('tag')?.replace(/^#/, '').trim() || null;
    const q = params.get('q')?.trim() || null;
    const postId = params.get('post')?.trim() || '';
    const isReel = params.get('reel') === '1';
    const audioId = params.get('audio')?.trim() || '';

    let tab: NavTab = 'home';
    if (user) tab = 'profile';
    else if (tag || q) tab = 'explore';
    else if (rawTab === 'explore' || rawTab === 'reels' || rawTab === 'profile' || rawTab === 'home') {
      tab = rawTab;
    }

    return {
      tab,
      username: user || DEFAULT_PROFILE_USERNAME,
      hashtag: tag,
      query: q,
      post: postId ? { id: postId, isReel } : null,
      audio: audioId ? { id: audioId } : null,
    };
  } catch {
    return {
      tab: 'home',
      username: DEFAULT_PROFILE_USERNAME,
      hashtag: null,
      query: null,
      post: null,
      audio: null,
    };
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export default function App() {
  const initialRoute = useMemo(() => readInitialRoute(), []);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('esogram-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [tab, setTab] = useState<NavTab>(initialRoute.tab);
  const [profileUsername, setProfileUsername] = useState<string>(initialRoute.username);
  const [exploreHashtag, setExploreHashtag] = useState<string | null>(initialRoute.hashtag);
  const [exploreQuery, setExploreQuery] = useState<string | null>(initialRoute.query);

  // Home feed state
  const [posts, setPosts] = useState<EsogramPost[]>([]);
  const [stories, setStories] = useState<EsogramStory[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);

  // Right rail suggestions
  const [suggestedUsers, setSuggestedUsers] = useState<EsogramUserSummary[]>([]);
  const [suggestedHashtags, setSuggestedHashtags] = useState<string[]>([]);

  // Overlays & UI feedback
  const [seenStoryIds, setSeenStoryIds] = useState<Set<string>>(() => new Set());
  const [activeStoryGroupIdx, setActiveStoryGroupIdx] = useState<number | null>(null);
  const [openPost, setOpenPost] = useState<OpenPostState | null>(initialRoute.post);
  const [openAudio, setOpenAudio] = useState<OpenAudioState | null>(initialRoute.audio);
  const [authAction, setAuthAction] = useState<string | null | undefined>(undefined);
  const [authSession, setAuthSession] = useState<WebAuthSession | null>(() => loadStoredSession());
  const [pushStatus, setPushStatus] = useState<WebPushStatus>(() => getWebPushPermissionState());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams();
      if (tab === 'profile') {
        params.set('user', profileUsername);
      } else if (tab === 'explore') {
        if (exploreHashtag) params.set('tag', exploreHashtag);
        else if (exploreQuery) params.set('q', exploreQuery);
        else params.set('tab', 'explore');
      } else if (tab === 'reels') {
        params.set('tab', 'reels');
      }

      if (openPost) {
        params.set('post', openPost.id);
        if (openPost.isReel) params.set('reel', '1');
      } else if (openAudio) {
        params.set('audio', openAudio.id);
      }

      const qs = params.toString();
      const target = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      const current = `${window.location.pathname}${window.location.search}`;
      if (target !== current) {
        window.history.replaceState(null, '', target);
      }
    } catch {
      // ignore history errors inside sandboxed iframes
    }
  }, [tab, profileUsername, exploreHashtag, exploreQuery, openPost, openAudio]);

  useEffect(() => {
    const onPopState = () => {
      const next = readInitialRoute();
      setTab(next.tab);
      setProfileUsername(next.username);
      setExploreHashtag(next.hashtag);
      setExploreQuery(next.query);
      setOpenPost(next.post);
      setOpenAudio(next.audio);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('esogram-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const loadHome = useCallback((signal?: AbortSignal) => {
    setLoadingHome(true);
    setHomeError(null);
    fetchHomeFeed(25, null, signal)
      .then((res) => {
        if (signal?.aborted) return;
        setPosts(res.posts);
        setStories(res.stories);
        setNextCursor(res.nextCursor);
        setLoadingHome(false);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setHomeError(err instanceof Error ? err.message : 'Unable to reach Esogram API');
        setLoadingHome(false);
      });
  }, []);

  const authUid = authSession?.uid ?? null;
  const authUsername = authSession?.username ?? null;
  const isSignedIn = Boolean(authSession && authSession.username);

  useEffect(() => {
    const unsubscribe = subscribeWebAuth((next) => {
      setAuthSession(next);
    });
    let cancelled = false;
    void (async () => {
      try {
        const fbResult = await completeFacebookRedirectSignIn();
        if (cancelled) return;
        if (fbResult) {
          setAuthSession(fbResult.session);
          if (fbResult.needsProfile) {
            setAuthAction('finish your profile');
          } else {
            showToast('Signed in with Facebook');
          }
          return;
        }
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : 'Facebook sign-in failed.');
        }
      }
      const stored = loadStoredSession();
      if (stored && (!stored.expiresAt || stored.expiresAt - Date.now() < 120_000 || !stored.sessionToken)) {
        refreshWebSession(stored).catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [showToast]);

  useEffect(() => {
    const controller = new AbortController();
    loadHome(controller.signal);

    Promise.all([
      fetchSuggestedCreators(controller.signal).catch(() => []),
      fetchSuggestions(controller.signal).catch(() => ({ users: [], hashtags: [] })),
    ]).then(([creators, sugg]) => {
      if (controller.signal.aborted) return;
      const merged = creators.length > 0 ? creators : sugg.users;
      setSuggestedUsers(merged.slice(0, 6));
      setSuggestedHashtags(sugg.hashtags.slice(0, 8));
    });

    return () => controller.abort();
  }, [loadHome, authUid]);

  useEffect(() => {
    if (!authUid) return;
    if (getWebPushPermissionState() === 'granted') {
      void enableWebPushNotifications(false).then((res) => setPushStatus(res.status));
    }
  }, [authUid]);

  const handleEnableNotifications = useCallback(async () => {
    if (!authSession) {
      setAuthAction('enable push notifications');
      return;
    }
    const res = await enableWebPushNotifications(true);
    setPushStatus(res.status);
    if (res.status === 'unsupported') {
      showToast('This browser does not support background push notifications.');
    } else if (res.status === 'denied') {
      showToast('Notifications are blocked in your browser site settings.');
    } else if (res.registered) {
      showToast('Push notifications enabled — alerts arrive even when closed.');
    } else {
      showToast('Browser permission granted. Add VITE_FIREBASE_VAPID_KEY to sync device push.');
    }
  }, [authSession, showToast]);

  const loadMoreHome = () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    fetchHomeFeed(15, nextCursor)
      .then((res) => {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.posts.filter((p) => !seen.has(p.id))];
        });
        setNextCursor(res.nextCursor);
        setLoadingMore(false);
      })
      .catch(() => {
        setLoadingMore(false);
        showToast('Could not load more posts');
      });
  };

  const storyGroups = useMemo(() => groupStoriesByUser(stories), [stories]);

  const handleMarkStorySeen = useCallback((id: string) => {
    setSeenStoryIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const openUserProfile = useCallback((username: string) => {
    const clean = username.replace(/^@/, '').trim();
    if (!clean) return;
    setProfileUsername(clean);
    setTab('profile');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openHashtag = useCallback((tag: string) => {
    const clean = tag.replace(/^#/, '').trim();
    if (!clean) return;
    setExploreQuery(null);
    setExploreHashtag(clean);
    setTab('explore');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openLocationSearch = useCallback((location: string) => {
    const clean = location.trim();
    if (!clean) return;
    setExploreHashtag(null);
    setExploreQuery(clean);
    setTab('explore');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleOpenAudio = useCallback(
    (audioId: string, name?: string | null, artist?: string | null) => {
      if (!audioId) return;
      setOpenAudio({ id: audioId, name, artist });
    },
    []
  );

  const handleShare = useCallback(
    async (post: EsogramPost, isReel = false) => {
      const shareUrl = buildShareUrl(post.id, isReel);
      const copied = await copyText(shareUrl);
      showToast(copied ? 'Share link copied' : shareUrl);
    },
    [showToast]
  );

  const handlePostUpdated = useCallback((updated: EsogramPost) => {
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setOpenPost((prev) =>
      prev && prev.id === updated.id ? { ...prev, initialPost: updated } : prev
    );
  }, []);

  const handleToggleLikePost = useCallback(
    async (post: EsogramPost) => {
      if (!authSession) {
        setAuthAction('like posts');
        return;
      }
      if (!authSession.username) {
        setAuthAction('finish your profile');
        return;
      }
      const nextLiked = !isTruthyFlag(post.liked_by_me);
      const delta = nextLiked ? 1 : -1;
      const optimistic: EsogramPost = {
        ...post,
        liked_by_me: nextLiked,
        like_count: Math.max(0, Number(post.like_count ?? 0) + delta),
      };
      handlePostUpdated(optimistic);
      try {
        await setPostLiked(post.id, nextLiked);
      } catch (err) {
        handlePostUpdated(post);
        showToast(err instanceof Error ? err.message : 'Could not update like');
      }
    },
    [authSession, handlePostUpdated, showToast]
  );

  const handleToggleSavePost = useCallback(
    async (post: EsogramPost) => {
      if (!authSession) {
        setAuthAction('save posts');
        return;
      }
      if (!authSession.username) {
        setAuthAction('finish your profile');
        return;
      }
      const nextSaved = !isTruthyFlag(post.saved_by_me);
      const optimistic: EsogramPost = { ...post, saved_by_me: nextSaved };
      handlePostUpdated(optimistic);
      try {
        await setPostSaved(post.id, nextSaved);
        showToast(nextSaved ? 'Saved' : 'Removed from saved');
      } catch (err) {
        handlePostUpdated(post);
        showToast(err instanceof Error ? err.message : 'Could not save post');
      }
    },
    [authSession, handlePostUpdated, showToast]
  );

  const handleToggleFollowSuggestion = useCallback(
    async (user: EsogramUserSummary) => {
      if (!authSession) {
        setAuthAction(`follow @${user.username}`);
        return;
      }
      if (!authSession.username) {
        setAuthAction('finish your profile');
        return;
      }
      const nextFollowing = !isTruthyFlag(user.is_following);
      setSuggestedUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, is_following: nextFollowing } : u))
      );
      try {
        await setUserFollowing(user.id, nextFollowing);
      } catch (err) {
        setSuggestedUsers((prev) =>
          prev.map((u) => (u.id === user.id ? { ...u, is_following: !nextFollowing } : u))
        );
        showToast(err instanceof Error ? err.message : 'Could not update follow');
      }
    },
    [authSession, showToast]
  );

  const logoSrc = darkMode ? logoMarkWhite : logoMarkBlack;

  const navItems: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'reels', label: 'Reels', icon: Film },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:flex-col md:justify-between fixed left-0 top-0 bottom-0 w-[72px] xl:w-[240px] border-r border-[var(--border)] bg-[var(--bg)] px-3 py-6 z-30">
        <div className="space-y-8">
          <button
            type="button"
            onClick={() => {
              setTab('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 px-2.5 cursor-pointer"
          >
            <img src={logoSrc} alt="Esogram" className="w-7 h-7 object-contain shrink-0" />
            <span className="hidden xl:inline font-brand text-[21px] font-semibold tracking-tight text-[var(--text)]">
              Esogram
            </span>
          </button>

          <nav className="space-y-1" aria-label="Primary navigation">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'profile') setProfileUsername(authUsername || DEFAULT_PROFILE_USERNAME);
                    setTab(id);
                  }}
                  className={`w-full flex items-center gap-4 px-3 py-3 rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'font-semibold text-[var(--text)] bg-[var(--surface-alt)]'
                      : 'text-[var(--text)] hover:bg-[var(--surface-alt)]/70'
                  }`}
                >
                  <Icon
                    size={24}
                    strokeWidth={active ? 2.4 : 1.8}
                    className="shrink-0"
                  />
                  <span className="hidden xl:inline text-[15px]">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1">
          {pushStatus !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleEnableNotifications()}
              className="w-full flex items-center gap-4 px-3 py-3 rounded-lg text-[var(--text)] hover:bg-[var(--surface-alt)]/70 cursor-pointer"
            >
              <Bell size={22} className="shrink-0" />
              <span className="hidden xl:inline text-[15px] truncate">
                {pushStatus === 'granted' ? 'Notifications on' : 'Enable alerts'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAuthAction(null)}
            className="w-full flex items-center gap-4 px-3 py-3 rounded-lg text-[var(--text)] hover:bg-[var(--surface-alt)]/70 cursor-pointer"
          >
            <LogIn size={22} className="shrink-0" />
            <span className="hidden xl:inline text-[15px] truncate">
              {authSession ? (authSession.username ? `@${authSession.username}` : 'Signed in') : 'Account'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="w-full flex items-center gap-4 px-3 py-3 rounded-lg text-[var(--text)] hover:bg-[var(--surface-alt)]/70 cursor-pointer"
          >
            {darkMode ? <Sun size={22} className="shrink-0" /> : <Moon size={22} className="shrink-0" />}
            <span className="hidden xl:inline text-[15px]">
              {darkMode ? 'Light mode' : 'Dark mode'}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      {tab !== 'reels' && (
        <header className="md:hidden sticky top-0 z-30 h-13 px-4 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex items-center gap-2 cursor-pointer"
          >
            <img src={logoSrc} alt="Esogram" className="w-6 h-6 object-contain" />
            <span className="font-brand text-lg font-semibold tracking-tight">Esogram</span>
          </button>
          <div className="flex items-center gap-1">
            {pushStatus !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void handleEnableNotifications()}
                aria-label="Enable push notifications"
                className="p-2 rounded-full hover:bg-[var(--surface-alt)] cursor-pointer"
              >
                <Bell size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuthAction(null)}
              aria-label="Account"
              className="p-2 rounded-full hover:bg-[var(--surface-alt)] cursor-pointer"
            >
              <LogIn size={18} />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-full hover:bg-[var(--surface-alt)] cursor-pointer"
            >
              {darkMode ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="flex-1 md:pl-[72px] xl:pl-[240px] min-w-0">
        {tab === 'home' && (
          <div className="max-w-[980px] mx-auto flex justify-center gap-12 pb-20 md:pb-12 pt-0 sm:pt-3">
            {/* Feed Column */}
            <div className="w-full max-w-[490px] min-w-0">
              <StoriesTray
                groups={storyGroups}
                seenUserIds={seenStoryIds}
                loading={loadingHome}
                onSelectGroup={(idx) => setActiveStoryGroupIdx(idx)}
              />

              {loadingHome && posts.length === 0 ? (
                <div className="space-y-6 pt-4 px-3 sm:px-0">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-full skeleton-shimmer" />
                        <div className="h-3.5 w-28 rounded skeleton-shimmer" />
                      </div>
                      <div className="aspect-[4/5] w-full sm:rounded-md skeleton-shimmer" />
                    </div>
                  ))}
                </div>
              ) : homeError ? (
                <div className="py-20 px-6 text-center space-y-3">
                  <p className="text-sm text-[var(--text-muted)]">{homeError}</p>
                  <button
                    type="button"
                    onClick={() => loadHome()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[var(--accent)] text-white hover:opacity-90 cursor-pointer"
                  >
                    <RefreshCw size={14} />
                    Try again
                  </button>
                </div>
              ) : posts.length === 0 ? (
                <div className="py-20 text-center text-sm text-[var(--text-muted)]">
                  No posts found in the feed.
                </div>
              ) : (
                <>
                  <div>
                    {posts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        onOpenPost={(p) => setOpenPost({ id: p.id, initialPost: p })}
                        onOpenUser={openUserProfile}
                        onHashtagClick={openHashtag}
                        onLocationClick={openLocationSearch}
                        onOpenAudio={handleOpenAudio}
                        onAuthAction={(label) => setAuthAction(label)}
                        onToggleLike={(p) => void handleToggleLikePost(p)}
                        onToggleSave={(p) => void handleToggleSavePost(p)}
                        onShare={handleShare}
                      />
                    ))}
                  </div>
                  {nextCursor && (
                    <div className="flex justify-center pt-6">
                      <button
                        type="button"
                        onClick={loadMoreHome}
                        disabled={loadingMore}
                        className="px-6 py-2 rounded-lg text-sm font-medium border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-alt)] text-[var(--text)] disabled:opacity-50 cursor-pointer"
                      >
                        {loadingMore ? 'Loading more...' : 'Load more'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Desktop Right Rail */}
            <aside className="hidden lg:block w-[290px] shrink-0 pt-5 space-y-6">
              {suggestedUsers.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[13px] font-semibold text-[var(--text-muted)]">
                      Suggested for you
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('explore')}
                      className="text-xs font-semibold text-[var(--text)] hover:opacity-70 cursor-pointer"
                    >
                      Explore
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {suggestedUsers.map((u) => (
                      <div key={u.id || u.username} className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openUserProfile(u.username)}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                        >
                          <Avatar src={u.avatar_url || u.avatarUrl} username={u.username} size={38} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 text-[13px] font-semibold text-[var(--text)] truncate">
                              <span className="truncate">{u.username}</span>
                              {isTruthyFlag(u.is_verified ?? u.isVerified) ? <VerifiedBadge size={12} /> : null}
                            </div>
                            <div className="text-xs text-[var(--text-muted)] truncate">
                              {u.display_name || u.name || 'Esogram creator'}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleFollowSuggestion(u)}
                          className={`text-xs font-semibold hover:opacity-75 shrink-0 cursor-pointer ${
                            isTruthyFlag(u.is_following)
                              ? 'text-[var(--text-muted)]'
                              : 'text-[var(--accent)]'
                          }`}
                        >
                          {isTruthyFlag(u.is_following) ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {suggestedHashtags.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
                  <h2 className="text-[13px] font-semibold text-[var(--text-muted)]">
                    Trending tags
                  </h2>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                    {suggestedHashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => openHashtag(tag)}
                        className="inline-flex items-center gap-0.5 text-[var(--text)] hover:text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        <Hash size={11} className="text-[var(--text-muted)]" />
                        {tag.replace(/^#/, '')}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <footer className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-2">
                Connected live to Esogram · Built from your repository
              </footer>
            </aside>
          </div>
        )}

        {tab === 'explore' && (
          <ExploreView
            initialHashtag={exploreHashtag}
            initialQuery={exploreQuery}
            onClearHashtag={() => {
              setExploreHashtag(null);
              setExploreQuery(null);
            }}
            onHashtagChange={(t) => {
              setExploreHashtag(t);
              setExploreQuery(null);
            }}
            onOpenPost={(p) => setOpenPost({ id: p.id, initialPost: p })}
            onOpenUser={openUserProfile}
          />
        )}

        {tab === 'reels' && (
          <ReelsView
            isSignedIn={isSignedIn}
            authUid={authUid}
            onOpenUser={openUserProfile}
            onHashtagClick={openHashtag}
            onOpenAudio={handleOpenAudio}
            onOpenReelDetail={(p) => setOpenPost({ id: p.id, initialPost: p, isReel: true })}
            onAuthAction={(label) => setAuthAction(label)}
            onNotify={showToast}
            onShare={handleShare}
          />
        )}

        {tab === 'profile' && (
          <ProfileView
            username={profileUsername}
            currentUsername={authUsername}
            authUid={authUid}
            onOpenPostById={(id, initialPost) => setOpenPost({ id, initialPost })}
            onOpenUser={openUserProfile}
            onHashtagClick={openHashtag}
            onAuthAction={(label) => setAuthAction(label)}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 flex items-center justify-around border-t border-[var(--border)] bg-[var(--bg)]"
      >
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'profile') setProfileUsername(authUsername || DEFAULT_PROFILE_USERNAME);
                setTab(id);
              }}
              aria-label={label}
              className="p-2.5 flex items-center justify-center text-[var(--text)] cursor-pointer"
            >
              <Icon size={24} strokeWidth={active ? 2.5 : 1.75} />
            </button>
          );
        })}
      </nav>

      {/* Story Viewer */}
      {activeStoryGroupIdx !== null && storyGroups.length > 0 && (
        <StoryViewer
          groups={storyGroups}
          initialGroupIndex={activeStoryGroupIdx}
          onClose={() => setActiveStoryGroupIdx(null)}
          onMarkSeen={handleMarkStorySeen}
          onOpenUser={openUserProfile}
        />
      )}

      {/* Post Detail Modal */}
      {openPost && (
        <PostDetailModal
          postId={openPost.id}
          initialPost={openPost.initialPost}
          isReel={openPost.isReel}
          isSignedIn={isSignedIn}
          currentUsername={authUsername}
          onClose={() => setOpenPost(null)}
          onOpenUser={openUserProfile}
          onHashtagClick={openHashtag}
          onLocationClick={openLocationSearch}
          onOpenAudio={handleOpenAudio}
          onAuthAction={(label) => setAuthAction(label)}
          onPostUpdated={handlePostUpdated}
          onNotify={showToast}
          onShare={handleShare}
        />
      )}

      {/* Audio Modal */}
      {openAudio && (
        <AudioModal
          audioId={openAudio.id}
          initialName={openAudio.name}
          initialArtist={openAudio.artist}
          onClose={() => setOpenAudio(null)}
          onOpenReel={(p) => setOpenPost({ id: p.id, initialPost: p, isReel: true })}
        />
      )}

      {/* Auth Modal */}
      {authAction !== undefined && (
        <AuthModal
          actionLabel={authAction}
          session={authSession}
          onSessionChange={(next) => {
            setAuthSession(next);
            showToast(next ? 'Signed in to Esogram' : 'Signed out');
          }}
          onOpenProfile={openUserProfile}
          onClose={() => setAuthAction(undefined)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-18 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#121212] text-white dark:bg-white dark:text-black text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
