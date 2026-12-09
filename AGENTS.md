# Esogram / Kindred — project instructions

Instagram-style social app. Client: **Expo + React Native** (TypeScript/JS, expo-router).
This file is the standing brief for anyone (human or agent) working in this repo.

## What the stack actually is

- `app/` — expo-router screens (`index`, `createaccount`, `forgot-password`, `home`, `profile`, `comments`, `upload`, `explore`, `search`)
- `components/` — shared UI (logo, language menu, story tray, post card, post grid, splash)
- `lib/` — i18n, feed/models, API client, mocks, media service (`uploads.ts`)
- Media: R2 through the Worker's `/api/uploads`; picking uses `expo-image-picker`
- Backend: **Cloudflare Worker + D1 + R2**, in `worker/src/index.js`. The live deployment is
  `https://esogram-api.davidelvisaghamomwan.workers.dev` (Worker `esogram-api`, D1 `Esogram` bound
  as `DB`, R2 `esogram` bound as `FILES`). Older Sites environments: preview
  `https://esogram-api-7rwbs1-preview.freebuff.site` (seeded demo data) and production
  `https://esogram-api-7rwbs1.freebuff.site` (unpublished). Client origin comes from
  `EXPO_PUBLIC_API_URL`, set in `eas.json` for the Android profiles, with the same origin as the
  fallback in `lib/config.ts`. `GET /api/health` lists which bindings/secrets each one can see.

There is no Kotlin/Java/Gradle code here. Reference repos are Android/Kotlin; take their
*architecture, layouts and interaction patterns*, never their source or Gradle dependencies.

## Reference repositories (read-only)

| Repo | Use for | License |
| --- | --- | --- |
| https://github.com/EnesAlgan76/Kotlin_InstagramClone | MVVM layering, profile/edit screens, post upload flow | **none declared** |
| https://github.com/mitchtabian/Android-Instagram-Clone | Feed, profile, follow/like/unlike, comment sheets | **none declared** |
| https://github.com/MominMunir/Socially_FB | Feature map: feed, stories, DM, explore | **none declared** |
| https://github.com/developersamuelakram/InstagramClone | Profile grids, follow lists, image upload | **none declared** |
| https://github.com/olxgroup-oss/media-picker-android | Gallery/camera picker UX, permission + validation rules | **none declared** |

**Licensing rule (checked 2026-12):** GitHub reports `license: null` for every one of these
repositories, i.e. no license grants reuse. Do **not** copy their source, assets or
strings. Consult them for behaviour and information architecture only, then write original
code in this repository. If a repo later gains a permissive license, record it here first.

Consult them automatically when a feature needs implementing, debugging or improving — no
need to be asked again. Record what was learned (not copied) in the commit message.

## Permanent rules

1. **Cloudflare is the application data and media backend.** Workers + D1 + R2 store and serve
   profiles, posts, comments, likes, follows, messages, notifications and media. Firebase
   Authentication is the approved identity provider only: the app signs users in with Firebase
   and the Worker verifies Firebase ID tokens before accessing D1/R2. Do not move app data or
   media into Firebase or Supabase. Push delivery, Crashlytics and Analytics remain separate
   optional integrations and are not enabled by this authentication change.
2. Do not stop frontend work waiting for backend repos. Build against the interfaces in
   `docs/api-contract.md` and keep going.
3. Never break a working feature. Extend `app/home.jsx`; do not add a second home screen.
4. No duplicate architecture: one feed model (`lib/feed.ts`), one client (`lib/api.ts`),
   one mock set (`lib/mocks.ts`), one translation table (`lib/i18n.tsx`).
5. Keep UI, data and networking separate: screens → repository functions (`lib/api.ts`,
   `lib/feed.ts`) → HTTP (`apiRequest`) → mocks when unconfigured.
6. Mocks live only in `lib/mocks.ts`; production modules must not embed fake responses.
7. Every new backend dependency gets a line in `docs/api-contract.md`.
8. Verify with `npx tsc --noEmit` and `npm run lint` before calling work done.

## Local development

```bash
npm install            # dependencies
npx expo start --web   # dev server
npx tsc --noEmit       # typecheck
npm run lint           # eslint
node scripts/brand/render.mjs   # regenerate brand PNGs (needs sharp)

# API (worker/), deployed through the Sites deployer with the manifest
node scripts/seed-api.mjs https://esogram-api-7rwbs1-preview.freebuff.site
```

Seed login: `demo / demo12345` (also `crabyatwork / crabby12345`, `shinchan / shinchan12345`,
`billa_bad / billa12345`). Run the seed again to refresh the demo data.

Set `EXPO_PUBLIC_API_URL` to the Worker origin to leave mock mode:
with it set, `lib/api.ts` and `lib/feed.ts` call the API; without it they serve
`lib/mocks.ts` / the bundled sample feed.
