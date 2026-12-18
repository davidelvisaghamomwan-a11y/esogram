# @esogram/media-sdk

Esogram's independently maintained photo and video editing SDK.

## Design direction

- Dark-first interface with Esogram violet and magenta accents.
- Hybrid creator workflow: fast photo tools and a timeline-oriented video editor.
- Shared editing vocabulary across Posts, Stories and Reels.
- No dependency on a proprietary TikTok or Instagram SDK.

## Photo renderer implemented

- Offscreen pixel rendering with Shopify React Native Skia.
- Color-matrix filter looks: Original, Vivid, Warm, Cool, Cinema and Mono.
- Filter intensity is supported by the renderer recipe.
- Brightness, contrast and saturation are baked into the output JPEG.
- Rotation and centered aspect-ratio crop (original, 1:1, 4:5, 9:16) are normalized before pixel rendering.
- Exports a new local JPEG; the original camera/gallery file is never overwritten.
- renderPhoto is the renderer API; exportPhoto delegates to it.

## Current editor controls

- Filter selection.
- Brightness, contrast and saturation increment/decrement controls.
- Crop presets and rotation controls.
- Native video preview through expo-video.

## Still pending

- Live Skia preview in the editor canvas (the current editor preview still shows the source image until export).
- Filter intensity control in the editor UI.
- Text, sticker and drawing layers composited into the photo export.
- Photo-renderer device tests and image-diff/quality benchmarks on Android and iOS.
- Video trim/split/speed/music timeline rendering and final video export.

The app must not treat a recipe or preview as a finished exported asset. The SDK remains isolated from Esogram's production editor until integration is explicitly approved.

## Integration

The host app supplies a selected local media URI. A successful photo export returns a new local URI; the host app remains responsible for upload to Cloudflare R2 after its normal validation and publishing flow.
