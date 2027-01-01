# Esogram — Agent Handover

**Purpose:** onboarding and technical map for an agent with no prior Esogram context.  
**Repository:** `davidelvisaghamomwan-a11y/esogram`  
**Branch inspected:** `feat/beauty-ar-camera` (7 commits ahead, 70 commits behind `origin/main`)  
**Source snapshot:** `51b7e236f7f69976f4c2b9d8c30ec4bdb6dbe824` (2026-12-31; verified locally on 2027-01-01)

> This document describes the inspected branch, not an assertion that every feature has been tested on a physical device. Treat every item marked NOT TESTED as unverified. Read `AGENTS.md` before changing anything.

## 1. Project summary

Esogram is an Instagram-style social networking app. Users can create accounts, publish photo posts, Reels and Stories, follow profiles, interact with posts, use messaging, and create/edit media in a multi-track editor. The project also contains AI-character, moderation, creator and monetisation features.

### Technology

- **Mobile client:** Expo SDK 54, React Native 0.81, TypeScript, `expo-router` routes, plus some legacy/native navigation wrappers.
- **Camera/media:** `expo-camera` for the main capture screen; `react-native-vision-camera` + frame processors for the isolated Natural Beauty preview; `expo-av` / `expo-video` for playback; `react-native-compressor` and native helpers for media processing.
- **Rendering:** React Native views, Skia, LUT/filter helpers, and a WebView-based Jeeliz runtime for downloadable AR effects.
- **State/data:** Zustand stores, typed domain models, repository/API helpers under `lib/`.
- **Backend:** Cloudflare Worker in `worker/`, Cloudflare D1 for relational data, Cloudflare R2 for media objects. The app talks to the Worker; media uploads are proxied through Worker routes.
- **Authentication:** Firebase Authentication is the identity/login provider only. Firebase is not the app database or media store. App records live in D1; uploaded media lives in R2. Do not introduce Firestore or Firebase Storage.

Production Worker origin: `https://esogram-api.davidelvisaghamomwan.workers.dev`  
Firebase project identifier: `esogram-fa6c6`  
Android application ID: `com.esogram.app`

## 2. How to run

Use Node.js 22 (the Android APK workflow sets up Node 22) and npm. Run commands from the repository root.

```bash
# Reproducible dependency install (runs the repository postinstall patches)
npm ci

# Start Metro / Expo development server
npx expo start

# If using an installed development-client APK
npx expo start --dev-client

# TypeScript typecheck (there is no package.json typecheck script)
npx tsc --noEmit

# ESLint via Expo
npm run lint

# Remote Android APK build (EAS CLI must be available through npx)
npx eas-cli build --platform android --profile production
```

`eas.json` defines `development`, `preview`, and `production` Android profiles; all are configured to produce APKs. `development` is an internal development-client APK. `preview` is an internal distribution APK. `production` is the release profile.

The repository also has a GitHub Actions APK workflow at `.github/workflows/android-apk.yml`. It installs with `npm ci --prefer-offline --no-audit --no-fund`, sets up JDK 17 and Gradle caching, runs a substantial test suite and builds the Android APK. It is configured for `workflow_dispatch`, pushes to `main`, and pull requests targeting `main`; a feature branch alone does not automatically match the push trigger. Use the workflow UI or an appropriately targeted PR when CI APK output is required.

Useful package scripts currently present:

- `npm run start` — `expo start`
- `npm run android` — `expo start --android`
- `npm run ios` — `expo start --ios`
- `npm run web` — `expo start --web`
- `npm run lint` — `expo lint`
- `npm run test:media`, `npm run test:screens`, `npm run reels-format`, `npm run reels-caption`

Do not assume `npm run typecheck` or `npm run build:android` exists; neither is defined in the inspected `package.json`.

## 3. Folder map

| Path | Responsibility |
|---|---|
| `app/` | Expo Router route files and route groups. Most route files are thin wrappers around feature screens. Create routes include `app/create-flow/`, `app/create/`, and `app/create/reel/`. |
| `components/` | Shared UI components, reusable controls, filters, effects, feed/story/post UI, and editor controls. |
| `lib/` | Shared application logic: API client, configuration, domain helpers, stores/hooks, media utilities, filters/effects catalogues, audio, timeline calculations, and export helpers. |
| `worker/` | Cloudflare Worker backend, API routes, D1 queries/migrations and R2 integration. Main entry point: `worker/src/index.js`. |
| `assets/` | App icons, fonts, editor fonts, filter artwork, AR thumbnails/artwork, models, stickers and media assets. MediaPipe model: `assets/models/face_landmarker.task`. |
| `src/screens/` | Larger screen implementations and older navigation-layer screens. This is where the primary camera and TikTok-style editor implementations currently live. |
| `src/features/beauty-camera/` | Isolated live Natural Beauty camera feature, landmark helpers and Skia shader. |
| `src/components/camera/` | Camera-specific reusable components, including the WebView-based AR camera. |
| `src/components/reel/` | Reel effect overlay/thumbnail and reel presentation components. |
| `config/` | Built-in filter catalogue and related configuration. |
| `plugins/` | Expo config plugins, including bundling the MediaPipe model into native builds. |
| `docs/` | Architecture, API contract, build, key and feature notes. |

### Main camera and editor entry points

- Main capture screen: `src/screens/CameraScreen.tsx`.
- Expo Router camera route wrappers: `app/create-flow/camera.tsx`, `app/create/camera.tsx`.
- Main editor implementation: `src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx`.
- Editor route/wrappers: `app/create-flow/editor.tsx` and the navigation/editor handoff code.
- Main camera effect sheet/carousel: `src/screens/CameraEffects.tsx`, `src/screens/CameraEffectSheet.tsx`.
- Main AR camera: `src/components/camera/AREffectCamera.tsx`.
- Reel effect registry/lookup: `lib/reelEffects.ts`.
- Reel overlay renderer: `src/components/reel/EffectOverlay.tsx`.
- AR effect registry: `lib/arEffectCatalog.js`; fetch/cache/manifest logic: `lib/arEffects.ts`; runtime HTML/JS generation: `lib/arEffectsRuntime.ts`.
- Filter registries: `config/filters.ts` and `src/data/editorPresets.ts`.
- Generic filter rendering: `components/filters/FilteredLayer.tsx`, `FilterOverlay.tsx`, `FilterThumbnail.tsx`.
- Face filter test route: `app/face-filter/preview.tsx` (renders `FaceFilterPreview` from `components/face/FaceFilterPreview` using Google ML Kit on static sample images). Note: `app/face-filter/live-preview.tsx` does NOT exist in this branch.
- Natural Beauty camera component: `src/features/beauty-camera/BeautyCameraScreen.tsx` (isolated component; NOT TESTED on a physical device).

## 4. Camera and recording system

### Main camera implementation

`src/screens/CameraScreen.tsx` is the main create camera. It uses `expo-camera`'s `CameraView`, `useCameraPermissions`, and `useMicrophonePermissions`. It supports front/back facing, photo/video capture, zoom gestures, flash/light, timer, speed, gallery selection, multi-clip sequences, filters, retouch, green-screen backgrounds and effect selection.

There are two principal capture modes:

- **Photo:** `takePhoto()` uses `CameraView.takePictureAsync()` in the standard camera path. A selected downloadable AR package instead calls `AREffectCamera.capturePhoto()`. The resulting `MediaAsset` is passed to the editor. Photo background composition may go through the photo-background review/session before the asset is accepted.
- **Video:** `startRecording()` uses `CameraView.recordAsync()` on the native standard path, `startWebCameraRecording()` on web, or `AREffectCamera.startRecording()` when a downloaded AR package is active. `stopActiveRecording()` stops the active backend. Recording duration is checked; standard sequence mode can accumulate up to 20 clips subject to the mode's duration limit. Each accepted clip becomes a `MediaAsset`.

Standard-camera filter/effect selection is carried as metadata on the captured asset (`initialFilter`, `initialOnlineFilter`, `initialEffectId`, `initialEffectStrength`, and related values) and then passed into the editor. The regular Reel overlay is not a native camera frame-processor effect: the editor renders it over the media and includes supported effect windows in the video export pipeline. The separate Jeeliz AR path captures through its own WebView camera runtime.

### Add sound and music handoff

The camera owns `audioPreset: CreateAudioPreset | null`.

- `null` means **no added soundtrack**. The UI shows “Add sound”; the editor receives no initial audio preset. Do not invent a default song.
- Tapping Add sound opens `CameraSoundSheet`. Tabs are Hot, For You, Favorites and Recent. Search opens `CameraSoundSearchPage`.
- Selecting a track calls the camera's `onSelect`, stores `{ id, title, artist, streamUrl?, trackDuration, trimStart: 0, trimDuration }`, closes the sheet and stops the preview player.
- Once selected, the sound chip opens `CameraSoundTrimSheet`; `onDone(trimStart, trimDuration)` updates the preset. The selected sound can be removed, which clears the shared create audio preset and sets local state back to `null`.
- The sound page/create-flow bridge is in `src/navigation/createFlow.ts`. `CreateAudioPreset` carries the stable audio ID, title, artist, optional original-audio stream URL, source duration, trim start/duration and optional template. `openCreateWithAudio()` stores the preset before opening the picker. `getCreateAudioPreset()` reads it; `clearCreateAudioPreset()` and `clearEditorHandoff()` clear it.
- When the camera opens, it initializes its audio state from `getCreateAudioPreset()`. When the capture is handed to the editor, `openEditorWithAsset()` passes `audio: audioPreset`; multi-clip Continue passes the same audio field.
- The editor accepts this as `initialAudio`. A user who enters without selecting a track has `initialAudio === null`; the timeline must remain without an added music track.

Camera sound UI and handoff files: `src/screens/CameraSoundSheet.tsx`, `CameraSoundTrimSheet.tsx`, `CameraSoundSearchPage.tsx`, `src/navigation/createFlow.ts`, `src/screens/CameraScreen.tsx`, and `src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx`.

### Timeline and trim state

The editor is a timeline-based media editor, not just a single preview with decorative controls.

- Clip models are in `src/types/create.ts` (`EditorClip`, `TimedClipEffect`, `AudioTrack`, `VideoOverlay`, text/sticker overlays, and `EditorDraft`).
- Source clip `start`/`end` are source-time trim boundaries; timeline position is calculated from clip order, trim lengths and global speed using helpers such as `timelineDuration`, `timelineStartOf`, `timelineAtSource` and `sourceAtTimeline`.
- The editor state is held in the editor store (`useEditorStore`) and projected into the visible timeline. `TikTokStyleEditor.tsx` owns playhead, clip selection, trim/seek, overlays, audio cues, filters and effect windows.
- Music selected on the camera is initialized from `initialAudio`; the editor has a separate `timelineMusic` toggle and audio/timeline state. Timeline sound effects are represented as timed cues (`TimelineSoundCue`) with `startMs` and duration. Voiceover and overlay audio have their own timeline models.
- Video effect ranges are stored as `TimedClipEffect` ranges in seconds and are clipped to each source clip. The editor effect picker can select an effect, adjust strength and define its start/end range.
- Export code calculates clip trim/timeline positions and effect windows before handing the render plan to the media/export implementation. Inspect the current export path before changing timing or trim semantics; do not introduce a second timeline model.

## 5. Effects system

There is **more than one effects system**. Do not treat the camera filter catalogue, Reel 2D overlays, downloadable AR packages and Natural Beauty face tracking as interchangeable.

### A. Reel 2D overlay effects

- Registry and type: `lib/reelEffects.ts` (`ReelEffectKind`, `ReelEffectCategory`, `ReelEffectItem`, `ReelEffect`, `REEL_EFFECTS`, `FOUR_EFFECT`, `findReelEffect`).
- Selection in camera: `CameraEffectCarousel` / `CameraEffectStrip` in `src/screens/CameraEffects.tsx`; camera state `effectId` in `src/screens/CameraScreen.tsx`.
- Selection in editor: `EditorEffectPicker.tsx` under `src/screens/TikTokStyleEditor/`; chosen ID/strength/range is saved to clip effect state.
- Preview: `src/components/reel/EffectOverlay.tsx`, used by the editor preview. The camera captures the selected ID/strength as initial asset metadata; the normal 2D overlay is not composited by `CameraView.recordAsync()` itself.
- Export: `TikTokStyleEditor.tsx` builds `effectTimelineWindows`, passes non-Four overlay effect windows into the media render/export plan, and resolves IDs through `findReelEffect`. Verify the current export implementation before modifying it.
- These are decorative full-frame 2D overlays/visual treatments, not face-landmark masks.

| Name | ID | Main file(s) | Type | Status |
|---|---|---|---|---|
| Normal | `normal` | `lib/reelEffects.ts` | None/reset | Source-defined; NOT DEVICE TESTED |
| Sparkle | `sparkle` | `lib/reelEffects.ts`, `src/components/reel/EffectOverlay.tsx` | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Glow | `glow` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Vintage | `vintage` | same | 2D overlay/filter-like overlay | Source-defined; NOT DEVICE TESTED |
| Blur | `blur` | same | 2D overlay/filter-like overlay | Source-defined; NOT DEVICE TESTED |
| Neon | `neon` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Dreamy | `dreamy` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Film | `film` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Sunset | `sunset` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Confetti | `confetti` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Prism | `prism` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Aurora | `aurora` | same | 2D overlay | Source-defined; NOT DEVICE TESTED |
| Four | `four` | `lib/reelEffects.ts`, `src/screens/TikTokStyleEditor/FourVideoPreview.tsx` | Multi-view layout, not a face mask | Conditional support; NOT DEVICE TESTED |

The camera carousel's quick built-in order is Vintage, Glow, Sparkle, Normal, Sunset, Neon, Prism, Blur, Dreamy, Film, Confetti, Aurora. The camera sheet exposes the registry/search/favourites.

### B. Downloadable AR face/scene effects

- Catalogue: `lib/arEffectCatalog.js` (`AR_EFFECTS`, `AR_EFFECT_CATEGORIES`).
- API/download/cache/manifest types: `lib/arEffects.ts` (`ArEffect`, `ArEffectManifest`, `ArEffectPackage`, `loadArEffectPackage`, `downloadArEffect`).
- Runtime: `lib/arEffectsRuntime.ts`; engine assets are loaded from the Worker/R2 effect package and cached on device.
- Camera UI: `CameraEffectSheet.tsx` and `CameraEffects.tsx`.
- Camera rendering/capture: `src/components/camera/AREffectCamera.tsx` embeds the effect runtime in a `react-native-webview`; it receives photo/video capture messages from that runtime.
- Declared engine: Jeeliz FaceFilter (`jeeliz-facefilter`, version `3.4.3` in catalogue metadata), separate from MediaPipe Natural Beauty. The effect manifest currently declares `maxFaces: 1` and target FPS 30. Do not assume 2–4 faces are supported by this engine.
- Catalogue entries are procedural Esogram effect definitions; the catalogue does not prove that the corresponding Worker/R2 manifest and runtime assets are present or working.

| Name | ID | Type | Source files | Status |
|---|---|---|---|---|
| Pulse Hearts | `trending-pulse-hearts` | 2D particles/face-associated | `lib/arEffectCatalog.js`, `lib/arEffects.ts`, `lib/arEffectsRuntime.ts`, `AREffectCamera.tsx` | Catalogued; package/device NOT TESTED |
| Neon Shades | `trending-neon-shades` | Face mask/prop | same | Catalogued; package/device NOT TESTED |
| Aurora Butterflies | `new-aurora-butterflies` | Animated particles/face effect | same | Catalogued; package/device NOT TESTED |
| Golden Halo | `new-golden-halo` | Face-anchored magic prop | same | Catalogued; package/device NOT TESTED |
| Cat Mask | `mask-cat` | Face mask | same | Catalogued; package/device NOT TESTED |
| Superhero Mask | `mask-superhero` | Face mask | same | Catalogued; package/device NOT TESTED |
| Puppy Face | `animal-puppy` | Animal face mask | same | Catalogued; package/device NOT TESTED |
| Bunny Ears | `animal-bunny` | Face-anchored animal prop | same | Catalogued; package/device NOT TESTED |
| Soft Glow | `beauty-glow` | Beauty face treatment | same | Catalogued; package/device NOT TESTED |
| Rose Blush | `beauty-rose` | Beauty face treatment | same | Catalogued; package/device NOT TESTED |
| Googly Eyes | `funny-big-eyes` | Face mask/prop | same | Catalogued; package/device NOT TESTED |
| Disguise Mustache | `funny-mustache` | Face mask/prop | same | Catalogued; package/device NOT TESTED |
| Robot Buddy | `char-robot` | 3D-style face-anchored character | same | Catalogued; package/device NOT TESTED |
| Baby Dragon | `char-dragon` | 3D-style face-anchored character | same | Catalogued; package/device NOT TESTED |
| Neon Devil Horns | `neon-horns` | Face-anchored prop | same | Catalogued; package/device NOT TESTED |
| Neon Visor | `neon-visor` | Face mask/prop | same | Catalogued; package/device NOT TESTED |
| Star Crown | `magic-stars` | Face-anchored particles/prop | same | Catalogued; package/device NOT TESTED |
| Magic Portal | `magic-portal` | Face-associated scene overlay | same | Catalogued; package/device NOT TESTED |
| Fire Breath | `fire-breath` | Interactive face effect | same | Catalogued; package/device NOT TESTED |
| Smoke Halo | `smoke-halo` | Particle effect | same | Catalogued; package/device NOT TESTED |
| Heart Shower | `hearts-float` | 2D particles | same | Catalogued; package/device NOT TESTED |
| Confetti Pop | `particles-confetti` | 2D particles | same | Catalogued; package/device NOT TESTED |
| Galaxy Frame | `bg-galaxy` | Background/2D scene overlay | same | Catalogued; package/device NOT TESTED |
| Neon Frame | `bg-neon-frame` | Background/2D frame | same | Catalogued; package/device NOT TESTED |
| Rainbow Arc | `anim-rainbow` | Animated 2D scene overlay | same | Catalogued; package/device NOT TESTED |
| Flutter Friends | `anim-butterflies` | Animated particles | same | Catalogued; package/device NOT TESTED |
| Wink Star | `interactive-wink-star` | Interactive face effect | same | Catalogued; package/device NOT TESTED |
| Mouth Fireworks | `interactive-fireworks` | Interactive face effect | same | Catalogued; package/device NOT TESTED |

Assets/artwork for this catalogue are under `assets/ar-effects/`; engine/model files are fetched/cached as effect packages. The quick camera carousel shows a selected subset of 10 AR catalogue items; the full effect sheet is the broader catalogue surface.

### C. Photo/video colour filters

These are colour treatments (brightness/contrast/saturation/tint/warmth/fade/grain/vignette/LUT), not face masks.

**Built-in filter registry:** `config/filters.ts` (`Filter`, `FilterParams`, `NORMAL_FILTER`, `FILTERS`). Rendering: `components/filters/FilteredLayer.tsx`, `FilterOverlay.tsx`, `FilterThumbnail.tsx`; helpers: `lib/filters.ts`. Worker can return custom/public filter rows through `/api/filters`.

Built-in named filters in `config/filters.ts`:

- Base/classic: Normal (`original`), Clarendon (`clarendon`), Juno (`juno`), Gingham (`gingham`), Lark (`lark`), Lofi (`lofi`), Moon (`moon`), Reyes (`reyes`), Valencia (`valencia`), X-Pro II (`xpro`), Lo-Fi (`lo-fi`), Aden (`aden`), Perpetua (`perpetua`), Nashville (`nashville`), Sierra (`sierra`), Hudson (`hudson`), Kelvin (`kelvin`), Maven (`maven`), Stinson (`stinson`), Vesper (`vesper`), Noir (`noir`), Silver (`silver`), Film (`film`), Teal & Orange (`teal-orange`), Golden Hour (`golden-hour`), Soft Glow (`soft-glow`), Peach (`peach`), Night (`night`).
- Additional named Esogram filters: Warm (`esogram_warm`), Cool (`esogram_cool`), Retro (`esogram_vintage`), Glow (`esogram_glow`), Mono (`esogram_mono`), Dream (`esogram_effect1`), Film (`esogram_effect2`), Spark (`esogram_effect3`), Vintage (`esogram_effect4`), Focus (`esogram_effect5`), Bright (`esogram_tune1`), Vivid (`esogram_tune2`), Muted (`esogram_tune3`), Soft (`esogram_tune4`), Deep (`esogram_tune5`), Gray (`esogram_gray`), Grayscale (`grayscale`), Warm Up (`esogram_tune6`), Cool Down (`esogram_tune7`), Pop (`esogram_tune8`), Professional (`esogram_tune9`), Pastel (`esogram_tune10`), Bold (`esogram_tune11`), Blue (`esogram_cinema1`), Red (`esogram_cinema2`), Clear (`esogram_cinema3`), Pink (`esogram_cinema4`), Sky (`esogram_cinema5`).
- Generated LUT families: `LUT_SPARK_1`–`LUT_SPARK_15` (Spark 01–15) and `COLOR_WIDE_LUT_1`–`COLOR_WIDE_LUT_26` (Wide 01–26).

**TikTok-style editor filter presets:** `src/data/editorPresets.ts` (`FILTER_PRESETS`, `FILTER_TABS`). There are 54 named presets (including Normal/None). Names: Normal, Clarendon/Pure, Juno/Sunrise, Lark/Hawaii, Moon/Mirage, Gingham/Bookstore, Valencia/Quality, Saudade, Cafuné, Borogodó, Paris, Los Angeles, Oslo, Bright, Sunset, Clean, Crush, Vivid, HD, Twilight, Solo, Vibrant, Cloudy, Dusk, Midnight, Fog, Fresh, Cheese, Sea Salt, Berry, Cafes, Mocha, Afternoon, Vintage, Sakura, Cool, Fade, Enhance, Vacation, California, Kodak, Cinefilm, Fuji, 1940s, Stormy, Teal, Gothic, Nokia, Steel, Gotham, Exposure, Fisheye, Darkroom, Old Movie, Mono. The display labels for the first aliases are specified in `FILTER_PRESETS`; use the source as authoritative.

**Status:** source registries and render helpers exist. Individual presets have not all been checked on a physical Android/iOS device. A preset existing in a catalogue is not proof that its preview and export look identical.

### D. Natural Beauty live face effect (separate feature)

- Screen: `src/features/beauty-camera/BeautyCameraScreen.tsx`.
- Face filter test route: `app/face-filter/preview.tsx` (renders Google ML Kit `FaceFilterPreview` on static sample images; `app/face-filter/live-preview.tsx` does NOT exist in this checkout).
- Landmark helpers: `src/features/beauty-camera/constants/faceLandmarks.ts`.
- Skin shader: `src/features/beauty-camera/shaders/skinSmoothing.ts`.
- Model bundling: `plugins/withMediaPipeModel.js`; model asset `assets/models/face_landmarker.task`.
- Libraries: `react-native-vision-camera`, `react-native-mediapipe` native plugin/bridge, `@mediapipe/tasks-vision` dependency, and `@shopify/react-native-skia`.
- The native event type currently exposes `faceLandmarks`; it does not declare or consume blendshapes. Do not claim blendshape-driven expressions are available without adding/verifying that data path.
- MediaPipe returns normalized landmark coordinates (`x`, `y`, optional `z`). The helper maps normalized `[0..1]` x/y to frame pixel coordinates, with optional 0/90/180/270-degree rotation and optional horizontal mirroring.
- In this checkout (`feat/beauty-ar-camera`), `BeautyCameraScreen.tsx` calls the mapping with `mirror: Platform.OS === "android"`, `rotationDegrees: 0`. Verify actual device orientation and preview alignment on hardware before changing it.
- Current defaults in `BeautyCameraScreen.tsx`: skin smoothing `0.55` (55%), lipstick opacity `0.45` (45%), blush opacity `0.3` (30%).
- **Important:** this is an isolated component, not integrated into the production `CameraScreen` capture/editor path, and is **NOT TESTED** on a physical device. Do not call Natural Beauty production-ready based only on a successful build.

## 6. Effect status summary

- **Source-defined / catalogue-present:** the 12 Reel overlay effects, 28 AR catalogue entries, built-in colour filters, editor filter presets and Natural Beauty preview implementation.
- **Not proven working:** every effect's visual correctness on device, every downloaded AR package, front/back camera tracking fidelity, recording/export parity, multi-face AR, and the Natural Beauty frame processor runtime.
- **Known architectural distinction:** Jeeliz AR currently declares one tracked face; Natural Beauty is the separate MediaPipe path configured for up to four faces. Do not conflate their limits.
- **Known incomplete acceptance work:** record a single-face Natural Beauty video (left/right, closer/farther), record a two-face video showing auto-framing disabled and both masks active, and capture the processing FPS log.

## 7. Current status, defects and test gaps

### Confirmed from source / repository records

- Main camera has photo and video capture paths, camera permissions, clip sequences, filter/effect selection, sound selection/trim, and editor handoff.
- The editor has a clip/timeline state model, trim and seek calculations, music/audio cue state, timed effect ranges, text/sticker overlays and export planning.
- Sound sheet tabs Hot / For You / Favorites / Recent are present. The selected sound can be trimmed and removed; `null` represents no soundtrack.
- Reel effects have a shared registry and overlay component; the editor has a timed effect picker and effect-range state.
- AR effects use a separate WebView/Jeeliz runtime and a downloadable package/cache model.
- Natural Beauty is a separate preview route, not a replacement for the production camera.
- The previous sound-sheet work included the tabs and mini-player hide behavior (PR #147); do not regress this while changing the audio sheet.

### NOT TESTED / do not claim as working without evidence

- Physical Android or iOS capture for every camera mode and effect.
- All 28 AR package downloads, manifests, R2 object availability, tracking and capture output.
- Natural Beauty live tracking, 1–4 face stability, fifth-face rejection, mask alignment, orientation/mirroring, camera release, and actual FPS.
- Exact preview/export visual parity for every effect/filter.
- Audio timing/trim and soundtrack continuity on exported multi-clip reels.
- Every timeline overlap, crop, speed, overlay and audio combination.

### Overlap/layout bugs

No specific current overlap defect was verified in this source-only review. Do not invent one. Visual overlap is still **NOT TESTED** on device. When testing, inspect the camera effect carousel and shutter, camera top sound chip and flip control, bottom capture tools, sound trim sheet, editor timeline tracks, floating sheets, and keyboard-open states. A source build or typecheck does not establish that these surfaces do not overlap at small screen sizes.

### Known constraints to preserve

- Expo Go cannot run the native VisionCamera frame-processor/MediaPipe path; use a development or release build containing the native modules.
- The Natural Beauty live preview is isolated and must not silently replace the production create camera.
- The Jeeliz effect manifest declares one face max; four-face behavior belongs only to the MediaPipe Natural Beauty implementation until a separate AR engine change is proven.
- The regular Reel 2D overlay is an editor/render pipeline feature; do not claim `CameraView.recordAsync()` bakes React Native overlay views into the raw camera recording.
- A catalogue row or thumbnail is not proof that the corresponding effect package exists or that the effect renders correctly.

### Latest build evidence in this handover snapshot

GitHub Actions Android APK workflow run `53110279101` for commit `23ec47015fbf7779736df9290916d2c5d1adfa37` completed successfully on 2027-01-01. It produced an `esogram-android-apk` artifact. This proves that CI produced an APK for that commit; it does **not** prove the camera/AR effects were exercised on a physical device. Workflow: `https://github.com/davidelvisaghamomwan-a11y/esogram/actions/runs/53110279101`.

## 8. Rules for the next agent

Read `AGENTS.md` at the repository root before any code change. Its permanent rules include:

1. Firebase Authentication is identity/login only. D1 stores app rows; R2 stores files. Do not add Firestore or Firebase Storage.
2. Never break a working feature. Extend the existing screen and flow rather than adding duplicate screens or duplicate architecture.
3. Keep one feed model (`lib/feed.ts`), one API client (`lib/api.ts`), one mock set (`lib/mocks.ts`), and one translation table (`lib/i18n.tsx`).
4. Keep screens, domain/repository logic and networking separated.
5. Mocks belong only in `lib/mocks.ts`; do not put fake production responses into feature modules.
6. Add every new backend dependency to `docs/api-contract.md`.
7. Verify with `npx tsc --noEmit` and `npm run lint` before calling code work complete.
8. Use `lib/theme.tsx` and `lib/layout.ts` tokens. Respect the saved account theme; do not hardcode screen-specific hex colours or fixed card/text dimensions. Touch targets should be at least 48 px.
9. Reference repositories are read-only sources for architecture and interaction ideas. Their licenses are not declared; do not copy source, assets or strings.

Additional operational rules from the project owner:

- Inspect the current branch and working tree before editing. Never discard or overwrite unrelated work.
- For APK work, first sync the feature branch with latest `main` and verify it is zero commits behind before building. If it is behind, report/sync only as explicitly authorised.
- Keep this Natural Beauty work on `feature/natural-beauty-lens-studio`. Do not merge the feature into `main`, push to `main`, or deploy unless explicitly requested.
- Do not claim device testing, effect correctness or measured FPS from source inspection or APK build output.
- Keep the production camera/editor stable; isolated experiments must remain isolated until acceptance tests pass.

## 9. Git status at inspection time

- **Branch:** `feat/beauty-ar-camera` (tracking `origin/feat/beauty-ar-camera`)
- **Branch HEAD / last commit:** `51b7e236f7f69976f4c2b9d8c30ec4bdb6dbe824`
- **Last commit message:** `feat(beauty-ar): wire live MediaPipe + Skia frame processor with VisionCamera 4.6.4`
- **Parent commit:** `45f00cda97ec34bdeb5eb84008ef35e96321f331`
- **Comparison with `main`:**
  - `origin/main` is at `989f76d1b45e1771d8e115fd2396912f0c40aa4c`: `feat/beauty-ar-camera` is **7 commits ahead and 70 commits behind `origin/main`**.
  - Local `main` is at `bf6237e759c2aa4e0ee5d0fde49d2f1647306203` (itself 70 commits behind `origin/main`).
- **Uncommitted files (from `git status`):**
  - Modified (unstaged):
    - `lib/aiCharactersApi.ts`
    - `src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx`
    - `src/types/create.ts`
    - `worker/src/ai-characters.js`
  - Untracked:
    - `instagram_2026_dm.html`
    - `instagram_2026_dm_mockup.html`
    - `instagram_dm_preview.html`
    - `HANDOVER.md` (added by this handover task)
- **Do not commit or discard anything as part of this handover task.**

## 10. Secrets and environment variable names only

Never paste secret values, API keys, passwords, tokens, private JSON, signing credentials or OAuth client secrets into this document, logs or chat. `EXPO_PUBLIC_*` values are bundled into the client and are public configuration, not secret storage. Worker secrets must remain in Cloudflare Worker secrets / the protected deployment environment.

### App / build environment names

- `EXPO_PUBLIC_API_URL`
- `EXPO_PUBLIC_MEDIA_CDN_URL`
- `EXPO_PUBLIC_FIREBASE_API_KEY`
- `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
- `EXPO_PUBLIC_FIREBASE_APP_ID`
- `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `EXPO_PUBLIC_FIREBASE_VAPID_KEY`
- `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`
- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
- `EXPO_PUBLIC_FACEBOOK_APP_ID`
- `EXPO_PUBLIC_GIPHY_API_KEY`
- `EXPO_PUBLIC_DM_SOCKET_URL`
- `EXPO_PUBLIC_ADMOB_BANNER_FEED`
- `EXPO_PUBLIC_ADMOB_BANNER_PROFILE`
- `EXPO_PUBLIC_ADMOB_BANNER_SHOP`
- `EXPO_PUBLIC_ADMOB_INTERSTITIAL_PUBLISH`
- `EXPO_PUBLIC_ADMOB_INTERSTITIAL_LIVE_END`
- `EXPO_PUBLIC_ADMOB_REWARDED_AI`
- `EXPO_PUBLIC_ADMOB_REWARDED_COINS`
- `EXPO_PUBLIC_ADMOB_NATIVE_FEED`
- `EXPO_PUBLIC_ADMOB_NATIVE_REELS`
- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
- `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- `EXPO_PUBLIC_OPENWEATHER_API_KEY`
- `EXPO_PUBLIC_PIXAZO_API_KEY`
- `EXPO_PUBLIC_TURN_URL`
- `EXPO_PUBLIC_TURN_USERNAME`
- `EXPO_PUBLIC_TURN_CREDENTIAL`

### Worker secret names documented by `docs/api-keys.md`

- `FIREBASE_PROJECT_ID`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PREMIUM_MONTHLY_PRICE_ID`
- `STRIPE_PREMIUM_YEARLY_PRICE_ID`
- `SIGHTENGINE_API_USER`
- `SIGHTENGINE_API_SECRET`
- `SIGHTENGINE_MODELS`
- `AI_MODERATION_ENABLED`
- `OPENAI_API_KEY`
- `GIPHY_API_KEY`
- `AUDIUS_API_KEY`
- `SERPAPI_API_KEY`
- `APIFY_TOKEN`
- `BRIGHTDATA_API_KEY`
- `GALLERY_DL_URL`
- `GALLERY_DL_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_STREAM_API_TOKEN`
- `FCM_SERVICE_ACCOUNT_JSON`
- `BREVO_API_KEY`
- `RESEND_API_KEY`
- `MAIL_FROM`
- `MAIL_FROM_NAME`
- `RESEND_WEBHOOK_SECRET`
- `GOOGLE_TRANSLATE_API_KEY`
- `DEEPGRAM_API_KEY`
- `ADMOB_PUBLISHER_ID`
- `ADMOB_OAUTH_TOKEN`

The older `docs/api-keys.md` also lists Twilio phone-verification variables (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_FROM`, `TWILIO_MESSAGING_SERVICE_SID`). They are legacy/documented names, not an instruction to reintroduce SMS. Current product preference is authenticator-app TOTP only; do not add SMS/WhatsApp/Twilio 2FA unless the owner explicitly changes that requirement.

**Stream-token naming warning:** the project owner previously specified `STREAM_API_TOKEN`; the older API-key document names `CLOUDFLARE_STREAM_API_TOKEN`. Verify the actual current Worker binding/use before changing or setting either name. This document intentionally includes names only and no values.

---

## First actions for a new agent

1. Read `AGENTS.md`, `docs/api-contract.md`, `docs/api-keys.md`, `docs/android-build.md`, and this handover.
2. Run `git status -sb` and record all existing modifications before touching files.
3. Compare the feature branch with current `main`; it was 1 commit behind at this snapshot. Do not start an APK build from a stale feature base.
4. For camera/effects work, identify which of the four effect systems is involved before changing anything.
5. Test on a native development/release build. Expo Go is not sufficient for the VisionCamera/MediaPipe Natural Beauty path.
6. Record physical-device evidence for camera behavior and FPS. Do not label source-only work as tested.
