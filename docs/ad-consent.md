# Advertising consent and cross-device consent sync

Status: implemented in `lib/ads/mobileAds.ts`; the AdMob console switch below is the
only external step.

## How it works

1. **Firebase first.** `initializeMobileAds()` runs once at app start
   (`app/_layout.tsx`). It waits for `auth.authStateReady()` before any ad call.
   A logged-out session never calls UMP, never initializes the Mobile Ads SDK and
   never shows ads.
2. **Account-linked sync ID.** For a signed-in Firebase account the app computes
   `SHA-256("com.esogram.ump-consent-sync.v1:" + uid)` with `expo-crypto`
   (`createConsentSyncId`). The result is 64 lowercase hex characters, which
   matches Google's UMP format (`^[0-9a-zA-Z+.=/\_$,{}]{22,150}$`, or a UUID).
   - Same account on every phone → same ID.
   - Different accounts → different IDs.
   - The raw Firebase UID, email address and any other direct identifier are
     never sent to Google. Only the hash goes to `AdsConsent.gatherConsent({ consentSyncId })`.
3. **UMP decides.** `gatherConsent` calls `requestInfoUpdate` with the sync ID and
   then `loadAndShowConsentFormIfRequired`. Google shows the European regulations
   form only when the country needs it and no valid decision exists for that sync
   ID. A consent decision already stored on Google for the same ID is applied
   without asking again, including on a new phone.
4. **Ads only after permission.** The Mobile Ads SDK is initialized only when UMP
   returns `canRequestAds: true`. Ad components (`AdBanner`, `AdMobNativeCard`,
   `InterstitialHost`, `RewardedAdModal`, the rewarded screen in `app/ads/watch.tsx`)
   also check `useAdConsentAllowed()` and hide themselves while consent is missing,
   during an account switch and after sign-out. No consent form is drawn inside
   the feed; UMP shows its own form.
5. **Account switch and sign-out.** `auth.onAuthStateChanged` detects a new account.
   The old account's ads are blocked at once, `AdsConsent.reset()` clears the
   device's local UMP consent storage so the next account cannot inherit the old
   decision, and the next account fetches its own decision with its own sync ID.
   A late UMP result for the previous account is ignored. Sign-out turns ads off
   and requests nothing.
6. **Offline safety.** If `gatherConsent` fails (no network, UMP error), ads stay
   blocked for that account. The app never keeps its own "consented" flag and
   never reuses another account's local decision.
7. **Settings.** `app/settings/privacy.tsx` → **Advertising privacy → Ad privacy
   choices** calls `AdsConsent.showPrivacyOptionsForm()`. That lets a user review,
   change or withdraw the choice. Afterwards the app re-reads `getConsentInfo()`
   and turns ads off immediately when `canRequestAds` is false, or when nobody is
   signed in. On web the button shows a message; no native ad SDK exists there.

## SDK requirement

`consentSyncId` is exposed by `react-native-google-mobile-ads` from version
**17.5.0** (checked against 17.6.1). That version has peer dependency
`react-native >= 0.86.0`, so the app uses **Expo SDK 57 / React Native 0.86.3**
and `react-native-google-mobile-ads` 17.6.1.

| Native SDK (Android) | Version |
| --- | --- |
| Google Mobile Ads | 25.5.0 |
| User Messaging Platform (UMP) | 4.0.0 |
| Minimal Android SDK | 24 |
| Compile/target SDK | 36 |

| Native SDK (iOS) | Version |
| --- | --- |
| Google Mobile Ads | 13.13.0 |
| User Messaging Platform (UMP) | 3.1.0 |

The installed 17.6.1 native modules forward `consentSyncId` on both platforms
(`ReactNativeGoogleMobileAdsConsentModule.java`: `paramsBuilder.setConsentSyncId`,
`RNGoogleMobileAdsConsentModule.mm`: `parameters.consentSyncID`).

## Required AdMob configuration (external step)

Google's consent sync is a **beta** feature that only works when it is turned on
for the app in AdMob. Do this once in the AdMob account that owns
`ca-app-pub-7512724792621012~4786067904`:

1. Open **Privacy & Messaging** (also called *Privacy & messaging* in some
   accounts) → **European regulations**.
2. Enable **Consent syncing** (beta) for the Esogram Android app (and the iOS app
   if it is published). This option is offered only for eligible apps. If a
   group is shown, add every app that should share the same consent decision.
3. Publish a **European regulations message** (GDPR) and attach it to the app.
   Add US state regulations messages if ads are shown in those states.
4. Keep the AdMob app ID in `app.json` and the production ad unit IDs in
   `config/ads.ts` unchanged.

Without step 2, UMP still shows the normal consent form per device, but Google
does not store or fetch the decision across devices by `consentSyncId`, so a
second phone may ask again. That is an account-console setting, not a code issue.
To test EEA behaviour on a device without being in the EEA, pass UMP debug
settings (`debugGeography: AdsConsentDebugGeography.EEA`,
`testDeviceIdentifiers`) from a debug-only call; production code does not set
them.

## What is not implemented

- **Cloudflare D1 does not store consent.** No Worker endpoint, table or
  migration reads or writes consent. Consent state lives only in Google UMP and
  the Google consent server, linked to the hashed sync ID. The Worker ad tables
  (`hideAds`, personalized-ads preference) are separate app settings and are not
  used for UMP consent. `docs/api-contract.md` is unchanged.
- No local "already asked" flag is stored, on purpose: UMP and Google decide when
  a form is needed.

## Verification

Automated: `node --test scripts/ad-consent-sync.test.cjs` (run in the
`Esogram CI` and `Android APK` workflows). It checks the stable SHA-256 sync ID,
that the raw UID is never sent, different IDs per account, logged-out behaviour,
sign-out reset, account switching, late-result safety, offline blocking, the
privacy options form and the web stub.

Manual, needs two Android phones and the AdMob console switch:

1. On phone A, sign in as account X in the EEA (or with UMP debug EEA). Complete
   the EU consent form.
2. On phone B, install the app, sign in as the same account X. Expect: no form
   (consent synced) and ads match the choice.
3. On phone B, sign out and sign in as account Y. Expect: account Y's own form
   (or its own stored choice); no ads before it answers.
4. In **Settings → Privacy → Advertising privacy**, open **Ad privacy choices**
   and withdraw consent. Expect ads to stop at once and to stay off after restart.
5. Repeat steps 1–2 with the AdMob consent sync switch off. Expect the form on
   phone B again (confirms the console switch is the only missing piece).
