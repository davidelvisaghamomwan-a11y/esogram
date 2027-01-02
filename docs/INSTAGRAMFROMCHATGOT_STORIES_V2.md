# Instagramfromchatgot — Stories V2 design

## Goal

Build a separately implemented, Instagram-inspired viewer. This branch is an isolated rebuild; do not change the existing production story flow until V2 passes acceptance checks and is explicitly switched over. Use familiar interaction conventions, not a pixel-for-pixel copy. Esogram branding and data remain native.

## Research notes

Instagram's Help Center describes full-screen Stories, unseen rings, tap navigation, and close-to-feed behavior. The interaction model for this rebuild also includes segmented progress, hold-to-pause, horizontal user navigation, swipe-down dismissal, replies, and quick reactions.

- Instagram Help Center — View someone's story: https://srt.facebook.com/help/instagram/899271546851408/
- Instagram Help Center — Comment on a story: https://srt.facebook.com/help/instagram/3632872230361200/
- Stories viewer interaction/system-design reference: https://completefrontend.com/system-design/problems/stories-viewer

## Visual specification

### Viewer canvas
- Full-screen edge-to-edge media on a dark neutral surface.
- Photo, video, boomerang, and text stories share one viewer shell.
- Media uses cover sizing; controls respect device safe areas.
- Loading and failure states stay dark and explicit; no blank white flash.

### Header
- Thin segmented progress track, one segment per story in the current user's sequence.
- Active segment fills from 0 to 100%; previous segments are complete; future segments remain dim.
- Avatar, username, relative timestamp, optional audio attribution.
- Close and overflow controls have minimum 44pt touch targets.
- Header respects top safe-area insets.

### Footer
- Reply composer, quick heart reaction, and share action.
- Reply composer follows story reply privacy.
- Footer respects bottom safe-area insets and keyboard height.
- Keyboard, share sheet, overflow sheet, and reply composer pause playback.

### Gestures
- Tap right 70%: next story.
- Tap left 30%: previous story; at the first story, restart rather than unexpectedly close.
- Press and hold: pause while held; release resumes only if no other pause reason is active.
- Horizontal swipe: adjacent user, opening their first unseen story or first story if all are seen.
- Swipe down: dismiss to the route that opened the viewer.
- Important gesture actions also have visible accessible controls.

## Architecture: independent state machine

The V2 viewer must not import or call old viewer navigation helpers. It may reuse reviewed stable data types, media rendering, API/store methods, avatar, sticker rendering, and viewer list UI.

### State
- queue: immutable ordered list of story entries grouped by owner.
- activeIndex: index into that queue.
- playback: idle | loading | playing | paused | ended | failed.
- pauseReasons: a set, e.g. hold, reply, sheet, app-background, navigation-blur, manual.
- progressMs: elapsed playback time for the active item.
- routeOrigin: feed, profile, deep link, or archive.

### Navigation invariants
1. Only one active story index exists.
2. Navigation invalidates callbacks and timers from the previous story.
3. No auto-advance before media is ready.
4. Photos use configured duration; videos use actual player duration.
5. A video-ended event is accepted only for the active media instance.
6. Mark seen only after the first frame is visibly ready.
7. Same-user navigation stays inside that user's sequence; user swipes change owner deliberately.
8. End-of-queue and close are separate explicit actions. Media failure or stale callbacks must never implicitly close the viewer.
9. Playback resumes only when pauseReasons is empty and the screen is focused.
10. Timers/listeners are disposed on story change, route blur, unmount, and app background.

### Race-condition prevention
- Give each active media instance a monotonically increasing generation token.
- Async ready, progress, and ended callbacks capture that token; ignore stale tokens.
- Use one playback clock for photos and player-driven time updates for videos; never run two advance mechanisms at once.
- Keep the previous frame until next media reports ready.
- Preload at most the next media item and release stale preloads.
- Make seen/reply/reaction writes idempotent and do not couple request completion to navigation.

## Integration strategy
1. Build V2 viewer and pure navigation/playback modules alongside the old system.
2. Add focused tests for queue ordering, boundaries, rapid taps, stale callbacks, pause composition, app lifecycle, media failure, and video end events.
3. Add a temporary development-only route for device testing.
4. Verify Android photos, videos, multiple users, slow network, app background/foreground, keyboard, share sheet, and repeated fast gestures.
5. Only after acceptance, switch canonical story routes and tray entry points to V2.
6. Remove old viewer-only code only after reference checks prove it is unused. Preserve story creation, editor, API, privacy, archive, sticker, viewer analytics, and DM integrations.
7. Merge to main only after tests and a real Android APK/device check pass.

## Acceptance checklist
- [ ] Opening a story never immediately returns to Home.
- [ ] Slow or failed media never advances or closes the viewer by itself.
- [ ] Fast taps cannot skip owners or use stale indexes.
- [ ] Hold pauses photo timing and video playback.
- [ ] Reply typing, sheets, app background, and navigation blur independently pause playback.
- [ ] Returning from background does not double-start the timer.
- [ ] Photo progress is monotonic and completes once.
- [ ] Video progress follows the native player and advances once on a valid end event.
- [ ] Mark-seen occurs after first-frame readiness.
- [ ] User swipe and story tap boundaries are deterministic.
- [ ] Close returns to the correct origin.
- [ ] Privacy, replies, likes, sharing, stickers, viewers, and archive remain functional.
- [ ] Android APK smoke test passes before route replacement.

## First milestone non-goals
- Rebuilding the story editor or camera.
- Changing Worker/D1/R2 story APIs or the story data schema.
- Rewriting tray, archive, insights, or stickers without a concrete integration incompatibility.
- Removing the old viewer before V2 is proven stable.
