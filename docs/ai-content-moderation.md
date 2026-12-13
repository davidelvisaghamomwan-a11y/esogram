# Esogram AI content moderation

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:692a13d26de733b02a9471d0f1dfef905c60cfac0dd9b92d6335ae8e13984310 -->

Esogram uses Sightengine for image moderation. The Worker owns the provider credentials and scans uploaded images before publication when moderation is enabled. Uploaded videos are not scanned.

<!-- /coderabbit-ai-generated:v1 -->

## Configure the provider

1. Create a Sightengine account and obtain its API user ID and API secret.
2. From the `worker/` directory, add the credentials as Worker secrets:

   ```sh
   npx wrangler secret put SIGHTENGINE_API_USER
   npx wrangler secret put SIGHTENGINE_API_SECRET
   ```

3. Enable scanning in the Worker configuration by adding this non-secret variable under `[vars]` in `worker/wrangler.toml`:

   ```toml
   AI_MODERATION_ENABLED = "true"
   ```

4. Deploy the Worker after setting the secrets and variable. Never put provider credentials in Expo environment variables or source control.
5. Open **Moderator Center → AI content moderation**. The status panel must report that scanning is active.

The optional `SIGHTENGINE_MODELS` Worker variable defaults to `nudity-2.1`.

## Publication rules

- Image posts are scanned before the post row can appear in feeds.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0f7d49483e9c7f3b3f20d7cb2bfcf6c68ac8615e9c5f0a08fe5c33620e71475e -->

- Uploaded videos in posts, reels, stories and sponsored media are not scanned. A video post's poster, when present, is scanned as an image.
- Story images are scanned before they are added to the story tray.

<!-- /coderabbit-ai-generated:v1 -->
- Cloudflare Stream live broadcasts are submitted to Sightengine's asynchronous HLS stream analyzer when the Worker first detects that the broadcast is connected. Callback tokens are random, stored hashed in D1, and checked before processing events.
- A high-confidence explicit-content event in a live broadcast automatically ends the stream and creates an admin alert. Borderline detections are sent to the moderator inbox.
- High-confidence sexual activity, sexual display, or erotica detections are blocked automatically.
- Ambiguous or borderline results are held for moderator review.
- Content in review or blocked state is excluded from feeds and its normal media URL returns 404.
- Moderators can preview flagged media through the authenticated AI moderation inbox, then approve or reject it.
- Users can appeal an automatic block. Decisions and moderator overrides are recorded in the moderation audit log.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:683ea29cf73322b5d3458fc3c7eeeabac2fd1c7cfb59e39f1887243bc43f262a -->

- If image scanning is enabled but credentials or the provider are unavailable, publication of the image or video post with an affected poster fails closed.

<!-- /coderabbit-ai-generated:v1 -->

## Important boundaries

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a89d85d0b5951dfb7d6eed42a6c0b47c2b82fa135099104fcd998a3dea002164 -->

The current integration covers post images, video post posters, story images, sponsored images, and Cloudflare Stream live broadcasts. Uploaded videos are excluded from automatic scanning. It does not yet inspect profile avatars, direct-message attachments, captions, or comments.

<!-- /coderabbit-ai-generated:v1 -->

This general nudity classifier is not a specialized child sexual exploitation detection or reporting system. Suspected child sexual exploitation must be handled through a restricted specialist safety and legal escalation workflow; do not treat this feature as sufficient for that purpose.

The classifier is a signal, not a perfect judge. The app deliberately uses human review for uncertain cases and does not automatically ban an account based on a single media flag.

Media bytes or the live HLS playback URL are sent from the Worker to Sightengine for analysis. Review the provider's data-processing and retention terms before enabling the feature for real users. Esogram stores moderation scores, categories, decisions and provider event identifiers in D1; it does not copy full provider frame payloads into the moderation record.
