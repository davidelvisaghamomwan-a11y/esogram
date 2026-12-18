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
- Filter intensity, brightness, contrast and saturation are supported by the renderer recipe.
- Rotation and centered aspect-ratio crop (original, 1:1, 4:5, 9:16) are normalized before pixel rendering.
- Exports a new local JPEG; the original camera/gallery file is never overwritten.

## Creative layer foundation

- Typed text, sticker and drawing layer models.
- Normalized canvas coordinates so projects remain responsive across device sizes.
- Immutable add, update, remove and reorder operations.
- Shared drag, pinch-scale and rotation transform helpers.
- GIPHY response normalizer for sticker search results.
- No GIPHY key is shipped in the SDK. Connect the host app's existing GIPHY integration through a Worker-backed search adapter.

## Still pending

- Interactive text and sticker controls in the editor UI.
- Gesture-driven selection, drag, pinch and rotation handles.
- Brush canvas and eraser UI.
- Live crop boundary preview.
- Full-resolution compositing of photo, text, sticker and drawing layers into JPEG.
- Animated GIF sticker rasterization policy for still JPEG export (choose a representative frame; preserve animation in story/video export).
- Android and iOS device tests and image quality benchmarks.
- Video trim/split/speed/music timeline rendering and final video export.

The app must not treat a recipe or preview as a finished exported asset. The SDK remains isolated from Esogram's production editor until integration is explicitly approved.

## Integration

The host app supplies a selected local media URI. A successful photo export returns a new local URI; the host app remains responsible for upload to Cloudflare R2 after its normal validation and publishing flow.
