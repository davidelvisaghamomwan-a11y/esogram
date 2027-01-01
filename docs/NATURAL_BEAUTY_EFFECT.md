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

## Adaptive framing rules

- Exactly one face: uniform crop zoom is derived from the face-oval bounding-box height and is clamped to 1.0x–1.2x. A larger/closer face reduces zoom toward 1.0x.
- Single-face pan uses horizontal and vertical dead zones, critically damped smoothing, and hard translation limits of 8% frame width and 6% frame height. It deliberately does not pin the face to the exact centre.
- Two to four faces: automatic zoom and pan are switched off immediately; zoom and translation are reset to 1.0x / zero. The original camera framing is preserved.
- Beauty masks continue to be rendered independently for each detected face.
- The crop transform scales both axes equally. It does not stretch, reshape, or alter facial proportions.
- A rolling processing-FPS measurement is emitted once per second in the device log with the `[NaturalBeauty] processing FPS:` prefix. This is processed camera-frame throughput, not display refresh rate.

## Required device acceptance videos

1. **Single-face clip:** one person moves left, pauses inside the dead zone, moves right, then moves closer and farther. Show the zoom never exceeding 1.2x, reducing as the face gets closer, with bounded gentle pan and no background swim.
2. **Two-face clip:** a second person enters the frame. Show the camera immediately returning to original framing, staying unzoomed and uncentred while both faces receive independent beauty masks.

Record both clips on a physical Android device and capture the processing-FPS log during the run. Source checks and a successful APK build are not substitutes for these camera videos or a measured device FPS result.
