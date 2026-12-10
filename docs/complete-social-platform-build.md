# Complete Social Platform Build Plan

## Goal

Deliver Esogram as an original, production-grade short-video and photo social platform with the interaction depth of Instagram and TikTok. Preserve the existing Esogram identity, Firebase Authentication, Expo SDK 54 client, Cloudflare Workers API, D1 database and R2 media storage.

This is an implementation plan tied to the existing repository. It is not a claim that every feature below is already shipped.

## Non-negotiable repository architecture

- Mobile: Expo SDK 54, React Native, TypeScript/JavaScript, Expo Router, Zustand.
- Identity: Firebase Authentication only. The Worker verifies Firebase ID tokens and resolves the canonical Esogram user record.
- API and persistence: Cloudflare Worker + D1. Keep the existing deployed API origin: `https://esogram-api.davidelvisaghamomwan.workers.dev`.
- Media: Cloudflare R2 through authenticated upload APIs. Store object keys and serve media through access-controlled delivery endpoints.
- Realtime: Cloudflare Durable Objects/WebSockets or the existing supported realtime transport. Do not introduce Socket.IO server assumptions into the Worker runtime.
- Background work: Cloudflare Queues/Workflows or durable scheduled processing; do not assume BullMQ/Redis exist in this deployment.
- Payments: existing Stripe integration. All prices are integer minor units, server-calculated; webhook events are signature-verified and idempotent.
- AI: server-side provider adapters. Never expose provider keys to the mobile bundle. AI-generated output is persisted as drafts/jobs and moderated before publication.
- Video processing: use a dedicated compatible media-processing service for FFmpeg workloads; the Worker coordinates jobs and stores results in R2. Do not run FFmpeg inside a Worker request.
- Do not create a second home screen, API client, feed model, mock set, translation table or account identity system.

## Feature coverage and implementation contracts

### Core social graph
- Canonical user profiles, profile editing, follow/unfollow, follower/following lists, blocks, mutes, close friends, privacy settings and verified status.
- Feed cards with pagination, optimistic likes, comments, saves, shares, hashtags, mentions and report flows.
- Explore/search with user, hashtag and media results; ranking must exclude blocked, hidden, deleted and audience-ineligible content.
- Notifications for follows, likes, comments, mentions, story interactions, messages, live events and monetization events.

### Stories
- Full-screen viewer, per-segment progress, pause/resume, next/previous navigation, expiry, audience controls and close-friends ring.
- Image/video/text/boomerang media; stickers, text layers, links, polls, questions, reactions and highlights.
- Record unique views with server-side authorization; do not trust client counters.
- Enforce audience visibility and expiry on every read, including deep links and media delivery.

### Reels / short video
- Full-screen vertical feed, autoplay lifecycle, prefetch, view deduplication, likes, comments, saves, shares, follows and creator profile navigation.
- Upload flow: capture/pick, trim, clips, speed, cover, caption, hashtags, music selection, audience, draft, schedule and publish.
- Processing pipeline: validate upload, probe media, transcode renditions, generate thumbnail, extract metadata, moderate, publish atomically.
- Persist processing state and retry safely; never expose an unprocessed object as published content.
- Respect music licensing and region/usage restrictions; do not provide unlicensed music playback.

### Live
- Host setup, audience/privacy selection, scheduled/live/ended lifecycle, viewer join/leave, floating comments, moderation controls, pinned products, gifts and replay metadata.
- Live PK/multi-guest sessions require explicit participant permissions and host controls.
- Use LiveKit only through server-issued short-lived room tokens and authorized room membership. Never put API secrets in the app.
- Reconcile viewer counts and gifts server-side; treat socket messages as events, not authoritative financial records.

### Direct messages and calls
- Conversations, message requests, text/media/voice messages, read receipts, typing, reactions, reply, edit/delete, pin, mute, archive and report/block.
- Enforce participant membership for every read/write and media URL.
- Calls use short-lived LiveKit credentials, call state transitions and cleanup on disconnect.

### Creator Studio and AI
- Caption and hashtag suggestions, subtitle/transcription jobs, translation, thumbnail concepts, editing recommendations, content calendar and drafts.
- AI host setup and live assistance only where enabled by explicit user consent.
- Use asynchronous jobs with progress, cancellation, bounded retries, rate limits, quotas and audit logs.
- Moderate prompts and outputs; do not automatically publish AI output without user approval.

### Shop, gifts, subscriptions and promotions
- Creator product catalog, inventory, order lifecycle, payment intents/checkout, webhook reconciliation, refunds and disputes.
- Creator subscriptions with entitlements, renewals, cancellation, grace periods and access checks.
- Gifts are ledger-backed purchases with immutable transaction records; never trust a client-supplied price.
- Ads/boosts have budget caps, spend accounting, targeting controls, disclosure labels and moderation.
- Keep payment state transitions idempotent and auditable. Do not activate live payments until Stripe configuration and webhook tests pass.

## Client navigation and state

Implement routes in the existing Expo Router tree rather than adding a second navigation system. The requested deep-link destinations should resolve to stable route files and use canonical IDs:

- Feed, profile, stories, story creation/viewer.
- Reels feed, upload/camera/edit/publish, drafts.
- Live list, room, create, PK.
- Shop, product detail, orders.
- Creator Studio, caption, reel edit, AI host, drafts.
- Creator subscription, subscriptions, DM thread, notifications, search and explore.

Use existing stores and repositories where present. Add a store only when a distinct domain has no existing owner. Stores cache presentation state; server responses remain authoritative.

## Data model requirements

Extend the existing D1 schema through additive, forward-only migrations. The supplied Prisma model list is a domain reference, not a schema to paste into this Cloudflare D1 project. Preserve existing table names and user IDs.

Required relational domains:
- users, follows, blocks, mutes, close_friends
- posts, post_media, post_likes, comments, comment_likes, saved_items, hashtags
- stories, story_views, story_reactions, polls, poll_votes, questions, highlights
- reels, reel_likes, reel_comments, reel_saves, reel_drafts, media_assets, processing_jobs
- live_sessions, live_participants, live_comments, gifts, gift_transactions, live_products
- conversations, conversation_members, messages, message_receipts, attachments, calls
- products, orders, order_items, payment_events, creator_plans, subscriptions, entitlements, earnings_ledger
- ai_jobs, ai_drafts, moderation_events, reports, notifications, ads, boosts, audit_events

For each table define primary keys, foreign keys, uniqueness, indexes, created/updated timestamps, soft-delete rules and retention policy. Denormalized counters must be reconciled from source rows and updated transactionally where D1 supports it.

## API conventions

- Keep the existing `/api/*` contract and document every route in `docs/api-contract.md`.
- Validate all inputs at the Worker boundary; derive user identity from verified Firebase tokens only.
- Use cursor pagination, bounded limits, consistent error envelopes and request IDs.
- Enforce authorization and audience rules in the API, not only in screens.
- Use idempotency keys for uploads, publishing, purchases, gifts and webhook processing.
- Add rate limits and abuse controls to authentication-adjacent, messaging, AI and monetization endpoints.

## Security and reliability gates

- No secret in Expo public configuration or client bundles.
- Object-level authorization on every resource and signed/private media URL.
- Strict audience filtering for stories, reels, posts, live rooms and subscriber-only content.
- Input validation, output encoding, upload MIME/size/duration checks and malware/content moderation.
- Payment webhook signature verification, replay protection, idempotency and ledger reconciliation.
- Durable job state, bounded retries, dead-letter handling, observability and alerting.
- Tests for cross-account access, blocked users, private accounts, expired stories, duplicate events, payment replay and failed media processing.
- No fake/demo users, posts or stories in production.

## Delivery sequence

1. Audit current routes, stores, Worker handlers, D1 schema and API contract; map each requested feature to existing code and identify true gaps.
2. Close data-model and API-contract gaps with additive migrations and authorization tests.
3. Complete the highest-risk core journeys: identity/profile, feed, stories, reels upload/publish and media delivery.
4. Complete realtime messaging, calls and live rooms.
5. Complete creator studio, AI jobs, shop, subscriptions, gifts and promotion accounting.
6. Add deep-link coverage, accessibility, offline/error/loading states, analytics and crash diagnostics.
7. Run typecheck, lint, unit/integration/security tests, Expo export and Android release build. Verify the installed APK against production API before release.
8. Deploy Worker only after migrations, secrets, smoke tests and rollback plan are verified; never treat a green client build as proof of backend readiness.

## Acceptance criteria

A feature is complete only when its UI, API, persistence, authorization, error/loading states, tests, analytics and documentation are present. A screen backed only by local mock state is not production-complete. A route returning HTTP 200 is not proof that its user journey works.
