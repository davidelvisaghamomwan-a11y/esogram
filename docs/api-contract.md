# API contract — Esogram / Kindred ↔ Cloudflare Worker + D1 + R2

Every screen talks to `lib/api.ts` or `lib/feed.ts`. Those modules call the Worker when
`EXPO_PUBLIC_API_URL` is set and fall back to `lib/mocks.ts` / the bundled sample feed
when it is not, so the frontend runs before the backend exists.

Conventions

- Base URL: `EXPO_PUBLIC_API_URL` (no trailing slash), e.g. `https://esogram-api.<acct>.workers.dev`
- JSON in, JSON out; `Authorization: Bearer <session>` on everything except public reads.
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
deployment, database, bucket and URL, it only stops serving. `scripts/seed-api.mjs` has **not**
been run against it, so it holds no accounts until someone registers or seeds it.

The Worker source is `worker/src/index.js` (no dependencies, plain `fetch` handler) and
`worker/manifest.json` is the deploy manifest used by the Sites deployer. The client reads the
origin from `EXPO_PUBLIC_API_URL` (falling back to the preview URL in `lib/config.ts`).

```bash
# seed demo users, R2 images, posts, follows, a story and a DM thread
node scripts/seed-api.mjs https://esogram-api-7rwbs1-preview.freebuff.site
```

Seed accounts: `demo / demo12345`, `crabyatwork / crabby12345`, `shinchan / shinchan12345`,
`billa_bad / billa12345`.

Every route below is implemented in that Worker. Tables are created on first request
(`CREATE TABLE IF NOT EXISTS`, mirrored in `worker/schema.sql`).

## D1 tables (minimum)

```sql
users        (id TEXT PK, username TEXT UNIQUE, display_name TEXT, bio TEXT, website TEXT,
              avatar_key TEXT, created_at TEXT)
follows      (follower_id TEXT, following_id TEXT, created_at TEXT, PRIMARY KEY (follower_id, following_id))
posts        (id TEXT PK, user_id TEXT, image_key TEXT, media_type TEXT, caption TEXT, tags TEXT,
              created_at TEXT, deleted_at TEXT)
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

`PostRow`: `id, user_id, username, avatar_key, image_key, caption, tags, created_at,
like_count, liked_by_me, saved_by_me, comments[]`.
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
| POST | `/api/posts` | body `{ image_key, media_type, caption, tags }` → `PostRow` |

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

### Direct messages (not built yet)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/threads` | thread list with last message + members |
| GET | `/api/threads/:id/messages?cursor=` | message page |
| POST | `/api/threads/:id/messages` | body `{ body, media_key? }` |

Realtime is optional; poll on focus until a Durable Object / SSE channel exists.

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
| POST | `/api/auth/logout` | clears the session cookie/token |

## Authentication (Firebase + Worker)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/firebase/register` | Firebase ID token in `Authorization: Bearer`; body `{ username, email, display_name? }`; creates the D1 profile with Firebase UID as `users.id` and `users.firebase_uid` |
| POST | `/api/auth/session` | Firebase ID token in `Authorization: Bearer`; resolves an existing D1 profile after Firebase sign-in |
| POST | `/api/auth/register` | Legacy PBKDF2 registration retained for seed scripts and older clients |
| POST | `/api/auth/login` | Legacy PBKDF2 login retained for older non-Firebase accounts; new mobile sign-in uses Firebase |
| POST | `/api/auth/logout` | Revokes legacy D1 sessions; Firebase clients also sign out locally |

- The mobile app creates and signs in users with Firebase Authentication. Firebase ID tokens
  are sent directly to the Worker; the Worker validates RS256 signatures against Google's
  Secure Token JWKS and checks `kid`, issuer, audience, subject, issued-at and expiry.
- `FIREBASE_PROJECT_ID` defaults to `esogram-fa6c6`; set it explicitly on any additional
  Worker environment that serves Esogram.
- D1 user IDs are Firebase UIDs. The `firebase_uid` unique column supports linking/migration
  without changing existing D1 references. Firebase-managed accounts use a non-login
  placeholder password hash; passwords are never stored or checked by the Worker.
- Firebase ID tokens are refreshed by the app before authenticated API calls, including
  feed requests and multipart R2 uploads. Legacy opaque D1 sessions remain accepted for
  compatibility with existing accounts.
- Registration is retry-safe: if Firebase account creation succeeds but the Worker profile
  request fails, retrying with the same Firebase email/password resumes the existing Firebase
  identity and retries the D1 profile creation. The client must not delete that Firebase user.
- Public reads remain available without a token; likes, saves, comments, follows and uploads
  require a valid Firebase ID token or a valid legacy session.

### Password reset

| Method | Path | Notes |
| --- | --- | --- |
| Firebase SDK | `sendPasswordResetEmail(email)` | New Firebase accounts receive password reset links directly from Firebase Auth |
| POST | `/api/auth/password-reset/request` | Legacy PBKDF2 accounts only; `{ identifier }` → `{ ok, delivery, code? }` |
| POST | `/api/auth/password-reset/complete` | Legacy PBKDF2 accounts only; `{ identifier, code, password }` → `{ ok, token, user }` |

- Codes: 6 digits, valid 15 minutes, stored as `sha256(user_id:code)` in
  `password_resets` so the table alone cannot be replayed; a new request replaces the
  previous unused code, and a used code is marked and refused.
- Completion replaces the PBKDF2 hash, deletes every `sessions` row for the account and
  hands the client a fresh token, so a reset also signs out old devices.
- Delivery: the code is emailed with **Resend** (`POST https://api.resend.com/emails`, plain
  `fetch`, no SDK). Accounts with no email address on file get `delivery: "none"` and the
  screen says so. The preview deployment keeps `RESET_CODE_IN_RESPONSE=true`, which returns
  the code instead of mailing it so the flow stays testable; production leaves it unset and
  every code goes out by email.

### Worker keys (bindings and secrets)

| Key | Kind | Required | Purpose |
| --- | --- | --- | --- |
| `DB` | D1 binding | yes | every table; without it nothing works |
| `FILES` | R2 binding | yes | post images, avatars, story media, uploads |
| `RESEND_API_KEY` | secret | for email reset | sends reset codes; absent → 503 `email_not_configured` |
| `RESET_FROM` | secret (optional) | no | From header, e.g. `Esogram <noreply@yourdomain>`; defaults to Resend's `onboarding@resend.dev`, which only delivers to the Resend account owner until a domain is verified |
| `RESET_CODE_IN_RESPONSE` | secret | preview only | `true` returns the reset code in the response instead of mailing it; must be `false`/unset in production |
| `FIREBASE_PROJECT_ID` | variable | yes (defaults to `esogram-fa6c6`) | Expected Firebase ID-token issuer and audience |

`GET /api/health` reports which of these the running Worker can see, as booleans, so a "did my secret reach the Worker?" check needs no dashboard digging:

```json
{ "ok": true, "keys": { "db": true, "files": true, "email_provider": null, "email_sender": null, "reset_codes_in_response": true, "firebase_project_id": true } }
```

Secrets and bindings are per environment: preview and production keep separate copies, and a secret added to one is invisible to the other. Status (checked 2026-12-08): both environments have `DB` and `FILES`; preview sets `RESET_CODE_IN_RESPONSE=true`; neither has `RESEND_API_KEY` or `RESET_FROM`, so no reset email can be sent from either yet. Production returns 503 `email_not_configured` for reset requests until that key exists.

Registration requires an email address and `PATCH /api/me` can add or change one, so accounts
created before this existed can be given an address. `/api/me` returns the viewer's own email;
public profiles and search never include it.

## Push tokens (FCM delivery not yet enabled)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/me/push-token` | `{ token, platform }` → stores an FCM/APNs device token in `push_tokens` |

Firebase Authentication is now the app's identity provider. Push notifications remain a
separate future integration: registering device tokens is supported, but the Worker does not
yet send FCM messages. Esogram's application data remains in D1 and uploaded media remains
in R2; Firebase is used for authentication, not as the app database or media store.
