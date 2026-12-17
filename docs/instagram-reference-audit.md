# Instagram reference branch audit and Esogram design adoption

## Reference branch inspection

Inspected `upload-source-code` at commit `a510d534d61f2d8a4a89277b2d8cee7053fdac84`.

- The recursive Git tree contains 8,057 paths.
- It contains no `.js`, `.jsx`, `.ts`, or `.tsx` source files.
- The root contains Android package artifacts such as `classes.dex`, `resources.arsc`, `AndroidManifest.xml`, native libraries, and a large `res/` and `assets/` resource tree.
- The reference is therefore an extracted Android APK/resource dump, not Instagram's editable app source and not a React Native project.
- The resources include feed, stories, Reels, camera, layout, profile, sticker, and music-related assets/configuration examples. These can inform visual measurements and interaction design, but APK internals must not be copied into Esogram's source or treated as reusable implementation code.

## Font findings

The APK tree exposes these TTF files:
- `FBDisplayLightSlim.ttf`
- `FBWordmarkRegularSlim.ttf`
- `FacebookNarrow_A_Rg.ttf`

These are Facebook display/wordmark fonts, not an Instagram UI font family. The reference also contains Instagram typeface-outline image resources, which are artwork rather than scalable text fonts. They are not adopted as app-wide fonts.

Esogram uses:
- Roboto for all app text (Medium, SemiBold, Bold and ExtraBold), matching the Instagram Android reference feed, with the native system face for body copy (Roboto on Android, San Francisco on iOS).
- DM Sans ExtraBold only for the Esogram brand wordmark.
- Caveat only for handwritten story treatments.
- DM Mono only for the user-chosen "mono" story text effect; no UI text uses a monospace face.

Legacy `Poppins-*` and `Inter-*` font-family names are registered as compatibility aliases to the corresponding Roboto weights, preventing missing-font fallbacks while screens are migrated to shared typography tokens.

## Shared layout and typography baseline

The existing Esogram app already has shared responsive layout primitives in `lib/layout.ts`:
- 12–24 dp adaptive gutters.
- A 600 dp maximum content width on wide screens.
- Responsive 3/4/5-column grid sizing.
- Safe-area insets and a 48 dp minimum touch target.
- Shared media aspect-ratio clamping.

The shared typography scale lives in `lib/typography.ts`, spacing/radius/motion tokens in `lib/design.ts`, and light/dark palettes in `lib/theme.tsx`. These are the app-wide foundations to use for screen-by-screen visual alignment. Existing account, feed, messaging, media, and Cloudflare/Firebase data flows remain separate from this presentation layer.

## Implementation in this branch

- `src/theme/fonts2026.ts` now registers the shared type families and legacy aliases from the root font loader.
- `lib/typography.ts` documents the native-first body font and DM Sans branded-heading roles accurately.
- `screens/StoryTagPeopleScreen.tsx`, `screens/TagSettingsScreen.tsx`, `screens/TagApprovalScreen.tsx`, `screens/DiscoveryHashtagFeedScreen.tsx`, `screens/AddLocationStoryScreen.tsx`, and `screens/DiscoveryExploreScreen.tsx` no longer load separate Poppins/Inter font bundles per screen; they use the root-loaded shared aliases.
- Explore now uses the shared responsive content width and adaptive horizontal gutters. Profile uses the same shared content-width token rather than a local hard-coded width.
- Home, StoryTray, FeedHeader, and other existing screens already consume `lib/layout.ts`; Reels intentionally remains full-bleed for its vertical video player.
- The sign-in and registration routes now use the root-loaded font lifecycle and shared typography tokens instead of registering another font bundle on the registration screen.
- Comments and notifications use the shared type scale and responsive content width.
- Direct inbox rows, chat headers, and audio/video call stages use the shared typography scale; existing dark video-call and light audio-call surfaces remain intentionally distinct.
- Settings headers, account summary, and settings rows use the shared typography scale through the settings UI kit.
- Music discovery, music search, and the Story music sticker use the shared light/dark palette and responsive content sizing. The Reel trim screen now uses root-loaded typefaces instead of a screen-level font hook.
- These are visual-system migrations, not a claim that every nested route or every editor interaction has been completed. The camera and full Edits-style editor retain their dedicated full-screen media layouts and need device-level visual validation.
- No APK internals, backend services, account data, or production branch files were replaced.
