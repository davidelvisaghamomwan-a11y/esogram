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

1. **Firebase is for authentication only.** Firebase Authentication (the JS SDK, email +
   password) creates accounts and sends password resets. Cloudflare (Workers + D1 + R2) still
   stores every row and every file: no Firestore, no Firebase Storage, no Firebase database.
   The Worker verifies the Firebase ID token (`FIREBASE_PROJECT_ID` secret) and maps
   `token.sub` to `users.firebase_uid` (new accounts also use it as `users.id`); passwords
   never reach the Worker. Other Firebase services
   (FCM, Crashlytics, Analytics) are still optional and not installed. See
   docs/api-contract.md → "Auth".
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
9. Colours come from `lib/theme.tsx` and sizes from `lib/layout.ts`. Screens follow the
   saved account theme (Light or Dark). The phone's light/dark setting must never change the app theme.
   No screen keeps its own hex colours, fixed card widths or fixed text-block heights: use
   a token, a share of the width, `aspectRatio` and `minHeight`. Touch targets are 48.
   The status bar icon colour follows the active theme from `app/_layout.tsx`.

## Local development

```bash
npm install            # dependencies
npx expo start --web   # dev server
npx tsc --noEmit       # typecheck
npm run lint           # eslint
node scripts/brand/render.mjs   # regenerate brand PNGs (needs sharp)
```

There are no demo accounts and no seed script. Every profile in D1 belongs to a real
sign-up; the app never renders a made-up account, post or story.

Set `EXPO_PUBLIC_API_URL` to the Worker origin to leave mock mode:
with it set, `lib/api.ts` and `lib/feed.ts` call the API; without it they serve
`lib/mocks.ts` / the bundled sample feed.
