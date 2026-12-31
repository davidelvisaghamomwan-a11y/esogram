# Reel Effects Status

## ✅ Reel effect layers already wired

The media editor already renders per-clip reel effects (sparkle, glow, vintage,
blur, neon, dreamy, film, sunset, confetti, prism, aurora) through
`lib/reelEffects.ts` and `src/components/reel/EffectOverlay.tsx`. These are
visual overlay effects with adjustable strength, chosen per clip or globally.

## ✅ Transitions (this session)

`lib/effects/transitions.ts` adds the full transition set between video clips
(the same set TikTok and Instagram ship, implemented here from scratch):

- Basic: none, fade, flash, zoom (already existed)
- Slide: swipe left/right/up/down, whip pan, roll
- Dynamic: spin, spin reverse, zoom punch, flip, stretch
- Creative: glitch, rgb split, pixelate, blur, mirror
- Cinematic: film burn, light leak

The editor's "Trans" tool now lists all of them (grouped by category), and the
preview applies each transition's style to the visible clip while the playhead
is inside a transition window around a cut:

- `activeTransitionStyle()` in `src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx`
  picks the transition style for the outgoing ("out") or incoming ("in") side
  and folds `translateX/translateY/rotate/scale/opacity` into the preview video.

Fade, Flash and Zoom keep their dedicated rendering (dip-to-black/white and
punch zoom) so existing behaviour does not change.

## ⏳ Time effects (catalogued, not yet wired)

`lib/effects/timeEffects.ts` catalogues the time effects: reverse, boomerang,
freeze start/end, slow motion, fast motion, speed ramp in/out.

- reverse and freeze are already available through their own editor tools.
- boomerang, slow motion, fast motion and the speed ramps are catalogued in
  `lib/effects/timeEffects.ts` (with `mapTime()`, `playbackRate()` and
  `outputDurationFactor()`) but are not yet wired into the clip timeline.

## 📋 Export note

The export path renders fade/flash as a dip overlay and zoom as punch zoom
centers. The new transitions are selectable and affect the preview; frame
accurate export rendering for them is the next step.
