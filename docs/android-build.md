# Android APK build — EAS + Cloudflare Worker

Status on 2026-12-08: **built and verified**. GitHub Actions run 48173359026 (`Android APK`,
workflow_dispatch on `main`) finished with every step successful:

- APK artifact `esogram-android-apk` (37.9 MB zip, 81 MB APK), kept 30 days
- `android-build-logs` artifact, kept 14 days
- Run page: https://github.com/davidelvisaghamomwan-a11y/esogram/actions/runs/48173359026

EAS is configured (`eas.json`) but not linked to an Expo account here, so the build runs
through Gradle on the GitHub runner instead. That path needs no Expo account.

## Target backend

- Worker `esogram-api`: `https://esogram-api.davidelvisaghamomwan.workers.dev`
- D1 `Esogram` bound as `DB`, R2 `esogram` bound as `FILES`
- The Android bundle reads it from `EXPO_PUBLIC_API_URL`; no `freebuff.site` origin is used.

## Files changed

| File | Change |
| --- | --- |
| `eas.json` | New. `production` and `preview` profiles build an **APK** (`android.buildType: "apk"`) with `EXPO_PUBLIC_API_URL` set to the Worker. `cli.appVersionSource: "local"` takes the version from `app.json`. |
| `app.json` | Added `android.package: "com.esogram.app"` and `android.versionCode: 1`. Name, icon, splash, scheme and plugins are unchanged. |
| `lib/config.ts` | Fallback origin changed from the old preview URL to the Worker (the env var still wins). |
| `.env.example` | Example origin changed to the Worker. |
| `AGENTS.md`, `docs/api-contract.md` | Deployment facts updated to name the live Worker. |

## Build commands

GitHub Actions (`.github/workflows/android-apk.yml`) does all of this on `ubuntu-latest`:
`npm ci` → `npx tsc --noEmit` → `npm run lint` → `npx expo prebuild --platform android` →
`./gradlew assembleRelease` → check the bundle origin → upload the APK. It runs from the
**Actions → Android APK → Run workflow** button, or on a `v*` tag.

Local equivalent, and the optional EAS path:

```bash
npm ci
npx tsc --noEmit
npm run lint
npx expo-doctor
npx eas-cli build --platform android --profile production   # needs an Expo account token
```

## Verification performed

| Check | Result |
| --- | --- |
| `npm ci` | exit 0 |
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | exit 0 |
| `npx expo-doctor` | 18/18 checks passed |
| `npx expo config --type public` | valid; `android.package` = `com.esogram.app`, `versionCode` 1 |
| `npx expo export --platform android` | exit 0; Hermes bundle 2.72 MB |
| Worker URL in that Android bundle | present |
| `freebuff.site` in that Android bundle | absent |
| `GET /api/health` | 200 `{db: true, files: true, email_provider: "resend", email_sender: "resend_default", reset_codes_in_response: false}` |
| `POST /api/auth/register` | 201 + token (D1 write OK) |
| `POST /api/auth/login` | 200 + token |
| `GET /api/me` with token | 200; 401 after logout |
| `POST /api/uploads` (PNG) | 201, R2 key `post/<user>/<uuid>.png` |
| `GET /media/<key>` | 200 `image/png`, 79 bytes |
| `POST /api/posts` | 201, post in D1 |
| `GET /api/home`, `/api/explore`, `/api/search`, `/api/search/suggestions` | 200 |
| `GET /api/users/:username`, `/api/users/:username/posts` | 200 |
| `POST /api/posts/:id/like`, `/save`, `/comments` | 200 / 200 / 201 |
| `POST /api/auth/logout` | 200 |
| `POST /api/auth/password-reset/request` | **502 `email_send_failed`** |

Apk checks from the CI run (all success):

| Check | Result |
| --- | --- |
| APK package id | `com.esogram.app` |
| APK app name | `Esogram` |
| JS engine | Hermes bytecode v96, `assets/index.android.bundle` |
| Worker origin in bundle | present (1 match) |
| `freebuff.site` in bundle | 0 matches |
| ABI libraries | arm64-v8a, armeabi-v7a, x86, x86_64 |
| Signing | APK Signature Scheme v2 block present |
| APK size | 81 MB (37.9 MB zipped) |

The `apkcheck` account and its test post from this run are still in the D1 database.

## Remaining blockers

1. **Password reset email.** `RESEND_API_KEY` is set on the Worker, but the sender is
   Resend's `onboarding@resend.dev`, which only delivers to the Resend account owner. Set
   `RESET_FROM` to a verified-domain sender.
2. **No seed data.** The Worker answers `posts: []` and `users: []` because D1 `Esogram` is
   empty apart from the check account. Register accounts or seed it.
3. **Test signing key.** `expo prebuild` signs the release APK with the debug keystore, so the
   APK installs for testing but cannot go to Google Play. Add a real keystore
   (`ANDROID_KEYSTORE_BASE64` + alias/password secrets) before a store release.
4. **EAS not linked.** `extra.eas.projectId` is absent because no Expo account was used. Run
   `eas init` with an Expo account if the EAS cloud path is wanted later.
