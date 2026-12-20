# API keys

Every key the app and the Worker can use, what it turns on, and what happens
without it. Nothing here is required for the basic app: sign-in, photos,
stories, the feed, messages and profiles run on Firebase, D1 and R2 alone.

## Providers

One provider for each job. Four of these need no key of their own: the Firebase
app values already in `eas.json` cover them.

| Job | Provider | Where the code is |
| --- | --- | --- |
| Authentication emails | Firebase Authentication | `lib/api.ts` — `signUp` |
| Password reset emails | Firebase Authentication | `lib/api.ts` — `sendPasswordResetEmail` |
| Email verification | Firebase Authentication | `lib/api.ts` — `sendEmailVerification`, `reloadEmailVerified` |
| Login OTP by SMS | Firebase Phone Authentication | Not built. Skipped for now; see the note below. |
| Push notifications | Firebase Cloud Messaging | `lib/notificationApi.ts` sends the device token; the Worker sends with `FCM_SERVICE_ACCOUNT_JSON` |
| In-app notifications | Cloudflare D1 | `notifications` table, `GET /api/notifications` |

With this set, the mail and SMS secrets below are optional. Leave `RESEND_API_KEY`,
`BREVO_API_KEY`, `MAIL_FROM` and the `TWILIO_*` values unset and nothing in the
list above stops working. They only turn on the Worker's own SMS codes and email
reports; the app proves an email with the Firebase link.

**Phone sign-in needs a native module.** The app uses the Firebase JavaScript
SDK. That SDK does its phone sign-in with a browser check (reCAPTCHA), so it
works on the web build only. On Android it needs `@react-native-firebase/auth`
and a new development build. Until that is added, the phone code path in the
Worker (`TWILIO_*`) is the only way to send a code to a phone.

## The smallest set that works

Six values run the whole social app: Firebase Authentication for accounts, D1
for every row, R2 for every file.

| Where | Name |
| --- | --- |
| Worker secret | `FIREBASE_PROJECT_ID` |
| App | `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID` |
| App | `EXPO_PUBLIC_API_URL` |

The four Firebase app values are public and come from the Firebase console
(Project settings → Your apps → Web app config). The Worker turns them into a
check: it reads the token's project, so the same project id goes to the secret.
The D1 database (`DB`) and the R2 bucket (`FILES`) are bindings, not keys.
Everything below this point is optional.

## Where each key goes

| Place | Set with | Reaches |
| --- | --- | --- |
| Worker secret | `npx wrangler secret put NAME` (or the Cloudflare dashboard → Worker → Settings → Variables and Secrets) | `worker/src/index.js` through `env.NAME` |
| App key | `EXPO_PUBLIC_*` in the EAS `env` block (`eas.json`), a local `.env`, or the build environment | the app bundle; these are public values |

Never put a Worker secret in the app: the bundle is public.

## Worker secrets

| Key | Turns on | Without it |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Checks every Firebase ID token | **Every signed-in call fails.** This one is required. |
| `STRIPE_SECRET_KEY` | Stripe Checkout and Connect transfers; accepts `sk_test_`/`rk_test_` for testing or `sk_live_`/`rk_live_` for production | Checkout and creator transfers answer `503` |
| `STRIPE_WEBHOOK_SECRET` | Verifies Stripe callbacks; use the matching test/live webhook signing secret | The webhook refuses the call |
| `STRIPE_PREMIUM_MONTHLY_PRICE_ID` | Stripe recurring Price ID for monthly Esogram Premium |
| `STRIPE_PREMIUM_YEARLY_PRICE_ID` | Stripe recurring Price ID for yearly Esogram Premium |
| `SIGHTENGINE_API_USER` | AI safety scan of new photos, videos, posters and stories | Scan is off; content publishes unscanned |
| `SIGHTENGINE_API_SECRET` | Same, the second half of the pair | Same |
| `SIGHTENGINE_MODELS` | Which Sightengine models run (default `nudity-2.1`) | Runs `nudity-2.1`, `violence`, `weapon`, `gore-2.0`, `offensive-2.0`, `self-harm` and `recreational_drug` |
| `AI_MODERATION_ENABLED` | The switch. Must be `true` to scan | Scan is off, even with the keys above |
| `OPENAI_API_KEY` | AI Studio: caption, hashtags, AI host chat, reel ideas | Those routes answer `503` |
| `GIPHY_API_KEY` | GIF and sticker search through the Worker | The GIPHY routes answer `503` |
| `AUDIUS_API_KEY` | Music search and the stream proxy | Music routes answer `503`; a post can still have no soundtrack |
| `SERPAPI_API_KEY` | Instagram profile lookup and AI Character public profile import through the Worker | `/api/instagram/profile` and the Instagram import routes answer `503` |
| `APIFY_TOKEN` | Optional Apify `apify/instagram-scraper` lookup for full carousel slides and real video/Reel files during AI Character Instagram import | Import still stores the avatar and single photos; Reels, videos and multi-slide carousels are reported unavailable |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Stream video upload and live | Video upload and live answer `503` |
| `CLOUDFLARE_STREAM_API_TOKEN` | Same, the token half | Same |
| `FCM_SERVICE_ACCOUNT_JSON` | Push notifications | No push is sent; in-app notifications still work |
| `TWILIO_ACCOUNT_SID` | Phone number codes | Phone verification is off |
| `TWILIO_AUTH_TOKEN` | Same (or use the API key pair below) | Same |
| `TWILIO_API_KEY` | Same, key-pair style | Same |
| `TWILIO_API_SECRET` | Same, key-pair style | Same |
| `TWILIO_FROM` | The sending number | Same |
| `TWILIO_MESSAGING_SERVICE_SID` | A messaging service instead of one number | Same |
| `BREVO_API_KEY` | Email codes and email reports | Email is off |
| `RESEND_API_KEY` | Email through Resend instead of Brevo | Email is off |
| `MAIL_FROM` | The sender address for Brevo and Resend | Email is off even with a provider key |
| `MAIL_FROM_NAME` | The sender name | The address is used alone |
| `GOOGLE_TRANSLATE_API_KEY` | Text and UI translation (comments, captions, live text and on-demand app strings) | Translation answers `503` |
| `DEEPGRAM_API_KEY` | Live speech transcription and live audio translation | Live translation answers `503` |
| `ADMOB_REWARDED_COINS` | Production rewarded ad unit that grants non-transferable Esogram reward points | Reward points ads are unavailable |
| `ADMOB_REWARDED_AI` | Production rewarded ad unit that grants AI credits | AI rewarded ads are unavailable |
| `ADMOB_PUBLISHER_ID` | AdMob network revenue in the creator report | The report says AdMob is not connected |
| `ADMOB_OAUTH_TOKEN` | Same, the access token | Same |
| `CREATOR_EUR_PER_USD` | Optional USD-to-EUR override for creator transfers; otherwise the Worker uses the latest ECB reference rate | Automatic ECB fallback is used when unset |

Each rewarded unit must also have this AdMob server-side verification callback configured:
`https://esogram-api.davidelvisaghamomwan.workers.dev/api/ads/ssv`.
The AdMob reward values must be `50` / `coins` for the reward-points unit and `1` /
`ai_generation` for the AI-credit unit. Do not route rewarded points into gift balances
or creator cash earnings.

Stripe Connect creator transfers use the live or test `STRIPE_SECRET_KEY`. Reel gift earnings
are calculated in USD cents; for EUR-default accounts the Worker fetches the latest ECB
reference rate and stores the applied rate with each transfer. `CREATOR_EUR_PER_USD` is an
optional override, and should only be set to a current, verified rate. Test and live coin wallets, creator earnings and Connect accounts are stored separately; test purchases never become withdrawable live earnings.

`GET /api/health` answers `true` or `false` for most of these, so you can check a
deployment without signing in.

## App keys (`EXPO_PUBLIC_*`)

| Key | Turns on | Without it |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | The Worker origin | The app falls back to the built-in origin; set `mock` to run with no network |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | Sign-in, sign-up, password reset | **No sign-in.** Required |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | Same | No sign-in |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | Same | No sign-in |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | Same | No sign-in |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | Firebase storage reference (media itself stays on R2) | Optional |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Push registration | Optional |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | "Continue with Google" | The Google button is hidden |
| `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` | Google sign-in on Android | Same |
| `EXPO_PUBLIC_FACEBOOK_APP_ID` | "Continue with Facebook" | Facebook sign-in is unavailable |
| `EXPO_PUBLIC_GIPHY_API_KEY` | GIF search straight from the app (the Worker proxy is the normal path) | GIF search uses the Worker |
| `EXPO_PUBLIC_ADMOB_REWARDED_COINS` | Production rewarded points ad unit in the native build | Reward points ads are unavailable in release builds |
| `EXPO_PUBLIC_ADMOB_REWARDED_AI` | Production AI-credit rewarded ad unit in the native build | AI rewarded ads are unavailable in release builds |
| `EXPO_PUBLIC_DM_SOCKET_URL` | Live message events over Socket.io | Messages still send; no live typing or instant delivery |


Facebook sign-in uses Meta OAuth to obtain an access token, then Firebase Authentication (`FacebookAuthProvider`) to establish the Esogram session. Set the same Facebook App ID and App Secret under Firebase Console → Authentication → Sign-in method → Facebook. The App ID is public and is included in all EAS build profiles; the App Secret must stay in Firebase and must never be added to the app bundle or Git repository. The Meta app must also have Facebook Login enabled and the app's OAuth redirect URI allow-listed.

## The smallest useful set

To run the app with photos, stories, feed, profiles and messages:

- Worker: `FIREBASE_PROJECT_ID`
- App: the four `EXPO_PUBLIC_FIREBASE_*` keys and `EXPO_PUBLIC_API_URL`

Add the rest one feature at a time. Check `GET /api/health` after each secret.
