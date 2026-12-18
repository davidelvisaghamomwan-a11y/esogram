# @esogram/media-sdk

Esogram's independently maintained photo and video editing SDK.

## Design direction

- Dark-first interface with Esogram violet and magenta accents.
- Hybrid creator workflow: fast photo tools and a timeline-oriented video editor.
- Shared editing vocabulary across Posts, Stories and Reels.
- No dependency on a proprietary TikTok or Instagram SDK.

## Implemented in this milestone

- Reusable React Native editor shell and theme.
- Typed photo/video assets and edit recipes.
- Photo export to a new local JPEG using Expo ImageManipulator.
- Rotation (90-degree increments) and centered aspect-ratio crops (original, 1:1, 4:5, 9:16) are baked into the exported photo.
- Source photos are not overwritten.
- Native video preview through expo-video.

## Not implemented yet

Filter selection is currently stored in the recipe but is **not yet baked into exported pixels**. Brightness, contrast, saturation, text/sticker compositing, drawing, and the GPU filter renderer are pending. Video trim/split/speed/music timeline rendering and final video export are also pending. The app must not treat a recipe or preview as a finished exported asset.

## Integration

The package is local to the Esogram monorepo. The host app supplies a selected local media URI. A successful photo export returns a new local URI; the host app remains responsible for upload to Cloudflare R2 after its normal validation and publishing flow.
