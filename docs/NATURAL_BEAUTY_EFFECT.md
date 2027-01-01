# Esogram Natural Beauty

## Implementation

Natural Beauty uses Esogram's existing native camera pipeline. It does not require Lens Studio, Snap Camera Kit, Banuba, Nosmai, a paid API, or a new third-party SDK.

- Camera frames: React Native Vision Camera.
- Face landmarks: the existing MediaPipe live-stream detector and bundled `face_landmarker.task` model.
- Rendering: React Native Skia with the existing bilateral-weighted skin-smoothing shader.
- The older `@esogram/face-ar` ML Kit module detects faces in still image URIs; it is not the live frame pipeline used by this preview.
- Face limit: detector configured for up to four faces; each detected face is rendered independently.
- Default treatment: 28% skin smoothing, no lipstick, no blush.
- No face reshaping, eye enlargement, skin-tone replacement, or whitening.

## Isolated preview

Open `/face-filter/live-preview` in a development build with the native frame-processor dependencies installed. This route is a test surface only; it does not replace or modify the production create camera or editor.

Expo Go is not sufficient for this native frame-processor path.

## Verification still required

The repository changes configure the four-face path, but no physical-device run has been completed in this task. Verify:

1. One face receives smoothing without affecting the background.
2. Two, three, and four faces are all tracked and treated independently.
3. A fifth face is ignored rather than causing unstable rendering.
4. Eye, eyebrow, and lip details remain outside the smoothing mask.
5. Front-camera orientation and mirroring are correct on Android and iOS.
6. Losing a face clears its old overlay within the existing timeout.
7. Camera release occurs when leaving the preview.

Do not connect this preview to the production camera until these checks pass. No Worker, database, R2, upload, or production camera/editor changes are part of this implementation.
