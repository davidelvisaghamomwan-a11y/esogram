# API contract

Every key the Worker and the app can use is listed in `docs/api-keys.md`,
with what it turns on and what happens without it. — Esogram / Kindred ↔ Cloudflare Worker + D1 + R2

Every screen talks to `lib/api.ts` or `lib/feed.ts`. Those modules call the Worker when
`EXPO_PUBLIC_API_URL` is set and fall back to `lib/mocks.ts` / the bundled sample feed
when it is not, so the frontend runs before the backend exists.

Conventions

- Base URL: `EXPO_PUBLIC_API_URL` (no trailing slash), e.g. `https://esogram-api.<acct>.workers.dev`
- JSON in, JSON out; `Authorization: Bearer <Firebase ID token>` on everything except public reads.
- Media lives in **R2**; D1 stores only the object key. The Worker serves keys at
  `GET /media/<key>` (or an R2 custom domain in front of the bucket). Media answers
  HTTP `Range` requests with `206` and `Content-Range`, so video and audio stream
  and seek instead of waiting for the whole file.
- Timestamps are ISO-8601 UTC strings. Pagination is an opaque `cursor` + `next_cursor`.
- Errors: `{ "error": { "code": "string", "message": "string" } }` with 4xx/5xx.

## Live deployment

| Environment | URL | D1 | R2 | Data |
| --- | --- | --- | --- | --- |
| live (`esogram-api`) | https://esogram-api.davidelvisaghamomwan.workers.dev | `Esogram` as `DB` | `esogram` as `FILES` | empty at first; target of the Android builds (`EXPO_PUBLIC_API_URL` in `eas.json`) |
| preview | https://esogram-api-7rwbs1-preview.freebuff.site | `DB` binding | `FILES` binding | seeded demo users, posts, story, DM |
| production | https://esogram-api-7rwbs1.freebuff.site | own `DB` binding | own `FILES` binding | empty (tables bootstrap on first request); **unpublished** |

The two environments share no data: their D1 databases and R2 buckets are separate, and a
secret added to one is invisible to the other. Production is deployed but **unpublished** since
2026-12-08 19:27Z, so its URL answers 404 until it is published again; that state keeps the
deployment, database, bucket and URL, it only stops serving. It holds no accounts until
someone registers on it.

The Worker source is `worker/src/index.js` (no dependencies, plain `fetch` handler) and
`worker/manifest.json` is the deploy manifest used by the Sites deployer. The client reads the
origin from `EXPO_PUBLIC_API_URL` (falling back to the preview URL in `lib/config.ts`).

There is no seed script and no demo account: every profile, post and story in D1 comes from
a real sign-up. To try the app, register an account.

Every route below is implemented in that Worker. Tables are created on first request
(`CREATE TABLE IF NOT EXISTS`, mirrored in `worker/schema.sql`).

## D1 tables (minimum)

```sql
users        (id TEXT PK, firebase_uid TEXT UNIQUE, username TEXT UNIQUE, email TEXT,
              display_name TEXT, bio TEXT, website TEXT, avatar_key TEXT, created_at TEXT)
follows      (follower_id TEXT, following_id TEXT, created_at TEXT, PRIMARY KEY (follower_id, following_id))
posts        (id TEXT PK, user_id TEXT, image_key TEXT, poster_key TEXT, media_type TEXT,
              thumb_key TEXT, preview_key TEXT, original_key TEXT,
              mime_type TEXT, original_bytes INTEGER, optimized_bytes INTEGER,
              original_width INTEGER, original_height INTEGER,
              optimized_width INTEGER, optimized_height INTEGER,
              duration_ms INTEGER, frame_rate REAL, compression_format TEXT,
              quality TEXT, upload_status TEXT NOT NULL DEFAULT 'ready',
              caption TEXT, tags TEXT,
              audience TEXT NOT NULL DEFAULT 'EVERYONE', hide_from_feed INTEGER NOT NULL DEFAULT 0,
              created_at TEXT, deleted_at TEXT)
likes        (post_id TEXT, user_id TEXT, created_at TEXT, PRIMARY KEY (post_id, user_id))
saves        (post_id TEXT, user_id TEXT, created_at TEXT, PRIMARY KEY (post_id, user_id))
comments     (id TEXT PK, post_id TEXT, user_id TEXT, body TEXT, parent_id TEXT, created_at TEXT, deleted_at TEXT)
comment_thread_backfill (id INTEGER PK CHECK(id = 1), completed_at TEXT)
stories      (id TEXT PK, user_id TEXT, media_key TEXT, created_at TEXT, expires_at TEXT)
story_views  (story_id TEXT, viewer_id TEXT, seen_at TEXT, PRIMARY KEY (story_id, viewer_id))
notifications(id TEXT PK, user_id TEXT, actor_id TEXT, type TEXT, post_id TEXT, created_at TEXT, read_at TEXT)
threads      (id TEXT PK, created_at TEXT)
thread_members (thread_id TEXT, user_id TEXT, PRIMARY KEY (thread_id, user_id))
messages     (id TEXT PK, thread_id TEXT, sender_id TEXT, body TEXT, media_key TEXT, created_at TEXT)
```

`type` in notifications is one of `like | comment | follow | mention`.

## Endpoints by feature

### Home feed (built — `lib/feed.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/home?limit=10&cursor=` | `{ posts: PostRow[], stories: StoryRow[], next_cursor }`; for a signed-in user, unseen posts come first and seen posts go below them; for `view=for_you` ranked unseen-first by score, and seen posts are reshuffled for each new Home open (the cursor carries the shuffle seed for later pages); other views newest first inside each group, comments nested |
| GET | `/api/saved?limit=100` | `{ posts: PostRow[] }`; authenticated user's saved posts, newest saved first |
| POST | `/api/posts/:id/like` | body `{ liked: boolean }` |
| POST | `/api/posts/:id/seen` | records that this user saw the post (`post_views`), returns `{ seen: true }` |
| POST | `/api/posts/:id/save` | body `{ saved: boolean }` |
| POST | `/api/posts/:id/comments` | body `{ body }`, returns the created `CommentRow` |

`PostRow`: `id, user_id, username, avatar_key, image_key, poster_key, poster_url,
thumb_key, thumb_url, preview_key, preview_url, media_type, caption, tags, created_at,
like_count, liked_by_me, saved_by_me, media, comments[]`.
For a video post `image_key` is the video and `poster_key` is its still frame; the
feed shows `poster_url` until the player has its first frame.

`thumb_key` / `thumb_url` is the 320 px copy and `preview_key` / `preview_url` the
1080 px copy made by the Smart Media Engine (`lib/media/`). A photo draws its
thumbnail while the full file downloads. Both are NULL on older rows.

`media` carries what the device measured: `mime_type, original_bytes,
optimized_bytes, original_width, original_height, optimized_width,
optimized_height, duration_ms, frame_rate, compression_format, quality,
upload_status`. All of it is NULL on rows made before the engine.
`StoryRow`: `id, user_id, username, avatar_key, created_at, expires_at, seen, is_mine`.

### Profile (built — `lib/api.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/users/:username` | Slim profile header: `{ user: { id, username, displayName, avatarUrl, bio, isVerified, isPrivate, isFollowing, followersCount, followingCount, postsCount } }`. The route accepts a username or a user id. `isFollowing` is relative to the authenticated viewer. Counts are stored columns maintained by D1 triggers (`followers_count`, `following_count`, `posts_count`) with a one-time backfill; no live `COUNT(*)` runs on each profile load. Returns 403 `account_unavailable` when either side blocks the other. |
| GET | `/api/users/:username/posts?limit=12&cursor=` | Slim grid page: `{ items: [{ id, thumbUrl, type, carousel, audience, privacyLabels, pinned, pinnedAt, createdAt, duration }], nextCursor }`, 12 items per page by default (max 60). Pinned posts come first (newest `pinned_at` first), then unpinned posts by `(created_at DESC, id DESC)`. `thumbUrl` prefers the 320 px thumbnail for photos; reels use their cover/poster frame first, then the 320 px thumbnail, and never the full video; `audience` is `ONLY_ME` for owner-only posts so the grid can draw a lock; `nextCursor` is an opaque base64 cursor carrying `(created_at, id, pinned_at)` and `null` on the last page. A private account returns an empty page to viewers who do not follow it. Only-you posts are returned only to their owner. |
| GET | `/api/posts/:id` | `{ post: PostRow }` — full post details fetched lazily when a grid tile is opened or a video tile becomes a reel. A viewer who is not allowed to see the post gets 404 `post_unavailable` with message `This post is private or unavailable`; media is never returned. |
| PATCH | `/api/posts/:id/privacy` | Owner only. Body may contain any of `audience` (`EVERYONE`, `FRIENDS`, `SUBSCRIBERS`, `ONLY_ME`; legacy `FOLLOWERS_ONLY` and `CLOSE_FRIENDS` accepted), `allow_comments`, `allow_reuse`, `content_disclosure` (`none`, `own_brand`, `third_party`), `ai_generated`, `subscriber_preview_seconds` (0–60). Each supplied choice saves at once and the full post row returns. Changing the audience away from `EVERYONE` unpins the post. |
| POST | `/api/posts/:id/pin` | Owner only. Body `{ pinned: true \| false }`; pins or unpins the post on the owner's profile grid and returns `{ pinned, pinned_at }`. Maximum three pinned posts per account; a fourth returns `409 pin_limit` without replacing an existing pin. Only public posts can be pinned; private posts and private accounts answer `400`. Deleted posts are removed from the pinned list. |
| POST | `/api/posts/:id/reuse` | Requires sign-in and post visibility. Returns `{ allowed: true }` when `allow_reuse` is on; otherwise 403 `reuse_disabled`. Reused audio/editor templates and original audio streams also require `allow_reuse`. |
| GET | `/api/users/:username/mutual` | Signed-in viewer. Returns `{ count, users: [{ id, username, display_name, avatar_url, is_verified }] }` for follow-back friends (viewer and target both follow each other; for your own username this is the Friends count and list). |

Post privacy contract: `audience` defaults to `EVERYONE`; `FRIENDS` needs a mutual follow (`follows` in both directions); `SUBSCRIBERS` needs a row in `subscriptions (subscriber_id, creator_id)`; `ONLY_ME` is visible only to the author in feed, profile grid (with lock), search, direct link and shares. `allow_comments` defaults to 1: when 0, feed/reel comment counts are 0, comments are empty, and `POST /api/posts/:id/comments` answers 403 `comments_disabled`. `allow_reuse` defaults to 0 and gates duet/stitch/sticker/add-to-Story reuse. `content_disclosure` and `ai_generated` return label data for `Paid partnership`, `Promotional content` and `AI-generated`.
| POST | `/api/users/:id/follow` | body `{ following: boolean }` |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c13392c6556f6693a007eb939d25782ceeb7a43faf30bbbf0f1c0b92ad1b9adb -->

The profile screen loads the header (`GET /api/users/:username`) and the three-column grid (`GET /api/users/:username/posts`) as separate TanStack Query queries (`['profile', userId]` and `['profile-posts', userId]`, both `staleTime: 60_000`). Route params seed a `PartialProfile` placeholder for an immediate header while metadata loads; press-in prefetches both queries. Full posts are never part of the grid response.

Needs: D1 `users`, `follows`, `posts`, `likes`; R2 avatar + post keys.

<!-- /coderabbit-ai-generated:v1 -->

### Followers and following lists (built — `lib/followApi.ts`, `components/follow/FollowListScreen.tsx`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/users/:username/followers?page=1` | `{ users, total, next_page }`, 25 per page, newest follow first; private accounts answer only their owner and their followers; blocked pairs left out |
| GET | `/api/users/:username/following?page=1` | same shape and privacy rule |
| GET | `/api/users/:username/following/categories` | owner only; `{ [username]: { followedAt, lastInteractionAt, feedWeight, mutualFollowers, closeFriend } }` from D1 relationship, engagement, publishing and Close Friends data |
| DELETE | `/api/followers/:username/remove` | owner only; removes that account's follow edge with no notification row |
| POST | `/follow/:username` | follows a public account, or creates a request for a private one |
| DELETE | `/follow/:username` | unfollows; removes only the caller's edge |
| DELETE | `/followers/:username/remove` | owner only; removes their edge silently |
| GET | `/users/:username/following/categories` | least interacted, most shown, close friends, verified |

The list row from the Worker: `id, username, name, avatar_url, is_verified,
is_private, is_following, is_follower, followed_at`. `is_following` drives
Follow or Following. `is_follower` adds "Follows you". The screen merges these
rows with the device graph, so `profileStore` still owns the optimistic state,
`privateStore` owns the request queue and each tap writes through.

### Search: People, Hashtags, Places, Audio (viewer client built — `lib/searchApi.ts`, `lib/searchData.ts`, `store/searchStore.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/search?q=alex&type=all` | `{ people, tags, places, audio }`; `type` is `all`, `accounts`, `tags`, `places` or `audio` |
| GET | `/search?q=napoli&type=tags` | tags only; same shape with the other groups empty |
| GET | `/search?q=naples&type=places` | places only |
| GET | `/search/recent` | `{ recent: RecentRow[] }`, newest first, at most 20 |
| POST | `/search/recent` | body `RecentRow`; a duplicate moves to the top |
| DELETE | `/search/recent/:id` | removes one row |
| DELETE | `/search/recent` | `Clear all` |
| POST | `/tags/:tag/follow` | body `{ following }`; a followed tag puts its posts in the feed |
| POST | `/follow/:username` | the row button; private accounts become a request |

`RecentRow`: `id, kind ('user' | 'tag' | 'place' | 'audio'), label, subtitle,
username?, tag?, placeId?, audioId?, image?, at`. The id is stable per target
(`user:maya.films`, `tag:napoli`, `place:naples`, `audio:789`), so a duplicate
moves instead of copying.
`SearchPerson`: `id, username, name, avatarUrl, isVerified, isPrivate,
isFollowing, isRequested, followersCount, mutualNames[], mutualCount,
followsYou, category, reason`. `reason` is the sentence the row shows
("Followed by john + 11 others", "New to Instagram", "Popular in Italy").
`SearchTag`: `tag, postsCount, imageUrl, isFollowing`.
`SearchPlace`: `id, name, city, country, postsCount, imageUrl, lat, lng`.
`SearchAudio`: `id, name, artist, uses, coverUrl, previewUrl`.

The app answers from the device while these routes are absent: accounts, posts
and reels from `profileStore`, tags and places from `lib/searchData.ts` and
`lib/exploreData.ts`. `type` only filters the answer; it never changes the
match order.

### Mutual followers and Close Friends (built — `lib/closeFriendsApi.ts`, `store/closeFriendsStore.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/users/:username/mutual?page=1` | `MutualUser[]`; accounts both the viewer and `:username` follow |
| GET | `/close-friends` | caller's own list; never another account's membership |
| POST | `/close-friends/:username` | caller must follow the target; silent, no notification |
| DELETE | `/close-friends/:username` | silent; no notification to the removed account |
| GET | `/users/:username/close-friends` | **owner only**; everyone else gets **403** with no rows |

`MutualUser`: `id, username, name, avatarUrl, isVerified, isFollowing,
isRequested, mutualCount, mutualNames, followedAt`.
`CloseFriend`: `id, username, name, avatarUrl, isVerified, isFollowing, addedAt,
isCloseFriend`.

Privacy rules:

- The owner's list decides who sees a Close Friends story, post or note. A viewer
  uses their own list only for their own content.
- Add and Remove are silent. The target learns nothing until a green ring appears
  on the next Close Friends story.
- A Close Friends story push goes only to the owner's list and opens
  `/story/:storyId`. A non-member receives no push.
- `GET /users/:username/close-friends` answers **403** unless the caller is the
  owner. The client shows "This list is private" without a member row.

### Comments (built — `lib/api.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/reels/:id/comments` | `CommentRow[]` oldest first; same rows as the post route |
| POST | `/api/posts/:id/comments` | body `{ body, parent_id? }`; Worker writes `comments` + a `comment` notification |
| POST | `/api/reels/:id/comments` | body `{ body, parent_id? }`; same handler as the post route |

`CommentRow` contains `id`, `post_id`, `user_id`/`author_id`, `username`, `display_name`, `avatar_url`, `is_verified`, `is_ai`, `body`/`text`, `parent_id`, `created_at`. AI character comments and human comments are rows in this one `comments` table; the feed preview (`commentsFor`), post/reel comment count and every Comments sheet read the same rows. A reply's `parent_id` is its top-level comment on the same post; a reply to a reply is flattened to that root. AI character user rows and avatars are joined into every response (character avatars use `/api/ai/character-media/avatar/:user_id`).

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7b0f89d57dafc887dda3ccef9d95a75777a79b38d1c780335f99bc99cfb495ae -->

Legacy AI replies stored only in `ai_character_replies` are copied into `comments` once by `ensureCommentUnification` (guarded by `comment_thread_backfill`), and old AI argument chains without `parent_id` are threaded under their root. For character-owned posts, manual and automatic character comments write both `comments` (with `parent_id`) and the compatibility mirror `ai_character_replies`; AI feed routes read replies from `comments`.

<!-- /coderabbit-ai-generated:v1 -->

Needs: D1 `comments`, `notifications`; R2 not required for text comments.

### Anti-hate comment protection (added — Worker + Moderator Center)

Comments are screened on the Worker before visibility. A fast local screen runs first; contextual AI runs only when the fast screen asks for it (optional `OPENAI_API_KEY`, Workers AI `env.AI` fallback). Decisions are structured (`category`, `severity`, `confidence`, `recommendedAction`, `detected`, `confirmed`, `explanation`); authors and ordinary viewers never receive scores, AI explanations or reporter identities.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/posts/:id/comments` | Existing route, now moderated server-side. Outcomes: created `CommentRow` (`moderation_status`: `visible` or `hidden`), `pending`/held (`held: true`), or `422` `comment_warning` (draft kept, editable), `422` `comment_blocked` (blocked + temporary restriction) and `403` `comment_restricted` (active restriction). Spoofed client moderation fields are ignored. |
| PATCH | `/api/posts/:id/comment-filters` | Owner-only post filter: `hideOffensive` (default true), `filterReported`, `allowFrom` (`everyone`, `followers`). |
| POST | `/api/posts/:id/comments/off` | Owner-only `{ off }` shortcut that sets `allow_comments`. |
| GET | `/api/posts/:id/comments/hidden` | Post/reel owner or staff. Lists auto-hidden comments with generic reasons only (`can_restore`); no AI scores. |
| POST | `/api/comments/:id/restore` | Owner may restore `hidden` comments; staff may restore hidden, pending or blocked comments. |
| POST | `/api/comments/:id/report` | Comment report with reasons `hate`, `bullying`, `harassment`, `threats`, `spam`, `other`. One open/reviewing report per reporter and comment (duplicate returns `200 { duplicate: true, report }`); daily report flood limit; reporter identity stays confidential. High-priority reasons notify moderators. |
| GET | `/api/account/comment-restriction` | Signed-in user's current comment restriction, if any, and latest appeal status. |
| POST | `/api/account/comment-appeals` | One appeal per enforcement (`reason` 10–2000 characters); retry returns `409`. |
| GET | `/api/moderation/comments` | Moderator-only queue (`?status=all\|pending\|blocked\|hidden\|reported\|visible`) with counts, author, structured decision data and reports. |
| PATCH | `/api/moderation/comments/:id` | Moderator-only `{ action: approve\|restore\|remove, note? }`; duplicate/invalid transitions return `409`. |
| GET | `/api/moderation/comment-appeals` | Moderator-only comment restriction appeal queue (`?status=`). |
| PATCH | `/api/moderation/comment-appeals/:id` | Moderator-only `{ decision: approve\|reject, note? }`; approval revokes the active restriction. |
| GET | `/api/moderation/users/:id/comment-history` | Moderator-only violation history, restrictions, appeals, comments and reports. |

Policy: `comments.moderation_status` is `visible` (default), `hidden` (auto-hidden by creator/offensive filters), `pending` (held for review), `blocked` (severe, awaiting moderator) or `removed` (moderator delete with `deleted_at`). All public reads, counts and previews use `COALESCE(moderation_status,'visible')='visible'`. Repeat enforcement: warning first where appropriate, second warning or held comment within 30 days restricts commenting for 24 hours, severe blocks restrict immediately (72 hours high, 7 days critical); three serious blocks extend the restriction to 30 days and record an `account_escalation` event for moderator review, without automatic permanent banning. Appeals are reviewed by moderators and audited in `moderation_audit`. Existing `user_settings` keys `commentKeywords`, `hideOffensiveComments` and `commentsFrom` are validated and cached. Fail-safe: borderline/high-risk comments stay held or blocked when AI is unavailable; no silent publish.

Needs: D1 tables/columns in `worker/migrations/0006_comment_protection.sql` (plus `worker/schema.sql`), existing `platform_reports`, `moderation_audit`, `moderation_enforcements`, `account_appeals`; R2 not required. Optional AI keys are the existing `OPENAI_API_KEY` / Workers AI binding; no new required secrets.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d8f3695da6d3f992c6f3f3af95289a2bf7719a4094aaf6240602c79647bf499c -->

### Stories (viewer client built — `lib/storyApi.ts`, `lib/storyViewersApi.ts`)

Story `duration` is in seconds. The Worker caps video and boomerang at 60 seconds and images and text at 15 seconds. The composer exports the first 60 seconds of longer videos before upload and displays photos for 15 seconds. These rules apply per item; Post still uses the original timeline.

<!-- /coderabbit-ai-generated:v1 -->

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/stories` | unexpired stories for followed users + self; each row carries `avatar_url`, `reply_privacy` and `can_reply` |
| POST | `/api/stories` | multipart upload → R2 `media_key`, `expires_at = now + 24h` |
| POST | `/api/stories/:id/seen` | marks `story_views`; same viewer twice updates `viewed_at` |
| GET | `/api/stories/:id/viewers` | owner only; any other account gets **403** |
| GET | `/api/stories/:id/likes` | owner only; **403** for anyone else; rows `{ id, username, display_name, avatar_url, emoji, reacted_at }` |
| GET | `/api/stories/:id/insights` | owner only; **403** for anyone else |
| POST | `/api/stories/:id/like` | any viewer; `{ liked }`; writes/deletes `story_reactions`, inserts the viewer row in `story_views`, sends one `new_story_like` socket event, and when `liked` delivers a private DM with `kind='story_reply'` / `story_action='like'` and body `❤️` (`thread_id`, `ai_replying`). A duplicate reaction does not write a second DM. Returns `{ ok, reaction_count, thread_id, ai_replying }`. |
| POST | `/api/stories/:id/reply` | body `{ text, client_reply_id? }`; private DM only, never a public comment. A repeated `client_reply_id` returns the original `message_id` (`duplicate: true`) without a second DM or notification. Returns `{ ok, message_id, thread_id, ai_replying, duplicate }`; 403 `story_replies_off` / `story_replies_followers_only` when the owner's `storyReplies` setting blocks the viewer. |
| PATCH | `/api/settings/storyReplies` | viewer privacy setting `everyone` \| `followers` (people the owner follows) \| `off`; default `everyone`. `off` hides the reply box (`can_reply: false`); `GET /api/stories` exposes `reply_privacy` + `can_reply`. |
| POST | `/api/story/hide/:username` | owner only; hidden accounts cannot see the story |

The viewer sheet reads these through `store/storyViewersStore.ts`. A 403 is
shown as "Only owner can see viewers", never as an empty list. Socket events
`new_viewer`, `new_story_like` and `new_story_reply` are owner-scoped; the
100th view sends one push to `/story/:id/insights`.

Story replies and heart reactions are one private DM flow (`deliverStoryMessage`): the
message is inserted into the 1:1 thread with `kind='story_reply'`, `story_id`,
`story_action` (`reply`/`like`), `story_highlight_id` and a `story_thumb_key` snapshot.
The owner gets `story_reply` for a reply or `story_like` for a heart (`{ threadId, storyId }`,
push body `@handle replied to your story` / `@handle liked your story`).
`GET /api/threads/:id/messages` keeps the thumbnail/caption snapshot after expiry and
returns `story_unavailable: true`; highlight replies stay open while the highlight item
exists. When the
story owner is an AI character (`users.is_ai`), the Worker claims one row in
`story_reply_ai` (`message_id` primary key = one reply per message, no spam), returns
`ai_replying: true`, and in the background asks `openaiText` for an in-character answer
that references the story caption/media/question plus the viewer's words or `❤️`. The
answer is inserted in the same thread as `kind='text'` and notifies the viewer with type
`message`. `GET /api/threads/:id/typing` reports characters with a pending `story_reply_ai`
row from the last 30 seconds (`{ typing: usernames[] }`) so the DM shows the typing
indicator before the answer lands. Needs: D1 tables `story_reply_ai`, `story_reactions`,
`notifications`, `threads`, `direct_messages`, `story_views`; R2 only for story media;
Worker secret `OPENAI_API_KEY` for AI replies (without it the reply stays human-only).

### Private accounts and follow requests (viewer client built — `lib/privateApi.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| PATCH | `/api/users/me/private` | `{ isPrivate }`; turning it off accepts every pending request |
| GET | `/api/users/:username` | slim header above; returns `isPrivate`, `isFollowing` (requested state stays in the viewer's `privateStore`) |
| POST | `/api/follow/:username/request` | private account, creates a pending request |
| DELETE | `/api/follow/request/:id/cancel` | visitor cancels; no notification |
| POST | `/api/follow/request/:id/accept` | requester becomes a follower and sees posts |
| POST | `/api/follow/request/:id/decline` | silent: the requester is not told |
| GET | `/api/notifications/follow-requests` | owner only; drives the queue and badge |

Privacy rules: a post, reel or story from a private account answers **403**
unless the caller follows it; the client shows "This post is from a private
account" / the locked profile. Blocked accounts get "User not found". An unknown
sender's DM lands in Message requests. Public profile links are shareable; the
lock is drawn from `GET /users/:username`.

### Upload + new post (built — `lib/uploads.ts`, `lib/api.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/uploads` | multipart `{ file, kind: post\|story\|avatar\|message\|ai-character\|ai-scheduled }` → `{ key, url }` (Worker → R2 `put`). Accepted types include `image/heic` and `image/heif`, which arrive only when a device cannot convert them to WebP. `ai-character` and `ai-scheduled` need a verified studio admin/moderator. |
| POST | `/api/posts` | body `{ image_key, poster_key, thumb_key, preview_key, low_key, media_metadata, media_type, caption, tags }` → `PostRow`. `thumb_key`, `preview_key` and `low_key` (smaller H.264 video copy) are optional; when sent they must live under `post/<user id>/` in R2 (400 `invalid_thumb` / `invalid_preview` / `invalid_low`). `PostRow` returns `low_url` beside `image_url`, `poster_url`, `thumb_url` and `preview_url`. `media_metadata` is `{ quality, format, optimized_mime_type, original_bytes, optimized_bytes, original_width, original_height, optimized_width, optimized_height, duration_ms, frame_rate }`; every field is clamped, never trusted. A `video` post may send `poster_key`. Limits: video 60 MB, image 8 MB. |
| POST | `/api/posts` (carousel) | the same body plus `media: [{ image_key, media_type, poster_key?, thumb_key?, preview_key? }]`, up to 9 extra files. The Worker writes one `post_media` row per slide, in that order, so a multi-photo upload stays one post. Every `PostRow` then carries `carousel: [...]` in slide order; it is empty for a single photo. |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a5b5310509566abf7123e06ac2c2e9aab136f7606caa1c6ce3c06db02a400c2a -->

The Create/Publish form also sends optional `title` (one line, up to 100 characters) and `link_url` (an HTTP(S) URL, up to 2048 characters, without credentials). D1 stores both fields and post rows return them. The composer includes the title in the caption for compatibility with older clients and applies the existing caption limit to the combined text.

<!-- /coderabbit-ai-generated:v1 -->
| POST | `/api/posts` (audience) | optional `audience` (`EVERYONE` \| `FOLLOWERS_ONLY` \| `CLOSE_FRIENDS`, default `EVERYONE`; a bad value is 400 `invalid_audience`) and `hide_from_feed` (boolean, default `false`, used by a reel). The Worker stores both on the post. Every post list and the single-post check return a followers-only post only to a follower and a close-friends post only to someone in the author's saved `closeFriends` list; the author always sees their own post. `hide_from_feed` keeps a reel out of `GET /api/home`; it stays in `GET /api/reels`, on the profile and in explore. Both rules are part of the post query itself, before `LIMIT`, so a page of any list comes back full and the profile `post_count`, the hashtag count, the hashtag suggestion count and the place post count include only posts the viewer may see. |
| POST | `/api/posts` (editor data) | optional `editor_data` (JSON object, at most 64 KB; anything else is 400 `invalid_editor_data`, and a larger one is 400 `editor_data_too_large`). It stores the editor settings the post was made with (`version`, `filter: { name, intensity }`, `speed`, `texts`, `stickers`) in `posts.editor_data`; each text carries its font, colour, alignment, `backgroundStyle` (`none`, `solid` or `translucent`) and `animation` (`None`, `Fade`, `Typewriter`, `Bounce` or `Glow`). Every post list returns it as an object, or `null` when none was saved. The editor also adds optional `auto_cut_plan` (the AutoCut preset and segment schedule) and `editor_draft` (the unified editor draft snapshot) inside `editor_data`; Stories accept the same two fields at the top level of the story payload. Drawing and cover settings are not stored yet. |
| POST | `/api/posts` (sound mute) | optional `music_muted` (boolean, default `false`) and `music_volume` (0–1, default 1). The Worker stores them in `posts.music_muted` and `posts.music_volume` and returns them on every post as `audio.music_muted` and `audio.music_volume` (reels return `audio_music_muted` and `audio_music_volume`). With `music_muted: true` the post keeps its music label and slider level but plays no added music. |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c1719ddb6cbe34f358b8f7eba615243cbd1a66590452a3407289845b0a07d5ea -->

| PATCH | `/api/posts/:id` | body `{ caption }` → the post with its new words. Author only (403 `forbidden` for anyone else). The hashtag list is rebuilt from the caption, as on `POST /api/posts`. Media never changes. |

Post, Reel, and carousel captions accept up to 2,000 Unicode grapheme clusters, with up to five hashtags and 20 mentions. The Worker rejects invalid submissions with an actionable 400 response and preserves existing stored captions. Comments accept up to 2,200 grapheme clusters. The shared counter uses `unicode-segmenter` in both the app and Worker.

<!-- /coderabbit-ai-generated:v1 -->
| DELETE | `/api/posts/:id` | The author, administrator or platform moderator (403 `forbidden` for anyone else). Staff deleting someone else's post must supply JSON `{ reason }` with 1–500 characters. The owner receives a `moderation_removed` Activity notification with that reason; the notification, audit entry and final post deletion commit together. Media cleanup retains shared keys. If cleanup fails, the hidden tombstone remains for retry. Older clients must update to provide a reason for staff removals. |
| DELETE | `/api/me/posts` | Authenticated account only. Permanently deletes all of the caller's posts and associated R2 media; returns `{ success, deleted, permanent, media_deleted }`. Retries finish any earlier media cleanup that failed. |

One pipeline: pick (`expo-image-picker`) → `validateMedia` → `uploadMedia` → `createPost`.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:612b7aff6918821051b8dcf54530c9a397c143c1b42641c42b027e3f30fea0c4 -->

Images are limited to 8 MB and videos to 60 MB (MP4, QuickTime or WebM). The shared Post editor can upload the full video within the byte limit; the client retains the 60-second limit for Story and older Reel flows. The Worker enforces MIME type and byte limits. It does not inspect media duration, so the client duration check is not a security boundary.

<!-- /coderabbit-ai-generated:v1 -->

Offline (`EXPO_PUBLIC_API_URL` unset) `uploadMedia` returns
`{ key: 'local/<name>', url: <device uri>, mocked: true }`, the post is composed locally and
prepended to the offline feed (`prependLocalPost`), and the upload screen states that the file
stays on the device. No offline upload is presented as server-stored.

### Explore + search (built — `lib/api.ts`, `app/explore.jsx`, `app/search.jsx`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/explore?limit=30&cursor=` | `{ posts: [{ id, image_key }], next_cursor }` — public posts ranked by recent likes |
| GET | `/api/search?q=` | `{ users: UserRow[], hashtags: string[], posts: [{ id, image_key }] }` |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a7c1b2e2af9b29697e7e0e705ed3d97f08de643f9d1ee2f9caba4f0fcade5a04 -->

| GET | `/api/search/suggestions` | `{ users: UserRow[], hashtags: string[] }` — shown before the viewer types |
| GET | `/api/discover/explore` | Up to 30 approved public posts from other accounts the viewer does not follow, ordered by likes then recency; excludes blocked and deactivated accounts. Returns `{ posts: PostRow[] }`. |
| GET | `/api/discover/search?q=` | Returns `{ users, hashtags }`, with hashtag rows `{ name, postsCount, categories: [] }`; counts include only posts visible to the caller. A leading # limits results to hashtags. |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e11b0f519f1a0bec70ac0615d227223cc1fd83d40b6c4e4d0092a435493ff41f -->

| GET | `/api/discover/hashtags/:tag?tab=top|recent|reels` | Up to 30 visible approved posts with an exact hashtag. Top sorts by likes, Recent by creation time, Reels selects videos sorted by creation time. |
| GET | `/api/discover/locations/:id` | Up to 30 approved posts at the place visible to the caller, ordered by recency and excluding blocked or inactive accounts. |

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Details the Worker must honour:

- `q` is trimmed, lowercased and matched with `LIKE '%' || ? || '%'` against
  `users.username`, `users.display_name`, `posts.tags` and `posts.caption`; a leading `#`
  is stripped (`#planes` and `planes` return the same tag results).
- Results are capped at 20 users, 20 hashtags and 30 posts. Hashtags are derived from
  `posts.tags` (comma/space separated) — there is no separate tags table.
- `/api/explore` excludes the viewer's own posts and private accounts, and hides posts
  already seen in the feed where enough candidates exist.
- `/api/search/suggestions` returns up to 10 accounts the viewer does not follow, ordered
  by follower count, plus the 10 most used tags in the last 30 days.
- Both grids render through `components/PostGrid.tsx` (shared with the profile screen), so
  all three only need `{ id, image }` per tile.

### Creator Studio (insights)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/creator/insights` | Authenticated creator summary for the last 30 days: follower and post totals, likes/comments received, Live sessions/viewers, gifts/coins, and five recent Live sessions. |

Metrics are derived from existing D1 tables and scoped to the signed-in creator. Gift coins
are activity metrics, not withdrawable cash. Subscription billing and payouts remain disabled
until Stripe Connect onboarding and payout configuration are completed.

### Stripe Premium subscriptions

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/billing/subscription-checkout` | Authenticated body `{ plan: 'monthly' | 'yearly' }`; creates a Stripe Checkout subscription session using Worker recurring Price IDs. |
| POST | `/api/billing/portal` | Authenticated; opens Stripe Customer Portal for payment method updates, cancellation and invoices. |
| GET | `/api/billing/subscription` | Authenticated current subscription state from D1. Staff accounts (the administrator and platform moderators) always return an active `staff` subscription automatically, with no Stripe checkout or billing customer needed. |
| POST | `/api/billing/stripe-webhook` | Signature-verified Stripe lifecycle endpoint with event idempotency. |

Worker configuration: `STRIPE_PREMIUM_MONTHLY_PRICE_ID`, `STRIPE_PREMIUM_YEARLY_PRICE_ID`, `STRIPE_SECRET_KEY` (test key for the current integration), and `STRIPE_WEBHOOK_SECRET`. Configure recurring Price IDs in Stripe before enabling checkout. Webhook events include subscription created/updated/deleted, invoice paid/payment failed, charge disputes/refunds and early fraud warnings. Subscription entitlement is never granted by the return page; verified webhook state is authoritative.

### Direct messages (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/threads` | thread list with last message + members |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:080c5351026a63582833404d34c34393a60a39225fd1b0b503f451ed47ea70fc -->

| GET | `/api/threads/:id/messages` | Latest 200 messages, oldest first. `kind='story_reply'` rows carry `story_reply: true`, `story_like`, `story_action`, `story_highlight_id`, `story_owner`, `story_media_type`, `story_video`, `story_thumbnail`, `story_caption` and `story_unavailable`. Expired/deleted stories keep their saved thumbnail and caption with `story_unavailable: true`; the message body stays. `seen` is returned for the sender when a recipient has read receipts enabled. |
| GET | `/api/threads/:id/typing` | `{ typing: usernames[] }` for AI characters with a pending `story_reply_ai` row from the last 30 seconds. |
| POST | `/api/threads/:id/read` | Body `{ messageIds: string[] }`; records up to 200 received messages in this thread, subject to the reader's `readReceipts` setting. |
| DELETE | `/api/threads/:id/messages/:messageId` | Hides one message for the caller. With `?scope=everyone`, the sender unsends it for both people. |
| DELETE | `/api/threads/:id/messages` | Clears all current messages for the caller only. |
| DELETE | `/api/threads/:id` | Removes the chat from the caller's inbox; the other person keeps their copy. |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:be78612dbe37b804b0e0b2609bd22abf257b4d317e4b39a35dd6782f7c62121c -->

| GET | `/api/threads/privacy-capabilities` | Returns `{ photo_blocks_enforced: true }` when message delivery enforces blocks in both directions. |
| POST | `/api/threads/:id/messages` | Sends text or an owned media attachment; blocked participants cannot send messages. |

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
| POST | `/api/threads/:id/poll` | body `{ question, options, duration, allowMultiple }`; returns the poll |
| POST | `/api/poll/:id/vote` | body `{ optionId }`; one vote each unless multiple is allowed |
| POST | `/api/poll/:id/close` | creator only; returns the closed poll with the winner |
| GET | `/api/poll/:id/results` | options with votes and voters |
| POST | `/api/threads/:id/question` | body `{ question }` |
| POST | `/api/question/:id/answer` | body `{ text }`, one answer per person |
| POST | `/api/threads/:id/quiz` | body `{ question, options, correctIndex, timeLimit }` |
| POST | `/api/quiz/:id/answer` | body `{ optionId, msLeft }`; returns `{ correct }` |
| GET | `/api/stickers?search=love` | stickers, filtered by name or keyword |
| GET | `/api/gifs?search=happy` | GIFs with `gifUrl` and `previewUrl` |
| GET | `/api/emojis?search=heart` | emojis with name, category and keywords |
| GET | `/api/stickers/packs` | sticker packs with cover, creator and count |
| POST | `/api/stickers/:id/favorite` | adds the sticker to your favorites |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c933ad43f10144909865dbbc6b30f81668e61cdd51a4b2314c837c7a5307261f -->

| POST | `/api/threads/:id/voice` | Multipart `file`, `duration_ms`, `request_id`; creates one private voice message and returns `{ id, thread_id, media_url, duration, created_at }`. Retries use the same request ID. Existing clients can still send JSON with an owned audio `media_key`. |

<!-- /coderabbit-ai-generated:v1 -->
| GET | `/api/threads/:id/voice/:messageId` | one voice message and its transcript, if any |
| DELETE | `/api/voice/:id` | deletes a voice message for you, or for everyone when you sent it |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:603c14dc3db21017431e738248c07b6c58c36243741d31d4778bd567db7e3f33 -->

| POST | `/api/voice/:id/transcribe` | Conversation members only. Sends private R2 audio bytes to Deepgram using Worker secret `DEEPGRAM_API_KEY`; returns `{ text }` (empty for no speech). Maximum 20 MiB per note and 25 requests per account per UTC day. |

<!-- /coderabbit-ai-generated:v1 -->
| GET | `/api/voice/history` | voice messages across every thread, newest first |
| GET | `/api/themes` | the ten chat themes, with gradient, bubble and emoji |
| GET | `/api/threads/:id/theme` | the theme of one thread, for both people |
| POST | `/api/threads/:id/theme` | body `{ theme: 'love' }`, then a system message for both |
| POST | `/api/threads/:id/wallpaper` | body `{ wallpaperId, blur, opacity, brightness }`, yours only |
| DELETE | `/api/threads/:id/wallpaper` | removes your wallpaper |
| POST | `/api/threads/:id/emoji` | body `{ emoji: '💖' }`, your quick reaction |
| GET | `/api/wallpapers` | the preset wallpapers |
| GET | `/api/emojis` | the quick reactions, with their theme |
| GET | `/api/threads/pinned` | pinned chats, newest pin first (max 3) |
| GET | `/api/threads/archived` | archived chats, newest archive first |
| POST | `/api/threads/:id/pin` | pins; 409 when three are already pinned |
| DELETE | `/api/threads/:id/pin` | unpins |
| POST | `/api/threads/:id/archive` | archives and unpins |
| DELETE | `/api/threads/:id/archive` | unarchives |
| POST | `/api/threads/:id/mute` | body `{ duration: '8h' \| '1w' \| '1y' \| 'forever' }` |
| GET | `/api/gifts/shop` | the catalogue: 18 gifts with `category`, `priceCoins`, `isPremium` |
| GET | `/api/gifts/balance` | `{ balance, earned, spent }` for the viewer |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:be1ccd4cafa0af47af4838861d292afa234b080802199856e852fc604e3b15c9 -->

| POST | `/api/gifts/buy-coins` | Legacy mock purchase endpoint. Authenticated requests receive HTTP 410 and no coins are credited; web purchases use Stripe Checkout. |

<!-- /coderabbit-ai-generated:v1 -->
| POST | `/api/gifts/send` | **live.** body `{ gift_id, thread_id?, live_id?, post_id?, message? }`; the Worker holds the price, takes the coins from `user_coins` in one update, writes `gift_sends`, and pays a Live host 80%; returns `{ gift, balance }`, `402 insufficient_coins` when the wallet is short |
| POST | `/api/threads/:id/gift` | body `{ giftId, message, receiverId }`; takes the coins, returns the gift (not built; use `/api/gifts/send`) |
| POST | `/api/gift/:id/accept` | receiver only; status `accepted`, writes "Thank you! ❤️" in the chat |
| POST | `/api/gift/:id/claim` | receiver only; moves an accepted gift to the collection (`claimed`) |
| POST | `/api/gift/:id/thank` | receiver only; sends the message without accepting |
| GET | `/api/gifts/history?tab=sent\|received\|claimed` | **live.** `{ gifts }` from `gift_sends`, newest first; the `?tab` filter is not used yet |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8e213b18d75a803ec5cc7ee02ac1474690429dbd54198764df2b680cc061e6f6 -->

| Creator withdrawals | — | Disabled. Gift earnings are shown in coins. Stripe Connect test onboarding in Creator Studio does not pay out earnings. |

<!-- /coderabbit-ai-generated:v1 -->
| GET | `/api/gifts/settings` | `{ allow, showBadge, notify }` |
| PATCH | `/api/gifts/settings` | body `{ allow?: 'everyone'\|'followers'\|'nobody', showBadge?, notify? }` |
| POST | `/api/live/:id/gift` | body `{ giftId }`; host receives 80% of the coins |
| POST | `/api/posts/:id/gift` | body `{ giftId }`; public, shows “Gifted by …” under the post |
| DELETE | `/api/threads/:id/mute` | unmutes |
| GET | `/api/requests` | pending requests: `Request` rows (see below) |
| GET | `/api/requests/:id` | one request, with its messages |
| POST | `/api/requests/:id/accept` | moves the thread to the inbox |
| POST | `/api/requests/:id/decline` | deletes it; the sender is not told |
| POST | `/api/requests/:id/block` | blocks the sender, deletes the request |
| POST | `/api/requests/:id/spam` | moves it to Spam, no push, no badge |
| POST | `/api/requests/:id/not-spam` | returns it to Requests |
| GET | `/api/requests/hidden` | requests you hid |
| GET | `/api/requests/spam` | requests the filter caught |
| GET | `/api/requests/settings` | request settings |
| PATCH | `/api/requests/settings` | `{ whoCanMessage, filterSpam, showHidden, keywords }` |

`Request` = `{ id: threadId, username, name, avatarUrl, isVerified, messagePreview,
messageType, messageCount, createdAt, status, isSpam, spamReason, isHidden,
mutualFollowers, isFollower, isFollowing }`. `spamReason` is one of `bulk`,
`suspicious_link`, `reported`, `new_account`, `none`. Spam and hidden requests
never send a push and never add a badge.

Realtime is optional; poll on focus until a Durable Object / SSE channel exists.

### Notifications (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/notifications?cursor=` | actor, type, post, `read_at` |
| POST | `/api/notifications/read` | body `{ ids?: string[] }` |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e208e6acde0dac0c498e7221e43cd67b78f24aab3c697ff1a5661d8cf2203278 -->

### Safety (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/report` | body `{ type, target_id, reason, sub_reason, details, has_screenshot, blocked, muted }`; types `post, comment, user, reel, story`; stored anonymously |
| POST | `/api/block/:username` | adds the pair to `blocks`; removes the follow and the pending request |
| DELETE | `/api/block/:username` | removes the block |
| PATCH | `/api/settings/safety` | body `{ key, value }` for `sensitiveContent`, `tagsFrom`, `mentionsFrom`, `messagesFrom`, `hideOffensiveComments` |
| POST | `/api/report/problem` | body `{ type, description, has_screenshot, include_logs }`; types `broken, abuse, suggestion` |

### Blocked + Muted lists (client store is local-first)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/blocked` | `BlockedUser[]`: `{ id, username, name, avatarUrl, blockedAt, reason }` |
| POST | `/block/:username` | body `{ reason, block_and_unfollow }`; removes both follow edges, likes, comments and the DM thread |
| DELETE | `/block/:username` | removes the block; does not restore follows, likes, comments or the DM thread |
| GET | `/muted` | `MutedUser[]`: `{ id, username, name, avatarUrl, mutedAt, muteStory, mutePosts, muteNotes, muteMessages, muteBroadcast }` |
| POST | `/mute/:username` | body with the five mute switches |
| PATCH | `/mute/:username` | body with one or more switches; used by the detail screen and the Unmute sheet |
| DELETE | `/mute/:username` | clears every switch |

A 404/405 on any of these routes means offline mode. The device store stays the source of truth, and the UI never blocks on the request.

Content appeals use the production AI media moderation routes below. Device records do not determine appeal status.

<!-- /coderabbit-ai-generated:v1 -->

### Settings / privacy (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/me` | account + privacy flags |
| PATCH | `/api/me` | `{ display_name, bio, website, is_private, email }` |
| POST | `/api/me/avatar` | multipart → R2 `avatar_key` |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7b241fddc5dd8b0c992a1d8e441dcfe71fcaeddfc04c2aa4d73a9e1597209799 -->

### Photo carousel beat timing

Photo posts may include `editor_data.photo_beat_ms` in the existing post payload and response. It contains one transition offset in milliseconds for every change of slide, measured from the saved audio start. Clients advance eligible all-photo carousels from the audio clock and allow manual swiping.

## Auth (built) — Firebase Authentication

<!-- /coderabbit-ai-generated:v1 -->

Firebase owns accounts, passwords and password reset. Cloudflare owns all data. The Worker
verifies the Firebase ID token and maps its `uid` to a D1 `users` row; no password reaches
the Worker, and the `sessions` table is no longer used.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | `Authorization: Bearer <idToken>`, body `{ username, display_name? }` → `{ user }`; writes `users.id = users.firebase_uid = token.sub`, `email = token.email`, `password_hash = ''`; username `[a-z0-9._]{3,30}` unique, email unique; 409 `username_taken` or `email_taken`; idempotent, so a repeat call for the same uid returns 200 with the row it already made |
| POST | `/api/auth/link` | attaches an old D1 row to the caller's Firebase account by matching its email; see "Old accounts" below |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:56af48fd2ea874c80a746363a88dfc947d343c534027f0a18dcbe279356b1e3b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:59d6f410da992d3020287a2ff9f109afa198073607b454a9f249b422dde5a65b -->

- Client: `lib/firebase.ts` starts Firebase Auth. Newly saved native sessions and account snapshots use protected device storage; legacy snapshots are migrated when accessed. Disabling saved login keeps account snapshots only for the current session and removes known persisted snapshots. On web the active Firebase session uses browser persistence. `lib/session.ts` supplies the current ID token to `lib/api.ts`.
- Biometric login is opt-in on supported native devices. It retains a separately protected Firebase credential after logout; the Worker session and any two-factor challenge still apply. Turning biometric login off removes that credential.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- Server: `verifyIdToken` in `worker/src/index.js` downloads Google's RS256 keys
  (`https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`,
  cached one hour), checks the signature, `iss = https://securetoken.google.com/<project>`,
  `aud = <project>`, `exp` and `sub`, then loads `users WHERE firebase_uid = sub OR id = sub`.
- A good token with no profile row gets 404 `profile_missing` from `/api/me`. The app signs
  out only on that code; any other failure keeps the Firebase session and shows an error.
- Tokens last about one hour and the SDK refreshes them, so the Worker keeps no session.
- Removed with the switch: `POST /api/auth/login`, `POST /api/auth/logout` and both
  `/api/auth/password-reset/*` endpoints. The client signs out of Firebase instead.
- Anonymous reads work (feed, explore, search, profiles); like/save/comment/follow/upload
  return 401 without a valid token.

### Client keys (Expo public env — `lib/config.ts`)

| Key | Purpose |
| --- | --- |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | Firebase web API key |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `<project>.firebaseapp.com` |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | Firebase project id |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | web app id |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | optional |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | optional |

These values are public: a Firebase web config is bundled into every client. Without the
first four the app builds, and the sign-in screens say sign-in is not set up.

### Password reset (built — `app/forgot-password.jsx`)

The screen asks for the email address and calls Firebase `sendPasswordResetEmail` with the
Esogram continue URL `https://esogram.com/reset-password`. Firebase mails the link; the app
route `app/reset-password.tsx` verifies the action code, lets the user set a new password and
shows the Esogram-branded "Password changed" page. For the emailed action link itself to use
Esogram, set Firebase Console → Authentication → Templates → Password reset → Customize
action URL to `https://esogram.com/reset-password`. The Worker takes no part, so
`RESEND_API_KEY`, `RESET_FROM`, `RESET_CODE_IN_RESPONSE`, the code table and the two reset
endpoints are gone. An unknown address gets the same message, so accounts cannot be
enumerated from this screen.

### Old accounts (one command, no SQL)

Rows created before this change have a random `users.id` and no Firebase account, so they
cannot sign in. No password is involved any more: the old row is matched by its **email
address**, and the Firebase account must have that address verified.

The app does this itself: sign in with the email and password, and when the Worker answers
`profile_missing` the login screen shows a "Link old account" form. If the Firebase address is
not verified yet, the panel offers to send the verification link first. If you prefer a
command (or have many accounts), use the script:

```bash
FIREBASE_API_KEY=xxx npm run link-account -- \
  https://esogram-api.davidelvisaghamomwan.workers.dev \
  you@example.com your-password old_username
```

Arguments: Worker origin, the email and password to sign in with from now on, and the old
username. The script creates the Firebase account when it is missing, then calls
`POST /api/auth/link` with its ID token:

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/link` | `Authorization: Bearer <idToken>`, body `{ username }` → `{ user }`; needs `email_verified: true` on the token (403 `email_not_verified`), the old row's `email` must equal the token email (403 `email_mismatch`; also the answer when that row is linked to another address), then `users.firebase_uid = token.sub`; a row with a stale `firebase_uid` and the same verified email is re-linked, so a deleted or replaced Firebase account cannot lock the owner out; 400 `missing_fields` / `missing_email`, 404 `not_found`, 409 `already_linked` (different email) / `already_registered` (this uid already has a row) |

A sign-up that gets `email_taken` keeps its Firebase account, so the user can sign in, meet
`profile_missing` and link the old row. A 4xx that wrote nothing (`username_taken`, bad input)
deletes the fresh Firebase account, so the address is free again.

There is no password to guess, so the link endpoint has no attempt limit. Matching needs the
old row to carry an email address; a row without one cannot be linked and must be recreated.

The row keeps its id, so its posts, follows, likes, comments, stories, messages and
notifications stay attached. Then sign in in the app with the email and password you passed to
the script.

A row that already carries a `firebase_uid` is re-linked when the verified email matches the
row's email. This covers a Firebase account that was deleted and made again, and a second
sign-in method that produced a new uid. The old uid loses access to the row.

A `profile_missing` answer does not sign the user out: the Firebase session stays so the link
form can send its ID token. "Not now" signs out again, and the next attempt starts clean. The
form cannot create a second account, because that email address already exists in Firebase.

### Worker keys (bindings and secrets)

| Key | Kind | Required | Purpose |
| --- | --- | --- | --- |
| `DB` | D1 binding | yes | every table; without it nothing works |
| `FILES` | R2 binding | yes | post images, avatars, story media, uploads |
| `FIREBASE_PROJECT_ID` | secret | yes | expected `aud` and `iss` of every ID token; absent → 503 `auth_not_configured` |

`GET /api/health` reports which of these the running Worker can see, as booleans, so a "did my secret reach the Worker?" check needs no dashboard digging:

```json
{ "ok": true, "keys": { "db": true, "files": true, "firebase_project": true } }
```

Secrets and bindings are per environment: preview and production keep separate copies, and a
secret added to one is invisible to the other. Both accounts of the Worker need
`FIREBASE_PROJECT_ID` before any signed-in request works.

`/api/me` returns the viewer's own email, copied from the Firebase token at registration;
public profiles and search never include it. `PATCH /api/me` refuses `email` with 400
`email_managed`, because the address belongs to the Firebase account.


### Audius music and video soundtracks

The Expo client never receives the Audius API key. The Cloudflare Worker reads
`AUDIUS_API_KEY` as a secret and sends it to Audius in the `x-api-key` header.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8a24f4f40d4909b48b6c58a32204c77a594e000776c87bc565c428545f06791f -->

Public catalogue reads do not require an OAuth Bearer token; an Audius user token is
not needed for search, trending, artist lookup or public track streaming.

The Worker can reuse identical catalogue results in the same isolate for up to two minutes for trending and 30 seconds for search. The app reuses recent results for up to one minute. Successful stream locations can be reused for up to one minute; errors trigger a fresh lookup. Audio still streams through the Worker with the requested HTTP Range, and CDN requests do not receive the Audius key.

<!-- /coderabbit-ai-generated:v1 -->

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/music/trending?limit=25` | `{ tracks: AudiusTrack[] }` |
| GET | `/api/music/tracks/search?q=&limit=25` | Track search |
| GET | `/api/music/artists/search?q=&limit=20` | Artist profile search |
| GET | `/api/music/tracks/:id/stream` | Streams audio bytes through the Worker; forwards HTTP Range requests for seeking |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f46f2b7b802aa27e199d794cb0052557abebd30c0d126607738ad9e0d1a44511 -->

### Editor auto music

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/music/recommendations` | Signed-in. Accepts `mediaType`, `durationSec`, optional `dominantMood` and `tags`, `locale`, newest-first `recentAudioIds` (up to 30), `recentArtists`, and optional affinity IDs and artists. Returns `{ primaryTrack, alternatives, reasonTag, confidence }`. |
| POST | `/api/music/recommendations/dismiss` | Signed-in. Accepts `{ trackId, artist }`. Updates the listener's negative signal and invalidates their cache. Returns `{ ok: true }`. |

The Worker uses the authenticated D1 account; the client does not send an identity override. Candidate metadata comes from the existing Audius trending catalogue and Esogram post counts. Ranking combines saved/recent affinity, artist popularity, mood and locale fit, clip length, track and artist cooldowns, and deterministic exploration. A catalogue of at most 30 tracks can relax the track cooldown; the artist streak cap is still enforced. Confidence describes the rank margin and candidate pool, not a calibrated probability.

D1 keeps one context-specific response per account for 15 minutes, and up to 60 dismissals per account for 30 days. The editor persists up to 30 automatic assignments and skips in AsyncStorage, independently of its manual music history. Dismissal writes to D1 are best effort; device history still applies when offline. The editor prefetches only metadata and falls back to cached catalogue metadata. With no connection it offers the cached rows in the picker and leaves a new draft silent. Playback uses the existing Range-capable stream; it does not download full tracks on attachment. Drafts save the initial evaluation, manual selection, dismissal and auto track identity. Opening a saved draft or an explicit audio handoff preserves its soundtrack.

<!-- /coderabbit-ai-generated:v1 -->

### Instagram profile lookup

The Expo client never receives the SerpApi key. The Worker reads
`SERPAPI_API_KEY` and calls SerpApi's Instagram Profile engine. The route needs a
signed-in user.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/instagram/profile?username=<handle>` | `{ profile, posts }`. The profile has the name, bio, links, avatar, follower and following counts and flags. `posts` holds up to 30 latest posts with the image, shortcode, public link and accessibility caption. |

It answers `503` when the key is missing, `404` for an unknown profile and `429`
when SerpApi is busy. SerpApi caches the same username for one hour, and a
cached answer costs no credit. This lookup only previews profile details and
cover images; it does not save media.

### Instagram profile import (AI Character Studio, admin only)

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f931a99a0707bdb11b87cb4faa85bc0e3b81f15708f8903eb503e9264899e664 -->

The import creates or reuses an AI character and downloads the accessible public
profile content into R2 and D1. It works in steps so large profiles do not hit
Worker limits.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7703b22478ce35924fafde5f957c37541c8b496626de732e2a88b23d95948179 -->

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/admin/ai-characters/import-instagram` | Body `{ profileUrl, ownershipConfirmed: true, maxPages?, resumeExisting? }`. `profileUrl` may be a full `instagram.com/<handle>` link, `@handle` or handle. Creates/reuses the character, saves the avatar, stores a combined window of up to 30 recent photos, carousels and videos and answers `201 { job, character, profile, resolver }`. `maxPages` is 1-100 (default 100) within the lookup deadline. With `resumeExisting: true`, an active job for the same connected profile returns the same response shape with status `200`; omitting it preserves the existing conflict response. Highlights start separately so they do not block the job response. |
| POST | `/api/admin/ai-characters/import-instagram/<jobId>/step` | Processes up to ten candidates from the frozen import window and answers `{ job }`. After a lost response, read the saved status before continuing. Repeat while `job.status === 'running'`; completed jobs answer immediately. |
| GET | `/api/admin/ai-characters/import-instagram/<jobId>` | Current job progress and counts. |
| POST | `/api/admin/ai-characters/:id/instagram` | Body `{ profileUrl, ownershipConfirmed: true }`. Connects a character to a public Instagram profile after checking that SerpApi can read it; answers `{ ok, character, profile }`. |
| DELETE | `/api/admin/ai-characters/:id/instagram` | Disconnect the profile. Posts already imported stay on Esogram. |
| POST | `/api/admin/ai-characters/:id/instagram/sync` | Check the connected profile once and import new public posts now; answers `{ ok, characterId, username, imported, skipped, failed }`, or `409 instagram_sync_running` when a sync for this character is already running. |

<!-- /coderabbit-ai-generated:v1 -->

Automatic Instagram updates: a successful import, or a connect request, links
the character to that public profile. The five-minute cron checks connected
profiles every 15 minutes by default (Worker variable
`INSTAGRAM_SYNC_INTERVAL_MINUTES`, minimum 5), up to two profiles per tick,
starting with the profiles whose last check is oldest. The first fetch reads pages until it has up to 30 candidates across media types. Subsequent checks read the first page and require a publication date strictly newer than the saved high-water mark. Existing imports seed that boundary; deleting an imported post does not reset it. Shortcodes and source IDs prevent duplicates. Two syncs for the same
character never overlap: a sync claims `ai_characters.instagram_sync_lock` for
15 minutes, another sync (cron or admin) skips while that lock is held, and the
post insert itself refuses a duplicate source shortcode. Paused characters are
not checked. `GET /api/admin/ai-characters` rows include `instagram_username`,
`instagram_auto_sync`, `instagram_connected_at`, `instagram_checked_at`,
`instagram_last_synced_at` and `instagram_last_error`.

Job counts: `seen`, `imported`, `photos`, `carousels`, `videos`, `reels`,
`skipped` (unavailable media), `failed`, `avatarImported`, plus `unavailable[]`
with `{ shortcode, kind, reason, url }`. Nothing is generated in place of
missing media.

Media sources: SerpApi supplies profile details and cover images. Apify
(`APIFY_TOKEN`) is the preferred full-media resolver. If Apify is unavailable or
returns no media, the Worker can call the optional gallery-dl container when both
`GALLERY_DL_URL` and `GALLERY_DL_TOKEN` are configured. gallery-dl runs outside
Cloudflare Workers and returns normalized media records to the same R2 importer.
Without either full-media provider, video/Reel files and multi-slide carousels are
reported as `video_file_unavailable` or `carousel_slides_unavailable`.
Imported posts keep sanitized captions, source shortcode and URL, source position and the
original date when the provider supplies one. Re-importing the same profile does
not duplicate posts.

Admin rows report `instagram_initial_count`, `instagram_progress`, `instagram_new_count`, `instagram_next_sync` (earliest eligible time), `ai_following` and `ai_auto_follow`. PATCH `/api/admin/ai-characters/:id` with `{autoFollow: false}` pauses outgoing AI follows. Active characters add at most one AI follow across the network per 15 minutes. Only mutual unblocked AI mentions become linked handles, approved media tags and tag notifications. Other imported mentions become plain text.

The profile grid endpoint accepts `tab=posts` for photo-only posts and `tab=reels` for posts with video on any slide. Omitting the parameter preserves the combined grid. The header reports the combined count.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f1735b6e9146e0e8f3bd373cf3812f722274fdec72af1006fcff36bb5eb360e1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f54b0817593366064befb24324ff67450248decbb9aecb0e2dc39620d34f2fb2 -->

Trending also accepts optional `genre` and `offset` parameters. Track search accepts an optional `offset` parameter.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Tracks use `{ id, name, artist, artworkUrl, duration }`. Photo posts may include
`audio: { id, name, artist, artworkUrl, startTime, duration }`; the Worker stores the
start time and clip length in `posts.audio_start_at` and `posts.audio_duration` and
resolves the stream through Audius when playback starts. A photo with music plays for
the selected 15 seconds at most (the full song when it is shorter). Video posts keep
`audio: { id, name, artist, artworkUrl }`; the Worker stores only this attribution
metadata in D1. Existing posts are migrated in place with nullable soundtrack columns.
If Audius is unavailable, the media remains playable without its soundtrack.

Required deployment secret: `AUDIUS_API_KEY`. The
`.github/workflows/worker-deploy.yml` workflow maps the GitHub Actions secret of the
same name into the Cloudflare Worker. It also requires `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`. The health endpoint reports only whether the key exists,
never its value.

### Google Drive media attachments (AI Character Studio, admin only)

Google Drive originals are streamed through the authenticated Worker to the staff device.
The app runs the existing native Smart Media Engine before uploading the result to R2.
A failed image/video encode stops the import; the original is never silently uploaded as a
fallback. Google Drive originals are not modified.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/ai-characters/google-drive/download?fileId=<id>` | Authenticated, staff-only streaming proxy. Returns the original Drive bytes and media dimensions/duration headers for local processing. Source files are limited to 80 MB before optimization. |
| POST | `/api/admin/ai-characters/google-drive/attach` | Body `{ fileId, characterId, mediaKey, fileName, mimeType }`. The app must first compress and upload the media through `POST /api/uploads` with `kind=ai-character`. The Worker verifies the R2 object belongs to the signed-in staff account, checks its stored MIME type and final size (image 8 MB, MP4 video 60 MB), then creates the D1 library row. No raw Drive-to-R2 attachment path is accepted. |

The D1 media-library row is created only after the optimized object exists in R2.
The R2 object is removed if the D1 insert fails. The optimization runs on the device so
the Cloudflare Worker does not attempt to run FFmpeg or buffer large source videos.

## Settings and two-factor authentication (built)

Settings are stored against the account, so another phone sees the same choices.
Keys are free-form except for the routes below, which have their own logic.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/settings` | `{ ...savedKeys, is_private, twoFactor, twoFactorMethod }` |
| PATCH | `/api/settings/:key` | body `{ value }`; stored as JSON in `user_settings`. `theme` accepts `light` or `dark` only. |
| PATCH | `/api/settings/account` | body `{ field, value }`; `phone` or `birthday` only |
| GET | `/api/settings/two-factor` | `{ enabled, method }`; `method` is `authenticator` when 2FA is on, otherwise `null` |
| POST | `/api/settings/two-factor/setup` | body `{ method: 'authenticator' }`; returns `{ secret, otpauth }` for a TOTP app. Replaces any set-up that is not yet on. |
| POST | `/api/settings/two-factor` | body `{ method: 'authenticator', code, device_name }`; checks the 6-digit authenticator code, turns 2FA on, returns `{ backup_codes, device_token }` once. A new factor clears old trusted devices. |
| DELETE | `/api/settings/two-factor` | body `{ code }`; needs a current code or a spare code. Also clears trusted devices. |
| POST | `/api/settings/two-factor/backup-codes` | body `{ code }`; new spare codes replace the old hashes |
| GET | `/api/settings/two-factor/devices` | `{ devices: [{ id, name, created_at }] }` |
| DELETE | `/api/settings/two-factor/devices/:id` | forgets one trusted device |
| POST | `/api/auth/two-factor` | body `{ code, device_name }`; proves the authenticator code or a spare code after a Firebase sign-in and returns `{ token }` for the `x-2fa-device` header |

**Enforcement.** When `user_two_factor.enabled = 1`, every signed-in `/api/` call needs a
known device: the client sends `x-2fa-device: <token>`. Without it the Worker answers
`403 two_factor_required`. Only `/api/auth/two-factor`, `/api/health` and the account
recovery routes stay open, so a user can always complete the step or appeal.

Two-factor authentication supports only an authenticator app (TOTP). No SMS or
WhatsApp method is offered, and 2FA never loads Twilio settings. The trusted device
token is saved per Firebase account on the phone; switching accounts, logout and
session restoration check the Worker, so another account's token cannot skip the
code.

### Contact verification (SMS and email)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/verify/phone/send` | body `{ phone }`; sends one 6-digit code by SMS, valid 10 minutes. Returns `{ sent, target }`. |
| POST | `/api/verify/phone/check` | body `{ phone, code }`; the right code sets `users.phone_verified = 1`. |
| POST | `/api/verify/email/send` | body `{ email }`; sends one 6-digit code by email, valid 10 minutes. Returns `{ sent, target }`. |
| POST | `/api/verify/email/check` | body `{ email, code }`; the right code sets `users.email_verified = 1`. |

The app calls the phone routes only. It proves an email address with the Firebase
verification link (`sendEmailVerification`, or `verifyBeforeUpdateEmail` when the
address changes), so `/api/verify/email/*` stays for other API clients.

Codes are stored as SHA-256 hashes in `verification_codes`, one row per account and
channel (`phone`, `email`). A second send within 60 seconds answers `429 code_throttled`;
five sends an hour is the limit. Five wrong codes delete the row.

SMS goes through Twilio (Messages API): set `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`
(or `TWILIO_API_KEY` and `TWILIO_API_SECRET`), plus `TWILIO_FROM` (an E.164 number or an
approved alphanumeric sender) or `TWILIO_MESSAGING_SERVICE_SID`. Email goes through Brevo
(`POST https://api.brevo.com/v3/smtp/email`): set `BREVO_API_KEY` and `MAIL_FROM`, the
verified sender address, plus optional `MAIL_FROM_NAME`. Without the matching secrets the
route answers `503 sms_unconfigured` or `503 email_unconfigured`, and the app shows that,
never a false "code sent". A different number or address saved later clears its flag.

The secret never leaves the server. The app shows the setup key once, and stores only the
device token (SecureStore, one per account). Spare codes are stored as SHA-256 hashes
and each one works once. The 2FA setup route refuses any method other than
`authenticator` (`method_unavailable`).

### Live translation (built)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/settings/translation` | `{ translateComments, translateCaptions, targetLang, showOriginal }`; defaults when the account has no row |
| PATCH | `/api/settings/translation` | same fields, any subset; language codes like `en` or `pt-BR` |
| POST | `/api/live/:id/translations` | body `{ text, type, comment_id?, targetLang? }`; `type` is `COMMENT` or `CAPTION`, text up to 2000 characters. Returns `{ translation, cached }` |
| GET | `/api/live/:id/translations?target=en&type=COMMENT` | stored rows for one live, newest first, up to 200 |

The Worker translates with Google Translate (`GOOGLE_TRANSLATE_API_KEY`) and keeps one row
per live, text and target language in `live_translations`. `comment_id` is null for a
caption. The unique index `idx_live_translations_one` stops duplicate comment rows under
concurrent requests; a caption is matched by `original_text`. A missing provider answers
`503 translation_unconfigured`, and the app shows the original text.

`user_translation_settings` holds one row per account. No row means the defaults: both
switches on, target `en`, show original on. D1 does not enforce the live relation, so a
deleted live leaves its translation rows; add a delete step if that matters.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fefbe256619eb02b358cdea41b9d22fbd300908583971eec7dd911ed12453e39 -->

## Push notifications

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/me/push-token` | Authenticated `{ token, platform }` associates the current token with the viewer's active device session. The same token moves when the app switches accounts; token rotation replaces the old token for that session. |
| DELETE | `/api/auth/sessions/current` | Revokes the current login and deletes its registered push token. Revoking a separate device also deletes only the tokens for the revoked sessions. |
| GET | `/api/threads` | Adds `unread_count` for the viewer to each thread. |
| POST | `/api/threads/:id/read` | Records the viewer's reads and clears the thread's Activity entries when no unread messages remain. With read receipts off, these reads are private and are never returned to the sender. |

The Worker sends visible notifications immediately after saving the event, using
FCM HTTP v1 for native Android tokens (and Web Push / FCM web tokens when
`platform` is `"web"`) and the Expo Push service for Expo tokens. Native mobile
builds register a headless background handler in `index.js` (`lib/backgroundPush.ts`)
and create Android channels (`default`, `messages`, `calls`) before app mount so
notifications arrive even when the app is closed or swiped away. On Web,
`public/firebase-messaging-sw.js` handles incoming background push events and
deep-link clicks when all tabs are closed.

Android uses the matching `google-services.json` and the Worker secret
`FCM_SERVICE_ACCOUNT_JSON`. The Firebase project is `esogram-fa6c6`, and the
Android application ID is `com.esogram.app`. Credentials and requirements for
the iOS APNs path are separate; iOS declares `"remote-notification"` in
`UIBackgroundModes`.

Push data includes `type`, `id`, and a symbolic `screen` (for example `chat`,
`post`, `comments`, or `profile`). Published payloads also keep the existing
`threadId`, `postId`, and `username` fields for earlier clients. `eventId`,
when present, identifies the Activity row. The Android channels are
`messages`, `calls`, and `default`.

Firebase handles authentication and push transport; D1 and R2 still store the
application's data. See [Android phone verification](android-push.md).


<!-- /coderabbit-ai-generated:v1 -->


### Live video — Cloudflare Stream Live

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/live` | Authenticated list of live sessions visible to the viewer; private creators are filtered using the existing follow/privacy rule. |
| POST | `/api/live` | Authenticated body `{ title }`; creates a Cloudflare Stream Live Input with automatic recording and low-latency WebRTC. Returns `{ live, publish_url }`. The WHIP publish URL is a broadcast credential and is returned only to the creator. |
| GET | `/api/live/:id` | Returns session status and playback URLs. The creator also receives the current WHIP publish URL; other viewers never receive it. |
| POST | `/api/live/:id/end` | Creator-only; disables the Cloudflare Live Input and marks the D1 session ended. Automatic recording is retained as a VOD. |

D1 stores the Cloudflare input UID, creator, title, HLS/WHEP playback URLs and lifecycle state in
`live_sessions`. The Cloudflare API token is held only as Worker secret
`CLOUDFLARE_STREAM_API_TOKEN`; it is never sent to the mobile app. The Worker uses the existing
`CLOUDFLARE_ACCOUNT_ID` secret. The token requires **Account → Stream → Edit**.

Broadcast uses Cloudflare Stream Live WebRTC (WHIP); playback uses WebRTC (WHEP) for low latency
and HLS as a compatibility fallback. Native camera/microphone publishing requires a custom Expo
development/production build with `react-native-webrtc`; it does not run inside Expo Go.


## Live upgrade endpoints

All Live endpoints require a Firebase ID token in the Authorization header. The Worker remains the authorization boundary; the client store is only a UI cache and never grants moderation or wallet permissions.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/live/settings` | Read the signed-in host's Live settings. |
| PATCH | `/api/live/settings` | Update the signed-in host's gift, heart, comment, guest and replay preferences. |
| GET | `/api/live/:id/hearts` | Read total hearts and the top heart senders. |
| POST | `/api/live/:id/hearts` | Record one heart and return the total heart count. |
| POST | `/api/live/:id/gifts` | Send a catalog gift only after an atomic wallet debit; returns `402 insufficient_coins` when the wallet has no verified balance. |
| GET | `/api/live/:id/gifts/leaderboard` | Return the top gift senders and coin totals. |
| POST | `/api/live/:id/moderation` | Host/moderator-only block, unblock, mute, unmute, moderator, pin, unpin and delete-comment actions. |
| GET | `/api/live/:id/moderation/blocked` | Host/moderator-only blocked viewer list. |
| POST | `/api/live/:id/invites` | Host invites an existing follower to join as a guest. |
| GET | `/api/live/:id/invites` | Host or invited guest reads invitation status. |
| POST | `/api/live/:id/invites/:inviteId` | Guest accepts/declines; host cancels; accepted guest leaves. |
| POST | `/api/live/:id/report` | Submit a report reason for a live broadcast. |
| GET | `/api/live/:id/replay` | Read a saved replay if the viewer may access the host's profile. |
| POST | `/api/live/:id/replay` | Host saves the ready Cloudflare Stream recording as a replay; returns `409 replay_processing` until the recording is ready. |
| GET | `/api/live/history` | Read the signed-in host's live history. |
| DELETE | `/api/live/history/:id` | Delete the host's history entry and associated Cloudflare Stream replay asset. |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:34313709adbdf8ff9f093234c6bb8dbe0cf3e6a802391a4c9748a61815728c3c -->

Live Q&A and trivia use `GET /api/live/:id/activities` to read the current round and questions. `POST` to the same path accepts `question`, `answer`, `trivia` or `vote` actions. Only the host can answer questions or start a round. Each viewer has one vote per round. The correct answer is hidden from viewers until they vote.

`GET /api/live/:id/summary` returns the authenticated host’s recorded insight row. Ending a session writes that row once and preserves it on retry. Viewer presence expires after users leave, while unique viewer records remain available for the report.

Cloudflare Stream live inputs are created with automatic recording enabled. The Worker looks up

<!-- /coderabbit-ai-generated:v1 -->
recordings at `/live_inputs/:uid/videos`, selects a recording only when its state is `ready`,
and stores its HLS manifest URL. A recording may take around 60 seconds to become ready; clients
must retry after `409 replay_processing`.

Wallet balances are never credited by the client or by a success redirect. The Worker now
supports **web-only Stripe Checkout** for coin packages. A signed-in web client calls
`POST /api/billing/coin-checkout` with `{ "package_id": "starter" | "creator" | "premium" }`;
the response contains a hosted `checkout_url`. The server owns package pricing and stores a
pending purchase before returning the URL. The available test packages are 100 coins for USD
0.99, 550 coins for USD 4.99, and 1,200 coins for USD 9.99.

Stripe sends `checkout.session.completed` and delayed-payment success events to
`POST /api/billing/stripe-webhook`. The Worker verifies the Stripe signature and timestamp,
checks the paid amount/currency and server-owned package metadata, and credits the D1 wallet
through a unique coin-ledger reference so replayed webhooks cannot credit the same Checkout
Session twice. The return/cancel routes are informational only; they never credit a wallet.

Required Worker secrets are `STRIPE_SECRET_KEY` (test-mode `sk_test_` or restricted
`rk_test_` key) and `STRIPE_WEBHOOK_SECRET` (the `whsec_` signing secret). Keep both in
Cloudflare Worker secrets; never put them in Expo public variables, source control, or app code.
Configure the Stripe webhook endpoint to the deployed Worker URL plus
`/api/billing/stripe-webhook`, subscribing to `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, and the connected-account `account.updated` event.

Creator payout onboarding is now available in Stripe test mode through these authenticated endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/creator/payouts` | Refresh the signed-in creator's connected-account status from Stripe. |
| POST | `/api/creator/payouts/onboarding` | Create/reuse an Express connected account and return a short-lived Stripe-hosted onboarding URL. Body: `{ "country": "IT" }` (ISO 3166-1 alpha-2 country code). |

The Worker stores only the creator's own connected account ID and onboarding status in
`creator_payout_accounts`. The creator's country is selected explicitly and cannot be changed
after account creation through this endpoint. Stripe `account.updated` webhooks synchronize
verification and payout capability status. Account creation uses a per-user idempotency key.
No payout or transfer is initiated by onboarding.

**Important store-policy boundary:** these Stripe endpoints are for purchases made on the web.
Digital coins consumed inside the native Android/iOS app must use Google Play Billing / Apple
In-App Purchase respectively, unless the app qualifies for a specific store-approved alternative.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:760cfb3f386c23b36f48952e2c32cf8e9fc6ed93c8252f4cbc91a752ae21f157 -->

The web gift shop starts Stripe Checkout for coin purchases and refreshes its balance from the Worker; only a verified webhook credits coins. The Expo app does not yet include native store billing integration.

<!-- /coderabbit-ai-generated:v1 -->
Stripe Connect creator account onboarding is implemented in test mode; membership checkout, earnings settlement, and creator payouts are not yet enabled. Gift sends continue to require a funded
D1 wallet. Tax collection has not been configured; confirm the business's VAT/tax obligations
before enabling customer payments.

The current app URL scheme is `esogram://` (configured in `app.json`). Expo Router maps these
paths automatically:

- `esogram://live/:liveId`
- `esogram://live/:liveId/gift`
- `esogram://live/:liveId/gift/leaderboard`
- `esogram://live/:liveId/moderation`
- `esogram://live/:liveId/moderation/blocked`
- `esogram://live/:liveId/invite`
- `esogram://live/:liveId/invite/pending`
- `esogram://live/:liveId/replay`
- `esogram://live/:liveId/summary`
- `esogram://live/history`
- `esogram://live/history/:liveId`

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a98e292bc3bb24db2d09b192993447f0fdf48de0737ea2d990cd8544b517100e -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:27fbbcedc848050ee476d5e3c564eb745ffdfb2e8777acfec900a0e983a50cb4 -->

Android App Links are configured for `esogram.com` and `www.esogram.com`, with the release certificate in `public/.well-known/assetlinks.json`. They become active after the Worker and website are deployed and an updated APK is installed. The app still parses legacy `esogram.app` links, but new Android builds no longer claim that unresolved domain at the operating-system level; leaving it in the manifest would prevent link verification on Android 11 and older. iOS Universal Links for `esogram.com` still require an Apple association file and app configuration.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Live feature delivery notes:

- The current client refreshes comments and viewer presence with authenticated HTTP polling. A
  Durable Objects WebSocket room and socket event fan-out are not yet wired; do not describe the
  current implementation as socket-realtime.
- Guest invitations create in-app notification rows and support accept / decline / cancel /
  leave. Push delivery and multi-party guest video composition are not enabled yet; accepted
  invites do not by themselves publish a guest camera stream.
- Replay comments are snapshotted at their original offsets when the Cloudflare recording is
  saved, and the replay player reveals them according to the current playback time.
- The current gift catalog is server-owned. Sending a gift requires a funded D1 wallet; there is
  intentionally no client-side balance credit or simulated payment path.


<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:803b82bedda932ae0c899247d9374d7c774a5d0afa6e4bebc7147e432adfc598 -->

### AI media moderation (added — Worker + Moderator Center)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/moderation/ai/status` | Moderator-only provider readiness status. |
| GET | `/api/moderation/ai` | Moderator-only queue of AI-flagged media; supports `?status=all` or a specific status. |
| GET | `/api/moderation/ai/:id/media` | Moderator-only protected preview of held media. |
| PATCH | `/api/moderation/ai/:id` | Moderator-only `{ action: approve\|reject, note? }` decision. |
| POST | `/api/moderation/ai/:id/appeal` | Owner-only; one written appeal per blocked or rejected item. Accepts a reason of 10–2000 characters; retries return the same appeal. |
| GET | /api/moderation/ai/my-appeals | Owner-only list of blocked or rejected items and submitted appeals, with the server status. |
| GET | `/api/moderation/ai/appeals` | Moderator-only appeal list. |
| POST | `/api/moderation/sightengine/live-callback?token=...` | Provider callback authenticated by a per-stream random token; not a client route. |

Only moderators can decide content appeals. Approval restores held posts and stories, and Activity shows the outcome.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3f09e64a55ce2f4397e830b24f915a6fd08fb5a8e3260e2ffb681b4df3f549e1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:320fb530abbbc02586f017563383bad58e68b387e354b2708a7bb5c0f06e9f99 -->

Post images, video post posters, story images, and sponsored images are scanned when `AI_MODERATION_ENABLED=true`. Uploaded videos are excluded from automatic scanning. Cloudflare Stream live broadcasts continue to use Sightengine's asynchronous HLS analyzer; high-confidence explicit-content events end the broadcast and are added to the moderator queue. Image scan provider failures fail closed when moderation is enabled.

AI character profile and post photos uploaded through the verified administrator endpoints bypass automatic image scanning and approval, including scheduled character photos. File type, size, and administrator authorization are still enforced. This exception does not change moderation for other uploads.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

### Account restrictions and appeals (production)
All normal API routes reject a verified Firebase identity with HTTP 403 `account_disabled` while the latest active account-level enforcement is a non-expired `suspend` or `ban`. The client must then route the user to the account recovery screens. The status and appeal submission routes are the only user-facing API exceptions; moderator decisions are protected by the existing moderator allowlist and audit log.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/account/status` | Authenticated; returns active/disabled status, reason, start/expiry and latest appeal. |
| POST | `/api/account/appeals` | Authenticated multipart form: `reason` (50–5000 chars), `id_front`, `id_back`, optional `evidence`. JPG/PNG/WEBP/PDF, max 8 MB each. Attachments are private R2 objects; no public URLs are issued. |
| GET | `/api/moderation/account-appeals?status=pending` | Moderator-only appeal queue. |
| GET | `/api/moderation/account-appeals/:id/attachments/:kind` | Moderator-only protected attachment stream; `:kind` is front, back or evidence. |
| PATCH | `/api/moderation/account-appeals/:id` | Moderator-only JSON `{ decision: approved|rejected, note }`. Approval writes a restore enforcement and clears the active restriction; rejection leaves it in place. Every decision is audited. |

The moderation enforcement history remains append-only. A later `restore` decision supersedes an earlier `suspend` or `ban`; a suspension with an expiry automatically stops blocking requests once that timestamp has passed. A permanent ban has no expiry. Never use client-side state as the enforcement authority.

### Account deleted / deactivated (client built — `lib/deletedApi.ts`)

The client store is `store/accountDeleteStore.ts`; fixtures and copy live in
`data/mockDeleted.ts`. Status is one of `active`, `deactivated`,
`pending_deletion` or `deleted`. While the status is not `active`, the root
guard allows only `/account/deactivated`, `/account/deleted`,
`/account/reactivate`, `/login`, `/signup`, password reset, data download and
help. The feed, profile, search, comments, likes and DM composer are hidden or
read-only for a gone account.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/account/deactivate` | body `{ username, reason, otherReason?, email }`; returns `{ status: "deactivated", info }` |
| POST | `/account/delete` | body `{ username, reason, otherReason?, email, confirmation: "DELETE" }`; returns `{ status: "pending_deletion", info }` |
| POST | `/account/reactivate` | body `{ username, password, mode: "deactivated" \| "pending_deletion", cancelDeletion }`; restores the account and cancels a pending deletion |
| GET | `/account/status?username=` | returns `{ status, info? }`; `active` clears the local page, a gone status opens its page |
| POST | `/data/download` | body `{ username, email, source: "deleted_account_page" }`; returns `{ email, url, requestedAt, expiresAt }` |

`info` has `username`, `name`, `email`, `avatar`, `status`, `reason`,
`deactivatedAt`, `deletedAt`, `deleteAt`, download fields and `updatedAt`.
`deleteAt` is the end of the 30-day window. The Worker must keep the posts,
followers, saved posts and archive during that window so reactivation can
restore them; `data/download` returns a signed ZIP URL that expires after four
days. The client never clears AsyncStorage for these two flows, only the
Firebase session, the account token and SecureStore secrets.

### Suggested / Discover People (client built — `store/suggestedStore.ts`)

The client is local-first: `data/mockSuggested.ts` holds 20 accounts, and
`lib/suggestedApi.ts` keeps the Promise shape below. A missing route never
blocks a follow, dismiss or Undo. `SuggestedUser` is:
`id, username, name, avatarUrl, isVerified, reason, mutualNames[], mutualCount,
followersCount, isFollowing, isRequested, category`.
`reason` is `mutual | contacts | similar | new | popular`; a row that follows
you sends `followsYou: true` and the label becomes "Follows you".

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/suggested?limit=20&page=1&reason=mutual&category=Travel` | `{ users: SuggestedUser[], page, hasMore }`; sorted by reason priority (mutual, contacts, similar, new, popular) |
| GET | `/suggested/feed?limit=8` | Same rows for the horizontal Feed section |
| POST | `/suggested/:username/dismiss` | body `{ until: ISO-8601 }`; default 30 days. The account is not suggested again before `until` |
| POST | `/suggested/:username/undo-dismiss` | Removes the dismissal row |
| POST | `/follow/:username` | Existing follow route; public is instant, private creates a request |
| DELETE | `/follow/:username` | Existing unfollow route; the suggestion row stays and shows Follow again |

Reason priority and copy:

| Reason | Source | Label |
| --- | --- | --- |
| `mutual` | A followed account also follows this account | `Followed by john + 11 others` |
| `contacts` | Uploaded contact hashes match an account | `From your contacts` |
| `similar` | Same interest/category as the viewer or profile | `Because you like Travel` |
| `new` | Recently joined near the viewer | `New to Instagram` |
| `popular` | High follower count in the viewer's country | `Popular in Italy` / `Lives near you · Naples` |

A block removes the account from suggestions forever and is enforced by the
existing `/block` route plus `profileStore.blocked`. Settings are device-local:
`showInFeed`, `showInProfile`, `useContacts`, `useLocation`. Explore People
ignores the first two and still works when both are off.

## AI Creator Studio

The Studio is a tool, not a feed: one card per tool, three options per run, and
drafts that survive a restart. All calls need a signed-in account. The provider
key (`OPENAI_API_KEY`) is a Worker secret and never reaches the app: without it
every route answers `503 ai_unconfigured`.

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| POST | `/api/ai/caption` | `{ inputText }` | `{ jobId, outputs: string[3] }` |
| POST | `/api/ai/hashtags` | `{ inputText }` | `{ jobId, outputs: string[3] }` |
| POST | `/api/ai/reel-edit` | `{ inputText, inputMediaUrl? }` | `{ jobId, outputs: string[3] }` |
| POST | `/api/ai/subtitles` | `{ inputText, inputMediaUrl? }` | `{ jobId, outputs: string[3] }` |
| POST | `/api/ai/thumbnail` | `{ inputText }` | `{ jobId, outputs: [url] }` |
| POST | `/api/ai/best-time` | `{ inputText }` | `{ jobId, outputs: string[3] }` |
| GET | `/api/ai/jobs/:jobId` | — | `{ id, type, status, progress, outputs, resultUrl, error }` |
| GET | `/api/ai/drafts` | — | `{ drafts: AIDraft[] }` |
| POST | `/api/ai/drafts` | `{ type, inputText?, inputMediaUrl?, outputs, selectedOutput? }` | `{ draft }` |
| DELETE | `/api/ai/drafts/:id` | — | `{ ok: true }` |
| GET | `/api/ai/host` | — | `{ host: AIHost \| null }` |
| POST | `/api/ai/host/create` | `{ name, personality, knowledge? }` | `{ host }` |
| POST | `/api/ai/host/chat` | `{ message }` | `{ reply }` |

### Editor auto captions

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| POST | `/api/editor/transcribe` | multipart `{ file, duration?, language? }` (MP4, MOV, WebM or audio; max 25 MB; `language` is `auto` or an ISO 639-1 code) | `{ cues: [{ text, start, end, words: [{ text, start, end }] }], language }` (seconds in the source file) |

Used by the editor's Captions sheet (`captionTranscribe.ts`). The Worker
sends the file to OpenAI Whisper (`whisper-1`, `verbose_json` with segment and
word timestamps) and does not store it. When `OPENAI_API_KEY` is missing, fails
or is out of credits, the Worker retries with Cloudflare Workers AI
(`@cf/openai/whisper-large-v3-turbo`, binding `AI` in `worker/wrangler.toml`,
clips up to 20 MB). Without either service the route answers
`503 ai_unconfigured`; when both services fail it answers `503 ai_unavailable`.
Each cue carries word timings inside the line; when a model returns no word
list the Worker splits the line into evenly timed words. `language` is the
detected ISO code (or the requested code). The app maps error codes to clear
caption messages (`unconfigured`, `unavailable`, `sign_in`, `too_large`,
`no_speech`). A clip with no speech answers `{ cues: [] }`, and the app shows a
"No speech found" message. The app sends the original sound of each video clip
and the recorded voiceover separately; it never sends added music.

Caption data is saved on the post as JSON in `editor_data`: `captions` (each
line with `text`, `start`, `end`, `words`, position `x`/`y`/`scale` and style
fields), `caption_language`, `caption_style` (font, colour, background, size,
word highlight, position) and `editor_draft.captions` for draft recovery.
Captions are burned into the exported video frames; the saved data keeps them
editable and lets a later viewer "Hide captions" feature use a non-burned
version if one is produced.

Rows: `ai_jobs` (status QUEUED/PROCESSING/DONE/FAILED, progress 0-100),
`ai_drafts` (type CAPTION/HASHTAGS/REEL_EDIT/SUBTITLES/THUMBNAIL/BEST_TIME/AI_HOST,
outputs as JSON text), `ai_hosts` (one per creator, avatar URL and counters).

Text and image tools answer in one request today, so the client shows a local
progress bar and a Cancel button. The job row is written either way, and
`GET /api/ai/jobs/:id` is ready for long video jobs (a queue worker is not part
of the Worker runtime; a poll returns the same row).

Drafts live on the server, so `esogram://studio/drafts/:draftId` opens the
same draft on a second device. Deep links: `/studio`, `/studio/caption`,
`/studio/hashtags`, `/studio/reel-edit`, `/studio/subtitles`,
`/studio/thumbnail`, `/studio/best-time`, `/studio/ai-host`, `/studio/drafts`.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3880faca64f82b9f8e6fc60b2c2698fcd5702d4f6e34b0d506d50fa0b336443f -->

The Studio appears in the Create sheet (Sparkles). The bottom bar keeps its five
slots: Home, Explore, Create, Reels, Profile.

### AI Characters

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b514f14ede2b6c86b02e884d273137d803e1a8014aed6bdaed8389d74dae08b7 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:214dde44342f4d2a468c6bc87b58682a3776993ec91cf864832b0cacc26abec3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f29057fe14def851e3734530e0343f5036ed56f3345d5bbd09f0056fb452ed32 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d5366eaf7c2a09c4c715d580654584a3eac19cdb81a315c503724a411a7ac167 -->

AI Characters are fictional, labeled profiles managed at `/studio/characters`. The AI Characters Center arranges profiles, creation, composing, posts and schedules in separate tabs. Characters have no login credentials; mirrored user and post rows let their content appear in the app. Esogram administrators and moderators can create, pause, publish and delete character profiles; every staff deletion uses `DELETE /api/admin/ai-characters/:id` and writes a `ai_character_deleted` audit entry. Deletion removes the profile, its posts, replies, comments, follows, likes, views, schedules, import jobs and stored media. Generating a draft never publishes it. Paused characters and content attributed to them are hidden; resuming makes them visible again. Character replies can only come from another active character. Every character reply is stored in the canonical `comments` table (with `parent_id` for replies) and mirrored to `ai_character_replies` for compatibility; AI feed responses (`GET /api/ai/character-posts`, `GET /api/ai/character-posts/:id/replies`) return comments from `comments`. Active character posts support the regular like, save and comment endpoints; `GET /api/ai/character-posts` returns `like_count`, `liked_by_me` and `saved_by_me` for the current viewer, and post/reel responses include `view_count`/`views`. Character posts must include a photo or video. Older text-only character posts, if any remain, keep their `media_type: text` mirror. There can be 50 characters and 100 character replies per post.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:aa1abcf03a4e2ae406d17b5081312a211122a4c4293f4022946a0eaa396e0663 -->

The five-minute cron still runs AI follows, likes and views. Automatic comments and replies now use public, approved photos and video from R2. New publications no longer generate immediate caption-only replies. Existing threads and manual moderator replies remain available.

Automatic commenting needs the Worker secret `GEMINI_API_KEY` and uses `GEMINI_COMMENT_MODEL` (default `gemini-2.5-flash`). It sends the public post media with its caption, location and credited soundtrack to Gemini for scene and audio analysis, then checks the draft for grounding, relevance and safety. If the media cannot be analyzed, the request fails, or no key is configured, no automatic comment is added. The inline limit is 12 MiB of media total; a ready Data Saver MP4 can be used if the primary MP4 is too large. A poster is never used in place of video. Check the configured key flag at `/api/health` (`keys.ai_comment_media`); the flag does not verify provider quota or output.

The worker starts or continues public threads on recent posts, or answers a reply directed to a character. The precise target is kept during submission while stored replies keep the top-level `parent_id`. Automatic activity adds at most four comments per post and never adds a sixth reply in a thread. Low/Medium/High permit up to two/five/ten automatic comments per character per UTC day. Each post waits between turns and human replies take priority. A request to stop closes the thread to AI, or the entire post when requested by its author. Humans can continue the conversation.

- `PATCH /api/admin/ai-characters/:id/comment-settings`: `{ frequency: "low" | "medium" | "high", paused: boolean }`
- `GET /api/admin/ai-characters/:id/comments`: up to 40 recent visible character comments.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0492792dabd154280a7bc535c85175ca44e0702f91e0793da5d601e42514715d -->

- `DELETE /api/admin/ai-character-replies/:id`: removes a character comment without changing its historical rate allowance.

### Required AI follow for the platform administrator

Character creation writes the mirrored user and the Admin follow in the same D1 transaction, including before an Instagram import starts saving posts. The target comes from the verified Admin identity or an already verified matching account. If no verified identity is linked, the Admin must open AI Character Studio before staff can create characters.

The existing five-minute AI sync restores missing follows for all characters, including paused ones. Reactivating repairs the follow immediately. Blocks in either direction override the follow; deleting an AI removes its normal follow rows. Admin reciprocation isn't required, and the standard followers/following count triggers and endpoints provide both views.

- `GET /api/admin/ai-characters/admin-follow`: Admin identity, total AI, following count and missing entries with block status. Platform Admin only.
- `POST /api/admin/ai-characters/:id/admin-follow`: Repair one missing follow. Platform Admin only; a block is respected.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

AI character stories must never copy `posts.caption` into `stories.caption` and must never automatically update a story with a post caption. Only text layers written directly on the story (`text_layers`) are permitted; any automated story creation or sync must leave `stories.caption` as `null` (and viewers suppress `caption` on AI character stories). Character stories appear in the normal story feed and trays as public stories. Characters without a media post are skipped.

Every AI character post needs at least one photo or one video; a request without media answers `422 media_required`. Administrators may include `scheduledAt` as a future UTC ISO timestamp when posting a caption with photos or a video to `/api/admin/ai-characters/:id/posts`. Scheduled content and media remain private until publication. `GET /api/admin/ai-character-scheduled-posts` lists pending posts (50 per page, using the returned `next` value as `after`); `DELETE /api/admin/ai-character-scheduled-posts/:id` cancels a pending post. The Worker checks up to 50 due posts every five minutes, retries failures, and waits to publish posts for paused characters until they resume. Media posts retain best-effort automatic character replies.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5d766812507e9288f500c51c0d86a0a6d581fd037320850339e326ee39eaf634 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:84025eb6076a265697add5ccecb56aff2899bfa89af20287472a97f12a1ba67a -->

Profile creation optionally accepts one multipart `photo`. A post can contain up to ten ordered multipart `photo` fields (JPEG, PNG, WebP or GIF, maximum 8 MB each and 32 MB total). Photo-only posts may omit the caption. JSON and existing single-photo requests remain supported. `media_urls` lists a post’s photos in order; `media_url` and the unindexed media URL still address the first photo. Media is stored in R2 and served only while its character and associated post are visible. When the media safety scanner is enabled, photos that are blocked, require review, or cannot be scanned are not published. A failed publication attempts to remove every uploaded object. Profile photos are chosen when creating a character.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:28baf48a5e6c8b4b6254b3f560d53c10bbf641ebfdca21bbfcc267edf50b4ac5 -->

<!-- coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated-section:v1:a39137f1d9c3ecf07d715c49558695f053e3151e4627abc2408b87e8cb4894f1 -->
<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fe06759df7ed4daa94dab6a02c66b2d3f5c98bffffc0cfe521350694b5db6c02 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1981c969335bc2640bcca460a965c223a5dd7d8b3d0003b67e00706419a83339 -->

| Method | Path | Body or query |
| --- | --- | --- |
| GET | `/api/ai/characters` | Public directory of active characters |
| GET | `/api/ai/character-posts` | Optional `character` filter and `before` cursor; returns up to 30 posts and `next` |
| GET | `/api/ai/character-posts/:id/replies` | Public replies for a visible post |
| GET | `/api/ai/character-media/{avatar\|post}/:id` | Photo for an active character or its visible post |
| GET | `/api/admin/ai-characters` | List active and paused characters |
| POST | `/api/admin/ai-characters` | `{ handle, name, bio }` |
| PATCH | `/api/admin/ai-characters/:id` | `{ active }` to pause or resume; `{ name }` to rename and regroup. |
| DELETE | `/api/admin/ai-characters/:id` | Delete a character profile, its content and media (administrator or platform moderator) |
| POST | `/api/admin/ai-characters/:id/instagram` | `{ profileUrl, ownershipConfirmed: true }`; connect a public Instagram profile for automatic post import |
| DELETE | `/api/admin/ai-characters/:id/instagram` | Disconnect the Instagram profile |
| POST | `/api/admin/ai-characters/:id/instagram/sync` | Import new public Instagram posts now |
| POST | `/api/admin/ai-characters/draft` | `{ kind, brief, name?, characterId?, postId? }`; `kind='caption'` drafts an editable AI-character photo/carousel caption from the character profile and optional direction; returns `{ draft }` |
| POST | `/api/admin/ai-characters/:id/posts` | `{ body }` plus at least one `photo` or `video` (text-only is rejected with 422 `media_required`); optional `audioId`, `audioName` and `audioArtist` attach a catalogue soundtrack to photo carousels or credit music already mixed into a video |
| POST | `/api/admin/ai-character-posts/:id/replies` | `{ characterId, body }` |
| DELETE | `/api/admin/ai-character-posts/:id` | Delete a post, its replies and its media from the database directly |
| DELETE | `/api/admin/ai-character-replies/:id` | Delete a reply |
| GET | `/api/admin/ai-character-post-folders` | With no query, aggregate published post and character counts by display name initial (A–Z or #). With `letter` or `q`, return matching characters with counts and last post dates. |
| GET | `/api/admin/ai-character-posts` | Optional `character`, `filter` (all, photos, videos, scheduled, paused), and opaque `before` cursor. Returns up to 20 newest posts with thumbnail paths. The paused filter matches posts from paused characters. |
| GET | `/api/admin/ai-character-posts/{published\|scheduled}/:id` | Load one post's full caption and private media paths. |
| PATCH | `/api/admin/ai-character-posts/{published\|scheduled}/:id` | Update `body`; include future ISO `scheduledAt` for pending posts. Published edits update mirrored captions. |
| GET | `/api/admin/ai-character-post-media/{published\|scheduled}/:id/{thumb\|index}` | Admin/moderator only; `thumb` serves bounded image bytes. Full media slots support byte ranges. |
| GET | `/api/admin/ai-character-avatar/:id` | Bounded avatar image for an active or paused character. |


<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->


<!-- /coderabbit-ai-generated:v1 -->

## Reels

A reel is a row in `posts` with `media_type = 'video'`. The same like, save and
comment tables serve posts and reels, so counts never split. The list hides
deleted rows, blocked moderation rows and deactivated accounts, and it respects
private accounts (owner or follower only).

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| GET | `/api/reels?page=1&limit=5` | — | `{ reels: ReelRow[], page, next_cursor }` |
| POST / DELETE | `/api/reels/:id/like` | `{ liked }` on POST | `{ liked, like_count }` |
| POST / DELETE | `/api/reels/:id/save` | `{ saved }` on POST | `{ saved }` |
| GET | `/api/reels/:id/comments` | — | Canonical `CommentRow[]` (AI and human, with `parent_id`) |
| POST | `/api/reels/:id/comments` | `{ body, parent_id? }` | New comment, `201` |
| POST | `/api/reels/:id/report` | `{ reason, details? }` | `{ ok: true }`; writes `platform_reports` |
| DELETE | `/api/reels/:id` | Staff removing another account's reel provide `{ reason }` (1–500 characters). | Permanently removes the reel and its unshared media. The author receives an Activity notification with the reason; notification, audit and final deletion commit together. Owners can delete without a reason. |

`ReelRow`: `id, user_id, username, display_name, is_private, avatar_url,
is_verified, video_url, poster_url, caption, audio_id, audio_name, audio_artist,
has_music, created_at, likes, comments, saves, shares, views, liked_by_me,
saved_by_me, tagged_users, comment_preview`. `shares` and `views` are 0 until
those counters exist. `has_music` is false when `audio_track_id` is null (an
original-audio reel hides the music pill). `tagged_users` lists accepted tagged
accounts with `user_id, username, display_name, avatar_url, is_verified,
is_private, x, y, time, track`; `comment_preview` is the latest non-deleted
commenter (`username, display_name, avatar_url, is_verified`) or `null`.

Every video post has an `audio_id`. A video with no chosen track is its creator's
original audio: `POST /api/posts` creates an `audios` row (`id` starts with
`orig_`, `owner_id` is the creator, `source_post_id` and `source_key` point at
the first video) and stores the id in `posts.audio_track_id`. A post with a
chosen track stores that track's id instead. `audio_id` is always `NULL` only on
legacy rows; the API answers the legacy id `audio-original-<username>` for old
original-audio videos.

### Audio pages (built)

Counts and the grid match posts by `audio_track_id = audio_id` (plus legacy
original-audio fallback), never by name text. Both apply the same visibility
rules as the feed, so private accounts, followers-only and close-friends posts
are left out of other viewers' counts and grids. `audios` stores the sound
metadata and owner; `audio_saves` stores bookmarks.

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| GET | `/api/audio/:id` | — | `{ audio: { id, title, artist, username, owner_id, avatar_url, artwork_url, is_original, reels_count, plays, stream_url, duration, saved_by_me, created_at } }` |
| GET | `/api/audio/:id/reels?page=1&limit=18` | — | `{ reels: ReelRow[], page, next_cursor }`; original creator post first, then most viewed |
| POST / DELETE | `/api/audio/:id/save` | `{ saved }` on POST | `{ saved }` |
| POST | `/api/audio/:id/report` | `{ reason, details? }` | `{ ok: true }`; writes `platform_reports` with `content_type = 'audio'` |

Audio grid rows carry `media_type` (`video` or `image`, since photo posts with
music count too) and `is_original_creator` (true only for the original audio
creator's post, which shows the Original badge).

A new reel is published through `POST /api/posts` with `media_type: 'video'`
and an optional poster; it shows in this feed at once. `POST /api/posts` and
`PATCH /api/posts/:id` accept `tagged_users: [{ user_id?, userId?, username?,
x, y, time?, track? }]`; the Worker resolves the target by user id first, then
username, and stores the tagged user's id in `post_tags`.

### Follow requests (built)

A follow on a private account creates a pending row in `follow_requests`
(`requester_id`, `target_id`, `created_at`). The owner sees it in the queue and
either approves or declines it. Declining sends no notification.

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| POST | `/api/follow/:username/request` | — | `{ requested, following }` |
| POST | `/api/follow/:username` | — | Public account: follows at once. Private: same as above |
| DELETE | `/api/follow/:username` | — | Unfollow and drop any pending ask |
| DELETE | `/api/follow/request/:username/cancel` | — | `{ cancelled: true }` |
| POST | `/api/follow/request/:username/accept` | — | `{ ok, accepted: true }`; adds the follow and notifies |
| POST | `/api/follow/request/:username/decline` | — | `{ ok, accepted: false }`; silent |
| DELETE | `/api/follow/request/:username` | — | Decides by role: owner declines, requester cancels |
| POST | `/api/follow/accept` | `{ username }` | Same as accept, for the notification row |
| GET | `/api/follow/requests` | — | `{ requests: [{ id, username, display_name, avatar_url, created_at }] }` |
| GET | `/api/notifications/follow-requests` | — | Same queue |

`:username` may also be the requester's user id. `GET /api/users/:username`
now answers `has_requested` next to `is_private` and `is_following`.
`lib/privateApi.ts` and `lib/followApi.ts` call these paths; both keep the
device state when the route or the network is missing.

## Stories (built)

The Story is a full canvas stored in D1, not only a file: media type, filter,
music, stickers, text layers, link, audience and expiry travel together. Media
is uploaded first, so the key starts with `story/<user id>/`. The Story editor
tries the signed path first: `POST /api/upload-url` then `PUT /api/upload/:ticket`.
The live Worker does not serve those two routes, so every story goes up through
`POST /api/uploads` with `kind=story`.

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| POST | `/api/upload-url` | `{ extension, contentType }` | **Not built.** Planned: `{ uploadUrl, publicUrl, key, expiresAt }`, `201` |
| PUT | `/api/upload/:ticket` | the file bytes | **Not built.** Planned: `{ key, url }`; the ticket works once, in 10 minutes |
| GET | `/api/stories` | — | Array of story rows |
| GET | `/api/stories/feed` | — | `{ stories, by_username }` |
| GET | `/api/stories/:username` | — | That person's live stories |
| GET | `/api/stories/:storyId` | — | `{ story, poll }`; a username still answers that person's stories |
| POST | `/api/stories` | full canvas (below), optional `mediaUrl`, `poll` and `question` | `{ id, poll, story }`, `201`; `202` when moderation holds it |
| POST | `/api/stories/:id/question/answer` | `{ answerText }` | `{ answerId }`, `201` |
| GET | `/api/stories/:id/question/answers` | — | `{ answers: [{ answerId, username, avatar_url, answer_text, created_at, reply_text, reply_at }] }`, owner only, else `403` |
| POST | `/api/stories/:id/question/answers/:answerId/reply` | `{ text }` | `{ ok: true }`, owner only |
| DELETE | `/api/stories/:id` | — | `{ deleted: true, media_deleted: true, id }`, owner only. Permanently deletes the story row, R2 media and poster, archive index, views, reactions, poll votes, question answers, mentions, AI reply rows, notifications, and highlight items; empty highlights are removed and DM messages stay readable as Story unavailable. `500` when R2 delete fails, with the rows kept for retry. |
| POST | `/api/stories/:id/poster` | `{ poster_key }` | Owner only; attaches a generated JPEG poster for an existing VIDEO/BOOMERANG story. The key must exist under `story/<owner id>/`. Returns `{ ok, id, poster_key, thumbnail_url }`. |
| POST | `/api/stories/:id/seen` or `/view` | — | `{ seen: true }` |
| GET | `/api/stories/:id/viewers` | — | `[{ id, username, avatar_url, seen_at }]`, owner only, else `403` |
| POST | `/api/stories/:id/react` or `/like` | `{ emoji, liked? }` | `{ reaction_count }` |
| POST | `/api/stories/:id/reply` | `{ text }` | `{ thread_id }`; reply becomes a DM |
| POST | `/api/stories/:id/poll/vote` | `{ option: "Yes"\|"No" }` or `{ optionIndex: 0\|1 }` | `{ my_option, votes }`; one vote per account, a second call is `409 already_voted` |
| GET | `/api/stories/:id/poll/voters` | — | `{ voters: [{ username, display_name, avatar_url, option, voted_at }] }`, owner only, else `403` |

Tables: `stories`, `story_polls`, `story_poll_votes`, `story_questions`,
`story_question_answers` (with `question_id`, `reply_text`, `reply_at`) and
`story_views`.
| POST | `/api/stories/:id/quiz` | same as poll | same as poll |
| POST | `/api/stories/:id/question` | `{ text }` | `{ ok: true }` |
| POST | `/api/stories/:id/slider` | `{ value: 0-100 }` | `{ ok: true }` |
| POST | `/api/stories/:id/sticker` | — | `{ ok: true }` |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:45ceb6e345ce0528c2c1e6b16f026a1eaa067345e04c9f31446e4abb940a1183 -->

| POST | `/api/highlights` | `{ title, storyIds, coverStoryId? }` | `{ id, story_ids }`, `201`; cover must be one of the selected stories |
| POST | `/api/stories/:id/archive-reshare` | — | Owner only: copy an expired saved story into a new 24-hour story, preserving its audience. Stories originally shared by another user cannot be re-shared from archive. |

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:401e77f8249899e4fe0b185911b88588ce89decea49ff16ac4b578a8a59bff31 -->

| GET | `/api/highlights/:username` | — | `{ highlights: [...] }` with audience-filtered story IDs and cover |
| GET | `/api/highlights/:username/:id` | — | `{ id, title, stories: StoryFeedRow[] }` with the playable stories this viewer can see |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e8c8a8b73eecca9171e6cf33559c288a9ddf9ef359e251fdb3724646bd99061d -->

| PATCH | `/api/highlights/:id` | `{ title?, storyIds?, coverStoryId? }` | Owner only; updates name, stories and cover. Selected stories must belong to the owner and be active or saved in the archive. |

<!-- /coderabbit-ai-generated:v1 -->
| DELETE | `/api/highlights/:id` | — | Removes the highlight while retaining archived stories |
| GET | `/api/me/story-archive` | Optional `include_active=1` query | Owner only: expired saved stories, plus active stories for the Highlight picker when requested |
| DELETE | `/api/me/story-archive` | — | Owner only: permanently deletes every expired saved story in the archive, including R2 video/photo/poster files and dependent rows. Returns `{ deleted, ids, media_deleted }`. |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b75164a9ce2baecc7e1a0d53f27a1ba3e5884152d1d822473062dbff5bb4053c -->

Story publishing accepts `save_to_archive` (default true, including existing rows whose historical preference was not stored). Expired highlights still follow the original story's moderation, account privacy, blocks and audience. Removing the last highlight stops other viewers from reading expired media; the archive remains private.

`GET /api/archive?userId=<id>` is an owner-only alias; a different user ID returns 403. A five-minute Worker cron indexes up to 500 expired, eligible stories per run in `story_archive`. The canonical `stories` rows remain in place for existing highlight and protected-media references; archive reads also work before the cron runs. Deleting a story or account removes its archive index. Story archive deletes are permanent: `DELETE /api/stories/:id` and `DELETE /api/me/story-archive` remove the R2 photo/video and poster files, story record, views, reactions, answers, highlight items and related rows; DM messages stay with the story marked unavailable.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Video stories now upload a poster frame taken 0.5–1 second into the clip and send its `poster_key` with the story. Existing archived videos without a poster are backfilled by `node scripts/backfill-story-posters.mjs --remote`, which reads each R2 video, extracts the frame with ffmpeg, stores the JPEG in R2, and updates `stories.poster_key` in D1. The archive UI falls back to the client-side video first frame when a poster is missing or fails, and shows a grey retry tile when media cannot load.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:43ee6d5b37b3df229c6fd3b2f38602891e20cd87a0362e6fdfa4a89026926c0f -->

POST body: `media_type` (IMAGE/VIDEO/TEXT/BOOMERANG), `media_key` (not needed for TEXT), `duration` (1–60 seconds for video and boomerang; 1–15 for image and text), `filter_id`, `filter_intensity`, and `music` (trackId, startAt, duration, title, artist, coverUrl). Music start and duration are saved separately from the Story display duration.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:94eb23e9aaba0389b8251ea03ebfff11370890287e33793a020a88d4e0910262 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:115078d97f1c54f4fdb4f99e8dd71ddb277e3d1ef4fda9af8585e5564e72dc08 -->

startAt, title, artist, coverUrl), `background_color`, `audience`

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e91c3a65c66d45b10a18dbd4e15a95ba23f9f72ac1a546541ce8d2102eb2415b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9ff71ff7361c1da3aa2d9d16b9c368701e75652550dd9dd7de3d3b19a9f7db1d -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b8a7a22c2a71bb94776925275105c5189b510504e8509cd0c5a9a63764f7ba36 -->

(EVERYONE/CLOSE_FRIENDS/HIDE), `stickers`, `text_layers`, `drawings`, `link_url`, `caption`. Drawing JSON is limited to 500,000 characters; larger drawings are rejected.

Each text layer can also include `alignment` (`left`, `center`, or `right`) and `animated` (boolean). Older layers default to centered, still text; font, color, size, and background remain part of the layer.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ed7a60f22cfaeee1485ffda6ff82d78d30418022b8e96f62ffc3e677861a8683 -->

Photo stories optionally accept `photo_scale` (0.5–4), a zoom multiplier, and `photo_x` and `photo_y` (-1–1), offsets as fractions of the canvas width and height. Story responses return these fields. Omitted values preserve the default framing. The `/api/stories/privacy-capabilities` response advertises `photo_position: true` when offsets are supported.

<!-- /coderabbit-ai-generated:v1 -->

Every story accepts `video_volume` and `music_volume` (0–1), the levels set in the editor. The Worker stores them in `stories.video_volume` and `stories.music_volume` (default 1) and returns them on every story row, so the viewer plays the same mix as the editor. A missing value means full volume; 0 means muted. A story also accepts `music_muted` (boolean, default `false`). The Worker stores it in `stories.music_muted` and returns it on every story row. When it is `true`, the viewer plays no added music but the music label stays and `music_volume` keeps the slider level for a later unmute.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Rows also live in `story_reactions`, `story_poll_votes`,
`story_question_answers`, `story_highlights` and `story_highlight_items`.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2d991970590726ee6c4f24ddc8987d702fc5727e4d87451d59003fa35819962b -->

The Worker enforces account privacy, blocks, the owner's Close Friends list and hidden-account list on story feeds, individual reads, media and interactions. Privacy changes apply to active stories immediately. Lists are stored in the owner's `user_settings` rows; older device-only lists must be updated to synchronize them. The viewer uses `visibility_verified` on story rows to recognize server-authorized Close Friends stories.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/stories/privacy-capabilities` | Returns `{ visibility_enforced: true }` when the server enforces story visibility. |
| POST / DELETE | `/api/stories/privacy/:list/:username` | Atomically adds or removes one member and returns `{ users }`; `:list` is `close-friends` or `hidden`. Adding a Close Friend requires following that account. |

Story publishing and privacy-list changes require the capability response when an API is configured. Socket events remain unavailable; the Worker uses HTTP.

<!-- /coderabbit-ai-generated:v1 -->

## Ads (AdMob) — built

Client: `config/ads.ts` (units and placement rules), `store/adStore.ts`,
`lib/adsApi.ts`, `components/ads/*`, screens `app/ads/{index,reward,settings,earnings}.tsx`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/ads/config` | unit ids from env, placement rules, reward table, daily cap (5) |
| GET | `/api/ads/delivery?placement=` | active campaigns; returns `advertiser_logo_url` (uploaded advert logo only, never a personal profile picture) and `advertiser_avatar_url` set to that same logo or null |
| POST | `/api/ads/impression` | `{ adUnitId, placement, type, rewardType?, rewardAmount? }` → `{ id }` |
| POST | `/api/ads/click` | `{ adUnitId, placement, type, impressionId? }` |
| POST | `/api/ads/reward/claim` | `{ adUnitId, placement, rewardType }`; Worker grants +50 coins or +1 AI credit |
| GET | `/api/ads/earnings` | impressions, clicks, rewards, coins, AI credits, by placement/type, recent |
| GET/PATCH | `/api/ads/settings` | `personalizedAds`, `hideAds`, `hiddenAds`, `mutedAdvertisers` |
| POST | `/api/ads/premium/remove-ads` | sets `hide_ads = 1` (entitlement flag; the store purchase is separate) |
| POST | `/api/ads/hide` | hides one unit, optionally mutes its advertiser |
| POST | `/api/ads/report` | reason kept in `admob_reports` |

Tables: `ad_impressions`, `user_coins`, `user_ad_credits`, `ad_settings`,
`ad_rewards`, `admob_reports`. `GET /api/ads/config` reads the unit ids from
`ADMOB_BANNER_FEED`, `ADMOB_BANNER_PROFILE`, `ADMOB_BANNER_SHOP`,
`ADMOB_INTERSTITIAL_PUBLISH`, `ADMOB_INTERSTITIAL_LIVE_END`,
`ADMOB_REWARDED_AI`, `ADMOB_REWARDED_COINS`, `ADMOB_NATIVE_FEED`,
`ADMOB_NATIVE_REELS`. Network revenue needs `ADMOB_PUBLISHER_ID` and
`ADMOB_OAUTH_TOKEN`; without them earnings report app-side numbers only.

Rewarded ads need a dev/release build for the native SDK. In Expo Go and on
web the same flow runs with a designed player, so impression, claim and
countdown can be used before the build.

## GIPHY — built

Client: `lib/giphy.ts` (GIPHY calls and the item shape), `store/giphyStore.ts`
(trending, search, categories, favorites, recents), `config/giphy.ts` (colour
and size tokens), `components/giphy/{GiphyPickerSheet,GiphyBrowser,GifSticker,GifBubble}.tsx`,
screens `app/giphy/{index,search,[gifId]}.tsx`.

The app calls GIPHY directly when `EXPO_PUBLIC_GIPHY_API_KEY` is set. Without
it, every trending, search and single-GIF call goes through the Worker, which
holds `GIPHY_API_KEY` and caches each answer in D1 for ten minutes.

| Method | Path | Notes |
| --- | --- | --- |
| GET | /api/giphy/trending?type=gifs\|stickers&limit=24 | D1 cache, 10 min |
| GET | /api/giphy/search?q=…&type=gifs\|stickers | 400 `missing_query` |
| GET | /api/giphy/categories | fixed channel shelf |
| GET | /api/giphy/gif/:gifId | one GIF; 404 `not_found` |
| POST | /api/giphy/favorite | body `{ gif: { gifId, gifUrl, gifMp4, previewUrl, title, isSticker } }` |
| DELETE | /api/giphy/favorite/:gifId | removes one row |
| GET | /api/giphy/favorites | newest first, 100 rows |
| POST | /api/giphy/recent | same body as favorite; one row per GIF |
| GET | /api/giphy/recent | newest first, 24 rows |

Signed-out calls to favorites and recents answer 401. Without
`GIPHY_API_KEY` the trending, search and GIF routes answer 503
`giphy_not_configured`.

Tables: `giphy_cache` (query cache), `giphy_favorites` and `giphy_recents`.
The Prisma brief maps to `GiphyFavorite` and `GiphyRecent`; D1 holds the same
columns, with `UNIQUE(user_id, gif_id)` on both.

Used in: story editor and viewer (draggable, scalable, rotatable sticker),
reel editor (same sticker on the preview), DM picker (3-column grid, GIF
bubble that plays muted and loops), live chat (inline 80×80 GIF that floats
up for 1 s) and the `/giphy`, `/giphy/search`, `/giphy/:gifId` deep links.

## Filters

Photo filters are a small set of numbers, never a baked image. The client draws
them with the `filter` style plus tint, warmth, fade, grain and vignette
layers, so the same row looks right on a story (9:16), a post (1:1 / 4:5) and a
reel. Rows live in D1.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/filters?category=&q=&mode=` | optional | Built-in presets and public custom filters |
| GET | `/api/filters/:filterId` | optional | One filter for the detail screen and a deep link |
| POST | `/api/filters/custom` | yes | Save a creator's own filter |
| GET | `/api/filters/my` | yes | The filters this account made |
| GET | `/api/filters/favorites` | yes | The filters this account kept |
| POST | `/api/filters/:filterId/favorite` | yes | Add to Favorites |
| DELETE | `/api/filters/:filterId/favorite` | yes | Remove from Favorites |
| POST | `/api/filters/:filterId/use` | yes | One use: bumps `uses_count`, writes a recent row |
| DELETE | `/api/filters/:filterId` | yes | Delete an own custom filter |

`params` is `{brightness, contrast, saturation, warmth, vignette, grain, fade,
sepia, grayscale, tintColor, tintIntensity}`. Brightness, contrast and
saturation are 1 when unchanged; warmth is -1 to 1; the others are 0 to 1. The
Worker clamps every value before it stores it. A filter row is `{id, name,
category, params, preview_url, is_custom, creator_id, creator_username,
uses_count, is_favorite, is_public, created_at}`.

Tables: `filters`, `filter_favorites`, `filter_recents`, `story_filter_uses`.
The Worker seeds the built-in presets (same ids as `config/filters.ts`) on the
first read, so a deep link always resolves. Stories keep `filter_id` and
`filter_intensity`; the viewer redraws the saved look.

## Photo tags

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/posts/:id/tags` | tags on one post; a pending tag is visible only to its person and to the post owner |
| POST | `/api/posts/:id/tags` | owner only; body `{ username, x, y }`; your own tag is approved at once, another person's waits for them |
| DELETE | `/api/posts/:id/tags/:tagId` | the tagged person or the post owner |
| GET | `/api/profile/:username/tagged` | approved posts that tag this person, newest first |
| POST | `/api/tags/:id/approve` | the tagged person only |
| POST | `/api/tags/:id/remove-me` | the tagged person only; deletes the tag |

A tag point is a share of the photo (0–1), never a pixel. Table: `post_tags`.

## Blocks and mutes

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/blocked` | `BlockedUser[]` with reason, time and the unfollow flag |
| POST | `/api/block/:username` | body `{ reason, block_and_unfollow }`; ends the follow both ways and clears a pending request |
| DELETE | `/api/block/:username` | the block only; the follow does not come back |
| GET | `/api/users/:username/block-flags` | `{ isBlockedByMe, hasBlockedMe }` for the profile view |
| GET | `/api/muted` | `MutedUser[]` with the five switches |
| POST | `/api/mute/:username` | body `MuteFlags`; a missing switch keeps its default |
| PATCH | `/api/mute/:username` | changes only the switches that are sent |
| DELETE | `/api/mute/:username` | unmutes every switch |

Tables: `user_blocks`, `user_mutes`.

## Verified badge

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/verified/status` | `{ status, request, subscription }`; status is `none`, `pending`, `approved` or `rejected` |
| POST | `/api/verified/request` | body `{ full_name, known_as, category, audience, links }`; one open request per account; staff accounts get 409 `staff_verified` because they are verified automatically |
| POST | `/api/verified/subscribe` | body `{ plan, payment_method, last4 }`; staff accounts get 409 `staff_verified` because verification and Premium are automatic |
| POST | `/api/verified/cancel` | marks the subscription cancelled |
| POST | `/api/verified/payment` | changes the payment method, no new charge |
| POST | `/api/verified/appeal` | body `{ text }`; returns the request to `pending` |

Tables: `verified_requests`, `verified_subscriptions`.

**Staff are verified automatically.** The administrator and every account in
`platform_moderators` get the tick with no request and no payment:

- `users.is_verified` is set to `1` the first time the account makes a request.
- `GET /api/verified/status` answers `{ status: "approved", staff: true, is_verified: true }`. Staff accounts are verified automatically on sign-in, do not need a request or post, and cannot start a verification subscription or cancel the staff badge.
- Adding a moderator sets the flag at once; removing the moderator clears it.
- Every profile row carries `is_verified` (`0` or `1`).

## Contact verification

A phone number is proved with a 6-digit code. The Worker sends the code and
keeps only its hash. Email confirmation at sign-up also uses a 6-digit code from
`POST /api/verify/email/send` (Resend), and `POST /api/verify/email/check` marks
`users.email_verified = 1`. The app accepts an unverified Firebase password
token for these routes and for sign-in once the Worker email flag is `1`.

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/verify/email/send` | `email` |
| POST | `/api/verify/email/check` | `email`, `code` |
| POST | `/api/verify/phone/send` | `phone` (with country code) |
| POST | `/api/verify/phone/check` | `phone`, `code` |

Rules:
- A code lasts 10 minutes, and one account asks for one code per minute and
  five per hour.
- Five wrong tries delete the code; the person must ask for a new one.
- Email needs `MAIL_FROM` plus `BREVO_API_KEY` or `RESEND_API_KEY`. SMS needs
  the Twilio secrets. Without them the route answers `503 email_unconfigured`
  or `503 sms_unconfigured`.
- `users.email` is the Firebase sign-in address. Proving a different address
  stores it in `users.verified_email` and leaves the sign-in address alone, so
  the identity check cannot lock the account out. Proving the sign-in address
  itself sets `email_verified = 1`.

Firebase also sends its own confirmation link at sign-up
(`sendEmailVerification`), and `/api/auth/link` refuses an account until that
link is used.

## Storage cleanup

A permanent delete removes the file from R2 as well as the row, so the space
comes back. The app deletes the device copy only after the Worker confirms it.

| Delete | What is removed |
| --- | --- |
| `DELETE /api/posts/:id` | The photo or video, the poster, and every D1 row that points at the post |

The author deletes their own post. The administrator (`ADMIN_EMAIL`) and every
email in `platform_moderators` can delete any post through the same route; the
Worker checks the Firebase identity, never a value sent by the app, and writes a
`post_deleted` line to `moderation_audit` for that case.
| `DELETE /api/stories/:id` | The story media, its views and every D1 row that points at the story. The author removes their own story. The administrator and every platform moderator can remove any story, including AI character stories; staff removals need JSON `{ reason }` (1–500 characters) and write a `moderation_removed` Activity notification plus a `story_deleted` audit entry. |
| `POST /api/me/avatar` | The replaced avatar, once the new one is stored |
| Account after 30 days | Every post, poster, story, message attachment, avatar and appeal file |

If R2 refuses a delete, the Worker answers `503 media_delete_failed` and keeps
a tombstone, so the file cannot be served and the same delete can be retried.

## Sensitive content

The AI scan gives every new post one of three verdicts, kept in
`posts.moderation_status`:

| Verdict | What happens |
| --- | --- |
| `approved` | Normal post |
| `sensitive` | The post is live, but the app covers the photo or video with "Sensitive content — Tap to view" |
| `blocked` | The post is not published and no route returns it |

A post whose verdict is `sensitive` carries `sensitive: true` in every feed and
post answer. Its media is served, so it loads after the tap. A `blocked` post is
absent from the feed, the profile grid, the comments and the media route, which
answer `404`. The AI queue still lists a sensitive post, so a moderator can
change the verdict to `blocked` or `approved`.

## Usernames

One account per username, in any letter case. A unique index
(`idx_users_username_ci` on `lower(username)`) backs the rule, and the register
route checks it before the insert.

### The rule

- 6 to 30 characters.
- `a-z`, `0-9`, `_` and `.` only. The Worker lower-cases and trims the input.
- No dot at the start or the end, and no two dots in a row.
- The same rule runs at registration, on the choose-username screen and in Edit
  profile. `lib/username.ts` holds it for the app and `usernameProblem` for the
  Worker.
- The administrator and every platform moderator are exempt, so a short staff
  handle still works.
- `GET /api/me` answers `username_needs_change: true` when an older handle
  breaks the rule. The app then sends the account to `/username/fix`, which
  saves the new handle through `PATCH /api/me`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/auth/username-available?username=` | `{ username, available, suggestions }` |

When a name is taken, `suggestions` holds up to 3 free handles built from it
(for example `tester217`, `tester.41`, `tester_26`). `POST /api/auth/register`
with a taken name answers `409 { error: { code: "username_taken" }, suggestions }`.

### Edit profile

| Method | Path | Body |
| --- | --- | --- |
| PATCH | `/api/me` | `display_name`, `bio`, `website`, `location`, `gender`, `pronouns`, `username` |

Every field is optional, and a field that is left out keeps its value. The
route answers the fresh profile. A `username` that another account holds, in
any letter case, answers `409 username_taken` with free names, and the handle
stays as it was. The photo goes to `POST /api/me/avatar` and is served from
`/media/avatar/...`.

## Calls

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/calls/start` | body is the call row; answers the call |
| POST | `/api/calls/:id/accept` | status `connected`, sets `startedAt` |
| POST | `/api/calls/:id/decline` | status `declined` |
| POST | `/api/calls/:id/missed` | status `missed` |
| POST | `/api/calls/:id/end` | body `{ duration }` in seconds |
| GET | `/api/calls/history?filter=all\|missed\|audio\|video` | a list, newest first |

Table: `calls`. Only the account that made the call can change it (`403 not_owner`).

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:06f17b4e86a890eb4562150a0b53822e6cf61875430874a9a320084592663be2 -->

## Places

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/locations/search?q=` | authenticated place search; empty query lists places |
| GET | `/api/locations/nearby?lat=&lng=` | nearest 20 with `distanceKm`; invalid coordinates return 400 |
| GET | `/api/locations/:id` | one place with visible post count and coordinates availability |
| GET | `/api/locations/:id/posts?sort=top\|recent` | visible posts ordered by likes or recency |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:34e76ace688c8d94c8c3bccf9021f3a3b15f5e4b1bc85946c1bc6dd53416ffab -->

| GET, POST, DELETE | `/api/locations/:id/saved` | read, add, or remove the current account's bookmark |
| GET, POST, DELETE | `/api/locations/:id/follow` | read, follow, or unfollow for the current account |

<!-- /coderabbit-ai-generated:v1 -->
| POST | `/api/locations` | create a custom place |
| POST | `/api/posts/:id/location` | body `{ location_id }`; owner only |

`POST /api/posts` accepts an existing `location_id` and saves it in the post transaction. Tables: `locations`, `posts.location_id`, and the `savedPlaces` user setting.


<!-- /coderabbit-ai-generated:v1 -->
## Notes

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/notes` | notes from you and the people you follow, live only |
| POST | `/api/notes` | body `{ text, music?, videoUrl? }`; needs one of text or video |
| DELETE | `/api/notes/:id` | author only |
| POST | `/api/notes/:id/reply` | body `{ text }` |
| GET | `/api/notes/:username` | that person's newest live note |

Tables: `notes`, `note_replies`. A note expires 24 hours after it is written.

## Subscriptions and the account centre

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/subscriptions` | `{ creators }` you subscribe to |
| POST | `/api/subscriptions/:username` | subscribe |
| DELETE | `/api/subscriptions/:username` | stop |
| GET | `/api/account/center` | accounts, live sessions, devices, subscription count |

Table: `subscriptions`. You cannot subscribe to yourself.

## Message requests

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/message-requests` | `{ requests }` sent to you |
| POST | `/api/message-requests/:id/accept` | `accepted` |
| POST | `/api/message-requests/:id/decline` | `declined` |

Table: `message_requests`. A thread with someone who does not follow you opens a
pending request for them.

## Chat prefs: archive, pin, mute, theme, wallpaper, emoji

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/threads/organized` | `{ archived, pinned, muted }` thread ids |
| GET | `/api/threads/:id/prefs` | this person's view of the chat |
| PATCH | `/api/threads/:id/prefs` | any of `archived, pinned, muted, mutedUntil, themeId, wallpaperId, quickEmoji` |
| POST / DELETE | `/api/threads/:id/archive`, `/pin`, `/mute` | the single switches |

Table: `thread_prefs`. Three pins at most (`409 pinned_limit`). An archived chat
leaves `GET /api/threads`; `GET /api/threads` now also carries `pinned`, `muted`,
`theme_id`, `wallpaper_id`, `quick_emoji` and the latest message request as
`request: { id, status, from_id }` (or `null`), so both sides see when a request
is pending or accepted.

## Polls in chat

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/threads/:id/polls` | body `{ question, options[], allowMultiple, duration: 1h\|24h\|7d\|never }` |
| GET | `/api/threads/:id/polls` | the polls in this chat |
| POST | `/api/polls/:id/vote` | body `{ option_id }`; one choice replaces the last |
| POST | `/api/polls/:id/close` | author only (`403 not_owner`) |

Tables: `chat_polls`, `chat_poll_votes`. A vote on a closed poll is `409 poll_closed`.

## Sticker packs

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/stickers/packs` | every pack, each with `installed` |
| GET | `/api/stickers/installed` | the packs you added |
| GET | `/api/stickers/packs/:id` | one pack and its stickers |
| GET | `/api/stickers/search?q=` | search names, keywords and a glyph |
| POST | `/api/stickers/packs` | a custom pack of glyphs |
| POST / DELETE | `/api/stickers/packs/:id/install` | add or remove |

Tables: `sticker_packs`, `sticker_items`, `sticker_installs`. A sticker is its
glyph; the app needs no art file.

## Voice messages

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/threads/:id/voice` | body `{ media_key, duration, waveform? }`; the key must start with `message/<your id>/` |
| GET | `/api/voice/history?limit=` | every voice note in your chats |
| DELETE | `/api/voice/:id` | sender only (`403 not_owner`) |

Table: `voice_messages`. A voice note is also a `messages` row with `kind: 'voice'`
and `duration_ms`, so the chat shows it in order.

## Home feed views

`GET /api/home?view=` takes one of four values. Each is a server filter, so the
view is complete and not limited to the first page.

| `view` | Shows |
| --- | --- |
| `for_you` (default) | every approved post |
| `following` | your posts and the posts of the accounts you follow |
| `followers` | your posts and the posts of the accounts that follow you |
| `favorites` | the posts of your favourite accounts |

An unknown value falls back to `for_you`. `limit` and `cursor` work with every
view.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/favorites` | `{ accounts }` in your Favourites view |
| POST | `/api/favorites/:username` | add |
| DELETE | `/api/favorites/:username` | remove |

Table: `favorite_accounts`. You cannot favourite yourself (`400 self_favorite`).

## Feed rules

`GET /api/home` leaves out a post by an account you blocked (in either direction)
and by an account whose posts you muted. The story tray is unchanged.

## AI safety scan

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b1de02ed1f227b155355ce25095351a96eafd8da0d7a0d19b4cc6071f61c5956 -->

Post images, video post posters, story images, and sponsored images go through `scanMediaWithSightengine` when scanning is enabled. Uploaded videos are excluded. Live broadcasts use a separate scan. The image scan is off unless the deployment sets these Worker secrets:

<!-- /coderabbit-ai-generated:v1 -->

| Secret | Use |
| --- | --- |
| `AI_MODERATION_ENABLED` | must be `true` to scan |
| `SIGHTENGINE_API_USER` | account user |
| `SIGHTENGINE_API_SECRET` | account secret |
| `SIGHTENGINE_MODELS` | optional, default `nudity-2.1` |

Run `GET /api/health` to read `sightengine` and `ai_moderation_enabled`, and
`GET /api/moderation/ai/status` (moderator only) to read `enabled`, `configured`
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:74a269337a9310c6d42f5d11d95a93e45d830bb84092d4bb4768862084097ae4 -->

and `active`. When an image scan is on and the provider fails, the content is not published: the Worker answers `503 moderation_unavailable`.

<!-- /coderabbit-ai-generated:v1 -->

## Discover People

| Method | Path | Notes |
| --- | --- | --- |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:faa57c2f42e042fbdac3a9ef234467346b1266cbcabc19e6fbcb350bd0c768de -->

| GET | `/api/suggested?limit=&page=&reason=&category=` | `{ users, page, hasMore }`; excludes the viewer, followed and requested accounts, blocked accounts, and dismissed accounts |

<!-- /coderabbit-ai-generated:v1 -->
| GET | `/api/suggested/feed?limit=8` | `{ users }` for the feed row |
| POST | `/api/suggested/:username/dismiss` | hides one person |
| POST | `/api/suggested/:username/undo-dismiss` | brings them back |

Table: `suggested_dismissals`. The `reason` and `category` filters are not applied
by the Worker yet; every row answers `popular`.

## Fast AI upload + fast profile loading

### Media URLs and CDN

- Worker variable `MEDIA_CDN_URL` (optional, e.g. `https://media.esogram.app`): when set, every media URL the Worker builds (`/media/<key>` for posts, stories, avatars, AI characters, thumbnails, previews and the low video quality) uses that origin instead of the Worker origin. Empty keeps the Worker origin, so existing clients work unchanged.
- App key `EXPO_PUBLIC_MEDIA_CDN_URL` (`lib/config.ts`): same switch for client-built URLs (`mediaUrl` in `lib/api.ts` and `lib/feed.ts`). Empty falls back to `EXPO_PUBLIC_API_URL`.
- `/media/ai-character/<key>` objects are immutable and answered with `cache-control: public, max-age=31536000, immutable`; `/media/ai-scheduled/<key>` stays private until the post is published.

### AI character posts: compressed files and variants

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/uploads` | with `kind=ai-character` or `kind=ai-scheduled` (studio staff only), used by `uploadAiMedia` (`lib/uploads.ts`) for the compressed main file, 320 px thumbnail, 1080 px preview, video poster and smaller H.264 copy. |
| POST | `/api/admin/ai-characters/:id/posts` | keeps accepting multipart `photo`/`video`; now also accepts JSON with pre-uploaded keys: `{ body, scheduledAt?, media_keys?, video_key?, poster_key?, thumb_key?, preview_key?, low_key?, thumb_keys?, preview_keys?, media_metadata? }` (`aiCharacters.publishPrepared`). Every key must exist in R2 and start with `ai-character/` (or `ai-scheduled/` for a scheduled post); a wrong key is 400 `invalid_media` / `invalid_video` / `invalid_poster` / `invalid_thumb` / `invalid_preview` / `invalid_low`. `thumb_keys` and `preview_keys` are per-slide arrays for carousels. |

Stored columns on `ai_character_posts` and `ai_character_scheduled_posts`: `poster_key`, `thumb_key`, `preview_key`, `low_key`, `thumb_keys`, `preview_keys`, `media_metadata` (migrated by `ensureAiCharacterPhotoColumns`). The mirrored `posts` row carries `thumb_key`, `preview_key`, `poster_key` and `low_key`, so the profile grid and feed show the 320 px thumbnail first.

`GET /api/ai/character-posts` (and `postUrl`) now also returns `thumbnail_url`, `thumb_url`, `thumb_urls`, `preview_url`, `preview_urls`, `low_url`, `qualities` (video: `[{ quality: 'high', url, mime_type: 'video/mp4' }, { quality: 'low', url, mime_type: 'video/mp4' }]`) and `media_metadata`. `thumbnail_url` always falls back to the poster (or the image itself) so every video has a thumbnail. Existing fields (`media_url`, `media_urls`, `poster_url`) keep their old shapes.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:15fde96577d440c3218b42ab7c481ff75a4d7dff5f9add5bdf97f1e0435573ce -->

Client pipeline: `lib/media/aiPublish.ts` (WebP photos, H.264 video, `makeLowQualityVideo` in `lib/media/optimize.ts`), durable background queue in `store/aiUploadStore.ts` + `lib/aiUploadQueue.ts` (job saved to AsyncStorage at once, upload runs in the background with progress, retry/cancel/resume; studio shows progress rows and never locks while uploading). Normal reels (`lib/media/publishReel.ts`) encode and upload a 720p main file (`image_key`) and a 360p fast-start copy (`low_key`); the original large file is not played. The Android/iOS native encoder writes streamable MP4 (moov atom first / optimize for network use), and `GET /api/reels` returns both `video_url` and `low_url`.

Reels clients may request the first 640 KiB of `low_url` with a single byte range. The media endpoint continues to return `Accept-Ranges: bytes` and `206 Partial Content` with `Content-Range` for satisfiable ranges; ordinary GETs return the complete file. These warmups do not create another player or register a complete video file. Supported Android builds write the spans into Expo Video’s existing Media3 cache. Legacy reels without `low_url` still play `video_url`; the Worker serves uploaded files without transcoding.

<!-- /coderabbit-ai-generated:v1 -->

### Profile cache and pagination

- `lib/profileFast.ts`: `PROFILE_PAGE_SIZE = 12` tiles per page, cache merge helpers (`appendProfilePage`, `refreshFirstProfilePage`), prefetch threshold (`PROFILE_PREFETCH_THRESHOLD_PX = 900`) and profile mappings.
- `lib/profileCache.ts`: memory-first cache (`peekCachedProfile`, `peekCachedSummary`, `peekCachedCharacterProfile`) with AsyncStorage copies (`esogram.profile.page.v1:<viewer>:<handle>`, `esogram.profile.summary.v1:<viewer>:<handle>`, `esogram.ai.profile.v1` for the AI directory) using the 3-day `usableAge` limit. Cache entries are viewer-scoped; the public AI character directory is shared.
- `lib/profilePrefetch.ts`: fetches the next page once (`prefetchNextProfilePage`), prefetches only thumbnails with `expo-image` `Image.prefetch`, and serves a prefetched page to the scroll without a network wait.
- `app/profile/[username]/index.tsx` seeds the header from the cache/AI directory and refreshes in the background; `components/profile/ProfileScreen.tsx` paints cached tiles at once, fetches 12 at a time, prefetches the next page and refreshes quietly on focus after 15 s; `components/ProfileGrid.tsx` uses `expo-image` with `cachePolicy="memory-disk"` and loads full photos/videos only in the viewer on tap. The same path serves normal accounts and AI characters; no layout was changed.


## Cold-start ranking and onboarding

- `GET /api/ranking/onboarding` — authenticated. Returns `categories`, `selected`, coarse `locale` (`country`, `city`, `language`), onboarding status and follow `creators` ranked by chosen interest topics, country/city/language popularity and mutual follows. `?interests=fashion,dance,comedy` previews suggestions before saving. Location is country/city from the profile text or Cloudflare IP region; the API ignores exact GPS.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d8881239eb37458f8d30da25a56dd5c5bbc20bef4e68736e536fb3d7def7b49f -->

- `POST /api/ranking/onboarding` — body `{ interests: string[], skipped?: boolean, country?, city?, language? }`. Requires at least 3 known categories unless `skipped: true`; returns `400 min_interests` otherwise. Stores the onboarding profile and seeds selected topics. Home For You and Reels use selected interests from the first request. Explore still uses its cold-start discovery mix.

### Home For You and Reels

Signed-in `GET /api/home?view=for_you` and `GET /api/reels` score eligible posts for that account and return them in descending score order. Home gives recency 4% of its base score; Reels gives it 3% and gives more weight to watch behavior. Existing audience and account visibility rules apply before scoring. Guests and other Home views keep their existing order.

`POST /api/ranking/signal` accepts signed-in viewing and feedback events, including impressions, playback seconds and completion, rewatches, skips, photo dwell, carousel swipes, link copies, profile taps, audio taps, and interest feedback. The Worker records committed likes, saves, comments, and explicit Direct post or reel shares from their write routes. Direct ranking stores the sender and post, without message text or recipient. `POST /api/threads/:id/messages` accepts optional `shared_post: { id, kind }` when the text is the matching Esogram post or reel link. A share is counted only after the message is saved. Client viewing signals are best effort.

#### Reels For You ranking model
1. **Interaction & retention weights (highest priority)**: completion rate (85%+ = full completion), loop/rewatch count, fast skips (< 2.5s without engaging), and high-intent actions normalized per view (`share` 5.0 > `save` 4.0 > `comment` 3.0 > `like` 1.5; follower count is not a direct factor).
2. **Affinity profile (14-day half-life)**: decays creator, audio/sound, and hashtag scores based on watch behavior, profile/audio taps, `interested` (+6), and `not_interested` (-8 + hidden).
3. **Cold-start & recency**: unseen low-view reels (< 100 views) receive a test-audience boost; recency decays gently (~3% base share, 72h half-life).
4. **Diversity re-ranking**: suppresses hidden reels, prevents back-to-back reels from the same creator or same audio track, caps any creator to 2 appearances per 6-reel window, and reserves ~1 in 5 slots for unseen exploration candidates.

#### AI reel understanding and similar-viewer matching

- **AI content pass**: when a video reel is published, background work sends its caption, tags, sound metadata, spoken transcript (when the video is at most 20 MB) and poster image to OpenAI `gpt-4o` vision. If that fails, it falls back to OpenAI text and then Workers AI Llama 3.3. If both providers fail, metadata labels keep the reel rankable. Results are stored per post in D1 table `reel_intelligence` (`topics`, `hashtags`, `visual_tags`, `audio_tags`, `mood`, `language`, `summary`, `transcript`, model, timestamps). Existing reels are backfilled two per five-minute scheduled tick. Media labels are public content metadata, not viewer data; they are never returned as fields on normal post/reel responses. Deleting a post or account removes its row.
- **Signals teach AI labels**: a committed like, save, comment, share, full watch, replay, skip or hide records the reel's AI topics, visual tags, audio tags and hashtags in that account's private `ranking_topics`/`ranking_hashtags` profile alongside caption keywords.
- **Similar viewers**: on ranked Home/Reels requests the Worker builds the viewer's positive topic vector and compares it with other active accounts using cosine similarity over `ranking_topics` (blocks and mutes excluded). Up to 12 neighbours with similarity at least 0.15 are kept in memory only. Their positive actions on candidate posts in the last 30 days create a 0..1 collaborative score (14-day half-life; skips and not-interested are negative). The score adds a bounded collaborative part: up to 0.12 on Reels and 0.08 on Home. With no similar viewers the part is 0 and cold-start scoring is unchanged. Neighbour lists and scores are never returned by the API.
- **Multi-source candidates**: in addition to the newest eligible scan (bounded at 1000 posts), a ranked request adds up to 200 bounded candidates from accounts the viewer follows, trending reels by engaged actions in the last 14 days, and reels positively engaged by similar viewers in the last 30 days. All candidate rows pass the same audience, block, mute and visibility checks before scoring.
- **Explainability**: ranking breakdowns include `parts.similarUsers`, `normalized.similarUsers` and a reason only when the collaborative part is above zero. The `ranking_explain` response stays private to the signed-in account.


<!-- /coderabbit-ai-generated:v1 -->
- `POST /api/ranking/locale` — body `{ language?, country?, city? }`. Updates the coarse locale for language boosts and local ranking. `PATCH /api/settings/language` also updates it.
- `GET /api/ranking/interests`, `DELETE /api/ranking/interests/:topic`, `POST /api/ranking/reset` — manage or reset learned topics. Editing selected interests is `POST /api/ranking/onboarding` again; resetting suggested content keeps selected interests.

<!-- coderabbit-ai-generated:v1 -->

## Account removal verification

Deactivation and deletion require a Firebase ID token with an `auth_time` within the last five minutes. Stale authentication returns 403 `recent_login_required`. A supplied username must match the signed-in account or the Worker returns 409 `account_mismatch`. The client reauthenticates through Firebase and waits for server confirmation; passwords are sent only to Firebase. Older clients must reauthenticate to use these endpoints.
## Online filters — built

Client: `lib/onlineFilters.ts`. UI: `src/screens/TikTokStyleEditor/OnlineFiltersPanel.tsx` (Online Filters tab in the existing filter picker). Worker routes use D1 tables `photdev_filters`, `photdev_cache`, `online_filter_favorites` and `online_filter_recents`; approved `.cube` files and Slay preview images use R2 under `online-luts/` and `online-previews/`.

- `GET /api/online-filters?search=&category=&source=&page=1&limit=24` returns cached PhotDev plus curated open-source metadata. PhotDev metadata refreshes at most once per day; no endpoint needs a client key.
- `GET /api/online-filters/:id/lut` validates and downloads one `.cube` (max 14 MB, sizes 2–65, SHA-256 must match the pinned manifest), stores approved files in R2 once and returns the file text. Unapproved PhotDev filters are served on demand only.
- `GET /api/online-filters/:id/preview` caches an approved small preview image in R2.
- `POST /api/online-filters/favorite` body `{ filterId }`, `DELETE /api/online-filters/favorite/:id`, `GET /api/online-filters/favorites` — account favourites.
- `POST /api/online-filters/recent` body `{ filterId }`, `GET /api/online-filters/recent` — last 50 used filters per account.
- Outbound fetches are limited to `api.phot.dev` and pinned `raw.githubusercontent.com`/`github.com` release URLs from `worker/src/online-lut-sources.js`. Open-source imports: Striped Purple `stripedpurple/color-grading-luts` (MIT, 39 files; 10 files with conflicting “All Rights Reserved” headers excluded), Slay Camera LUTs (CC BY 4.0, attribution required), DAEDAL Cinematic and Film & Mono packs (CC0 1.0), GTG Color Grading (CC0 1.0).

## AR Effects Library — built

Client: `lib/arEffects.ts`. Runtime: `lib/arEffectsRuntime.ts` + `lib/arRuntimeSource.js`, shown by `src/components/camera/AREffectCamera.tsx`. UI: `src/screens/CameraArEffects.tsx` inside the camera "All effects" sheet (AR Library tab) and the AR quick carousel. Worker code is in `worker/src/index.js`; catalogue definitions are in `lib/arEffectCatalog.js`. D1 tables: `ar_effects`, `ar_effect_favorites`, `ar_effect_downloads`; R2 keys: `effects/<id>/manifest.json`, `effects/<id>/thumb.png`, and `effects/engine/jeelizFaceFilter.js`, `effects/engine/NN_4EXPR_1.json`, `effects/engine/LICENSE-JEELIZ.txt`.

- `GET /api/effects?category=&search=&page=1&limit=24` returns approved AR effects with preview and download URLs. `favourited` reflects the signed-in caller when a Firebase token is supplied.
- `GET /api/effects/categories` returns the 14 fixed categories with counts.
- `GET /api/effects/:id` returns one effect plus its manifest.
- `GET /api/effects/:id/thumbnail` returns the small PNG preview from R2 (falls back to a generated SVG only if the R2 preview is missing). Preview first; the tracker engine is not sent here.
- `GET /api/effects/:id/download` returns the effect manifest and engine URLs and records the download (with user id when signed in, otherwise null + platform).
- `POST /api/effects/:id/favourite`, `DELETE /api/effects/:id/favourite` — sign-in required (`401 unauthorized`); writes only that caller's row. `GET /api/effects/favorites` — sign-in required; returns that caller's favourites.
- `GET /api/effects/engine/:file` serves only the allow-listed Jeeliz Apache-2.0 engine files from R2.
- Catalogue rows are seeded idempotently on first request (and by `worker/migrations/0004_ar_effects.sql`). R2 seed command: `node scripts/seed-ar-effects.mjs --upload`.
- Licence: Jeeliz FaceFilter 3.4.3 is Apache-2.0 (free commercial use per upstream); all 28 effects are Esogram original procedural Canvas effects. No DeepAR SDK or paid/MAU-licensed asset is used. See `docs/ar-effects.md`.

## Following feed ranking (3 tiers)

- D1 table `user_seen_posts (user_id TEXT, post_id TEXT, first_seen_at INTEGER, last_seen_at INTEGER, PRIMARY KEY (user_id, post_id))` with index `idx_user_seen_posts_user_last (user_id, last_seen_at)`. Bootstrap creates it (`SCHEMA` in `worker/src/index.js`); migration `worker/migrations/0002_user_seen_posts.sql`.
- `POST /api/feed/seen` — authenticated. Body `{ postIds: string[] }` (deduplicated, max 200 per request). Upserts `last_seen_at` (preserves `first_seen_at`); returns `{ ok, recorded }`.
- `GET /api/feed/following?cursor=&limit=10&sessionSeed=&excludeIds=` and `POST /api/feed/following` — authenticated. POST body `{ cursor?, limit?, sessionSeed?, excludeIds? }` for long exclude lists (no URL overflow). Followed creators' video posts (`media_type = 'video'`) in strict tiers: `unseen_latest` (not seen, within 72h, `created_at DESC`), `unseen_random` (not seen, older than 72h, deterministic shuffle per viewer + `sessionSeed` + post id, stable across cursor pages), `seen_fallback` (seen, `last_seen_at ASC`, appended only when the unseen tiers cannot fill `limit`). Current-session returned ids travel in `excludeIds`; `cursor` carries seed, tier, offset and the fixed fresh-window cutoff. Returns `{ items, nextCursor, tiersUsed, exhaustedUnseen }`.
- Client (`lib/feed.ts`, `lib/feedSeen.ts`, `app/(tabs)/home.jsx`): session seed made on cold start and on pull-to-refresh; local AsyncStorage seen cache `esogram.feed.seen.v1:<user>` merged immediately on impression; batches sent to `/api/feed/seen` after a 1 s debounce; impressions recorded after 1.5 s viewport dwell or on scroll-past. Profile Upgrade card injection is unchanged and never replaces video slots.

## Verified (`/api/verified/*`)

- `GET /api/verified/status` — returns the signed-in user's verification status (`none`, `pending`, `approved`, `rejected`), `isVerified`, `verifiedType`, `verifiedAt`, `subscriptionEnd`, and current `request`/`subscription`.
- `POST /api/verified/request` — body `{ full_name, known_as, category, audience, links }`; creates or updates a verification request (ID documents stay on device).
- `POST /api/verified/subscribe` — body `{ plan, payment_method, last4? }`; activates a paid verified subscription.
- `POST /api/verified/cancel` — cancels the active verified subscription.
- `POST /api/verified/payment` — body `{ payment_method, last4? }`; updates the payment method without a new charge.
- `POST /api/verified/appeal` — body `{ text }`; submits an appeal after a rejection and returns the request to review.
