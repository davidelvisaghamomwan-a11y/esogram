# Android APK build — EAS + Cloudflare Worker

Status on 2026-12-08: configuration is complete and verified. The APK is **not built yet**:
EAS needs an Expo account token that is not in this workspace. See "Remaining blockers".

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

```bash
npm ci
npx tsc --noEmit
npm run lint
npx expo-doctor
npx eas-cli build --platform android --profile production
```

`eas build` needs one of:

- `EXPO_TOKEN` in the environment (project secret), or
- `npx eas-cli login` with an Expo account.

On the first build EAS links the app to the account (`extra.eas.projectId`) and creates the
Android keystore.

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

The `apkcheck` account and its test post from this run are still in the D1 database.

## Remaining blockers

1. **No Expo account token.** `eas whoami` reports "Not logged in" and
   `eas build` stops with "An Expo user account is required". Add `EXPO_TOKEN` as a project
   secret (expo.dev → Access tokens), then the command above runs unattended.
2. **Password reset email.** `RESEND_API_KEY` is set on the Worker, but the sender is
   Resend's `onboarding@resend.dev`, which only delivers to the Resend account owner. Set
   `RESET_FROM` to a verified-domain sender.
3. **No seed data.** The Worker answers `posts: []` and `users: []` because D1 `Esogram` is
   empty apart from the check account. Register accounts or seed it.
4. **No local Android toolchain** in this workspace (no JDK, no Android SDK), so a local
   Gradle APK cannot be produced here either.
