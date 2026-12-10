import * as Linking from "expo-linking";
import { router, Stack, usePathname, type Href } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect, useRef, useState } from "react";
import { Animated, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as NativeSplash from "expo-splash-screen";
import { LanguageProvider } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { SplashScreen } from "@/components/SplashScreen";
import { useBrandFont } from "@/lib/brandFont";
import { useIconFont } from "@/lib/iconFont";
import { parseDeepLink } from "@/utils/deepLink";
import { routeForPushData } from "@/utils/notificationDeepLink";
import { startDmRealtime } from "@/lib/dm/realtime";
import { startNotificationRealtime } from "@/lib/notifications/realtime";
import { startStoryRealtime } from "@/lib/story/realtime";
import { configureNotificationHandler, registerForPushToken } from "@/lib/notificationApi";
import { useNotificationStore } from "@/store/notificationStore";
import { fetchAccountStatus, isApiConfigured } from "@/lib/api";

// Keep the native splash up until the branded one is mounted, so there is no
// white flash between them.
NativeSplash.preventAutoHideAsync().catch(() => {});

/*
 * Deep link routing
 * -----------------
 * `instaclone://` and `https://instaclone.app` are declared in `app.json`.
 * Expo Router maps the file tree to these paths:
 *
 *   /profile/:username                        app/profile/[username]/index.tsx
 *   /profile/:username/edit                   app/profile/[username]/edit.tsx
 *   /profile/:username/followers              app/profile/[username]/followers.tsx
 *   /profile/:username/following              app/profile/[username]/following.tsx
 *   /profile/:username/highlight/:highlightId app/profile/[username]/highlight/[highlightId].tsx
 *   /post/:postId                             app/post/[postId].tsx
 *   /reel/:reelId                             app/reel/[reelId].tsx
 *   /audio/:audioId                           app/audio/[audioId].tsx
 *   /settings                                 app/settings/index.tsx
 *   /settings/search                          app/settings/search.tsx
 *   /settings/account                         app/settings/account.tsx
 *   /settings/privacy                         app/settings/privacy.tsx
 *   /settings/security                        app/settings/security.tsx
 *   /settings/notifications                   app/settings/notifications.tsx
 *   /settings/blocked                         app/settings/blocked.tsx
 *   /settings/activity                        app/settings/activity.tsx
 *   /settings/time-spent                      app/settings/time-spent.tsx
 *   /settings/close-friends                   app/settings/close-friends.tsx
 *   /settings/hide-story                      app/settings/hide-story.tsx
 *   /settings/restricted                      app/settings/restricted.tsx
 *   /settings/muted                           app/settings/muted.tsx
 *   /settings/messages                        app/settings/messages.tsx
 *   /settings/comments                        app/settings/comments.tsx
 *   /settings/tags                            app/settings/tags.tsx
 *   /settings/story-controls                  app/settings/story-controls.tsx
 *   /settings/data                            app/settings/data.tsx
 *   /settings/data-usage                      app/settings/data-usage.tsx
 *   /settings/language                        app/settings/language.tsx
 *   /settings/theme                           app/settings/theme.tsx
 *   /settings/account-type                    app/settings/account-type.tsx
 *   /settings/insights                        app/settings/insights.tsx
 *   /settings/help                            app/settings/help.tsx
 *   /settings/about                           app/settings/about.tsx
 *   /settings/account-status                  app/settings/account-status.tsx
 *   /settings/delete-account                  app/settings/delete-account.tsx
 *   /settings/account/personal-details        app/settings/account/personal-details.tsx
 *   /settings/account/password                app/settings/account/password.tsx
 *   /settings/account/switch                  app/settings/account/switch.tsx
 *   /settings/account/add                     app/settings/account/add.tsx
 *   /settings/account/deactivate              app/settings/account/deactivate.tsx
 *   /settings/account/delete                  app/settings/account/delete.tsx
 *   /settings/account/profile                 app/settings/account/profile.tsx
 *   /settings/security/2fa                    app/settings/security/2fa.tsx
 *   /settings/security/login-activity         app/settings/security/login-activity.tsx
 *   /settings/data/download                   app/settings/data/download.tsx
 *   /profile/:username/saved                  app/profile/[username]/saved/index.tsx
 *   /profile/:username/archive                app/profile/[username]/archive.tsx
 *   /profile/:username/links                  app/profile/[username]/links.tsx
 *
 * Feed and posts (all of these are deep links, with or without the prefix):
 *   /feed                                     app/feed.tsx (the home feed)
 *   /feed/saved                               app/feed/saved.tsx
 *   /post/:postId                             app/post/[postId].tsx
 *   /post/:postId/comments                    app/post/[postId]/comments.tsx
 *   /post/:postId/likes                       app/post/[postId]/likes.tsx
 *   /post/:postId/share                       app/post/[postId]/share.tsx
  *   /post/:postId/report                    app/post/[postId]/report.tsx
 *   /notifications                            app/notifications.tsx
 *
 * Activity (all of these are deep links, with or without the prefix):
 *   /notifications                    app/notifications.tsx  (?tab=likes)
 *   /notifications/follow-requests    app/notifications/follow-requests.tsx
 *   /notifications/:notificationId    app/notifications/[notificationId].tsx
 *   /settings/notifications           app/settings/notifications.tsx
 *   /live/:liveId                     app/live/[liveId].tsx
 *
 * A push payload may carry `url`, `notificationId`, `postId`, `reelId`,
 * `threadId` or `username`; `utils/notificationDeepLink.ts` maps each one.
 *
 * Explore (all of these are deep links, with or without the prefix):
 *   /explore                                  app/explore.tsx (the wall)
 *   /explore/search                           app/explore/search.tsx (keyboard up)
 *   /explore/search/:query                    app/explore/search/[query].tsx
 *   /explore/tags/:tag                        app/explore/tags/[tag].tsx
 *   /explore/hashtag/:tag                     app/explore/hashtag/[tag].tsx
 *   /explore/location/:locationId             app/explore/location/[locationId].tsx
 *   /explore/category/:categoryId             app/explore/category/[categoryId].tsx
 *   /explore/trending                         app/explore/trending.tsx
 *   /explore/people                           app/explore/people.tsx
 *   /reels/audio/:audioId                     app/reels/audio/[audioId].tsx
 *
 * Live (every path is a file route, cold start and warm link):
 *   /live/go                     app/live/go.tsx       camera, audience, Go Live
 *   /live/schedule               app/live/schedule.tsx calendar and reminder
 *   /live/archive                app/live/archive.tsx  past lives and insights
 *   /live/:liveId                app/live/[liveId].tsx host and viewer room
 *   /live/:liveId/comments       app/live/[liveId]/comments.tsx
 *   /live/:liveId/gifts          app/live/[liveId]/gifts.tsx
 *
 * `instaclone://live/123`, `https://instaclone.app/live/123` and
 * `instaclone://live/go` all work. An old `/live/:username` link still opens:
 * the room resolves the handle to the seeded live, or says it has ended.
 * `utils/liveDeepLink.ts` holds the table and builds the share link.
 *
 * Account Settings (every path is a file route, cold start and warm link):
 *   instaclone://settings/account             Account Center
 *   instaclone://profile/alex_travels/edit    Edit Profile
 *   instaclone://settings/account/personal-details
 *   instaclone://settings/account/password
 *   instaclone://settings/security/2fa
 *   instaclone://settings/blocked
 *   instaclone://settings/account/delete
 *   https://instaclone.app/settings/account   same screen, web prefix
 *   https://instaclone.app/profile/alex_travels  Share Profile
 *
 * Comments (every path is a file route, cold start and warm link):
 *   /post/:postId/comments               app/post/[postId]/comments.tsx
 *   /post/:postId/comments/:id/replies   app/post/[postId]/comments/[commentId]/replies.tsx
 *   /post/:postId/comment-settings       app/post/[postId]/comment-settings.tsx
 *   /comments/:commentId/likes           app/comments/[commentId]/likes.tsx
 *   /comments/:commentId/report          app/comments/[commentId]/report.tsx
 *   /reel/:reelId/comments               app/reel/[reelId]/comments.tsx
 *
 * `instaclone://post/123/comments`, `.../comments/456/replies` and the https
 * forms all open the sheet on the right post. `store/commentStore.ts` holds the
 * thread, likes, pins, reports and the per-post settings.
 *
 * Search (every path is a file route, cold start and warm link):
 *   /search                 app/search.tsx
 *   /search/:query          app/search/[query].tsx
 *   /search/users/:query    app/search/users/[query].tsx
 *   /search/tags/:query     app/search/tags/[query].tsx
 *   /search/places/:query   app/search/places/[query].tsx
 *   /search/audio/:query    app/search/audio/[query].tsx
 *   /search/settings        app/search/settings.tsx
 *
 * `instaclone://search`, `instaclone://search/travel`,
 * `instaclone://search/tags/travel` and `https://instaclone.app/search/travel`
 * all open the same screens. `store/searchStore.ts` holds the last 20 queries
 * and the pause switch; `lib/mockSearch.ts` answers every query from the posts,
 * reels and accounts on the device.
 *
 * Meta Verified (every path is a file route, cold start and warm link):
 *   /settings/verified             app/settings/verified.tsx
 *   /settings/verified/request     app/settings/verified/request.tsx
 *   /settings/verified/subscribe   app/settings/verified/subscribe.tsx
 *   /settings/verified/status      app/settings/verified/status.tsx
 *
 * `instaclone://settings/verified`, `instaclone://settings/verified/subscribe`
 * and `https://instaclone.app/settings/verified` all open the same screens.
 * `store/verifiedStore.ts` holds the status, the request, the subscription and
 * the receipts; the profile header reads `isVerified` from it for the blue
 * tick. ID photos live in expo-secure-store through `lib/verifiedVault.ts`.
 *
 * Expo Router builds the prefix table (instaclone://, https://instaclone.app)
 * from `app.json` and this file tree. `utils/deepLink.ts` mirrors that table so
 * a link can be parsed, shared and tested without a native build.
 * `utils/accountDeepLink.ts` holds the Account Settings table, builds the
 * `instaclone://` and https forms and parses them back to a route.
 *
 * Reels (all of these are deep links, with or without the prefix):
 *   /reels                                    app/reels/index.tsx (the tab)
 *   /reels/saved                              app/reels/saved.tsx
 *   /reel/:reelId                             app/reel/[reelId].tsx
 *   /reel/:reelId/comments                    app/reel/[reelId]/comments.tsx
 *   /reel/:reelId/likes                       app/reel/[reelId]/likes.tsx
 *   /reel/:reelId/share                       app/reel/[reelId]/share.tsx
 *   /reel/:reelId/report                      app/reel/[reelId]/report.tsx
 *   /reels/audio/:audioId                     app/reels/audio/[audioId].tsx
 *   /reels/effects/:effectId                  app/reels/effects/[effectId].tsx
 *   /audio/:audioId                           app/audio/[audioId].tsx (re-export)
 *   /create/reel                              app/create/reel.tsx
 *
 * A push with `{ url: "instaclone://reel/456" }` or `{ reelId: "456" }` opens
 * the player on that reel.
 *
 * Media picker (all of these are deep links, with or without the prefix):
 *   /create/story/picker         app/create/story/picker.tsx  (9:16, black, 4 columns)
 *   /create/reel/picker          app/create/reel/picker.tsx   (timeline, length chips)
 *   /create/post/picker          app/create/post/picker.tsx   (1:1, white, 3 columns)
 *   /create/camera               app/create/camera.tsx        (back/front, tap/hold)
 *   /create/albums               app/create/albums.tsx        (album list)
 *   /create/preview/:mediaId     app/create/preview/[mediaId].tsx
 *
 * `instaclone://create/story/picker`, `instaclone://create/reel/picker` and
 * `https://instaclone.app/create/post/picker` all work from a cold start and
 * while the app is open. After a pick, Next opens the editor with `mediaId`.
 *
 * Create flow (all of these are deep links, with or without the prefix):
 *   /create/post                 app/create/post.tsx      (opens the picker)
 *   /create/select               app/create/select.tsx
 *   /create/edit                 app/create/edit.tsx
 *   /create/caption              app/create/caption.tsx
 *   /create/tag-people           app/create/tag-people.tsx
 *   /create/add-location         app/create/add-location.tsx
 *   /create/add-music            app/create/add-music.tsx
 *   /create/advanced-settings    app/create/advanced-settings.tsx
 *   /create/drafts               app/create/drafts.tsx
 *   /create/reel                 app/create/reel.tsx
 *   /create/story                app/create/story.tsx
 *   /create/live                 app/create/live.tsx
 *
 * `instaclone://create/post` is the cold-start link the profile "+" uses too.
 *
 * Direct messages (all of these are deep links, with or without the prefix):
 *   /direct/inbox                     app/direct/inbox.tsx
 *   /direct/search                    app/direct/search.tsx
 *   /direct/new                       app/direct/new.tsx
 *   /direct/requests                  app/direct/requests.tsx
 *   /direct/requests/:threadId        app/direct/requests/[threadId].tsx
 *   /direct/group/create              app/direct/group/create.tsx
 *   /direct/settings                  app/direct/settings.tsx
 *   /direct/t/:threadId               app/direct/t/[threadId]/index.tsx
 *   /direct/t/:threadId/info          app/direct/t/[threadId]/info.tsx
 *   /direct/t/:threadId/media         app/direct/t/[threadId]/media.tsx
 *   /direct/t/:threadId/call/audio    app/direct/t/[threadId]/call/audio.tsx
 *   /direct/t/:threadId/call/video    app/direct/t/[threadId]/call/video.tsx
 *   /direct/:username                 app/direct/[username].tsx
 *
 * Stories (all of these are deep links, with or without the prefix):
 *   /story/camera                     app/story/camera.tsx   (back/front camera)
 *   /story/editor                     app/story/editor.tsx
 *   /story/:username                  app/story/[username].tsx
 *   /story/:storyId                   app/story/[username].tsx (id resolved first)
 *   /story/drafts                     app/story/drafts.tsx
 *   /story/settings                   app/story/settings.tsx
 *   /story/viewers/:storyId           app/story/viewers/[storyId].tsx
 *   /profile/:username/highlight/:id  app/profile/[username]/highlight/[highlightId].tsx
 *   /profile/:username/archive/stories app/profile/[username]/archive/stories.tsx
 *   /create/story                     app/create/story.tsx
 *
 * `instaclone://story/alex_travels`, `https://instaclone.app/story/alex_travels`
 * and `https://instaclone.app/story/123` all open the viewer; the `new_story`
 * and `new_view` socket events keep its ring and viewer count live.
 *
 * The in-app prefix map lives in `utils/deepLink.ts`. A notification tap also
 * carries `instaclone://direct/t/:threadId`.
 *
 * The listener below covers the cold start (`getInitialURL`) and links that
 * arrive while the app is already open (`addEventListener('url')`). It uses
 * `utils/deepLink.ts` to parse, so an unknown path never sends the app to a
 * blank screen.
 */
function useDeepLinks() {
  const pathname = usePathname();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    const open = (url: string | null) => {
      const link = parseDeepLink(url);
      if (!link) return;
      if (handled.current === link.path) return;
      handled.current = link.path;
      // Already there (Expo Router may have opened it first): do not push twice.
      if (pathname === link.path.split("?")[0]) return;
      router.push(link.path as Href);
    };

    Linking.getInitialURL()
      .then(open)
      .catch(() => {});
    const subscription = Linking.addEventListener("url", ({ url }) => open(url));
    return () => subscription.remove();
  }, [pathname]);
}

function RootNavigator() {
  const theme = useTheme();
  const pathname = usePathname();
  const [splashVisible, setSplashVisible] = useState(true);
  const [fontDeadline, setFontDeadline] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const brandFontReady = useBrandFont();
  // The icon font is loaded from a project asset. The copy inside the
  // @expo/vector-icons package is not served by the dev asset handler on web.
  const iconsReady = useIconFont();

  useDeepLinks();

  // The Worker is the authority for account restrictions. Recheck on route
  // changes so an account disabled while the app is open is redirected too.
  useEffect(() => {
    if (!isApiConfigured || pathname.startsWith('/account/disabled')) return;
    let active = true;
    void fetchAccountStatus().then((status) => {
      if (active && status.disabled) router.replace('/account/disabled' as Href);
    }).catch(() => {
      // Network failures must not lock a user out or clear their session.
    });
    return () => { active = false; };
  }, [pathname]);

  // One Socket.io connection for the whole app. Without
  // EXPO_PUBLIC_DM_SOCKET_URL this is a no-op; the DM store still works.
  useEffect(() => {
    const stopDm = startDmRealtime();
    // new_notification on the same socket: row + badge + in-app banner.
    const stopNotifications = startNotificationRealtime();
    // new_story adds a row to the rings; new_view updates the viewers count.
    const stopStories = startStoryRealtime();

    // Read the stored badge before Activity is opened, install the foreground
    // handler once, then ask for a push token (safe on Expo Go and on web).
    void useNotificationStore.getState().hydrate();
    void configureNotificationHandler().then(() => registerForPushToken());

    let subscription: { remove: () => void } | undefined;
    const openPush = (data: Record<string, unknown>) => {
      const route = routeForPushData(data);
      if (route) router.push(route as Href);
    };

    if (Platform.OS !== "web") {
      void import("expo-notifications")
        .then((Notifications) => {
          try {
            subscription = Notifications.addNotificationResponseReceivedListener((response) => {
              const data = (response.notification.request.content.data ?? {}) as Record<
                string,
                unknown
              >;
              openPush(data);
            });
            // A cold start from a tap: the response is waiting here.
            Notifications.getLastNotificationResponseAsync()
              .then((response) => {
                if (!response) return;
                const data = (response.notification.request.content.data ?? {}) as Record<
                  string,
                  unknown
                >;
                openPush(data);
              })
              .catch(() => {});
          } catch {}
        })
        .catch(() => {});
    }
    return () => {
      stopDm();
      stopNotifications();
      stopStories();
      subscription?.remove();
    };
  }, []);

  // The branded splash waits for the wordmark font, so "esogram" never shows in
  // the system font first. A deadline keeps startup moving if the font fails.
  const splashReady = (brandFontReady && iconsReady) || fontDeadline;

  useEffect(() => {
    const timer = setTimeout(() => setFontDeadline(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!splashReady) return;
    // The native splash stays up until the branded one can draw itself.
    NativeSplash.hideAsync().catch(() => {});
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }).start(() => setSplashVisible(false));
    }, 1400);
    return () => clearTimeout(timer);
  }, [splashReady, opacity]);

  // Icons read `Font.isLoaded` when they mount, so the navigator waits for the
  // icon font. Otherwise the first header icons stay blank while the rest of
  // the screen renders.
  if (!splashReady) {
    return (
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        <StatusBar style={theme.isDark ? "light" : "dark"} animated />
        <SplashScreen />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Dark backgrounds get light icons, light backgrounds get dark icons. */}
      <StatusBar style={theme.isDark ? "light" : "dark"} animated />
      <Stack
        screenOptions={{
          headerShown: false,
          headerShadowVisible: false,
          title: "",
          contentStyle: { backgroundColor: theme.background },
          headerLeft: () => (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Back">
              <Image
                source={require('@/assets/images/arrow-left.png')}
                style={{ width: 24, height: 24, resizeMode: 'contain', tintColor: theme.text }}
              />
            </Pressable>
          ),
        }}
      />
      {splashVisible && splashReady && (
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity }]}
          pointerEvents="none">
          <SplashScreen />
        </Animated.View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    // Swipe-to-delete on a recent search needs one root for the gesture tree.
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider>
        <SafeAreaProvider>
          <LanguageProvider>
            <RootNavigator />
          </LanguageProvider>
        </SafeAreaProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
