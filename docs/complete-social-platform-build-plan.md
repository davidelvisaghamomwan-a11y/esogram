# Esogram complete social-platform build plan

Status: implementation baseline and acceptance contract. This document is not a claim that every feature below is already shipped.

## Product target

Esogram is the existing Expo/React Native social app. Extend it into one coherent creator and community platform with:
- Instagram-style feed, profiles, follows, comments, likes, saves, search and discovery.
- Full-screen stories with audiences, close friends, expiry, viewers, reactions, polls, questions, links and highlights.
- Full-screen vertical short video with capture/import, trim, clips, speed, filters, effects, cover, captions, music, drafts, scheduling, publishing, likes, comments, shares and saves.
- Live rooms, real-time chat, moderation, gifts, pinned products and co-host/PK sessions.
- Direct messages, notifications, creator subscriptions, shop, orders, advertising and post/reel boosts.
- Creator Studio and AI-assisted captions, hashtags, subtitles, translations, summaries, thumbnails and host tooling.
- Admin/moderator workflows, account safety, reporting, audit logs and privacy controls.

## Architecture decision: preserve the deployed system

The current repository's production architecture is:
- Mobile: Expo SDK 54, React Native, TypeScript/JavaScript, Expo Router, Zustand and native Expo modules.
- Auth: Firebase Authentication only. The client sends Firebase ID tokens; the Worker verifies them.
- API/data: Cloudflare Worker at `https://esogram-api.davidelvisaghamomwan.workers.dev`, D1 database binding `DB`, R2 media bucket binding `FILES`.
- Client integration: `lib/api.ts`, `lib/feed.ts`, `lib/config.ts`; endpoint contract: `docs/api-contract.md`.
- Live updates: existing Socket.IO client dependencies must be evaluated against the current Worker runtime before adopting a persistent Socket.IO server. Use a Worker-compatible realtime transport (for example Durable Objects/WebSockets) unless a separately operated Node service is deliberately provisioned.
- Media processing: R2 object storage plus asynchronous processing service/queue. FFmpeg must run in a supported worker/container job, not inside a request handler.
- Payments: existing Stripe integration and webhook handlers remain authoritative; verify every entitlement and payment state server-side.
- AI: call model providers only from server-side code with secrets in managed secrets; queue long-running media/AI jobs and persist job state.

Do not add Prisma/PostgreSQL/Redis/BullMQ/Express as a second backend by default. They are valid alternatives for a separately deployed Node service, but mixing them with D1/R2 without an explicit data ownership and migration plan creates duplicate sources of truth. If scale or product requirements later justify Node/Postgres, migrate one bounded domain at a time with backfills, dual-read verification, idempotent writes and a rollback plan.

## Existing repository rules

- Extend existing routes and shared modules. Do not create a second home/feed, duplicate API client, second translation table or parallel mock data set.
- Keep demo identities and seeded demo content out of production. Production UI must be backed by authenticated user data.
- Keep credentials and provider secrets out of the app bundle and source control.
- Use the existing theme and layout tokens; all touch targets must be at least 48 points.
- Document every new API route and backend dependency in `docs/api-contract.md`.
- Run `npx tsc --noEmit`, `npm run lint`, Worker syntax checks and platform exports before marking a change complete.

## Domain ownership and data contracts

| Domain | Authoritative records | Required invariants |
| --- | --- | --- |
| Identity | users, Firebase UID mapping, sessions | one stable user per Firebase UID; unique normalized username/email; authorization on every private operation |
| Social graph | follows, blocks, mutes, close friends | no self-follow; private-account requests; block takes precedence over follow |
| Feed/posts | posts, media, likes, saves, comments, hashtags | cursor pagination; idempotent likes/saves; soft delete and ownership checks |
| Stories | stories, views, reactions, polls, questions, highlights | audience filtering on every read; expiry enforced server-side; one vote per viewer/poll |
| Reels | reels, drafts, clips, likes, comments, saves, views | upload state machine; publish only after processing; audience enforcement |
| Live | rooms, participants, chat, gifts, moderation, PK | server-authorized room tokens; host/mod roles; atomic gift accounting; end-room cleanup |
| Commerce | products, inventory, carts/orders, payment intents | inventory reservation; webhook-idempotent payment transitions; no client-trusted price |
| Membership | plans, subscriptions, entitlements | Stripe webhook is source of truth; cancel/renewal states reconciled |
| AI Studio | drafts, jobs, generated assets | per-user authorization, quotas, job idempotency, provider secrets server-only |
| Ads/boosts | campaigns, spend, delivery events | budget caps, auditable spend, policy review, idempotent event ingestion |
| Safety/moderation | reports, enforcement, audit events | least privilege, immutable audit trail, appeals and retention policy |

## Client feature map

Use the existing Expo Router and stores. The requested route names below are canonical product paths; map them onto existing route files where possible instead of adding duplicate screens.

- Core: feed, profile/:userId, search, explore, notifications, dm and dm/:userId.
- Stories: stories, stories/:storyId, stories/create, story viewers/reactions, highlights.
- Reels: reels, reels/:reelId, reels/upload, reels/upload/camera, reels/upload/edit, reels/upload/publish, reels/drafts.
- Live: live, live/:liveId, live/create, live/pk.
- Commerce: shop, shop/:productId, orders.
- Studio: studio, studio/caption, studio/reel-edit, studio/ai-host, studio/drafts.
- Monetization: subscribe/:creatorId, subscriptions, gifts, ads and boost management.

Deep-link routes must be tested for cold start, warm start, signed-out redirects, invalid IDs and back navigation. Keep the existing app scheme/domain unless the app configuration is intentionally migrated.

## Realtime event contract

All events must be authenticated, scoped to a conversation/room/resource, validated and rate-limited. Clients must treat events as hints and reconcile canonical state through the API.

- Social: post_liked, story_viewed, story_reacted, reel_liked.
- Live: live_comment, live_gift, live_product_sold, live_pk_update.
- AI: ai_job_done.
- Messaging: dm_message.
- Notifications: notification_new.

Every event needs a versioned payload schema, stable event ID, actor ID, resource ID, server timestamp and deduplication behavior. Never broadcast private story, DM or subscriber-only data to public channels.

## Async job contract

Use durable job records and retry-safe handlers for AI generation, media transcode, thumbnail extraction, subtitles/transcription, moderation and scheduled publishing. Jobs require:
- stable idempotency key and owning user;
- QUEUED -> PROCESSING -> DONE/FAILED state transitions;
- bounded retries with backoff and dead-letter visibility;
- progress updates that cannot move backwards;
- cancellation and timeout handling;
- cleanup for abandoned uploads and expired temporary assets.

## Security and reliability gates

- Validate all inputs and media types/sizes server-side; enforce per-user quotas and rate limits.
- Authorize ownership/audience on every route, socket subscription, media URL and background job.
- Use signed, short-lived media access for private assets; never rely on obscurity of R2 keys.
- Verify Stripe signatures; process webhook event IDs idempotently; reconcile payment state from Stripe.
- Keep OpenAI, Replicate, Cloudinary, LiveKit and Stripe secrets in Worker/service secrets only.
- Add request IDs, structured logs, privacy-safe telemetry and audit trails. Never log passwords, tokens, full private message bodies or payment secrets.
- Add integration tests for unauthorized access, cross-account reads/writes, duplicate webhooks/events, pagination, expiry, race conditions and failure/retry behavior.

## Delivery sequence

1. **Baseline and contracts** — inventory existing routes, stores, Worker endpoints, D1 schema, deployed bindings and current CI; remove mock-only paths from production builds.
2. **Core social correctness** — identity/profile, feed, follows, posts, comments, notifications, blocks/privacy and search.
3. **Stories and short video** — story audience/expiry/viewers/interactions; reel upload state machine, processing, feed ranking and draft recovery.
4. **Messaging and live** — reliable private messaging, presence, live rooms, moderation, co-host/PK and gifts.
5. **Creator economy** — creator subscriptions/entitlements, shop, inventory/orders, Stripe payment/webhook reconciliation and payouts.
6. **AI Studio and media pipeline** — queued generation/transcription/translation/subtitles/thumbnails and media transcode.
7. **Ads, boosts and trust** — campaign review, budgets, delivery measurement, reporting, moderator audit and appeals.
8. **Release hardening** — end-to-end Android/iOS builds, deep-link matrix, performance, accessibility, privacy/security review, backup/restore and operational runbooks.

A domain is complete only when its UI, authenticated API, persistent schema, authorization, error/loading/empty states, realtime/async behavior (where applicable), tests, documentation and production deployment are all verified. A screen or mock response alone is not completion.
