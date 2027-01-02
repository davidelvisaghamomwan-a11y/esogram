import { initReelVideoCache } from '@/lib/videoCache';
import NetInfo from '@react-native-community/netinfo';
import * as Linking from "expo-linking";
import { router, Stack, usePathname, type Href } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, AppState, BackHandler, Image, InteractionManager, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as NativeSplash from "expo-splash-screen";
import { useFonts } from "expo-font";
import { fonts2026Assets } from "@/src/theme/fonts2026";
import { LanguageProvider } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { SplashScreen } from "@/components/SplashScreen";
import { useBrandFont } from "@/lib/brandFont";
import { useIconFont } from "@/lib/iconFont";
import { parseDeepLink } from "@/utils/deepLink";
import { startDmRealtime } from "@/lib/dm/realtime";
import { startNotificationRealtime } from "@/lib/notifications/realtime";
import { startStoryRealtime } from "@/lib/story/realtime";
import { usePushLifecycle } from "@/hooks/usePushLifecycle";
import * as ScreenOrientation from "expo-screen-orientation";
import { useNotificationStore } from "@/store/notificationStore";
import { NotificationToast } from "@/components/notifications/NotificationToast";
import { AudioPreviewPlayer } from "@/components/audio/AudioPreviewPlayer";
import { BackgroundCallKeeper } from "@/components/BackgroundCallKeeper";
import { useStoryViewersStore } from "@/store/storyViewersStore";
import { usePrivateStore } from "@/store/privateStore";
import { useFollowStore } from "@/store/followStore";
import { useResponsiveStore } from "@/store/responsiveStore";
import { useBlockedStore } from "@/store/blockedStore";
import { useBlockMuteStore } from "@/store/blockMuteStore";
import { useSuggestedStore } from "@/store/suggestedStore";
import { useSearchStore } from "@/store/searchStore";
import { useFeedVideoStore } from "@/store/feedVideoStore";
import { useFeedPhotoStore } from "@/store/feedPhotoStore";
import { hydrateTagHides } from "@/store/tagHideStore";
import { hydrateVideoCache } from "@/lib/videoCache";
import { useNotesStore } from "@/store/notesStore";
import { useCallStore } from "@/store/callStore";
import { startCallRealtime } from "@/lib/calls/realtime";
import { isSuspensionBlocking, useSuspendedStore } from "@/store/suspendedStore";
import { RestrictedToast } from "@/components/suspended/RestrictedToast";
import {
  accountStatusRoute,
  isAccountDeletionBlocking,
  useAccountDeleteStore,
} from "@/store/accountDeleteStore";
import { VerifiedInfoSheet } from "@/components/verified/VerifiedInfoSheet";
import { useAdStore } from "@/store/adStore";
import { InterstitialHost } from "@/components/ads/InterstitialHost";
import { DailyCheckInPrompt } from "@/components/earn/DailyCheckInPrompt";
import { initializeMobileAds } from "@/lib/ads/mobileAds";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { auth } from "@/lib/firebase";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { observeStartupSession, startupSplashPolicy, type StartupSession } from "@/lib/startupSplash";
import { cancelBackgroundSync } from "@/lib/backgroundContentSync";
import { markResumeActive, markResumeBackground, markResumeFrame } from "@/lib/resumeTiming";
import { ensureLaunchCleanup } from "@/lib/launchCleanup";
import { saveBackgroundResume } from "@/lib/backgroundResume";
import { useEmailVerificationHandler } from '@/hooks/useEmailVerificationHandler';

// Keep the native splash until the first app frame, then reveal the loading UI.
void initReelVideoCache();

if (Platform.OS !== 'web') NativeSplash.preventAutoHideAsync().catch(() => {});
// Drop legacy route snapshots and clear transient draft state after an app update.
void ensureLaunchCleanup().catch(() => {});

// A deep link or restored route always sits over the tab group (Home), so the
// stack never opens on a screen with nothing behind it.
export const unstable_settings = {
  initialRouteName: '(tabs)',
};

/*
 * Deep link routing
 * -----------------
 * `esogram://` and `https://esogram.app` are declared in `app.json`.
 * Expo Router maps the file tree to these paths:
 *
 *   /direct/notes                             app/direct/notes/index.tsx
 *   /direct/notes/create                      app/direct/notes/create.tsx
 *   /direct/notes/music                       app/direct/notes/music.tsx
 *   /direct/notes/:username                   app/direct/notes/[username].tsx
 *   /profile/:username                        app/profile/[username]/index.tsx
 *   /profile/:username/edit                   app/profile/[username]/edit.tsx
 *   /profile/:username/followers              app/profile/[username]/followers.tsx
 *   /profile/:username/following              app/profile/[username]/following.tsx
 *   /profile/:username/followers/search       app/profile/[username]/followers/search.tsx
 *   /profile/:username/following/search       app/profile/[username]/following/search.tsx
 *   /profile/:username/following/categories   app/profile/[username]/following/categories.tsx
 *   /profile/:username/mutual                 app/profile/[username]/mutual.tsx
 *   /profile/:username/close-friends          app/profile/[username]/close-friends.tsx
 *   /story/close-friends                      app/story/close-friends.tsx
 *   /settings/follow                          app/settings/follow.tsx
 *
 * Suggested / Discover People. Every line below is a real file route and a
 * deep link; `utils/deepLink.ts` maps the same paths to the `suggested`,
 * `suggested/feed`, `suggested/profile` and `suggested/all` route names:
 *   /explore/people                            app/explore/people.tsx
 *   /explore/people/all                        app/explore/people/all.tsx
 *   /feed/suggested                            app/feed/suggested.tsx
 *   /profile/:username/suggested               app/profile/[username]/suggested.tsx
 *   /settings/suggested                        app/settings/suggested.tsx
 *
 *   esogram://explore/people
 *   esogram://explore/people/all
 *   esogram://feed/suggested
 *   esogram://profile/alex_travels/suggested
 *   esogram://settings/suggested
 *   https://esogram.app/explore/people
 *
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
 *   /settings/muted                           app/settings/muted.tsx
 *   /settings/muted/stories                   app/settings/muted/stories.tsx
 *   /settings/muted/posts                     app/settings/muted/posts.tsx
 *   /settings/muted/messages                  app/settings/muted/messages.tsx
 *   /profile/:username/block                  app/profile/[username]/block.tsx
 *   /profile/:username/mute                   app/profile/[username]/mute.tsx
 *   /settings/activity                        app/settings/activity.tsx
 *   /settings/time-spent                      app/settings/time-spent.tsx
 *   /settings/close-friends                   app/settings/close-friends.tsx
 *   /settings/close-friends/add               app/settings/close-friends/add.tsx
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
 *   /account/disabled                         app/account/disabled.tsx
 *   /account/disabled/appeal                  app/account/disabled/appeal.tsx
 *   /account/disabled/status                  app/account/disabled/status.tsx
 *   /account/disabled/learn                   app/account/disabled/learn.tsx
 *   /account/deactivated                      app/account/deactivated.tsx
 *   /account/deleted                          app/account/deleted.tsx
 *   /account/reactivate                       app/account/reactivate.tsx
 *   /login                                    app/login.tsx (alias of app/index.tsx)
 *   /signup                                   app/signup.tsx (alias of app/createaccount.jsx)
 *   /settings/delete-account                  app/settings/delete-account.tsx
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
 *   /profile/:username/verified               app/profile/[username]/verified.tsx
 *
 * Feed and posts (all of these are deep links, with or without the prefix):
 *   /feed                                     app/feed.tsx (the home feed)
 *   /feed/saved                               app/feed/saved.tsx
 *   /post/:postId                             app/post/[postId].tsx
 *   /post/:postId/comments                    app/post/[postId]/comments.tsx
 *   /post/:postId/likes                       app/post/[postId]/likes.tsx
 *   /post/:postId/share                       app/post/[postId]/share.tsx
 *   /post/:postId/gift                        app/post/[postId]/gift.tsx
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
 *   /live/:liveId/gift           app/live/[liveId]/gift/index.tsx  (gift picker)
 *
 * Gifts (every path below is a deep link, e.g. esogram://gift/shop):
 *   /gift/shop                   app/gift/shop.tsx     balance, grid, coin packs
 *   /gift/history                app/gift/history.tsx  sent, received, claimed
 *   /gift/earnings               app/gift/earnings.tsx balance, withdraw, gift rows
 *   /gift/payout                 app/gift/payout.tsx   payout method
 *   /gift/:giftId                app/gift/[giftId].tsx one gift: amount, sender, date
 *   /direct/t/:id/gift/send      app/direct/t/[threadId]/gift/send.tsx
 *   /direct/t/:id/gift/:giftId    app/direct/t/[threadId]/gift/[giftId].tsx
 *   /live/:liveId/gift           app/live/[liveId]/gift/index.tsx
 *   /post/:postId/gift           app/post/[postId]/gift.tsx
 *   /settings/gift               app/settings/gift.tsx
 *
 * `esogram://live/123`, `https://esogram.app/live/123` and
 * `esogram://live/go` all work. An old `/live/:username` link still opens:
 * the room resolves the handle to the seeded live, or says it has ended.
 * `utils/liveDeepLink.ts` holds the table and builds the share link.
 *
 * Account Settings (every path is a file route, cold start and warm link):
 *   esogram://settings/account             Account Center
 *   esogram://profile/alex_travels/edit    Edit Profile
 *   esogram://settings/account/password
 *   esogram://settings/security/2fa
 *   esogram://settings/blocked
 *   esogram://settings/account/delete
 *   https://esogram.app/settings/account   same screen, web prefix
 *   https://esogram.app/profile/alex_travels  Share Profile
 *
 * Comments (every path is a file route, cold start and warm link):
 *   /post/:postId/comments               app/post/[postId]/comments.tsx
 *   /post/:postId/comments/:id/replies   app/post/[postId]/comments/[commentId]/replies.tsx
 *   /post/:postId/comment-settings       app/post/[postId]/comment-settings.tsx
 *   /comments/:commentId/likes           app/comments/[commentId]/likes.tsx
 *   /comments/:commentId/report          app/comments/[commentId]/report.tsx
 *   /reel/:reelId/comments               app/reel/[reelId]/comments.tsx
 *
 * `esogram://post/123/comments`, `.../comments/456/replies` and the https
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
 * `esogram://search`, `esogram://search/travel`,
 * `esogram://search/tags/travel` and `https://esogram.app/search/travel`
 * all open the same screens. `store/searchStore.ts` holds the last 20 rows and
 * the pause switch; `lib/mockSearch.ts` answers every query from the posts,
 * reels and accounts on the device.
 *
 * Search (People / Hashtags / Places / Audio) — the brief's paths:
 *   /explore/search                    app/explore/search.tsx
 *   /explore/search/people             app/explore/search/people.tsx
 *   /explore/search/tags               app/explore/search/tags.tsx
 *   /explore/search/places             app/explore/search/places.tsx
 *   /explore/search/audio              app/explore/search/audio.tsx
 *   /explore/tag/:tag                  app/explore/tag/[tag].tsx
 *   /explore/place/:placeId            app/explore/place/[placeId]/index.tsx
 *   /explore/place/:placeId/map        app/explore/place/[placeId]/map.tsx
 *
 *   esogram://explore/search
 *   esogram://explore/search?tab=tags
 *   esogram://explore/search/people?q=alex
 *   esogram://explore/tag/napoli
 *   esogram://explore/place/naples
 *   esogram://explore/place/naples/map
 *   https://esogram.app/explore/tag/napoli
 *   https://esogram.app/explore/search/places?q=naples
 *
 * One screen answers all four tabs (`components/discover/DiscoverSearchScreen`),
 * and one pure matcher answers every group (`lib/searchData.ts`). A row tap
 * writes a typed recent row; a deep link opens the page without touching it.
 *
 * Bottom tabs (one Expo Router Tabs group, custom bar):
 *   /home            app/(tabs)/home.jsx        Home tab
 *   /feed            app/feed.tsx               alias, redirects to /home
 *   /explore         app/(tabs)/explore.tsx     Explore tab
 *   /reels           app/(tabs)/reels.tsx       Reels tab
 *   /profile         app/(tabs)/profile.tsx     Profile tab
 *   /notifications   app/notifications.tsx      stack screen, bar hidden
 *   /create          app/create.tsx             opens the Create sheet
 *
 * `esogram://feed`, `esogram://explore`, `esogram://reels`,
 * `esogram://notifications`, `esogram://profile/alex_travels` and
 * `esogram://create/post` are the tab links. Create is an action, not a tab:
 * the centre + opens the camera at `/create-flow/camera?mode=post`. The bar hides on every
 * route outside the group (story, chat, camera, live, create steps, the
 * full-screen reel player), so nothing needs a special case. The unread
 * notification count lives on Home; the message count stays in the feed header.
 * `store/tabStore.ts` holds the active tab, the badges, the scroll-to-top pulse
 * and the Create sheet.
 *
 * Help, Report and Safety (every path is a file route, cold start or warm):
 *   /settings/help                 app/settings/help.tsx
 *   /help/report-problem           app/help/report-problem.tsx
 *   /report/:type/:id              app/report/[type]/[id].tsx
 *   /settings/safety               app/settings/safety.tsx
 *   /settings/blocked              app/settings/blocked.tsx
 *   /settings/restricted           app/settings/restricted.tsx
 *   /settings/muted                app/settings/muted.tsx
 *   /settings/appeal               app/settings/appeal.tsx
 *   /settings/account-status       app/settings/account-status.tsx
 *
 * `esogram://settings/help`, `esogram://report/post/123`,
 * `esogram://settings/safety` and `https://esogram.app/settings/help` all
 * open the same screens. The report wizard takes post, comment, user, reel and
 * story targets. `store/safetyStore.ts` holds reports, removed content, appeals
 * and the Safety Center choices; blocked, restricted and muted lists stay in
 * their existing stores and the safety actions write through to them.
 *
 * Meta Verified (every path is a file route, cold start and warm link):
 *   /settings/verified             app/settings/verified.tsx
 *   /settings/verified/request     app/settings/verified/request.tsx
 *   /settings/verified/subscribe   app/settings/verified/subscribe.tsx
 *   /settings/verified/status      app/settings/verified/status.tsx
 *
 * `esogram://settings/verified`, `esogram://settings/verified/subscribe`
 * and `https://esogram.app/settings/verified` all open the same screens.
 * `store/verifiedStore.ts` holds the status, the request, the subscription and
 * the receipts; the profile header reads `isVerified` from it for the blue
 * tick. ID photos live in expo-secure-store through `lib/verifiedVault.ts`.
 *
 * Expo Router builds the prefix table (esogram://, https://esogram.app)
 * from `app.json` and this file tree. `utils/deepLink.ts` mirrors that table so
 * a link can be parsed, shared and tested without a native build.
 * `utils/accountDeepLink.ts` holds the Account Settings table, builds the
 * `esogram://` and https forms and parses them back to a route.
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
 * A push with `{ url: "esogram://reel/456" }` or `{ reelId: "456" }` opens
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
 * `esogram://create/story/picker`, `esogram://create/reel/picker` and
 * `https://esogram.app/create/post/picker` all work from a cold start and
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
 * `esogram://create/post` is the cold-start link the profile "+" uses too.
 *
 * Direct messages (all of these are deep links, with or without the prefix):
 *   /direct/inbox                     app/direct/inbox.tsx
 *   /direct/ai                        app/direct/ai.tsx
 *   /direct/search                    app/direct/search.tsx
 *   /direct/new                       app/direct/new.tsx
 *   /direct/requests                  app/direct/requests.tsx
 *   /direct/archived                  app/direct/archived.tsx
 *   /direct/archived/t/:threadId      app/direct/archived/t/[threadId].tsx
 *   /direct/muted                     app/direct/muted.tsx
 *   /direct/pinned                    app/direct/pinned.tsx
 *   /direct/requests/spam             app/direct/requests/spam.tsx
 *   /direct/requests/hidden           app/direct/requests/hidden.tsx
 *   /direct/requests/blocked          app/direct/requests/blocked.tsx
 *   /direct/requests/:threadId        app/direct/requests/[threadId].tsx
 *   /settings/message-requests         app/settings/message-requests.tsx
 *   /direct/forward/:messageId        app/direct/forward/[messageId].tsx
 *   /direct/group/create              app/direct/group/create.tsx
 *   /direct/settings                  app/direct/settings.tsx
 *   /direct/t/:threadId               app/direct/t/[threadId]/index.tsx
 *   /direct/t/:threadId/info          app/direct/t/[threadId]/info.tsx
 *   /direct/t/:threadId/media         app/direct/t/[threadId]/media.tsx
 *   /direct/t/:threadId/theme         app/direct/t/[threadId]/theme.tsx
 *   /direct/t/:threadId/wallpaper     app/direct/t/[threadId]/wallpaper.tsx
 *   /direct/t/:threadId/emoji         app/direct/t/[threadId]/emoji.tsx
 *   /direct/t/:threadId/voice/:id     app/direct/t/[threadId]/voice/[messageId].tsx
 *   /direct/t/:threadId/voice/record  app/direct/t/[threadId]/voice/record.tsx
 *   /direct/voice/history             app/direct/voice/history.tsx
 *   /direct/t/:threadId/stickers      app/direct/t/[threadId]/stickers.tsx
 *   /direct/t/:threadId/gifs          app/direct/t/[threadId]/gifs.tsx
 *   /direct/t/:threadId/emojis        app/direct/t/[threadId]/emojis.tsx
 *   /direct/t/:threadId/avatars       app/direct/t/[threadId]/avatars.tsx
 *   /direct/stickers/pack/:packId     app/direct/stickers/pack/[packId].tsx
 *   /direct/stickers/packs            app/direct/stickers/packs.tsx
 *   /direct/t/:threadId/poll/:pollId  app/direct/t/[threadId]/poll/[pollId].tsx
 *   /direct/t/:threadId/poll/create  app/direct/t/[threadId]/poll/create.tsx
 *   /direct/t/:threadId/question/:id app/direct/t/[threadId]/question/[questionId].tsx
 *   /direct/t/:threadId/question/create app/direct/t/[threadId]/question/create.tsx
 *   /direct/t/:threadId/quiz/:quizId  app/direct/t/[threadId]/quiz/[quizId].tsx
 *   /direct/t/:threadId/quiz/create  app/direct/t/[threadId]/quiz/create.tsx
 *   /direct/theme                     app/direct/theme.tsx (latest chat)
 *   /direct/wallpaper                 app/direct/wallpaper.tsx (latest chat)
 *   /direct/emoji                     app/direct/emoji.tsx (latest chat)
 *   /direct/t/:threadId/call/audio    app/direct/t/[threadId]/call/audio.tsx
 *   /direct/t/:threadId/call/video    app/direct/t/[threadId]/call/video.tsx
 *   /direct/t/:threadId/call/group    app/direct/t/[threadId]/call/group.tsx
 *   /direct/call/incoming/:callId     app/direct/call/incoming/[callId].tsx
 *   /direct/call/history              app/direct/call/history.tsx
 *   /direct/:username                 app/direct/[username].tsx
 *
 * Stories (all of these are deep links, with or without the prefix):
 *   /story/camera                     redirects to the Create picker in Story mode
 *   /story/:username                  app/story/[username].tsx
 *   /story/:storyId                   app/story/[username].tsx (id resolved first)
 *   /story/drafts                     app/story/drafts.tsx
 *   /story/settings                   app/story/settings.tsx
 *   /story/:storyId/viewers           app/story/[username]/viewers.tsx (owner)
 *   /story/:storyId/likes             app/story/[username]/likes.tsx   (owner)
 *   /story/:storyId/replies           app/story/[username]/replies.tsx (owner)
 *   /story/:storyId/insights          app/story/[username]/insights.tsx (owner)
 *   /story/viewers/:storyId           app/story/viewers/[storyId].tsx (redirect)
 *   /profile/:username/highlight/:id  app/profile/[username]/highlight/[highlightId].tsx
 *   /profile/:username/archive/stories app/profile/[username]/archive/stories.tsx
 *   /create/story                     app/create/story.tsx
 *
 * `esogram://story/alex_travels`, `https://esogram.app/story/alex_travels`
 * and `https://esogram.app/story/123` all open the viewer; the `new_story`
 * and `new_viewer` socket events keep its ring and viewer count live.
 *
 * Private accounts (owner-only routes and public profile links):
 *   /profile/:username                  app/profile/[username]/index.tsx
 *   /settings/privacy                   app/settings/privacy.tsx
 *   /notifications/follow-requests      app/notifications/follow-requests.tsx
 *   /notifications/follow-requests/:id  app/notifications/follow-requests/[requestId].tsx
 *   /settings/close-friends             app/settings/close-friends.tsx
 *   /settings/blocked                   app/settings/blocked.tsx
 * A profile link is shareable; a private account shows the lock to anyone who
 * does not follow it. Follow requests live in Activity, never on the profile.
 *
 * Viewer routes are owner-only. `esogram://story/123/viewers` (or
 * /likes, /replies, /insights) opens the white sheet over the story; any other
 * account sees "Only owner can see viewers". These links are never shared:
 * a viewer list is private, so only the owner has one.
 *
 * The in-app prefix map lives in `utils/deepLink.ts`. A notification tap also
 * carries `esogram://direct/t/:threadId`.
 *
 * The listener below covers the cold start (`getInitialURL`) and links that
 * arrive while the app is already open (`addEventListener('url')`). It uses
 * `utils/deepLink.ts` to parse, so an unknown path never sends the app to a
 * blank screen.
 */
function useDeepLinks(ready: boolean) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const handled = useRef<string | null>(null);
  // Hold a link until the navigator is visible under the signed-out splash.
  const pending = useRef<string | null>(null);
  const readyRef = useRef(ready);
  readyRef.current = ready;

  // Keep the latest route available to the one long-lived native URL listener.
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    // Expo Router owns browser URL synchronization. Replaying Linking URLs on
    // web competes with its history handling and can send users back to stale
    // routes after they click a button.
    if (Platform.OS === "web") return;

    let mounted = true;
    const open = (url: string | null) => {
      if (!mounted) return;
      const link = parseDeepLink(url);
      if (!link) return;
      if (handled.current === link.path) return;
      if (!readyRef.current) {
        pending.current = link.path;
        return;
      }
      handled.current = link.path;
      // Already there (Expo Router may have opened it first): do not push twice.
      if (pathnameRef.current === link.path.split("?")[0]) return;
      router.push(link.path as Href);
    };

    // Read the cold-start URL once. Do not re-read it after every route change.
    void Linking.getInitialURL().then(open).catch(() => {});
    const subscription = Linking.addEventListener("url", ({ url }) => open(url));
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  // Apply a link that arrived while the splash covered the navigator.
  useEffect(() => {
    if (!ready || Platform.OS === "web") return;
    const path = pending.current;
    if (!path || handled.current === path) return;
    pending.current = null;
    handled.current = path;
    if (pathnameRef.current === path.split("?")[0]) return;
    router.push(path as Href);
  }, [ready]);
}

/**
 * Routes that stay reachable while the account is deactivated or deleted.
 * The feed, profile, settings, search and every other app screen are blocked.
 */
function isAccountFlowRoute(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname === '/createaccount' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify-email' ||
    pathname === '/email-verified' ||
    pathname === '/auth/callback' ||
    pathname.startsWith('/account/deactivated') ||
    pathname.startsWith('/account/deleted') ||
    pathname.startsWith('/account/reactivate') ||
    pathname.startsWith('/account/disabled') ||
    pathname.startsWith('/settings/data/download') ||
    pathname.startsWith('/settings/help')
  );
}

function RootNavigator() {
  // Load fonts while Firebase and the app start up.
  const [instagramFontsLoaded] = useFonts(fonts2026Assets);
  const theme = useTheme();
  const [splashVisible, setSplashVisible] = useState(true);
  const [startupSession, setStartupSession] = useState<StartupSession>(Platform.OS === 'web' ? 'unknown' : 'pending');
  const opacity = useRef(new Animated.Value(1)).current;
  const nativeSplashHidden = useRef(false);

  // Foreground reconnects must not start a background media download. The OS
  // background task owns that work; a reconnect while another app is open can
  // still warm the cache.
  useEffect(() => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    let wasOffline = false;
    let backgroundTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (!online) {
        wasOffline = true;
        if (backgroundTimer) { clearTimeout(backgroundTimer); backgroundTimer = undefined; }
        return;
      }
      if (!wasOffline) return;
      wasOffline = false;
      if (backgroundTimer) { clearTimeout(backgroundTimer); backgroundTimer = undefined; }
      // Only a true background reconnect may warm the cache. An inactive state
      // is the app-switcher preview or a resume in progress; starting media
      // sync there competes with the resumed screen.
      if (AppState.currentState !== 'background') return;
      backgroundTimer = setTimeout(() => {
        backgroundTimer = undefined;
        if (AppState.currentState !== 'background') return;
        void import('@/lib/backgroundContentSync').then(({ syncBackgroundContent }) => syncBackgroundContent()).catch(() => {});
      }, 400);
    });
    return () => {
      if (backgroundTimer) clearTimeout(backgroundTimer);
      unsubscribe();
    };
  }, []);

  // Resume: stop any background sync that would compete with the first frame,
  // measure time to the first painted frame, and let screens schedule their own
  // deferred refresh after the UI is visible.
  const backgroundAtRef = useRef<number | null>(null);
  const inFlightResumeRef = useRef(false);
  useEffect(() => {
    let frame: number | null = null;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      clearTimeout(watchdog);
      inFlightResumeRef.current = false;
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'inactive' || state === 'background') {
        clear();
        if (backgroundAtRef.current === null) {
          backgroundAtRef.current = Date.now();
          markResumeBackground();
        }
        cancelBackgroundSync();
        return;
      }
      if (state !== 'active' || backgroundAtRef.current === null || inFlightResumeRef.current) return;
      inFlightResumeRef.current = true;
      const started = Date.now();
      backgroundAtRef.current = null;
      markResumeActive();
      cancelBackgroundSync();
      watchdog = setTimeout(() => {
        console.warn('[resume] watchdog', { resume_duration_ms: Date.now() - started });
      }, 4000);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = null;
          clearTimeout(watchdog);
          inFlightResumeRef.current = false;
          markResumeFrame();
          const resumeDuration = Date.now() - started;
          InteractionManager.runAfterInteractions(() => {
            if (AppState.currentState !== 'active') return;
            console.info('[resume]', { resume_duration_ms: resumeDuration });
          });
        });
      });
    });
    return () => { subscription.remove(); clear(); };
  }, []);

  const brandFontReady = useBrandFont();
  // The icon font is loaded from a project asset. The copy inside the
  // @expo/vector-icons package is not served by the dev asset handler on web.
  const iconsReady = useIconFont();

  useEffect(() => {
    if (Platform.OS === 'web') return;
    return observeStartupSession(auth, setStartupSession);
  }, []);

  const { skipBrandedSplash, ready: splashReady } = startupSplashPolicy(
    Platform.OS, startupSession, brandFontReady && iconsReady && instagramFontsLoaded
  );

  // Wait for the signed-out splash before opening a cold-start link. The stack
  // stays mounted below the splash so the push always has a navigator.
  useDeepLinks(splashReady);
  useEmailVerificationHandler();

  /*
   * Suspension guard. A temporary or permanent suspension blocks every normal
   * route and opens /account/suspended. A deep-link preview does not lock the
   * device. The white cover hides the old screen until the replace finishes.
   */
  const pathname = usePathname();
  const backgroundResumePathRef = useRef(pathname);
  useEffect(() => { backgroundResumePathRef.current = pathname; }, [pathname]);

  // Android hardware back: pop the stack first. From a secondary tab go back
  // to Home. From a cold-linked or orphaned screen with no route behind it go
  // to Home. The app exits only when Home is already the root screen.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) {
        router.back();
        return true;
      }
      const path = backgroundResumePathRef.current.split('?')[0];
      if (path === '/home' || path === '/feed' || path === '/') return false;
      if (path === '/explore' || path === '/reels' || path === '/profile') {
        router.navigate('/home' as never);
        return true;
      }
      router.replace('/home' as never);
      return true;
    });
    return () => subscription.remove();
  }, []);

  // Persist only the last ordinary route; the uid is checked again on cold start.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'inactive' && state !== 'background') return;
      const owner = auth?.currentUser?.uid ?? '';
      if (owner) void saveBackgroundResume(backgroundResumePathRef.current, owner);
    });
    return () => subscription.remove();
  }, []);

  const suspendedInfo = useSuspendedStore((state) => state.suspendedInfo);
  const suspendedStatus = useSuspendedStore((state) => state.status);
  const suspendedPreview = useSuspendedStore((state) => state.preview);
  const suspendedBlocked =
    suspendedStatus === 'suspended' && isSuspensionBlocking(suspendedInfo, suspendedPreview);
  const inSuspendedFlow =
    pathname.startsWith('/account/suspended') ||
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname === '/createaccount' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify-email' ||
    pathname === '/email-verified' ||
    pathname === '/auth/callback' ||
    pathname.startsWith('/settings/account-status') ||
    pathname.startsWith('/settings/account/delete') ||
    pathname.startsWith('/settings/data/download') ||
    pathname.startsWith('/settings/help');
  useEffect(() => {
    if (!suspendedBlocked || inSuspendedFlow) return;
    router.replace('/account/suspended' as never);
  }, [inSuspendedFlow, pathname, suspendedBlocked]);

  /*
   * Deleted / deactivated guard. It is separate from the disabled guard, which
   * wins when both are present. Allowed: the account pages, login, signup,
   * password reset, data download and help. Everything else is replaced by the
   * page that matches the status, with a white cover over the old screen.
   */
  const deletionInfo = useAccountDeleteStore((state) => state.info);
  const deletionBlocked = isAccountDeletionBlocking(deletionInfo);
  const inAccountFlow = isAccountFlowRoute(pathname);
  usePushLifecycle(pathname, suspendedBlocked || deletionBlocked);
  useEffect(() => {
    if (suspendedBlocked || !deletionBlocked || inAccountFlow) return;
    router.replace(accountStatusRoute(deletionInfo) as Href);
  }, [deletionBlocked, deletionInfo, inAccountFlow, pathname, suspendedBlocked]);

  /*
   * Orientation: the feed, profile and DM stay portrait on every device. The
   * Reels and video screens unlock landscape themselves and lock back on exit.
   * app.json says "default", because iOS ignores a runtime unlock when the app
   * only supports portrait.
   */
  const { width: windowWidth } = useWindowDimensions();
  const allowLandscape = windowWidth >= 600;
  useEffect(() => {
    if (allowLandscape) {
      // Tablets and an unfolded Fold work in portrait and landscape.
      ScreenOrientation.unlockAsync().catch(() => {});
    } else {
      // Phones stay portrait: Reels, Feed, Share and Cover never break.
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, [allowLandscape]);

  // One Socket.io connection for the whole app. Without
  // EXPO_PUBLIC_DM_SOCKET_URL this is a no-op; the DM store still works.
  useEffect(() => {
    const stopDm = startDmRealtime();
    // new_notification on the same socket: row + badge + in-app banner.
    const stopNotifications = startNotificationRealtime();
    // new_story adds a row to the rings; new_view updates the viewers count.
    const stopStories = startStoryRealtime();
    const stopCalls = startCallRealtime();

    // Read the stored badge before Activity is opened.
    void useNotificationStore.getState().hydrate();
    // Restore viewer rows saved on this device, then let the sheets build the
    // rest from the seed. Owner-only: the store refuses other people's stories.
    void useStoryViewersStore.getState().hydrate();
    // Private account: restore outgoing requests and mirror the incoming queue.
    void usePrivateStore.getState().hydrate();
    // Follow-list preferences and new follow timestamps.
    void useFollowStore.getState().hydrate();
    void useResponsiveStore.getState().hydrate();
    void useBlockedStore.getState().hydrate();
    // Blocked + muted lists: the mute switches write through to the feed,
    // stories, notes, notifications and DM filters.
    void useBlockMuteStore.getState().hydrate();
    // Suggested rows, the 30-day dismiss window, Undo and the four settings.
    // It also adds the seed accounts to profileStore, so Follow opens a profile.
    void useSuggestedStore.getState().hydrate();
    // Search: the typed recent rows (profile / tag / place / audio) and the
    // pause switch. Results are derived, never stored.
    void useSearchStore.getState().hydrate();
    void useFeedVideoStore.getState().hydrate();
    void useFeedPhotoStore.getState().hydrate();
    // Read the saved reel files once, so an opened reel finds its local copy
    // on the first render instead of streaming from the network.
    void hydrateVideoCache();
    // Tags this account removed or hid stay off its Tagged tab after a restart.
    void hydrateTagHides();
    void useNotesStore.getState().hydrate();
    void useCallStore.getState().hydrate();
    // Restore a persisted suspension or restriction before the server check,
    // so the guard cannot briefly show the feed after a restart.
    void useSuspendedStore
      .getState()
      .hydrate()
      .then(() => useSuspendedStore.getState().checkAccountStatus());
    // Restore deactivated/deleted state before the guard can show the feed.
    // No remote status check here: a Worker without the new routes would wipe
    // a real local restriction.
    void useAccountDeleteStore.getState().hydrate();
    return () => {
      stopDm();
      stopNotifications();
      stopStories();
      stopCalls();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || nativeSplashHidden.current) return;
    const hide = () => {
      if (nativeSplashHidden.current) return;
      nativeSplashHidden.current = true;
      NativeSplash.hideAsync().catch(() => {});
    };
    const frame = requestAnimationFrame(hide);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !splashReady) return;
    if (skipBrandedSplash) {
      setSplashVisible(false);
      return;
    }
    const animation = Animated.timing(opacity, {
      toValue: 0,
      duration: 80,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => { if (finished) setSplashVisible(false); });
    const fallback = setTimeout(() => setSplashVisible(false), 300);
    return () => {
      animation.stop();
      clearTimeout(fallback);
    };
  }, [splashReady, skipBrandedSplash, opacity]);

  const storyRoute = pathname === '/story' || pathname.startsWith('/story/');
  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Dark backgrounds get light icons, light backgrounds get dark icons. */}
      <StatusBar style={storyRoute || theme.isDark ? "light" : "dark"} animated />
      <Stack
        screenOptions={{
          headerShown: false,
          headerShadowVisible: false,
          title: "",
          // Swipe from the left edge (iOS full-screen gesture, Android system
          // back gesture) to go back from any stack screen.
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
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
        }}>
        {/* Story viewer: black from the first frame to the last, on the route
            background and the screen under it, so no white edge can flash. */}
        <Stack.Screen
          name="story/[username]"
          options={{
            // Home stays visible behind the viewer so a swipe down can shrink
            // the story back toward the tray, the way the close was recorded.
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
            animation: 'none',
            // The viewer closes with swipe-down or X. A stack back-swipe
            // during the opening tap was popping straight back to Home.
            gestureEnabled: false,
            fullScreenGestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="story/viewer"
          options={{
            contentStyle: { backgroundColor: '#000000' },
            animation: 'fade',
            gestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="story/index"
          options={{ contentStyle: { backgroundColor: '#000000' } }}
        />
      </Stack>
      {/* One sheet for every blue tick in the app. */}
      <VerifiedInfoSheet />
      <RestrictedToast />
      {((suspendedBlocked && !inSuspendedFlow) ||
        (deletionBlocked && !inAccountFlow && !suspendedBlocked)) ? (
        <View style={styles.guardCover}>
          <ActivityIndicator size="large" color="#0095F6" />
        </View>
      ) : null}
      {Platform.OS !== 'web' && !skipBrandedSplash && (!splashReady || splashVisible) && (
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.splashOverlay, { opacity }]}
          pointerEvents={splashReady ? "none" : "auto"}>
          <SplashScreen />
        </Animated.View>
      )}
    </View>
  );
}

/*
 * Instagram look: text does not follow the system font size. `RFValue` handles
 * the size per breakpoint; this stops the OS from scaling it again.
 */
const TextAny = Text as unknown as { defaultProps?: Record<string, unknown> };
TextAny.defaultProps = { ...(TextAny.defaultProps ?? {}), allowFontScaling: false };
const InputAny = TextInput as unknown as { defaultProps?: Record<string, unknown> };
InputAny.defaultProps = { ...(InputAny.defaultProps ?? {}), allowFontScaling: false };

export default function RootLayout() {
  // The video cache size is configured in the background (started at module
  // load). Nothing on the first screen needs it, so it must not hold the app
  // behind a blank splash.
  // The ad store and the AdMob SDK start once, beside the other stores.
  useEffect(() => {
    void useAdStore.getState().hydrate();
    void initializeMobileAds();
  }, []);
  return (
    // Swipe-to-delete on a recent search needs one root for the gesture tree.
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <SafeAreaProvider>
            <LanguageProvider>
            {/* Bottom sheets in the Create flow editor need this host at the root. */}
            <BottomSheetModalProvider>
              {/* A screen that throws shows a message instead of closing the app. */}
              <AppErrorBoundary>
                <RootNavigator />
              </AppErrorBoundary>
            </BottomSheetModalProvider>
            {/* One host for every interstitial, so no screen draws its own. */}
            <InterstitialHost />
            {/* The same banner on every screen: `flash` from any store. */}
            <NotificationToast />
            {/* Music preview keeps playing when its screen closes or the app is backgrounded. */}
            <AudioPreviewPlayer />
            {/* Active calls keep audio and the process alive in the background. */}
            <BackgroundCallKeeper />
            {/* The daily check-in asks once a day, from one place. */}
            <DailyCheckInPrompt />
            </LanguageProvider>
          </SafeAreaProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splashOverlay: {
    zIndex: 40,
  },
  guardCover: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
