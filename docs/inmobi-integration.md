# InMobi Android native ads

Esogram uses the direct InMobi Android SDK 11.6.0 integration for the single native placement shared by the Home feed and Reels. Audience Bidding is not used. No interstitial or rewarded InMobi formats are exposed.

- InMobi account ID: configured in `components/ads/InMobiNativeCard.tsx`.
- Native placement ID: configured in `components/ads/InMobiNativeCard.tsx`.
- App Key: dashboard inventory identifier only; direct SDK initialization uses the Account ID and the ad request uses the Placement ID.
- SDK initialization and ad loading are gated by the existing UMP consent result. InMobi 10.7.5+ automatically reads IAB TCF/GPP signals from an integrated CMP.
- Android only. iOS continues using the existing AdMob native placement.
- Existing AdMob native ads remain the fallback when InMobi fails to initialize or fill.

Keep InMobi dashboard Test Mode enabled during integration verification. Disable it only for a verified production release. The native module requires a custom EAS/Gradle build; Expo Go cannot load it.

The InMobi 11.6.x SDK requires Kotlin 2.x and Android Gradle Plugin 8.9.3 or newer. Confirm the generated native build toolchain meets those requirements before publishing.
