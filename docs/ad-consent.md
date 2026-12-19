<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6ad30036c0f2138737919f4954f9a783c814aa0e332d81c969e07938d269b71d -->

# Advertising consent and cross-device consent sync

Google UMP handles European advertising choices. Cross-device reuse needs an
eligible consent group and a valid decision. Verify with two phones before release.

## How it works

At startup Firebase restores the session. The app sends only the 64-character
hex SHA-256 digest of `com.esogram.ump-consent-sync.v1:` plus the Firebase UID
as `consentSyncId` to UMP. It sends neither raw UID nor email in this request.
The hash is stable across phones and independent of the sign-in provider.

The app serializes native interactions. It checks the session between
`requestInfoUpdate` and `loadAndShowConsentFormIfRequired` so a stale update
cannot open a new form. The feed does not request consent. Logout and account
changes immediately block ads and invalidate pending results, even on re-login
to the same account. An already displayed native form may remain until dismissed.
[Google reserves reset for tests](https://developers.google.com/admob/android/privacy).
An offline or failed update leaves ads blocked.

**Settings → Privacy → Advertising privacy → Ad privacy choices** refreshes
the signed-in account before presenting Google's form. Ad requests pause until
the resulting status is read. UMP's `canRequestAds` controls eligibility; it is
not permission to personalize. Withdrawal may still allow limited ads.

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

1. Publish a European regulations message for each participating app using
   UMP (in-ad-unit deployment is ineligible). Android app ID:
   `ca-app-pub-7512724792621012~4786067904`.
2. In AdMob → Privacy & messaging → European regulations → Settings →
   Consent syncing → Add apps, select the eligible Esogram apps and Confirm.
3. For iOS set `EXPO_PUBLIC_ADMOB_IOS_APP_ID` to the registered iOS AdMob
   app ID before native build and rebuild. The fallback is Google's sample ID.

Sources: [AdMob consent groups](https://support.google.com/admob/answer/16472823)
and [UMP integration](https://developers.google.com/admob/android/privacy/sync-consent).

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
sign-out isolation, account switching, late-result safety, offline blocking, the
privacy options form and the web stub.

Manual, needs two Android phones and the AdMob console switch:

1. On phone A, sign in as account X in the EEA (or with UMP debug EEA). Complete
   the EU consent form.
2. On phone B, install the app, sign in as the same account X. Expect: no form
   (consent synced) and ads match the choice.
3. On phone B, sign out and sign in as account Y. Expect: account Y's own form
   (or its own stored choice); no ads before it answers.
4. In **Settings → Privacy → Advertising privacy**, open **Ad privacy choices**
   and withdraw consent. Verify the saved choice after restart and confirm ad eligibility follows UMP.


<!-- /coderabbit-ai-generated:v1 -->