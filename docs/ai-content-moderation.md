# Esogram AI content moderation

Esogram uses Sightengine's `nudity-2.1` model for image and short-video moderation. The Worker owns the provider credentials and performs the scan before a post or story can become visible.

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
- Video posts are scanned using the full uploaded video, and their poster frame is scanned separately.
- Story media is scanned before it is added to the story tray.
- Cloudflare Stream live broadcasts are submitted to Sightengine's asynchronous HLS stream analyzer when the Worker first detects that the broadcast is connected. Callback tokens are random, stored hashed in D1, and checked before processing events.
- A high-confidence explicit-content event in a live broadcast automatically ends the stream and creates an admin alert. Borderline detections are sent to the moderator inbox.
- High-confidence sexual activity, sexual display, or erotica detections are blocked automatically.
- Ambiguous or borderline results are held for moderator review.
- Content in review or blocked state is excluded from feeds and its normal media URL returns 404.
- Moderators can preview flagged media through the authenticated AI moderation inbox, then approve or reject it.
- Users can appeal an automatic block. Decisions and moderator overrides are recorded in the moderation audit log.
- If scanning is enabled but credentials or the provider are unavailable, publishing fails closed. It does not silently bypass moderation.

## Important boundaries

The current integration covers post images, post videos/reels, their poster frames, story media, and Cloudflare Stream live broadcasts. It does not yet inspect profile avatars, direct-message attachments, captions, or comments.

This general nudity classifier is not a specialized child sexual exploitation detection or reporting system. Suspected child sexual exploitation must be handled through a restricted specialist safety and legal escalation workflow; do not treat this feature as sufficient for that purpose.

The classifier is a signal, not a perfect judge. The app deliberately uses human review for uncertain cases and does not automatically ban an account based on a single media flag.

Media bytes or the live HLS playback URL are sent from the Worker to Sightengine for analysis. Review the provider's data-processing and retention terms before enabling the feature for real users. Esogram stores moderation scores, categories, decisions and provider event identifiers in D1; it does not copy full provider frame payloads into the moderation record.
