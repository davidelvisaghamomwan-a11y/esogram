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
- Video edit recipe controls for trim in/out points, playback speed, original-audio mute, and soundtrack selection with independent music in/out points and volume. Track results come from a host-provided Esogram music-picker/search adapter.
- No GIPHY key is shipped in the SDK. Connect the host app's existing GIPHY integration through a Worker-backed search adapter.

## Remaining implementation and verification

- Android and iOS device verification of photo preview/export parity and image quality.
- Animated GIF sticker rasterization policy for still JPEG export (choose a representative frame; preserve animation in story/video export).
- Connect the editor's music-picker callback to Esogram's real licensed/catalogue-backed music picker; no static or fabricated track list is bundled.
- Recipe-to-timeline conversion carries clip trim, speed, original-audio mute, selected soundtrack, soundtrack trim and soundtrack volume into a validated render plan; timeline helpers support multiple audio tracks and collision-safe segment splitting.
- Native video rendering/export is implemented as an initial pass on Android (Media3 Transformer) and iOS (AVFoundation), including kept source segments, playback speed, composited image overlays, original-audio mute, and an optional selected soundtrack mixed into the final MP4. This still requires native compilation and physical-device verification on both platforms; do not treat it as production-ready until those checks pass. The timeline model is a render plan, not yet a transcoder and must not be presented as an exported video.

The app must not treat a recipe or preview as a finished exported asset. A selected soundtrack is now passed into the native export options instead of being silently omitted. The SDK remains isolated from Esogram's production editor until integration is explicitly approved.

## Keyframe animation foundation

- Visual layers can optionally carry timestamped keyframes for position, scale, rotation and opacity.
- Deterministic normalization sorts frames, rejects invalid values and collapses duplicate timestamps.
- Linear, ease-in, ease-out and ease-in-out interpolation is available through the exported animation utilities; rotation follows the shortest angular path.
- Layers without keyframes keep their existing static behavior, preserving backward compatibility.
- The video editor includes a diamond keyframe lane, Add Keyframe control, editable position/scale/rotation/opacity/easing properties, playhead scrubbing and draggable keyframe timing. The preview resolves transforms against the video playhead. Native Android Media3 and iOS AVFoundation exporters receive each layer once and interpolate transforms at render time, avoiding per-frame full-canvas PNG generation.

## Integration

The host app supplies a selected local media URI. A successful photo export returns a new local URI; the host app remains responsible for upload to Cloudflare R2 after its normal validation and publishing flow.
