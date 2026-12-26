# Esogram deep links

Every screen path in `app/` is accepted by `utils/deepLink.ts` and by Expo Router.
Use any of these prefixes:

- `esogram://`
- `com.esogram.app://`
- `com.googleusercontent.apps.70074875481-77l4594e8trrg0tom175rk6gu44bksde://`
- `fb1898082017853289://`
- `https://esogram.com/` and `https://www.esogram.com/`
- `https://esogram.app/` and `https://www.esogram.app/` (legacy; iOS only)
- `https://esogram-fa6c6.firebaseapp.com/` (Firebase auth action links)

## Auth and account actions

- `__/auth/action?mode=resetPassword&oobCode=...` -> `/reset-password`
- `__/auth/action?mode=verifyEmail&oobCode=...` -> `/email-verified`
- `__/auth/handler` -> `/auth/callback`
- `/forgot-password`, `/reset-password`, `/verify-email`, `/email-verified`, `/auth/callback`

## Routes

### about

- `/about`

### account

- `/account/deactivated`
- `/account/deleted`
- `/account/disabled`
- `/account/disabled/appeal`
- `/account/disabled/learn`
- `/account/disabled/status`
- `/account/reactivate`
- `/account/restricted`
- `/account/restricted/learn`
- `/account/suspended`
- `/account/suspended/appeal`
- `/account/suspended/learn`
- `/account/suspended/status`

### ads

- `/ads/checkin`
- `/ads/earnings`
- `/ads`
- `/ads/reward`
- `/ads/settings`
- `/ads/watch`

### ai

- `/ai/imagine`
- `/ai`
- `/ai/settings`

### audio

- `/audio/[audioId]`

### auth

- `/auth/callback`

### broadcast

- `/broadcast/[channelId]/controls`
- `/broadcast/[channelId]`

### browser

- `/browser/camera-access`
- `/browser`
- `/browser/leaving`
- `/browser/location`
- `/browser/page-error`
- `/browser/permission`
- `/browser/security-error`
- `/browser/settings`

### character

- `/character/[handle]`

### comments

- `/comments`
- `/comments/[commentId]/likes`
- `/comments/[commentId]/report`

### create

- `/create`
- `/create/add-ai-label`
- `/create/add-location`
- `/create/add-music`
- `/create/add-reminder`
- `/create/advanced-settings`
- `/create/albums`
- `/create/audience`
- `/create/camera`
- `/create/caption`
- `/create/drafts`
- `/create/edit`
- `/create/live`
- `/create/lock-camera`
- `/create/post`
- `/create/post/picker`
- `/create/preview/[mediaId]`
- `/create/promote`
- `/create/reel`
- `/create/reel/caption`
- `/create/reel/edit`
- `/create/reel/picker`
- `/create/schedule`
- `/create/select-date`
- `/create/select-time`
- `/create/select`
- `/create/story`
- `/create/story/picker`
- `/create/tag-people`

### create-flow

- `/create-flow/camera`
- `/create-flow/caption`
- `/create-flow/crop`
- `/create-flow/editor`
- `/create-flow/filter`
- `/create-flow/gallery`

### createaccount

- `/createaccount`

### creator-studio

- `/creator-studio`

### delete-account

- `/delete-account`

### design

- `/design`

### direct

- `/direct/[username]`
- `/direct/ai`
- `/direct/archived`
- `/direct/archived/t/[threadId]`
- `/direct/blocked/[username]`
- `/direct/call/ended`
- `/direct/call/history`
- `/direct/call/incoming/[callId]`
- `/direct/emoji`
- `/direct/forward/[messageId]`
- `/direct/group/create`
- `/direct/inbox`
- `/direct`
- `/direct/muted`
- `/direct/new`
- `/direct/notes/[username]`
- `/direct/notes/create`
- `/direct/notes`
- `/direct/notes/music`
- `/direct/pinned`
- `/direct/requests`
- `/direct/requests/[threadId]`
- `/direct/requests/blocked`
- `/direct/requests/hidden`
- `/direct/requests/spam`
- `/direct/search`
- `/direct/settings`
- `/direct/stickers/pack/[packId]`
- `/direct/stickers/packs`
- `/direct/t/[threadId]/avatars`
- `/direct/t/[threadId]/call/audio`
- `/direct/t/[threadId]/call/group`
- `/direct/t/[threadId]/call/video`
- `/direct/t/[threadId]/emoji`
- `/direct/t/[threadId]/emojis`
- `/direct/t/[threadId]/gifs`
- `/direct/t/[threadId]/gift/[giftId]`
- `/direct/t/[threadId]/gift/send`
- `/direct/t/[threadId]`
- `/direct/t/[threadId]/info`
- `/direct/t/[threadId]/media`
- `/direct/t/[threadId]/poll/[pollId]`
- `/direct/t/[threadId]/poll/create`
- `/direct/t/[threadId]/question/[questionId]`
- `/direct/t/[threadId]/question/create`
- `/direct/t/[threadId]/quiz/[quizId]`
- `/direct/t/[threadId]/quiz/create`
- `/direct/t/[threadId]/stickers`
- `/direct/t/[threadId]/theme`
- `/direct/t/[threadId]/voice/[messageId]`
- `/direct/t/[threadId]/voice/record`
- `/direct/t/[threadId]/wallpaper`
- `/direct/theme`
- `/direct/voice/history`
- `/direct/wallpaper`

### edit-profile

- `/edit-profile`

### email-verified

- `/email-verified`

### explore

- `/explore`
- `/explore/browse`
- `/explore/category/[categoryId]`
- `/explore/followed-hashtags`
- `/explore/friend-map`
- `/explore/hashtag-feed/[tag]`
- `/explore/hashtag/[tag]`
- `/explore/location/[locationId]`
- `/explore/location/[locationId]/map`
- `/explore/location/nearby`
- `/explore/people`
- `/explore/people/all`
- `/explore/place/[placeId]`
- `/explore/place/[placeId]/map`
- `/explore/search`
- `/explore/search/[query]`
- `/explore/search/audio`
- `/explore/search/people`
- `/explore/search/places`
- `/explore/search/tags`
- `/explore/story-place/[locationId]`
- `/explore/tag/[tag]`
- `/explore/tags/[tag]`
- `/explore/trending`

### family

- `/family/approval`
- `/family`
- `/family/learn`
- `/family/pair`

### feed

- `/feed`
- `/feed/saved`
- `/feed/suggested`

### filters

- `/filters/[filterId]`
- `/filters/create`
- `/filters/effects`
- `/filters`
- `/filters/my`
- `/filters/saved`

### finish-signup

- `/finish-signup`

### follow

- `/follow/invite`

### forgot-password

- `/forgot-password`

### gift

- `/gift/[giftId]`
- `/gift/earnings`
- `/gift/history`
- `/gift/payout`
- `/gift/shop`

### gifts

- `/gifts`

### giphy

- `/giphy/[gifId]`
- `/giphy`
- `/giphy/search`

### help

- `/help/article/[id]`
- `/help/delete-account`
- `/help/guidelines`
- `/help`
- `/help/report-problem`
- `/help/terms`

### home

- `/home`

### invite

- `/invite`

### live

- `/live`
- `/live/[liveId]`
- `/live/[liveId]/comments`
- `/live/[liveId]/gift`
- `/live/[liveId]/gift/leaderboard`
- `/live/[liveId]/gifts`
- `/live/[liveId]/invite`
- `/live/[liveId]/invite/pending`
- `/live/[liveId]/moderation/blocked`
- `/live/[liveId]/moderation`
- `/live/[liveId]/replay`
- `/live/[liveId]/summary`
- `/live/archive`
- `/live/go`
- `/live/history`
- `/live/history/[liveId]`
- `/live/schedule`

### login

- `/login`

### moderation

- `/moderation/appeal`

### moderator

- `/moderator/account-appeals`
- `/moderator/activity`
- `/moderator/ads`
- `/moderator/ai`
- `/moderator`
- `/moderator/login-activity`
- `/moderator/report/[reportId]`
- `/moderator/reports`
- `/moderator/team`
- `/moderator/users`
- `/moderator/verified`

### monetization

- `/monetization`

### music

- `/music`
- `/music/saved`
- `/music/search`
- `/music/spotify`

### notifications

- `/notifications`
- `/notifications/[notificationId]`
- `/notifications/follow-requests/[requestId]`
- `/notifications/follow-requests`

### onboarding

- `/onboarding`

### pay

- `/pay/add-card`
- `/pay/amazon`
- `/pay/autofill-settings`
- `/pay/autofill`
- `/pay/checkout`
- `/pay/confirm`
- `/pay/methods`
- `/pay/shipping`

### permissions

- `/permissions/camera`

### post

- `/post/[postId]`
- `/post/[postId]/comment-settings`
- `/post/[postId]/comments`
- `/post/[postId]/comments/[commentId]/replies`
- `/post/[postId]/gift`
- `/post/[postId]/likes`
- `/post/[postId]/options`
- `/post/[postId]/report`
- `/post/[postId]/share`
- `/post/[postId]/tags`
- `/post/[postId]/video`

### premium

- `/premium`

### privacy-policy

- `/privacy-policy`

### profile

- `/profile`
- `/profile/[username]/archive`
- `/profile/[username]/archive/stories`
- `/profile/[username]/block`
- `/profile/[username]/blocked`
- `/profile/[username]/close-friends`
- `/profile/[username]/edit`
- `/profile/[username]/followers`
- `/profile/[username]/followers/search`
- `/profile/[username]/following`
- `/profile/[username]/following/categories`
- `/profile/[username]/following/search`
- `/profile/[username]/highlight/[highlightId]`
- `/profile/[username]/highlight/cover`
- `/profile/[username]/highlight/create`
- `/profile/[username]/highlight/edit/[id]`
- `/profile/[username]`
- `/profile/[username]/links`
- `/profile/[username]/mute`
- `/profile/[username]/mutual`
- `/profile/[username]/saved/collection/[collectionId]`
- `/profile/[username]/saved`
- `/profile/[username]/suggested`
- `/profile/[username]/tagged`
- `/profile/[username]/verified`
- `/profile/archive`
- `/profile/edit-bio`
- `/profile/edit-profile`
- `/profile/featured`
- `/profile/followers`
- `/profile/following`
- `/profile/highlight-viewer`
- `/profile/highlight/create`
- `/profile/highlight/edit/[highlightId]`
- `/profile/post-detail`
- `/profile/reels-player`
- `/profile/saved`
- `/profile/settings`

### redirect

- `/redirect/whatsapp`

### reel

- `/reel/[reelId]`
- `/reel/[reelId]/comments`
- `/reel/[reelId]/likes`
- `/reel/[reelId]/report`
- `/reel/[reelId]/reshare`
- `/reel/[reelId]/share`
- `/reel/advanced-settings`
- `/reel/allow-downloads`
- `/reel/audio-all`
- `/reel/audio-mix`
- `/reel/audio`
- `/reel/cover`
- `/reel/edit-caption`
- `/reel/effects`
- `/reel/help`
- `/reel/share`
- `/reel/speed`
- `/reel/sticker/[kind]`
- `/reel/stickers`
- `/reel/text`
- `/reel/timer`
- `/reel/trim`
- `/reel/upload`

### reels

- `/reels`
- `/reels/audio/[audioId]`
- `/reels/effects/[effectId]`
- `/reels/saved`

### report

- `/report/[type]/[id]`

### reset-password

- `/reset-password`

### search

- `/search`
- `/search/[query]`
- `/search/audio/[query]`
- `/search/places/[query]`
- `/search/settings`
- `/search/tags/[query]`
- `/search/users/[query]`

### settings

- `/settings/about`
- `/settings/account-center/ads`
- `/settings/account-center/connected`
- `/settings/account-status`
- `/settings/account-type`
- `/settings/account`
- `/settings/account/add`
- `/settings/account/deactivate`
- `/settings/account/delete`
- `/settings/account/password`
- `/settings/account/posts`
- `/settings/account/profile`
- `/settings/account/switch`
- `/settings/activity`
- `/settings/activity/quiet-mode`
- `/settings/activity/time-spent`
- `/settings/appeal`
- `/settings/avatar/create`
- `/settings/blocked`
- `/settings/calls`
- `/settings/chats`
- `/settings/close-friends`
- `/settings/close-friends/add`
- `/settings/comments`
- `/settings/data-usage`
- `/settings/data`
- `/settings/data/download`
- `/settings/delete-account`
- `/settings/display`
- `/settings/emails`
- `/settings/follow`
- `/settings/gift`
- `/settings/help`
- `/settings`
- `/settings/insights`
- `/settings/interests`
- `/settings/language`
- `/settings/licenses`
- `/settings/live`
- `/settings/location`
- `/settings/message-requests`
- `/settings/messages`
- `/settings/muted`
- `/settings/muted/messages`
- `/settings/muted/posts`
- `/settings/muted/stories`
- `/settings/notes`
- `/settings/notifications`
- `/settings/photos`
- `/settings/privacy`
- `/settings/privacy/blocked`
- `/settings/restricted`
- `/settings/safety`
- `/settings/search`
- `/settings/security`
- `/settings/security/2fa`
- `/settings/security/login-activity`
- `/settings/stickers`
- `/settings/story-controls`
- `/settings/subscription`
- `/settings/suggested`
- `/settings/tags`
- `/settings/theme`
- `/settings/time-spent`
- `/settings/verified`
- `/settings/verified/request`
- `/settings/verified/status`
- `/settings/verified/subscribe`
- `/settings/video`
- `/settings/voice`

### sheet

- `/sheet`

### signup

- `/signup`

### story

- `/story/[username]`
- `/story/[username]/insights`
- `/story/[username]/likes`
- `/story/[username]/replies`
- `/story/[username]/viewers`
- `/story/add-location`
- `/story/audience-close-friends`
- `/story/audience`
- `/story/camera`
- `/story/close-friends`
- `/story/drafts`
- `/story/hide-from`
- `/story/highlights-picker`
- `/story`
- `/story/link/[storyId]/clicks`
- `/story/poll/[storyId]/voters`
- `/story/privacy-settings`
- `/story/question/[storyId]/responses`
- `/story/quiz/[storyId]/results`
- `/story/settings`
- `/story/slider/[storyId]/voters`
- `/story/story-viewers`
- `/story/tag-people`
- `/story/viewer`
- `/story/viewers/[storyId]`

### studio

- `/studio/[tool]`
- `/studio/ai-host`
- `/studio/characters`
- `/studio/drafts`
- `/studio/drafts/[draftId]`
- `/studio`

### subscriptions

- `/subscriptions/[username]`
- `/subscriptions`

### tag-approval

- `/tag-approval`

### terms-of-service

- `/terms-of-service`

### upload

- `/upload`

### username

- `/username/fix`

### verify-email

- `/verify-email`

### vr

- `/vr/[worldId]`
- `/vr/launch`
- `/vr/loading`

