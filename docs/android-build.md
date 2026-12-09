# Android APK build — EAS + Cloudflare Worker

Status on 2026-12-08: **built and verified**. GitHub Actions run 48173359026 (`Android APK`,
workflow_dispatch on `main`) finished with every step successful:

- APK artifact `esogram-android-apk` (37.9 MB zip, 81 MB APK), kept 30 days
- `android-build-logs` artifact, kept 14 days
- Run page: https://github.com/davidelvisaghamomwan-a11y/esogram/actions/runs/48173359026

EAS is configured (`eas.json`) but not linked to an Expo account here, so the build runs
through Gradle on the GitHub runner instead. That path needs no Expo account.

## Build on 2026-12-09 (Firebase auth)

Run 48225721760 (`Android APK`, workflow_dispatch on branch `freebuff/apk-firebase`) finished with
every step successful. The Gradle step ran 21 minutes.

| Check | Result |
| --- | --- |
| APK | `esogram-android-release.apk`, 81 MB, sha256 `01a557f28edd94c91a14191c83a200e198f4cf159f4bbdd4a87557527be914f9` |
| Signing | `[signing] Release build will use release.keystore` — the release key, and no debug certificate inside the APK |
| Signature scheme | v2 block present (`APK Sig Block 42`) |
| Firebase config in `assets/index.android.bundle` | `esogram-fa6c6` 1 hit, API key 1, app id 1 |
| Worker origin in the bundle | `esogram-api.davidelvisaghamomwan.workers.dev` 1 hit; `freebuff.site` 0 |
| Package / activity | `com.esogram.app`, `com.esogram.app.MainActivity` |
| ABIs | arm64-v8a, armeabi-v7a, x86, x86_64 |
| Permissions | INTERNET, ACCESS_NETWORK_STATE, CAMERA, RECORD_AUDIO, READ/WRITE_EXTERNAL_STORAGE, VIBRATE |

The workflow now supplies the four Firebase values itself when the repository secrets are empty
(they are public values, already inside every install) and fails the build when the bundle lacks the
project id. The Firebase web config lives in the ignored `.env` for local runs.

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

## Release keystore

The release APK is signed with a real keystore, not the debug key. `expo prebuild` writes the
debug key onto the release build type, so `scripts/android/configure-release-signing.mjs` runs
after prebuild and switches it to the release key.

| Item | Value |
| --- | --- |
| Alias | `esogram` |
| Type | PKCS12, RSA 2048 |
| Valid until | 2054-04-25 |
| Certificate SHA-256 | `BD:7F:46:64:15:20:5F:5D:FB:88:AC:A4:A7:F5:98:0D:27:A9:78:F4:4A:38:63:36:94:1A:AE:91:AC:0F:BD:F7` |

Repository secrets hold the key material: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. The local copies live in `.keys/` (gitignored):
`esogram-release.keystore` and `signing.env`. **Back both up off this machine.** Losing them
means no future update can install over an installed Esogram.

Run 48180172056 proved the signing works: the APK's certificate SHA-256 equals the keystore's
fingerprint above.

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
| Signing | APK Signature Scheme v2, signer SHA-256 `BD:7F:46:64:...:BD:F7` (release keystore) |
| APK size | 81 MB (37.9 MB zipped) |

The `apkcheck` account and its test post from this run are still in the D1 database.

The `/api/auth/*` rows above describe the build before the move to Firebase Authentication.
Sign-in, sign-up and password reset no longer touch D1 passwords; see docs/api-contract.md →
"Auth".

## Remaining blockers

1. **The deployed Worker still runs the old password code.** `POST /api/auth/register` answers
   `400 weak_password` and `/api/auth/link` answers `404 No such endpoint`, so an APK built with
   Firebase sign-in gets `401` from `/api/me` with a valid Firebase token. The new
   `worker/src/index.js` must be deployed with `FIREBASE_PROJECT_ID=esogram-fa6c6`; the deploy
   needs Cloudflare credentials, which this workspace does not have.
2. **No seed data.** The Worker answers `posts: []` and `users: []` because D1 `Esogram` is
   empty apart from the check account. Register accounts or seed it.
3. **EAS not linked.** `extra.eas.projectId` is absent because no Expo account was used. Run
   `eas init` with an Expo account if the EAS cloud path is wanted later.
