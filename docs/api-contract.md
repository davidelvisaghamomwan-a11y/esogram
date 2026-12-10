# API contract — Esogram / Kindred ↔ Cloudflare Worker + D1 + R2

Every screen talks to `lib/api.ts` or `lib/feed.ts`. Those modules call the Worker when
`EXPO_PUBLIC_API_URL` is set and fall back to `lib/mocks.ts` / the bundled sample feed
when it is not, so the frontend runs before the backend exists.

Conventions

- Base URL: `EXPO_PUBLIC_API_URL` (no trailing slash), e.g. `https://esogram-api.<acct>.workers.dev`
- JSON in, JSON out; `Authorization: Bearer <Firebase ID token>` on everything except public reads.
- Media lives in **R2**; D1 stores only the object key. The Worker serves keys at
  `GET /media/<key>` (or an R2 custom domain in front of the bucket).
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
              caption TEXT, tags TEXT, created_at TEXT, deleted_at TEXT)
likes        (post_id TEXT, user_id TEXT, created_at TEXT, PRIMARY KEY (post_id, user_id))
saves        (post_id TEXT, user_id TEXT, created_at TEXT, PRIMARY KEY (post_id, user_id))
comments     (id TEXT PK, post_id TEXT, user_id TEXT, body TEXT, created_at TEXT, deleted_at TEXT)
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
| GET | `/api/home?limit=10&cursor=` | `{ posts: PostRow[], stories: StoryRow[], next_cursor }`; posts sorted `created_at DESC`, comments nested |
| POST | `/api/posts/:id/like` | body `{ liked: boolean }` |
| POST | `/api/posts/:id/save` | body `{ saved: boolean }` |
| POST | `/api/posts/:id/comments` | body `{ body }`, returns the created `CommentRow` |

`PostRow`: `id, user_id, username, avatar_key, image_key, poster_key, poster_url,
media_type, caption, tags, created_at, like_count, liked_by_me, saved_by_me, comments[]`.
For a video post `image_key` is the video and `poster_key` is its still frame; the
feed shows `poster_url` until the player has its first frame.
`StoryRow`: `id, user_id, username, avatar_key, created_at, expires_at, seen, is_mine`.

### Profile (built — `lib/api.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/users/:username` | `UserRow` + `posts, followers, following, is_following` counts/flags; omit username for the session user |
| GET | `/api/users/:username/posts?limit=&cursor=` | grid items (`PostRow[]`) |
| POST | `/api/users/:id/follow` | body `{ following: boolean }` |

Needs: D1 `users`, `follows`, `posts`, `likes`; R2 avatar + post keys.

### Comments (built — `lib/api.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/posts/:id/comments?limit=&cursor=` | `CommentRow[]` oldest first |
| POST | `/api/posts/:id/comments` | body `{ body }`; Worker writes `comments` + a `comment` notification |

Needs: D1 `comments`, `notifications`; R2 not required.

### Stories (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/stories` | unexpired stories for followed users + self |
| POST | `/api/stories` | multipart upload → R2 `media_key`, `expires_at = now + 24h` |
| POST | `/api/stories/:id/seen` | marks `story_views` |

### Upload + new post (built — `lib/uploads.ts`, `lib/api.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/uploads` | multipart `{ file, kind: post\|story\|avatar\|message }` → `{ key, url }` (Worker → R2 `put`) |
| POST | `/api/posts` | body `{ image_key, poster_key, media_type, caption, tags }` → `PostRow`. A `video` post must also send `poster_key` (400 `missing_poster`). Limits: video 60 MB, image 8 MB. |
| DELETE | `/api/posts/:id` | author only (403 `forbidden` for anyone else). Sets `posts.deleted_at`, so the post leaves the feed, explore and the profile grid and stays in the account archive. The row is kept: nothing is erased. |

One pipeline: pick (`expo-image-picker`) → `validateMedia` → `uploadMedia` → `createPost`.
Limits live in `UPLOAD_LIMITS` (`lib/uploads.ts`) and the Worker must enforce the same ones:
images ≤ 8 MB (jpeg, png, webp, gif), videos ≤ 60 MB and 60 s (mp4, quicktime, webm).
The client check is a fast path only, never the security boundary.

Offline (`EXPO_PUBLIC_API_URL` unset) `uploadMedia` returns
`{ key: 'local/<name>', url: <device uri>, mocked: true }`, the post is composed locally and
prepended to the offline feed (`prependLocalPost`), and the upload screen states that the file
stays on the device. No offline upload is presented as server-stored.

### Explore + search (built — `lib/api.ts`, `app/explore.jsx`, `app/search.jsx`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/explore?limit=30&cursor=` | `{ posts: [{ id, image_key }], next_cursor }` — public posts ranked by recent likes |
| GET | `/api/search?q=` | `{ users: UserRow[], hashtags: string[], posts: [{ id, image_key }] }` |
| GET | `/api/search/suggestions` | `{ users: UserRow[], hashtags: string[] }` — shown before the viewer types |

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

### Direct messages

Reads and writes are in place in the Worker (`/api/threads`), and the client has the full UI.
The DM screens currently read `store/dmStore.ts`, seeded from `lib/dmData.ts`, and write media
through `POST /api/uploads` with `kind: message`. Shapes match the fields below, so pointing
`lib/dm/api.ts` at these routes later does not change the screens.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/threads` | thread list: `id, kind, title, avatar, members[], last_activity, unread` |
| GET | `/api/threads/:id/messages?cursor=` | 30 per page, newest first, cursor on `(created_at, id)` |
| POST | `/api/threads/:id/messages` | body `{ kind, body, media_key?, reply_to_id? }` |
| POST | `/api/threads/:id/read` | body `{ message_id }`; clears the unread count |
| POST | `/api/messages/:id/reaction` | body `{ emoji }`; one reaction per person |
| DELETE | `/api/messages/:id` | unsend; 2 minute window |
| POST | `/api/threads` | group or direct; body `{ members[], title?, avatar_key? }` |
| PATCH | `/api/threads/:id` | `{ title, avatar_key, muted, pinned, theme }` |
| POST | `/api/threads/:id/members` | add people to a group |
| DELETE | `/api/threads/:id/members/:user_id` | remove a member |
| POST | `/api/threads/:id/requests/accept` | move a request into the inbox |
| DELETE | `/api/threads/:id/requests` | decline a request |

Realtime is optional. The client opens one Socket.io connection when
`EXPO_PUBLIC_DM_SOCKET_URL` is set and listens for `dm:message`, `dm:read`, `dm:typing` and
`dm:presence`; without it, sending stays optimistic and a local timer marks delivery. A failed
send must come back as `message:failed` with the message id, so the bubble can show "Tap to retry".
A Durable Object or SSE channel can replace Socket.io without a screen change.

### Notifications (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/notifications?cursor=` | actor, type, post, `read_at` |
| POST | `/api/notifications/read` | body `{ ids?: string[] }` |

### Settings / privacy (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/me` | account + privacy flags |
| PATCH | `/api/me` | `{ display_name, bio, website, is_private, email }` |
| POST | `/api/me/avatar` | multipart → R2 `avatar_key` |

## Auth (built) — Firebase Authentication

Firebase owns accounts, passwords and password reset. Cloudflare owns all data. The Worker
verifies the Firebase ID token and maps its `uid` to a D1 `users` row; no password reaches
the Worker, and the `sessions` table is no longer used.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | `Authorization: Bearer <idToken>`, body `{ username, display_name? }` → `{ user }`; writes `users.id = users.firebase_uid = token.sub`, `email = token.email`, `password_hash = ''`; username `[a-z0-9._]{3,30}` unique, email unique; 409 `username_taken` or `email_taken`; idempotent, so a repeat call for the same uid returns 200 with the row it already made |
| POST | `/api/auth/link` | attaches an old D1 row to the caller's Firebase account by matching its email; see "Old accounts" below |

- Client: `lib/firebase.ts` starts the SDK (`firebase/app` + `firebase/auth`, AsyncStorage
  persistence); `lib/session.ts` gives `lib/api.ts` the current ID token; `lib/api.ts` holds
  `signIn`, `signUp`, `sendPasswordReset` and `signOut`. The token is sent on every request,
  so `lib/feed.ts` and `lib/uploads.ts` add nothing themselves.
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

The screen asks for the email address and calls Firebase `sendPasswordResetEmail`. Firebase
mails the link and hosts the page where the user picks a new password. The Worker takes no
part, so `RESEND_API_KEY`, `RESET_FROM`, `RESET_CODE_IN_RESPONSE`, the code table and the two
reset endpoints are gone. An unknown address gets the same message, so accounts cannot be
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
| POST | `/api/auth/link` | `Authorization: Bearer <idToken>`, body `{ username }` → `{ user }`; needs `email_verified: true` on the token (403 `email_not_verified`), the old row's `email` must equal the token email (403 `email_mismatch`), then `users.firebase_uid = token.sub`; 400 `missing_fields` / `missing_email`, 404 `not_found`, 409 `already_linked` / `already_registered` |

A sign-up that gets `email_taken` keeps its Firebase account, so the user can sign in, meet
`profile_missing` and link the old row. A 4xx that wrote nothing (`username_taken`, bad input)
deletes the fresh Firebase account, so the address is free again.

There is no password to guess, so the link endpoint has no attempt limit. Matching needs the
old row to carry an email address; a row without one cannot be linked and must be recreated.

The row keeps its id, so its posts, follows, likes, comments, stories, messages and
notifications stay attached. Then sign in in the app with the email and password you passed to
the script.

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

## Push tokens and optional Firebase

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/me/push-token` | `{ token, platform }` → stores an FCM/APNs device token in `push_tokens` |

The storage side exists so notifications can be delivered later; **no messaging SDK is
installed** and nothing is sent. The Firebase JS SDK is installed for Authentication only.
Turning the optional messaging services on needs, from you:

1. A Firebase project + `google-services.json` (Android) / `GoogleService-Info.plist` (iOS),
   added to the app config — these are per-app credentials I cannot create.
2. Google sign-in: switch the provider on in Firebase, then call `signInWithPopup` (web) or
   the Google provider from `expo-auth-session`. The Worker already accepts the resulting
   Firebase ID token, so no extra endpoint is needed.
3. FCM: device tokens registered through the endpoint above, plus a send path on the Worker
   using the FCM HTTP v1 API and a service-account secret.
4. Crashlytics / Analytics: a native build with `@react-native-firebase/*`, which cannot run
   in the web preview used here.

Firebase is the authentication provider only, never the data backend: users, posts, comments,
likes, follows, messages and notifications live in D1, and media lives in R2.

## Activity notifications

The client calls these from `lib/notificationApi.ts`. They are **not implemented in the Worker
ensure transition** yet: a 404 keeps the device state, so the Activity screen works offline.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/notifications?page=1` | `{ notifications: [...] }`, newest first, 20 per page |
| PATCH | `/api/notifications/:id/read` | `{ read: true }` |
| PATCH | `/api/notifications/read-all` | Clears every unread row and the badge |
| DELETE | `/api/notifications/:id` | Removes one row |
| PATCH | `/api/settings/notifications` | The full settings object from `store/notificationStore.ts` |
| POST | `/api/follow/accept` | `{ username }` → the requester becomes a follower |
| DELETE | `/api/follow/request/:username` | Drops a pending follow request |
| POST | `/api/users/:username/mute` | `{ notifications: true }` → hides that person's activity |

Socket event `new_notification` (same Socket.io server as `dm:*`) carries an
`AppNotification`-shaped payload: `{ id, kind, actor, text, detail, at, postId?, reelId?,
threadId?, storyUser? }`. The client adds the row, the badge and the in-app banner.

## Settings

The client calls these from `lib/settingsApi.ts` and `store/settingsStore.ts`. They are **not
implemented in the Worker** yet: a 404/405 keeps the device state, so every Settings screen
works offline and says so where it matters.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/settings` | Full settings object; primitive keys and `emails` / `personal` merge in |
| PATCH | `/api/settings/:key` | `{ value }` for one toggle, choice or list |
| PATCH | `/api/settings/account` | `{ field, value }` for name, email, phone or birthday |
| POST | `/api/settings/password` | `{ current_password, new_password }` |
| POST | `/api/settings/two-factor` | `{ method, code }`, method is `authenticator`, `sms` or `whatsapp` |
| DELETE | `/api/settings/sessions/:id` | Logs one device out |
| DELETE | `/api/settings/sessions` | Logs out every device except this one |
| PATCH | `/api/settings/account-type` | `{ type }`: `personal`, `creator` or `business` |
| PATCH | `/api/settings/emails` | `{ emails: { security, updates, tips } }` |
| POST | `/api/settings/data-download` | Queues the archive email |
| POST | `/api/settings/report` | `{ topic, message, has_screenshot }` |
| POST | `/api/users/me/deactivate` | `{ password, reason }` |
| DELETE | `/api/users/me` | `{ password, reason }` — permanent, clears the local store |

Two-factor keys and the saved-login token live in `expo-secure-store`, never in AsyncStorage.
Biometric login uses `expo-local-authentication`; it cannot work on the web preview or on a
phone without enrolled Face ID / fingerprint. Password change is a Worker call for now and
does not call Firebase `updatePassword`; adding that needs a re-authentication step.

## Stories

The client calls these from `lib/storyApi.ts` and `store/storyStore.ts`. They are **not
implemented in the Worker** yet: a 404/405 keeps the device state, so the camera, editor and
viewer work offline. The store is seeded from `lib/storyData.ts`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/stories` | `{ [username]: Story[] }`, newest first |
| GET | `/api/stories/:username` | One account's live stories |
| POST | `/api/stories` | The full `Story` from the editor |
| DELETE | `/api/stories/:id` | Removes it from the ring and the archive |
| POST | `/api/stories/:id/seen` | Adds the viewer after one second |
| GET | `/api/stories/:id/viewers` | `{ username, at }[]` |
| POST | `/api/stories/:id/like` | `{ liked }` |
| POST | `/api/stories/:id/reply` | `{ text }`; also becomes a DM |
| POST | `/api/stories/:id/poll/vote` | `{ stickerId, optionId }` |
| POST | `/api/stories/:id/quiz` | `{ stickerId, optionId }` |
| POST | `/api/stories/:id/question` | `{ stickerId, text }` |
| POST | `/api/stories/:id/slider` | `{ stickerId, value }` (0–100) |

Socket events on the existing connection (`lib/story/realtime.ts`):

- `new_story` — `{ story }` or the story itself; adds the row to the ring.
- `new_view` — `{ storyId, username }`; adds a viewer and raises the count.

Deep links: `instaclone://story/camera`, `instaclone://story/:username`,
`instaclone://story/:storyId`, `instaclone://story/drafts`, `instaclone://story/settings`,
`instaclone://story/viewers/:storyId`, `instaclone://profile/:username/highlight/:id`,
`instaclone://profile/:username/archive/stories`, and the same paths on
`https://instaclone.app`.
