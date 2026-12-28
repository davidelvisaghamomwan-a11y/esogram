# Esogram AR Effects Library

## Engine decision

| Option | Compatibility / licence | Decision |
| --- | --- | --- |
| DeepAR | MAU pricing (free only up to 10 MAU, watermark, testing/development). Community RN wrapper is MIT but not maintained by DeepAR and targets old RN versions. | Not used: paid SDK, not unlimited free commercial use. |
| Jeeliz FaceFilter 3.4.3 (`facefilter`) | Apache-2.0, free commercial use per upstream README. Browser JS/WebGL tracker; works in `react-native-webview` 13.15.0 (Expo SDK 54 compatible) with a development build or EAS build; no Expo Go requirement for the WebView itself. | **Chosen** for face tracking. Loaded from R2, cached on device. |
| MediaPipe Face Landmarker | Apache-2.0 code/models, but no first-party React Native/Expo wrapper; native integration is large and was not device-verified here. | Not used. |
| Three.js / native | Three.js would still need a face tracker; native OpenGL would be heavy for this iteration. The runtime projects its own 2D/3D-style props in Canvas at 30 fps. | Not used as a separate dependency. |

## Effect assets and licences

- Tracker: `facefilter@3.4.3` engine script and `NN_4EXPR_1.json` network, copied from the npm package into `worker/seed/ar/engine/` with `LICENSE-JEELIZ.txt` (Apache-2.0). The engine package is also cached on device once and shared by all effects.
- All 28 effects are original procedural Canvas effects written for Esogram (`lib/arRuntimeSource.js`). Each has its own 256x256 vector artwork in `lib/arEffectArtwork.js` (hearts, neon shades, butterflies/aurora, halo, masks, animals, robot, dragon, frames, rainbow, fireworks and more). `scripts/generate-ar-effect-thumbnails.mjs` writes the bundled PNGs in `assets/ar-effects/`; `scripts/seed-ar-effects.mjs` writes the same artwork for R2/API thumbnails. No DeepAR demo effects, no third-party GLB/GLTF models, and no external textures/animations are redistributed. This avoids unverified asset licences and keeps downloads small (~0.8 MB shared engine + model on first effect; manifests/previews are tiny).
- Categories (2+ effects each): Trending, New Effects, Face Masks, Animal Effects, Beauty Effects, Funny Faces, 3D Characters, Neon Effects, Magic Effects, Fire and Smoke, Hearts and Particles, Background Effects, Animated Effects, Interactive Effects.

## Runtime and capture

`AREffectCamera` renders a self-contained WebView HTML document: inline Jeeliz engine, expression network, manifest and runtime. The runtime opens `getUserMedia`, feeds the `<video>` to Jeeliz with `maxFacesDetected: 4`, loops over every detected face, draws the video and the same projected effect for each face to a 720x1280 canvas, and captures:
- Photo: JPEG `canvas.toDataURL`, written to a private cache file by the app, then passed to the existing editor.
- Video: `canvas.captureStream(30)` + `MediaRecorder` (MP4 when supported, otherwise WebM), base64-bridged to the app, written to a cache file, then passed to the existing editor.

Existing camera/editor flows remain: when no AR effect is active, the original expo-camera `CameraView` path is used unchanged. Built-in effects, online LUT filters, GIPHY/stickers and the editor are untouched; AR capture hands off already-composed pixels as a normal `MediaAsset` with `initialArEffectId`/`initialArEffectName` metadata. The WebView unmounts when switching effect or leaving the camera, and the runtime stops tracks and calls `JEELIZFACEFILTER.destroy()` on `pagehide`/cleanup.

## Device verification status

- Verified here: TypeScript build, Worker syntax, catalogue/unit tests (`scripts/ar-effects.test.cjs`), existing camera/photo tests.
- Not verifiable in this VM (no Android/iOS device or emulator): live face tracking accuracy, WebView `getUserMedia` permission prompts on real devices, `MediaRecorder` MP4/WebM behaviour, and camera/GPU cleanup under backgrounding. These require a development/EAS build on an Android and an iOS device.
