# Esogram release and integration verification

This checklist distinguishes code that is wired from behavior that still requires real Cloudflare credentials, a published Worker, or two physical Android devices. Do not mark a row verified from a local UI preview alone.

## Required service configuration

- [ ] Worker has production D1 binding `DB` and R2 binding `FILES`.
- [ ] Firebase Authentication project ID and token verification are configured.
- [ ] Stripe test secret, webhook secret, monthly Premium Price ID and yearly Premium Price ID are configured.
- [ ] Stripe webhook endpoint is `POST /api/billing/stripe-webhook`; subscribe to checkout completion, subscription created/updated/deleted, invoice paid/payment failed, charge disputes/refunds and early fraud warnings.
- [ ] AI moderation is enabled only after `SIGHTENGINE_API_USER` and `SIGHTENGINE_API_SECRET` are set. Default visual models include nudity, violence, weapons, gore, hate/offensive signs, self-harm and recreational drugs.
- [ ] `GOOGLE_TRANSLATE_API_KEY` is set for on-demand UI translations beyond the bundled languages.
- [ ] TURN URL, username and credential are provided to the Android build when cross-network WebRTC calls need relay connectivity.

## Backend health

1. Deploy the Worker and open `GET /api/health`.
2. Confirm D1 and R2 bindings report healthy. A binding name alone is not proof that reads and writes work.
3. Upload a small test image through `POST /api/uploads` with `kind=message`; confirm the returned object key exists in R2.
4. Send that key through a direct-message request; confirm the message row appears in D1 and the recipient can retrieve a working media URL.
5. Remove the test account's message and test media using the normal deletion workflow.

## Messaging and calling: two-device test

Use two separate signed-in accounts on two physical Android devices, not two sessions on one device.

- [ ] Text messages are delivered and survive closing/reopening both apps.
- [ ] Photo/video messages upload to the private `message/{userId}/` R2 namespace and the matching D1 message row stores the media key and caption.
- [ ] Voice notes upload to R2 and create both the voice-message and message records in D1.
- [ ] An incoming call is discovered by polling and opens the incoming-call screen.
- [ ] Audio call negotiates offer, answer and ICE; both devices hear each other.
- [ ] Video call renders the remote video track on both devices.
- [ ] Mute, camera-off, accept, decline and hang-up update the call state.
- [ ] Calls work once on the same Wi-Fi and once across separate networks. If direct ICE fails, verify TURN relay credentials.
- [ ] Call signaling rows are acknowledged only after the receiving client applies them.

## Sponsored Reels and moderation

- [ ] A platform admin creates a sponsored Reel using R2-hosted media.
- [ ] A scheduled ad is not delivered before its start time or after its end time.
- [ ] Pausing/ending the ad removes it from the Reels ad response.
- [ ] The Reels feed labels delivered ads as Sponsored and opens the configured HTTPS CTA.
- [ ] With AI moderation enabled, upload a safe image/video and confirm it is scanned.
- [ ] Test policy samples in a controlled staging account; confirm clear violations are blocked and borderline cases enter human review.
- [ ] If the provider is unavailable, new media publication fails closed rather than silently publishing unscanned content.

## Stripe Premium lifecycle

Use Stripe test mode only until the subscription flow is accepted.

- [ ] Monthly and yearly Checkout sessions use the configured recurring Price IDs.
- [ ] A successful checkout creates/updates the D1 subscription row only from a verified webhook.
- [ ] Renewal invoice paid keeps the subscription active.
- [ ] Failed invoice changes it to past_due and the Customer Portal can update payment details.
- [ ] Portal cancellation sets cancel_at_period_end or canceled according to Stripe's subscription state.
- [ ] Replaying the same Stripe event does not apply the event twice.
- [ ] Refund/dispute/early-fraud events set the billing risk flag for staff review.

## Android release

- [ ] GitHub Android workflow passes lint, media pipeline tests, Worker syntax checks, TypeScript checks, Gradle wrapper validation and the release build.
- [ ] Release APK installs on a clean Android device and opens the home feed without crashing.
- [ ] Sign-in, Google sign-in, persistent session, camera, media picker, push notifications and hardware Back work on device.
- [ ] App content remains inside safe areas and the Android navigation bar does not cover primary actions.
- [ ] A second clean build from the same commit produces a valid signed APK.

## Sign-off

Record the Worker deployment commit, APK artifact name, device models/Android versions, Stripe test event IDs, and the two account IDs used for the call test. Any unchecked physical-device or credential-dependent row remains unverified.
