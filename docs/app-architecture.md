# Esogram — full application architecture

A complete, production-shaped blueprint for an Instagram-class app: folder tree, feature
packages, comments with subcomments, conversations, the upload pipeline, settings, data
models, typography, layout and edge cases.

**How this maps onto this repository** (Expo + React Native + expo-router + Cloudflare
Worker + D1 + R2 + Firebase Auth):

| Blueprint | This repo today | Rule |
| --- | --- | --- |
| `/app` routes | `app/*.tsx` (expo-router) | Routes stay thin: layout, params, redirects. No data logic. |
| `/features/*` | `lib/*` + screens | Move screen bodies into `features/<name>/screens/*`; keep one file per concern. |
| `/core/*` | `lib/i18n.tsx`, `lib/config.ts` | Theme, typography, spacing, hooks, utils. |
| `/api` | `lib/api.ts`, `lib/feed.ts` | One client, one repository per domain. |
| `/store` | `lib/session.ts` | Server state first; client store only for session + UI. |
| `/worker` | `worker/src/index.js` | D1 rows, R2 objects, Firebase token check. |
| `/components/*` | `components/*` | Shared presentational parts only. |

Naming: files `kebab-case.ts(x)`. Components `PascalCase` inside. Screens end in `Screen`.
Hooks start with `use`. Types live next to their feature in `types.ts` and are re-exported
from `core/types`.

---

## 1. ROOT PROJECT STRUCTURE

```
/app
├── app.json
├── eas.json
├── package.json
├── tsconfig.json
├── babel.config.js
├── metro.config.js
├── .env.example
├── .eslintrc.js
│
├── /app                                   # expo-router routes only (thin)
│   ├── _layout.tsx                        # providers: theme, i18n, session, gesture
│   ├── +not-found.tsx
│   ├── index.tsx                          # login
│   ├── createaccount.tsx                  # sign up
│   ├── forgot-password.tsx                # "Trouble Logging In?"
│   ├── (tabs)/
│   │   ├── _layout.tsx                    # bottom bar definition
│   │   ├── home.tsx
│   │   ├── explore.tsx
│   │   ├── reels.tsx
│   │   ├── search.tsx
│   │   └── profile.tsx
│   ├── post/[postId].tsx                  # single post permalink
│   ├── comments/[postId].tsx              # comment thread screen
│   ├── comments/[postId]/[commentId].tsx  # focused reply thread
│   ├── story/[storyId].tsx                # story viewer
│   ├── stories/new.tsx                    # story composer
│   ├── messages/
│   │   ├── index.tsx                      # inbox (Primary / General / Requests)
│   │   ├── [conversationId].tsx           # chat
│   │   └── new.tsx                        # new message / pick people
│   ├── create/
│   │   ├── index.tsx                      # camera
│   │   ├── gallery.tsx                    # multi-select
│   │   ├── edit.tsx                       # crop / filter / text
│   │   ├── caption.tsx                    # caption, tags, audience
│   │   └── publish.tsx                    # progress + result
│   ├── reels/[reelId].tsx
│   ├── profile/[username].tsx
│   ├── profile/edit.tsx
│   ├── activity.tsx                       # notifications
│   ├── saved.tsx
│   ├── settings/
│   │   ├── _layout.tsx
│   │   ├── index.tsx
│   │   ├── accounts-center.tsx
│   │   ├── your-activity.tsx
│   │   ├── notifications.tsx
│   │   ├── time-management.tsx
│   │   ├── media-quality.tsx
│   │   ├── restricted.tsx
│   │   ├── muted.tsx
│   │   ├── close-friends.tsx
│   │   ├── favorites.tsx
│   │   ├── comments.tsx
│   │   ├── sharing.tsx
│   │   ├── archive-download.tsx
│   │   ├── accessibility.tsx
│   │   ├── language.tsx
│   │   ├── data-usage.tsx
│   │   ├── security/
│   │   │   ├── index.tsx
│   │   │   ├── two-factor.tsx
│   │   │   ├── login-activity.tsx
│   │   │   ├── password.tsx
│   │   │   └── saved-logins.tsx
│   │   ├── privacy/
│   │   │   ├── index.tsx
│   │   │   ├── account-privacy.tsx
│   │   │   ├── activity-status.tsx
│   │   │   ├── story.tsx
│   │   │   ├── mentions.tsx
│   │   │   ├── messages.tsx
│   │   │   ├── blocked.tsx
│   │   │   ├── hidden-words.tsx
│   │   │   └── sensitive-content.tsx
│   │   ├── professional.tsx
│   │   ├── ads.tsx
│   │   ├── help.tsx
│   │   ├── about.tsx
│   │   ├── switch-account.tsx
│   │   └── account.tsx                    # log out, delete account
│   └── _dev/                              # design gallery, only in __DEV__
│       ├── typography.tsx
│       ├── spacing.tsx
│       └── states.tsx                     # every loading/empty/error state
│
├── /features
│   ├── /auth
│   │   ├── components/
│   │   │   ├── AuthForm.tsx
│   │   │   ├── AuthInput.tsx
│   │   │   ├── PasswordField.tsx
│   │   │   ├── SocialLoginRow.tsx
│   │   │   ├── AuthDivider.tsx
│   │   │   ├── AuthFooter.tsx
│   │   │   ├── VerifierBanner.tsx
│   │   │   └── LinkAccountForm.tsx
│   │   ├── hooks/
│   │   │   ├── useSignIn.ts
│   │   │   ├── useSignUp.ts
│   │   │   ├── usePasswordReset.ts
│   │   │   ├── useEmailVerification.ts
│   │   │   └── useAuthRedirect.ts
│   │   ├── screens/
│   │   │   ├── LoginScreen.tsx
│   │   │   ├── SignUpScreen.tsx
│   │   │   ├── TroubleLoggingInScreen.tsx
│   │   │   ├── VerifyEmailScreen.tsx
│   │   │   └── LinkAccountScreen.tsx
│   │   ├── services/
│   │   │   ├── firebase-auth.ts
│   │   │   ├── session-token.ts
│   │   │   └── auth-errors.ts             # code → message key
│   │   ├── utils/
│   │   │   ├── validators.ts
│   │   │   └── username-rules.ts
│   │   └── types.ts
│   ├── /home
│   │   ├── components/
│   │   │   ├── HomeHeader.tsx
│   │   │   ├── FeedList.tsx
│   │   │   ├── FeedFooter.tsx
│   │   │   ├── SuggestedRow.tsx
│   │   │   ├── FeedSkeleton.tsx
│   │   │   ├── FeedEmpty.tsx
│   │   │   ├── FeedError.tsx
│   │   │   └── NewPostsPill.tsx
│   │   ├── hooks/
│   │   │   ├── useFeed.ts
│   │   │   ├── useFeedPagination.ts
│   │   │   ├── usePullToRefresh.ts
│   │   │   ├── useLikePost.ts
│   │   │   ├── useSavePost.ts
│   │   │   └── useFeedRealtime.ts
│   │   ├── screens/HomeScreen.tsx
│   │   ├── services/feed-repository.ts
│   │   └── types.ts
│   ├── /explore
│   │   ├── components/
│   │   │   ├── ExploreGrid.tsx
│   │   │   ├── ExploreTile.tsx
│   │   │   ├── SearchBar.tsx
│   │   │   ├── SearchTabs.tsx
│   │   │   ├── SearchResultsAccounts.tsx
│   │   │   ├── SearchResultsTags.tsx
│   │   │   ├── SearchResultsPlaces.tsx
│   │   │   ├── RecentSearches.tsx
│   │   │   └── ExploreSkeleton.tsx
│   │   ├── hooks/useExplore.ts
│   │   ├── hooks/useSearch.ts
│   │   ├── hooks/useRecentSearches.ts
│   │   ├── screens/ExploreScreen.tsx
│   │   ├── screens/SearchScreen.tsx
│   │   ├── services/explore-repository.ts
│   │   └── types.ts
│   ├── /create
│   │   ├── components/
│   │   │   ├── CameraView.tsx
│   │   │   ├── CameraTopBar.tsx
│   │   │   ├── CaptureButton.tsx
│   │   │   ├── ModeSelector.tsx
│   │   │   ├── GalleryGrid.tsx
│   │   │   ├── SelectionBadge.tsx
│   │   │   ├── CropFrame.tsx
│   │   │   ├── FilterStrip.tsx
│   │   │   ├── EditToolbar.tsx
│   │   │   ├── TextOverlayEditor.tsx
│   │   │   ├── TagPeopleSheet.tsx
│   │   │   ├── LocationPicker.tsx
│   │   │   ├── AudienceSelector.tsx
│   │   │   ├── CaptionField.tsx
│   │   │   ├── UploadProgress.tsx
│   │   │   └── DraftRow.tsx
│   │   ├── hooks/
│   │   │   ├── useCameraPermissions.ts
│   │   │   ├── useMediaPicker.ts
│   │   │   ├── useEditorState.ts
│   │   │   ├── useUpload.ts
│   │   │   ├── useDrafts.ts
│   │   │   └── useScheduledPost.ts
│   │   ├── screens/
│   │   │   ├── CameraScreen.tsx
│   │   │   ├── GalleryScreen.tsx
│   │   │   ├── EditScreen.tsx
│   │   │   ├── CaptionScreen.tsx
│   │   │   └── PublishScreen.tsx
│   │   ├── services/create-repository.ts
│   │   └── types.ts
│   ├── /reels
│   │   ├── components/
│   │   │   ├── ReelsPlayer.tsx
│   │   │   ├── ReelOverlay.tsx
│   │   │   ├── ReelActions.tsx
│   │   │   ├── ReelCaption.tsx
│   │   │   ├── ReelProgress.tsx
│   │   │   ├── ReelSkeleton.tsx
│   │   │   └── SoundMarquee.tsx
│   │   ├── hooks/
│   │   │   ├── useReels.ts
│   │   │   ├── useActiveReel.ts
│   │   │   ├── useVideoPlayback.ts
│   │   │   └── useMuted.ts
│   │   ├── screens/ReelsScreen.tsx
│   │   ├── services/reels-repository.ts
│   │   └── types.ts
│   ├── /profile
│   │   ├── components/
│   │   │   ├── ProfileHeader.tsx
│   │   │   ├── ProfileStats.tsx
│   │   │   ├── ProfileActions.tsx
│   │   │   ├── ProfileBio.tsx
│   │   │   ├── HighlightsRow.tsx
│   │   │   ├── ProfileTabs.tsx
│   │   │   ├── PostGrid.tsx
│   │   │   ├── ReelsGrid.tsx
│   │   │   ├── TaggedGrid.tsx
│   │   │   ├── PrivateBanner.tsx
│   │   │   ├── EditProfileForm.tsx
│   │   │   ├── AvatarPicker.tsx
│   │   │   ├── FollowListSheet.tsx
│   │   │   └── ProfileSkeleton.tsx
│   │   ├── hooks/
│   │   │   ├── useProfile.ts
│   │   │   ├── useProfilePosts.ts
│   │   │   ├── useFollow.ts
│   │   │   ├── useHighlights.ts
│   │   │   └── useEditProfile.ts
│   │   ├── screens/
│   │   │   ├── ProfileScreen.tsx
│   │   │   └── EditProfileScreen.tsx
│   │   ├── services/profile-repository.ts
│   │   └── types.ts
│   ├── /messages
│   │   ├── components/
│   │   │   ├── InboxList.tsx
│   │   │   ├── InboxTabs.tsx
│   │   │   ├── ChatListItem.tsx
│   │   │   ├── ChatHeader.tsx
│   │   │   ├── MessageList.tsx
│   │   │   ├── MessageBubble.tsx
│   │   │   ├── MessageMeta.tsx
│   │   │   ├── ImageMessage.tsx
│   │   │   ├── VoiceNoteBubble.tsx
│   │   │   ├── SharedPostCard.tsx
│   │   │   ├── StoryReplyBubble.tsx
│   │   │   ├── TypingIndicator.tsx
│   │   │   ├── ReadReceipt.tsx
│   │   │   ├── ReactionPicker.tsx
│   │   │   ├── MessageActionsSheet.tsx
│   │   │   ├── MessageInput.tsx
│   │   │   ├── AttachmentSheet.tsx
│   │   │   ├── VanishingToggle.tsx
│   │   │   ├── GroupAvatar.tsx
│   │   │   ├── ConversationSkeleton.tsx
│   │   │   ├── EmptyInbox.tsx
│   │   │   └── EmptyChat.tsx
│   │   ├── hooks/
│   │   │   ├── useInbox.ts
│   │   │   ├── useConversation.ts
│   │   │   ├── useSendMessage.ts
│   │   │   ├── useTyping.ts
│   │   │   ├── useReadReceipts.ts
│   │   │   ├── useMessageReactions.ts
│   │   │   ├── useUnsend.ts
│   │   │   └── useChatRealtime.ts
│   │   ├── screens/
│   │   │   ├── InboxScreen.tsx
│   │   │   ├── ChatScreen.tsx
│   │   │   └── NewMessageScreen.tsx
│   │   ├── services/messages-repository.ts
│   │   ├── utils/message-groups.ts
│   │   └── types.ts
│   ├── /comments
│   │   ├── components/
│   │   │   ├── CommentList.tsx
│   │   │   ├── CommentItem.tsx
│   │   │   ├── ReplyItem.tsx
│   │   │   ├── NestedReplyThread.tsx
│   │   │   ├── CommentInput.tsx
│   │   │   ├── ReplyInput.tsx
│   │   │   ├── CommentActions.tsx
│   │   │   ├── CommentHeader.tsx
│   │   │   ├── CommentSkeleton.tsx
│   │   │   ├── EmptyComments.tsx
│   │   │   ├── ViewRepliesButton.tsx
│   │   │   ├── HideRepliesButton.tsx
│   │   │   ├── CommentOptionsModal.tsx
│   │   │   ├── MentionSuggestions.tsx
│   │   │   └── DeletedCommentPlaceholder.tsx
│   │   ├── hooks/
│   │   │   ├── useComments.ts
│   │   │   ├── useReplies.ts
│   │   │   ├── useCommentComposer.ts
│   │   │   ├── useCommentLike.ts
│   │   │   ├── useCommentOptions.ts
│   │   │   └── useCommentRealtime.ts
│   │   ├── screens/
│   │   │   ├── CommentsScreen.tsx
│   │   │   └── CommentThreadScreen.tsx
│   │   ├── services/comments-repository.ts
│   │   ├── utils/thread-tree.ts
│   │   ├── utils/comment-time.ts
│   │   └── types.ts
│   ├── /notifications
│   │   ├── components/ActivityList.tsx
│   │   ├── components/ActivityRow.tsx
│   │   ├── components/ActivityTabs.tsx
│   │   ├── components/ActivitySkeleton.tsx
│   │   ├── hooks/useActivity.ts
│   │   ├── screens/ActivityScreen.tsx
│   │   ├── services/activity-repository.ts
│   │   └── types.ts
│   ├── /settings
│   │   ├── components/
│   │   │   ├── SettingsGroup.tsx
│   │   │   ├── SettingsRow.tsx
│   │   │   ├── SettingsSwitch.tsx
│   │   │   ├── SettingsHeader.tsx
│   │   │   ├── AccountSwitcher.tsx
│   │   │   ├── ConfirmSheet.tsx
│   │   │   └── DangerRow.tsx
│   │   ├── hooks/
│   │   │   ├── useSettings.ts
│   │   │   ├── usePrivacySettings.ts
│   │   │   ├── useNotificationSettings.ts
│   │   │   ├── useSecuritySettings.ts
│   │   │   └── useAccountActions.ts
│   │   ├── screens/                      # one per route above
│   │   │   ├── SettingsHomeScreen.tsx
│   │   │   ├── AccountsCenterScreen.tsx
│   │   │   ├── PrivacyScreen.tsx
│   │   │   ├── SecurityScreen.tsx
│   │   │   ├── CommentsSettingsScreen.tsx
│   │   │   ├── SharingSettingsScreen.tsx
│   │   │   ├── AccessibilityScreen.tsx
│   │   │   ├── LanguageScreen.tsx
│   │   │   ├── DataUsageScreen.tsx
│   │   │   └── AccountScreen.tsx
│   │   ├── services/settings-repository.ts
│   │   └── types.ts
│   ├── /media
│   │   ├── components/
│   │   │   ├── AsyncImage.tsx
│   │   │   ├── AspectBox.tsx
│   │   │   ├── MediaPlaceholder.tsx
│   │   │   ├── VideoThumb.tsx
│   │   │   ├── UploadQueueItem.tsx
│   │   │   └── ProgressRing.tsx
│   │   ├── hooks/
│   │   │   ├── useImageDimensions.ts
│   │   │   ├── useUploadQueue.ts
│   │   │   ├── useMediaPermissions.ts
│   │   │   └── useSignedMediaUrl.ts
│   │   ├── services/
│   │   │   ├── media-picker.ts
│   │   │   ├── media-compress.ts
│   │   │   ├── media-upload.ts            # direct R2 via Worker
│   │   │   ├── media-variants.ts          # thumb / feed / full
│   │   │   └── media-url.ts
│   │   ├── utils/
│   │   │   ├── aspect.ts
│   │   │   ├── bytes.ts
│   │   │   └── mime.ts
│   │   └── types.ts
│   └── /stories
│       ├── components/
│       │   ├── StoryTray.tsx
│       │   ├── StoryAvatar.tsx
│       │   ├── StoryRing.tsx
│       │   ├── StoryViewer.tsx
│       │   ├── StoryProgress.tsx
│       │   ├── StoryHeader.tsx
│       │   ├── StoryContextCard.tsx
│       │   ├── StoryContextSheet.tsx
│       │   ├── StoryReplyBar.tsx
│       │   ├── StoryReactButton.tsx
│       │   ├── StoryNavigationZones.tsx
│       │   ├── StorySeenBar.tsx
│       │   ├── StoryComposer.tsx
│       │   └── HighlightEditor.tsx
│       ├── hooks/
│       │   ├── useStories.ts
│       │   ├── useStoryPlayback.ts
│       │   ├── useStoryGestures.ts
│       │   └── useStoryReply.ts
│       ├── screens/
│       │   ├── StoryViewerScreen.tsx
│       │   └── StoryComposerScreen.tsx
│       ├── services/stories-repository.ts
│       └── types.ts
│
├── /components
│   ├── /ui
│   │   ├── Button.tsx
│   │   ├── IconButton.tsx
│   │   ├── TextField.tsx
│   │   ├── SearchField.tsx
│   │   ├── Switch.tsx
│   │   ├── Checkbox.tsx
│   │   ├── Radio.tsx
│   │   ├── Slider.tsx
│   │   ├── SegmentedControl.tsx
│   │   ├── Chip.tsx
│   │   ├── Badge.tsx
│   │   ├── Dot.tsx
│   │   ├── Divider.tsx
│   │   ├── Avatar.tsx
│   │   ├── AvatarStack.tsx
│   │   ├── Sheet.tsx
│   │   ├── BottomSheet.tsx
│   │   ├── Modal.tsx
│   │   ├── Toast.tsx
│   │   ├── Banner.tsx
│   │   ├── Spinner.tsx
│   │   ├── Skeleton.tsx
│   │   ├── EmptyState.tsx
│   │   ├── ErrorState.tsx
│   │   ├── Snackbar.tsx
│   │   ├── ProgressBar.tsx
│   │   ├── TabBarItem.tsx
│   │   └── SafeAreaScreen.tsx
│   ├── /posts
│   │   ├── PostHeader.tsx
│   │   ├── PostMedia.tsx
│   │   ├── PostCarousel.tsx
│   │   ├── PostDots.tsx
│   │   ├── PostActions.tsx
│   │   ├── PostLikes.tsx
│   │   ├── PostCaption.tsx
│   │   ├── PostCommentsPreview.tsx
│   │   ├── PostTimestamp.tsx
│   │   ├── PostCard.tsx
│   │   ├── PostGridTile.tsx
│   │   ├── PostSkeleton.tsx
│   │   └── PostOptionsSheet.tsx
│   ├── /stories
│   │   ├── StoryRail.tsx
│   │   └── StoryRailSkeleton.tsx
│   ├── /comments
│   │   ├── CommentRow.tsx
│   │   └── CommentComposerBar.tsx
│   ├── /messages
│   │   ├── AvatarBadge.tsx
│   │   └── PresenceDot.tsx
│   └── /shared
│       ├── EsogramLogo.tsx
│       ├── Icon.tsx
│       ├── LanguageMenu.tsx
│       ├── KeyboardAvoider.tsx
│       ├── NetworkBanner.tsx
│       ├── PullToRefresh.tsx
│       ├── InfiniteList.tsx
│       ├── LinkText.tsx                 # hashtags, mentions, urls
│       ├── TimeAgo.tsx
│       ├── CountBadge.tsx
│       └── ConfirmDialog.tsx
│
├── /core
│   ├── /theme
│   │   ├── colors.ts
│   │   ├── typography.ts
│   │   ├── spacing.ts                   # Layout & Spacing scale
│   │   ├── layout.ts                    # screen + component layout rules
│   │   ├── radii.ts
│   │   ├── shadows.ts
│   │   ├── motion.ts                    # durations, easings, spring presets
│   │   ├── elevation.ts
│   │   ├── icons.ts                     # icon names → source
│   │   ├── ThemeProvider.tsx            # light / dark / system
│   │   └── index.ts
│   ├── /constants
│   │   ├── routes.ts
│   │   ├── limits.ts                    # caption 2200, comment 2200, bio 150
│   │   ├── sizes.ts                     # menu sizes 1:1, reels 9:16, feed 4:5
│   │   ├── media.ts                     # mime allow-list, max MB
│   │   ├── query-keys.ts
│   │   ├── feature-flags.ts
│   │   └── regex.ts
│   ├── /utils
│   │   ├── format-count.ts              # 1.2K, 1.2M
│   │   ├── format-time.ts
│   │   ├── format-bytes.ts
│   │   ├── debounce.ts
│   │   ├── throttle.ts
│   │   ├── retry.ts
│   │   ├── cursor.ts
│   │   ├── id.ts
│   │   ├── platform.ts
│   │   ├── share.ts
│   │   ├── links.ts                     # open url / deep link
│   │   ├── haptics.ts
│   │   └── logger.ts
│   ├── /hooks
│   │   ├── useDebouncedValue.ts
│   │   ├── useKeyboardHeight.ts
│   │   ├── useAppState.ts
│   │   ├── useNetworkStatus.ts
│   │   ├── useInterval.ts
│   │   ├── useDoubleTap.ts
│   │   ├── useLongPress.ts
│   │   ├── useHaptics.ts
│   │   └── useFocusEffectSafe.ts
│   ├── /services
│   │   ├── http-client.ts               # fetch wrapper, auth header, 401 retry
│   │   ├── query-client.ts              # cache, retries, offline queue
│   │   ├── storage.ts                   # AsyncStorage wrapper
│   │   ├── secure-storage.ts            # tokens
│   │   ├── analytics.ts
│   │   ├── crash-report.ts
│   │   └── realtime.ts                  # websocket / SSE stream
│   └── /types
│       ├── api.ts
│       ├── models.ts
│       ├── navigation.ts
│       └── common.ts
│
├── /navigation
│   ├── RootNavigator.tsx
│   ├── TabNavigator.tsx
│   ├── TabBar.tsx
│   ├── ModalStack.tsx
│   ├── linking.ts                       # deep links: esogram://post/:id
│   └── screen-options.ts
│
├── /store
│   ├── index.ts
│   ├── session-store.ts                 # user, token, refresh
│   ├── ui-store.ts                      # sheets, toasts, theme
│   ├── feed-cache.ts                    # normalised posts by id
│   ├── comment-cache.ts
│   ├── message-cache.ts
│   ├── upload-queue.ts
│   ├── settings-store.ts
│   ├── drafts-store.ts
│   └── selectors.ts
│
├── /api
│   ├── client.ts
│   ├── endpoints.ts
│   ├── /repositories
│   │   ├── auth-api.ts
│   │   ├── feed-api.ts
│   │   ├── posts-api.ts
│   │   ├── comments-api.ts
│   │   ├── messages-api.ts
│   │   ├── stories-api.ts
│   │   ├── reels-api.ts
│   │   ├── profiles-api.ts
│   │   ├── settings-api.ts
│   │   ├── uploads-api.ts
│   │   └── activity-api.ts
│   └── /mocks
│       ├── index.ts
│       ├── feed-fixtures.ts
│       ├── comments-fixtures.ts
│       └── messages-fixtures.ts
│
├── /assets
│   ├── /fonts
│   │   ├── InstagramSans-Regular.otf
│   │   ├── InstagramSans-Medium.otf
│   │   ├── InstagramSans-SemiBold.otf
│   │   ├── InstagramSans-Bold.otf
│   │   └── README.md                    # licensing note, fallbacks
│   ├── /images
│   │   ├── icon.png
│   │   ├── android-icon-foreground.png
│   │   ├── android-icon-background.png
│   │   ├── android-icon-monochrome.png
│   │   ├── splash-icon.png
│   │   ├── esogram-mark.png
│   │   ├── story-ring.png
│   │   └── placeholder-*.png
│   ├── /icons
│   │   ├── heart.png
│   │   ├── heart-filled.png
│   │   ├── comment.png
│   │   ├── share.png
│   │   ├── bookmark.png
│   │   ├── bookmark-filled.png
│   │   ├── more.png
│   │   ├── home.png
│   │   ├── home-filled.png
│   │   ├── search.png
│   │   ├── create.png
│   │   ├── create-filled.png
│   │   ├── reels.png
│   │   └── reels-filled.png
│   └── /lottie
│       ├── heart-burst.json
│       ├── loading.json
│       └── success.json
│
├── /worker                               # Cloudflare Worker backend
│   ├── wrangler.toml
│   ├── schema.sql
│   ├── /migrations
│   │   ├── 0001_init.sql
│   │   ├── 0002_comments.sql
│   │   ├── 0003_messages.sql
│   │   └── 0004_media.sql
│   ├── /src
│   │   ├── index.js                     # router only
│   │   ├── /routes
│   │   │   ├── auth.js
│   │   │   ├── home.js
│   │   │   ├── posts.js
│   │   │   ├── comments.js
│   │   │   ├── messages.js
│   │   │   ├── stories.js
│   │   │   ├── reels.js
│   │   │   ├── profiles.js
│   │   │   ├── search.js
│   │   │   ├── settings.js
│   │   │   ├── uploads.js
│   │   │   ├── activity.js
│   │   │   └── media.js
│   │   ├── /db
│   │   │   ├── users.js
│   │   │   ├── posts.js
│   │   │   ├── comments.js
│   │   │   ├── messages.js
│   │   │   └── helpers.js
│   │   ├── /lib
│   │   │   ├── firebase-token.js
│   │   │   ├── cursor.js
│   │   │   ├── json.js
│   │   │   ├── errors.js
│   │   │   ├── ratelimit.js
│   │   │   └── validate.js
│   │   └── /media
│   │       ├── upload-url.js
│   │       ├── keys.js
│   │       └── serve.js
│   └── /test
│       ├── auth.test.mjs
│       ├── comments.test.mjs
│       └── uploads.test.mjs
│
├── /docs
│   ├── api-contract.md
│   ├── app-architecture.md              # this file
│   ├── design-tokens.md
│   ├── android-build.md
│   └── moderation.md
│
├── /scripts
│   ├── seed-api.mjs
│   ├── brand/render.mjs
│   ├── check-auth-config.mjs
│   └── lint-tokens.mjs                  # fails on hard-coded px/colors
│
└── /__tests__
    ├── comments-threading.test.ts
    ├── comment-pagination.test.ts
    ├── messages-grouping.test.ts
    ├── upload-retry.test.ts
    ├── typography-scale.test.ts
    └── layout-tokens.test.ts
```

---
## 2. FEATURE PACKAGES, ONE BY ONE

Every feature has the same five folders: `components/` (dumb UI), `hooks/` (state and side
effects), `screens/` (composition), `services/` (repository over `/api`), `types.ts`.
Only `screens/` may read hooks. Only `services/` may call `/api`. Only `/app` routes render
screens.

| Package | Screens | Owns | Writes to |
| --- | --- | --- | --- |
| auth | Login, SignUp, TroubleLoggingIn, VerifyEmail, LinkAccount | Firebase session, profile bootstrap | session store |
| home | Home | feed pages, like/save, stories rail | feed cache |
| explore | Explore, Search | grid, search, recents | search cache |
| create | Camera, Gallery, Edit, Caption, Publish | drafts, media pipeline | upload queue |
| reels | Reels | playback pool, mute, progress | reel cache |
| profile | Profile, EditProfile | profile, grids, follow | profile cache |
| messages | Inbox, Chat, NewMessage | conversations, receipts | message cache |
| comments | Comments, CommentThread | thread tree, replies | comment cache |
| notifications | Activity | activity pages, read state | activity cache |
| settings | SettingsHome + 30 sub-screens | preferences, account actions | settings store |
| media | no screens (used by all) | pick, compress, upload, signed URLs | — |
| stories | StoryViewer, StoryComposer | playback, replies, context | story cache |

**State rules**

1. Server data lives in the query cache under `core/constants/query-keys.ts`. No screen keeps a copy.
2. The client store holds only: session, theme, open sheets, toasts, upload queue, drafts.
3. Every mutation is optimistic, then confirmed or rolled back by the server reply.
4. Realtime events patch the cache by id; they never replace a whole page.
5. A screen must render four states: loading, empty, error, content.

---

## 3. THE COMMENTS SYSTEM (WITH SUBCOMMENTS)

### 3.1 Model

```ts
type Comment = {
  id: string;
  postId: string;
  author: PublicUser;
  parentId: string | null;   // null = top level
  rootId: string | null;     // the top-level comment this belongs to
  depth: 0 | 1;              // depth 2 is flattened into depth 1 with an @mention
  body: string;              // 2200 chars max
  mentions: string[];        // user ids parsed from @username
  likeCount: number;
  likedByMe: boolean;
  replyCount: number;        // direct children only
  isEdited: boolean;
  isDeleted: boolean;        // soft delete
  createdAt: string;
  updatedAt: string;
};
```

### 3.2 Tree rules (the whole nested logic)

1. A top-level comment has `parentId = null`, `depth = 0`, `rootId = null`.
2. A reply to a comment has `parentId = <top comment>`, `rootId = <top comment>`, `depth = 1`.
3. A reply to a reply is **stored flat**: `parentId = <top comment>`, `depth = 1`, and the body
   starts with `@username ` (the person addressed). The UI shows "Replying to @username".
   The tree is never deeper than 2, so no screen renders an unbounded indent.
4. `replyCount` counts direct children of the top-level comment only.
5. Deleting a comment that has replies sets `isDeleted = true` and keeps the row. The UI shows
   "Comment deleted" so the thread does not break.
6. Deleting a comment without replies removes the row.
7. `depth` is computed on the server from `parentId`; the client never guesses it.

### 3.3 Ordering and pagination

- Top level: newest first, 20 per page, cursor on `(created_at, id)`.
- Replies: oldest first (conversation order), 10 per page, own cursor.
- The first 2 replies render inline under a top comment. The rest sit behind
  "View all N replies", which opens `CommentThreadScreen` or expands in place.
- Pinned comments (professional accounts) render first, one per post, never in a reply list.

### 3.4 Screen anatomy

**CommentsScreen**: header "Comments" (drag handle, close X), list, sticky composer.
Row: avatar 32, username semibold 14, body 14, "Reply" 12 grey, time 12 grey, heart 12 right,
"View all N replies" line.

**CommentThreadScreen**: header with the root comment, then the replies, composer prefilled
with `@username `.

### 3.5 Flows

| Action | Optimistic | Server | Rollback |
| --- | --- | --- | --- |
| Send | Row at top, 60% opacity, spinner | `POST /api/posts/:id/comments` | Row turns red, "Tap to retry" |
| Reply | Row under the parent, `replyCount + 1` | `POST /api/comments` with `parentId` | Count back, row removed |
| Like | Heart fills, count +1 | `POST /api/comments/:id/like` | Unfill, count −1 |
| Delete | Row becomes "Comment deleted" | `DELETE /api/comments/:id` (soft) | Row restored |
| Edit | Text swaps, "(edited)" shows | `PATCH /api/comments/:id` | Old text back |
| Hide | Row hides | `POST /api/comments/:id/hide` | Row returns |
| Report | Thank-you toast | `POST /api/comments/:id/report` | — |

### 3.6 Realtime

`GET /api/comments/stream?postId=` (SSE) sends `comment.created`, `comment.deleted` and
`comment.liked`. The screen merges by id and never re-sorts the list under the reader.

### 3.7 Composer rules

- Multi-line, grows to 5 lines, then scrolls inside. Send is disabled when empty.
- `@` opens `MentionSuggestions`; a pick inserts the handle and records the id.
- `#` inserts a tag; tags become blue links.
- The keyboard stays open after send and the list scrolls to the new row.
- A draft per post id survives navigation (drafts store).

### 3.8 Endpoints

```
GET    /api/posts/:postId/comments?limit=20&cursor=
POST   /api/posts/:postId/comments          { body, parentId?, mentions[] }
GET    /api/comments/:id/replies?limit=10&cursor=
POST   /api/comments/:id/like               { liked }
PATCH  /api/comments/:id                    { body }
DELETE /api/comments/:id
POST   /api/comments/:id/hide
POST   /api/comments/:id/report             { reason }
GET    /api/posts/:postId/comment-count
```

### 3.9 SQL

```sql
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  parent_id TEXT REFERENCES comments(id),
  root_id TEXT REFERENCES comments(id),
  depth INTEGER NOT NULL DEFAULT 0 CHECK (depth IN (0,1)),
  body TEXT NOT NULL,
  mentions TEXT,
  like_count INTEGER NOT NULL DEFAULT 0,
  is_edited INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX comments_post ON comments(post_id, created_at DESC);
CREATE INDEX comments_parent ON comments(parent_id, created_at ASC);
```

---
## 4. CONVERSATIONS (DIRECT MESSAGES)

### 4.1 Models

```ts
type Conversation = {
  id: string;
  kind: 'direct' | 'group';
  title?: string;                   // groups only
  avatarUrl?: string;
  members: PublicUser[];
  lastMessage?: MessagePreview;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  isRequest: boolean;
  folder: 'primary' | 'general' | 'requests';
  vanishingSeconds?: number;        // 0 = off
  updatedAt: string;
};

type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  kind: 'text' | 'image' | 'video' | 'voice' | 'post' | 'story_reply' | 'reel' | 'system';
  body?: string;
  mediaKey?: string;
  mediaWidth?: number;
  mediaHeight?: number;
  durationMs?: number;
  sharedPostId?: string;
  replyToId?: string;
  reactions: { userId: string; emoji: string }[];
  state: 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'unsent';
  createdAt: string;
  expiresAt?: string;
};
```

### 4.2 Inbox

- Tabs: Primary, General, Requests. Badge on the tab bar from `unreadCount`.
- Row: 56 avatar with presence dot, name bold 14, preview 13 one line, time 12, unread dot.
- Swipe left: mute or delete. Long-press: pin, mark read, mute, leave.
- Empty state: illustration and "Send a message".

### 4.3 Chat

- Inverted list, grouped by sender and by a 5-minute window.
- Bubbles: mine right (`#3797F0`, white text), theirs left (`#262626`, white text), radius 18
  with 4 on the tail corner, max width 75%.
- Time above the first bubble of a group; read receipt under the last own message.
- Typing dots start after 1.5 s of typing, clear after 4 s or on send.
- Long-press a message: react, reply, copy, forward, unsend (2 min), report.
- Double-tap: quick heart reaction.
- Attachments: camera, gallery, post, reel, voice; a tray slides up.
- Send is instant and optimistic; a failed message shows a red dot and "Tap to retry".
- "Seen by" is for groups only and opens as a sheet.

### 4.4 Pagination and realtime

- 30 messages per page, cursor on `(created_at, id)`, older pages load upward.
- SSE `GET /api/messages/stream`: `message.new`, `message.read`, `typing`,
  `reaction.added`, `conversation.updated`.
- Read receipts batch: one `POST /api/conversations/:id/read` with the last message id.

### 4.5 Endpoints

```
GET    /api/conversations?folder=primary&cursor=
POST   /api/conversations                    { memberIds[] }
GET    /api/conversations/:id/messages?limit=30&cursor=
POST   /api/conversations/:id/messages       { kind, body, mediaKey, replyToId }
POST   /api/conversations/:id/read           { lastMessageId }
POST   /api/messages/:id/reaction            { emoji }
DELETE /api/messages/:id                     (unsend, 2 min window)
POST   /api/conversations/:id/typing
PATCH  /api/conversations/:id                { isPinned, isMuted, folder }
```

### 4.6 SQL

```sql
CREATE TABLE conversations (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, avatar_key TEXT,
  folder TEXT NOT NULL DEFAULT 'primary', vanishes_after INTEGER DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE conversation_members (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  is_muted INTEGER DEFAULT 0, is_pinned INTEGER DEFAULT 0,
  last_read_message_id TEXT, joined_at TEXT NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, body TEXT, media_key TEXT,
  shared_post_id TEXT, reply_to_id TEXT, duration_ms INTEGER,
  created_at TEXT NOT NULL, expires_at TEXT
);
CREATE INDEX messages_conversation ON messages(conversation_id, created_at DESC);
CREATE TABLE message_reactions (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id), emoji TEXT NOT NULL,
  created_at TEXT NOT NULL, PRIMARY KEY (message_id, user_id)
);
```

---

## 5. MEDIA UPLOAD AND PROCESSING

### 5.1 Flow

```
pick → validate → read size and dimensions → compress → build variants →
request signed URL → PUT to R2 (3 at a time) → confirm → create post →
poll moderation → publish id → clear draft
```

| Step | File | Rule |
| --- | --- | --- |
| Pick | `media-picker.ts` | Camera or gallery, up to 10 items, 1 video per post |
| Validate | `core/constants/media.ts` | jpeg/png/webp/heic, mp4/mov; image ≤ 20 MB, video ≤ 100 MB, ≤ 90 s |
| Dimension | `useImageDimensions.ts` | Read before crop; reject < 320 px on the short side |
| Compress | `media-compress.ts` | Image: max 1440 px long edge, quality 0.82. Video: 1080p, 6 Mbps |
| Variants | `media-variants.ts` | `thumb_320`, `feed_1080`, `full_2048`, video poster frame |
| Signed URL | `uploads-api.ts` | `POST /api/uploads/sign` → `{ key, url, headers }`, 5-minute life |
| Transfer | `media-upload.ts` | 3 parallel PUTs, 3 retries with backoff, resumable for video |
| Progress | `upload-queue.ts` | Bytes done over total, per item and in total |
| Confirm | `uploads-api.ts` | `POST /api/uploads/complete` checks size and type in R2 |
| Post | `create-repository.ts` | `POST /api/posts` with keys, caption, tags, location, audience |
| Result | `publish.tsx` | Success sheet: "View post", "Share", or "Try again" |

### 5.2 Rules

- The upload continues when the app goes to the background; the queue survives restarts.
- A failed item keeps its bytes in cache and resumes from the last completed part.
- Cancel removes the item; the draft keeps the local file.
- Every upload belongs to a draft id, so two uploads never collide.
- Keys look like `post/<userId>/<uuid>.<ext>`; the Worker rejects any key it did not sign.
- The Worker checks the real content type by reading the first bytes, never the header.
- EXIF location is stripped unless the user allows it.

---
## 6. AUTH, FEED, PROFILE, REELS, EXPLORE, SETTINGS

### 6.1 Authentication

```
Login → Firebase email/password → ID token → GET /api/me
  ├── 200 → cache profile → /home
  ├── 404 profile_missing → LinkAccountScreen (pick a username) → create row → /home
  └── 401 → "Wrong email or password." → "Trouble Logging In?"
```

- Sign up: email, full name, username, password (8 or more). The server reserves the username.
- Email verification: banner with resend and a 60 s cooldown. Unverified users can browse, not post.
- Password reset: Firebase link, "Link sent" state, no account enumeration.
- Session: token in secure storage, one refresh on 401, then sign out.
- Sign out clears cache, queue and drafts, and asks first if uploads are pending.

### 6.2 Feed

`GET /api/home?limit=10&cursor=` returns posts and stories. States: skeleton, content,
empty, error, offline banner. Like and save are optimistic. A "New posts" pill appears on a
realtime insert. Pull to refresh replaces page 1 and keeps the scroll position when nothing
new arrives.

### 6.3 Profile

Header: avatar 86, stats (posts, followers, following), name, bio, link, buttons
(Follow / Following / Message, or Edit / Share / Settings). Highlights row. Tabs
Posts / Reels / Tagged. Grid of 3 columns with 1 px gaps. States: private, blocked,
not found, loading skeleton.

### 6.4 Reels

Full-screen vertical pager, one active player, the neighbours preloaded, tap to pause,
double-tap to like, long-press to mute, progress bar at the bottom, expandable caption,
sound marquee, comments sheet.

### 6.5 Explore and search

Three-column mixed grid, search with recents, accounts, tags, places, reels. Debounce
300 ms, cancel stale requests, keep the last 10 queries.

### 6.6 Settings — complete hierarchy

| Group | Screen | Rows |
| --- | --- | --- |
| Top | Accounts Center | personal details, password and security, connected experiences, ad preferences |
| | Your activity | likes, comments, archive, interactions, recent searches, time on app |
| | Notifications | pause all, posts, stories, comments, follows, messages, email, push or in-app |
| | Time management | daily limit, reminder, sleep mode, usage today |
| | Media quality | upload quality, data saver, autoplay |
| | Restricted | restricted accounts list, add |
| | Mute | muted accounts, muted stories, muted words |
| | Close Friends | list, add or remove, "only close friends" toggle |
| | Favorites | list, add or remove, show in feed first |
| | Comments | who can comment, filter offensive words, custom keywords, hidden comments |
| | Sharing | story sharing, reshare to stories, crossposting, embed |
| | Archive and download | archive, download your information, transfer |
| | Accessibility | larger text, high contrast, reduce motion, captions, alt text |
| | Language | app language, translations |
| | Data usage | cellular, wifi, video quality, upload on cellular only |
| | Security | 2FA, login activity, password change, saved logins, emails from Esogram |
| | Privacy | private account, activity status, story, mentions, messages, blocked, hidden words, sensitive content |
| | Professional | switch to professional, insights, branded content, promotions |
| | Ads | ad topics, ad settings, ad activity |
| | Help | help centre, report a problem, privacy centre, safety |
| | About | version, terms, privacy policy, open-source licences |
| | Switch account | accounts list, add account |
| | Account | log out, delete account (7-day grace) |

Every row: label 14, optional value 14 grey, chevron, 56 tall, 16 side padding, dividers
inset 16 from the left.

### 6.7 Notifications (activity)

Tabs: All, Follows, Likes, Comments. Rows grouped by day ("Today", "This week"). Each row:
actor avatar 44, text with bold names, post thumb 44 on the right, follow-back button.

---

## 7. KEY DATA MODELS

```ts
type User = {
  id, username, displayName, avatarKey, bio, website, posts, followers, following,
  isFollowing, isMe, isPrivate, isVerified, isProfessional, pronouns, createdAt
};

type Post = {
  id, author, media: MediaAsset[], caption, tags[], mentions[], location?, altText?,
  likeCount, commentCount, likedByMe, savedByMe, shareCount, commentsPreview: Comment[],
  audience: 'public' | 'close' | 'private', createdAt, editedAt?
};

type Reel = {
  id, author, video: MediaAsset, caption, audio?: { title, artist }, likeCount,
  commentCount, shareCount, playCount, likedByMe, savedByMe, durationMs, createdAt
};

type Story = {
  id, author, media: MediaAsset, context?: StoryContext, expiresAt, seen, isMine,
  viewers?, repliesDisabled
};

type Highlight = { id, ownerId, title, coverKey, storyIds[], createdAt };

type Notification = {
  id, type: 'like' | 'comment' | 'follow' | 'mention' | 'story' | 'tag' | 'message' | 'request',
  actor: PublicUser, postId?, storyId?, commentId?, text?, read, createdAt
};

type MediaAsset = { key, thumbKey?, width, height, durationMs?, mime, sizeBytes };
```

Tables: `users, follows, posts, post_media, likes, saves, comments, comment_likes, stories,
story_views, highlights, reels, reel_likes, conversations, conversation_members, messages,
message_reactions, notifications, blocks, mutes, close_friends, settings, reports, uploads`.

---

## 8. TYPOGRAPHY

**Family:** Instagram Sans. Check the licence before shipping; fall back to Roboto on
Android and SF Pro on iOS. One place: `core/theme/typography.ts`.

```ts
export const fontFamily = {
  regular: 'InstagramSans-Regular',
  medium: 'InstagramSans-Medium',
  semibold: 'InstagramSans-SemiBold',
  bold: 'InstagramSans-Bold',
};

export const typography = {
  largeTitle: { fontFamily: bold,     fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  title1:     { fontFamily: bold,     fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  title2:     { fontFamily: semibold, fontSize: 17, lineHeight: 23, letterSpacing: -0.2 },
  title3:     { fontFamily: semibold, fontSize: 15, lineHeight: 21, letterSpacing: 0 },
  body:       { fontFamily: regular,  fontSize: 14, lineHeight: 19, letterSpacing: 0 },
  bodyBold:   { fontFamily: semibold, fontSize: 14, lineHeight: 19, letterSpacing: 0 },
  username:   { fontFamily: semibold, fontSize: 14, lineHeight: 18, letterSpacing: 0 },
  caption:    { fontFamily: regular,  fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  timestamp:  { fontFamily: regular,  fontSize: 12, lineHeight: 16, color: muted },
  button:     { fontFamily: semibold, fontSize: 14, lineHeight: 18, letterSpacing: 0.1 },
  tabLabel:   { fontFamily: medium,   fontSize: 10, lineHeight: 13, letterSpacing: 0.1 },
  badge:      { fontFamily: semibold, fontSize: 11, lineHeight: 13, letterSpacing: 0.2 },
};
```

| Token | Used by |
| --- | --- |
| largeTitle | screen titles, settings roots |
| title1 | profile display name, sheet titles |
| title2 | section headers, inbox names |
| title3 | buttons in sheets, group titles |
| body | captions, comments, messages |
| bodyBold | usernames inline in captions |
| username | post header, comment author |
| caption | times, helper text, counts |
| timestamp | post time, comment time |
| button | primary and secondary buttons |
| tabLabel | bottom bar labels |

Rules: two families on one screen at most; never scale text by hand (respect the OS text
size, cap at 130%); numbers use tabular figures; line length 60 characters or less.

---
## 9. LAYOUT AND SPACING

### 9.1 Scales

```ts
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 };
export const radii   = { xs: 4, sm: 8, md: 12, lg: 18, pill: 999, bubble: 18 };
```

### 9.2 Fixed values

| Element | Value |
| --- | --- |
| Screen horizontal padding | 16 |
| Post header height | 56 |
| Bottom tab bar | 50 + bottom safe area |
| Story tray height | 116 (ring 66 + label 16 + padding) |
| Story ring | 66 outer, 58 photo, 4 gap |
| Avatar sizes | feed header 32, comment 32, chat list 56, profile 86, story 66 |
| Action bar | 48 tall, icons 24, gap 18 |
| Comment input bar | 52 + keyboard inset |
| List row height | 56 (settings, inbox) |
| Profile grid gap | 1 |
| Card radius | 0 full-bleed, 12 in sheets |
| Minimum touch target | 44 × 44 |
| First content from the top | safe top + 8 |

### 9.3 Screen patterns

**Home:** safe top → header 56 → story rail 116 → posts (square or 4:5) → tab bar.
**Comments:** header 56 → list → composer 52 above the keyboard.
**Profile:** header 200 (avatar 86) → highlights 96 → tabs 44 → grid with 1 px gaps.
**Chat:** header 56 → inverted list → typing row 24 → input 52.
**Create:** camera full screen → top bar 88 → mode selector 44 → capture 76.
**Settings:** title 56 → groups with 16 gaps → rows 56 → dividers inset 16.

### 9.4 Layout rules

1. One vertical scroll per screen. Never nest two scrolls in the same direction.
2. Media keeps an aspect box. Text must not reflow while an image loads.
3. Bottom bars respect the keyboard, then the safe area, in that order.
4. Content under a translucent bar gets a scrim, never a hard cut.
5. RTL mirrors padding, directional icons and sheet order, but not timestamps.
6. Tablets: content max width 600, centred, one extra grid column above 700.

---

## 10. EDGE CASES AND MICRO-INTERACTIONS

### 10.1 Data edge cases

- Deleted post opened from a notification → "This post is no longer available."
- Blocked user's post reached by a deep link → gate screen with Unblock.
- Private account → follow request state instead of content.
- Comment on a deleted parent → "Comment deleted", replies stay visible.
- Reply to a hidden comment → the reply stays and shows the hidden notice.
- Message to a person who blocked you → send fails once, the text stays in the input.
- Story expires while open → next slide, then "No more stories".
- Upload finishes after sign-out → the queued item is dropped with a notice.
- Two devices like the same post → the server count wins and never doubles.
- Cursor expired → the server returns 410 and the list reloads from the top silently.

### 10.2 Network edge cases

- Offline read → cached data plus a top banner; actions queue and retry in order.
- Offline write → optimistic row with a clock icon, retried in order.
- Slow network → skeleton after 300 ms; a spinner never flashes on fast responses.
- Timeout at 8 s → error state with Retry; at most two automatic retries.
- 401 → one token refresh, then sign out with a message.
- 429 → backoff and the toast "Too many requests. Try again in a moment."

### 10.3 Micro-interactions

| Interaction | Behaviour |
| --- | --- |
| Double-tap a post | Heart burst 160 ms in, 520 ms out, likes once, light haptic |
| Like button | Scale 1 → 0.85 → 1 over 180 ms, fills red, count +1 |
| Save button | Bookmark fills, bounce 120 ms |
| Pull to refresh | Logo-tint spinner, release at 64 px |
| Story hold | Progress freezes, "Paused" pill fades in over 120 ms |
| Story tap zones | Left 30% previous, right 70% next, 180 ms crossfade |
| Sheet open | Slides up 260 ms, backdrop fades to 45% black |
| Toast | Fade plus 8 px rise, 2.4 s, tap to dismiss |
| Send message | Bubble rises 8 px and settles in 120 ms |
| Typing dots | Three dots, 600 ms stagger loop |
| Comment send | Row fades in at 60%, then 100% when the server confirms |
| Tab press | Icon scales to 1.06 for 90 ms, active state is immediate |
| Long-press comment | Medium haptic, then the options sheet |
| Share sheet | Native; cancelling changes nothing |

### 10.4 Accessibility

- Every icon button has a label and a 44 px target.
- `accessibilityState` carries like, save and tab selection.
- Dynamic type is capped at 130%; layouts use `flexShrink` and `numberOfLines`.
- Reduce motion turns off bursts and crossfades but keeps opacity changes.
- Contrast: white on `#000` and on `#262626` passes AA; `#A8A8A8` on black passes AA.

### 10.5 Performance

- Feed: `FlatList` window 10, `removeClippedSubviews`, 320 px thumbnail first.
- Comments: memo by id; a like on one row must not re-render its siblings.
- Chat: inverted list, 30 per page, lazy images with a 240 px placeholder.
- Stories: preload the next slide only; release players on unmount.
- Avatars: one cached component, one request per user per session.

### 10.6 Testing the contract

- `__tests__/comments-threading.test.ts` covers depth, flattening and soft delete.
- `__tests__/comment-pagination.test.ts` covers cursors and merges.
- `__tests__/messages-grouping.test.ts` covers the 5-minute sender groups.
- `__tests__/upload-retry.test.ts` covers backoff, resume and cancel.
- `scripts/lint-tokens.mjs` fails on a hard-coded hex colour or a raw pixel value outside
  `core/theme`.

---

End of blueprint. Sections 1–10 are complete.
