# @esogram/media-sdk

Esogram's independently maintained photo and video editing SDK.

## Design direction

- Dark-first interface with Esogram violet and magenta accents.
- A hybrid creator workflow: fast Instagram-like photo tools and a TikTok-like multi-clip video timeline.
- Shared editing vocabulary across Posts, Stories and Reels.
- No dependency on a proprietary TikTok or Instagram SDK.

## Current milestone

This first package establishes the reusable editor UI, typed edit model, theme tokens and host-app integration contract. It does **not** claim to render edits into final media yet. Preview controls update an edit recipe; a native rendering/export adapter is a separate milestone and must be implemented and device-tested before publishing edited media.

## Integration

The package is local to the Esogram monorepo. Add it as a workspace/local dependency and import:

```ts
import { EsogramMediaEditor, type MediaEditRecipe } from '@esogram/media-sdk';
```

The host app supplies a selected local media URI and handles the final upload to Cloudflare R2 after a verified export.
