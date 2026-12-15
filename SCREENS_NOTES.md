# SCREENS_NOTES.md

What this work added, what it assumes, and what it stubs.

## Decisions

1. **Accent colour.** APPSPEC §05 asks for `#E1306C`. The app uses `#1877F2`
   (light) and `#0095F6` (dark) as `accent`. I kept the app accent, because the
   project rule says colours come from `lib/theme.tsx` and two accents would
   split the app. The spec's three stops are now tokens: `gradientPink`,
   `gradientOrange`, `gradientPurple`.
2. **Brand.** "Meta AI" is "Esogram AI". "Meta Pay" is "Esogram Pay".
   "Instagram" is "Esogram". No Meta or Instagram trademark is drawn.
3. **Platform.** APPSPEC targets Android. The app targets Android, iOS and web,
   so every new screen uses the cross-platform components and `AppHeader` for
   safe-area insets.
4. **Screen map.** The map is `screens.md`, the full screen specification:
   19 sections and 128 screen headings. The old 56-screen list is gone.
   `lib/spec/screens.ts` has one row per heading, in document order, with the
   route file that draws it. A heading that the document repeats (for example
   In-App Browser, Camera Settings, Stories Viewer) stays in the list and
   points at the same route. All 128 headings now have a route: 114 were
   already in the app and 14 are new.
5. **Tests.** The app had no test runner. `scripts/screens.test.mts` runs on
   Node alone (Node 22.6+ strips the types), like `scripts/media-plan.test.mts`.
   Run it with `npm run test:screens`.

## Where things live

| Thing | File |
| --- | --- |
| Screen map (128) | `lib/spec/screens.ts` |
| Stub switch | `lib/spec/flags.ts` |
| Data layer | `lib/spec/repository.ts` |
| Fixtures | `lib/spec/fixtures.ts` |
| Card and billing rules | `lib/spec/payValidation.ts` |
| Toggle and poll rules | `lib/spec/interactions.ts` |
| Top bar | `components/ui/AppHeader.tsx` |
| List row | `components/ui/ListRow.tsx` |
| Bottom sheet | `components/ui/Sheet.tsx` |
| Player | `components/ui/Player.tsx` |
| Metric tile and chart | `components/ui/MetricTile.tsx` |

## New routes

- `/ai/imagine` — AI Imagine Canvas
- `/invite` — Invite from Instagram
- `/follow/invite` — Follow & Invite Friends
- `/browser/location` — Geolocation permission dialog
- `/browser/leaving` — External app launch dialog and external link handler
- `/music/spotify` — Spotify connection and web auth screen
- `/pay/amazon` — Amazon linking, linked confirmation and declined state
- `/redirect/whatsapp` — WhatsApp redirect
- `/family/learn` — Parental access education
- `/family/approval` — Parent approval interstitial
- `/vr/launch` — Horizon launchers and web link handler
- `/vr/loading` — Horizon loading screen
- `/profile/featured` — Edit featured / profile banners
- `/post/:postId/options` — Post options bottom sheet

Earlier routes from the 56-screen pass stay: `/browser`, `/browser/settings`,
`/browser/permission`, `/browser/camera-access`, `/browser/security-error`,
`/browser/page-error`, `/pay/add-card`, `/pay/methods`, `/pay/confirm`,
`/pay/checkout`, `/pay/shipping`, `/pay/autofill`, `/pay/autofill-settings`,
`/broadcast/:channelId`, `/broadcast/:channelId/controls`, `/family`,
`/family/pair`, `/ai`, `/ai/settings`, `/permissions/camera`,
`/direct/call/ended`, `/explore/friend-map`, `/vr/:worldId`,
`/create/lock-camera`, `/sheet`, `/profile/edit-bio`.

## Stubbed integrations

Every stub sits behind `lib/spec/flags.ts`. Turn a flag off and the repository
returns the spec's error state instead of fixtures; wire the real call in
`lib/spec/repository.ts` and the screens do not change.

| Integration | Behaviour now |
| --- | --- |
| Payments | Cards live in fixtures. A saved card keeps only the last four digits. `confirmCvv` accepts `123`. No charge is made. |
| Checkout | Order summary and the three error states are real UI; paying ends in a local success screen. |
| Autofill | Switches work in the screen only; nothing is stored on the device. |
| Broadcast channels | Posts, polls and reactions come from fixtures. Join and mute change the screen state. |
| Family Center | Usage, limits and approvals come from fixtures. Pairing accepts any `IG-xxxxx-XX` code. |
| Esogram AI | Personae, prompts and history come from fixtures. No model call is made. |
| In-app browser | No web view module is installed, so the page is drawn as a reader view from fixtures. Share uses the system sheet. |
| Calls | The call screens already existed. The new "Call ended" screen only shows the summary. |
| Friend map | No map SDK is used. Pins sit on a drawn panel at fixed positions. |
| Horizon / VR | No VR runtime and no Horizon app. The screen says the launch is a stub. |
| Lock screen camera | The widget cannot be read from the app. The list is a fixture. |
| Imagine canvas | Uses `lib/aiImage.ts`, the same generator as the AI chat. Without `EXPO_PUBLIC_PIXAZO_API_KEY` the screen shows the generator's own "not connected" message. |
| Follow & Invite Friends | Suggested people come from GET /api/suggested and follow through the shared follow store. Contacts come from the app contact list in `data/mockSuggested.ts`; no device address book is read. |
| Spotify connection | No WebView and no Spotify app. The page is drawn from fixtures and says so. |
| Amazon linking | No Amazon account is linked. The screen moves between the consent, linked and declined states only. |
| WhatsApp redirect | Opens a `chat.whatsapp.com` link when one is given; otherwise closes with no message. |
| Horizon launchers | No VR runtime. `/vr/launch` opens the stub world page; `/vr/loading` says it is a stub. |
| Edit featured | Reads and writes the profile links in `profileStore`. Visible links are the featured list; hidden links sit under Add to profile. Reordering uses a new `moveLink` action in `profileStore`.
| Post options | Reads the real post through `usePost` and uses the same follow, mute, block, favorite, link, share, edit, archive and delete actions as the feed post card. |

## Assumptions worth a look

- **Card copy.** Error messages are copied exactly from §03 Add New Card and
  Confirm Card Details. I added three messages the spec does not list ("Enter
  the name on the card", "Enter a street address", "Enter a city", "Select a
  state", "Enter a valid ZIP code", "Enter a country") because those fields
  have no message of their own in §03.
- **Confirm CVV.** The spec never says which code is correct. The stub accepts
  `123`.
- **Checkout.** `/pay/checkout` asks for a card first, then opens
  `/pay/confirm`. The spec's flow is the same, but the real WebView step is
  replaced by an in-app summary.
- **Browser.** Because no web view is installed, "View in reader mode" only
  removes images. A real WebView would replace this file without changing the
  toolbar or the menu.
- **Edit bio.** It writes to `profileStore`, the same store Edit Profile uses.
- **New-line copy.** Screen titles and button labels follow screens.md. Where
  the document wrote "Meta", the text says "Esogram".
- **Shared routes.** Some headings in screens.md describe the same screen
  twice (for example In-App Browser in two sections, or the autofill prompt
  variants). They share one route in the map. The test checks the heading
  count and that every route file exists.
- **Reordering banners.** The spec asks for drag-and-drop on Edit featured.
  The screen uses up and down buttons instead, because they work with a
  keyboard and a screen reader.
- **Not yet matched.** The map proves every screens.md screen has a route.
  It does not prove that every existing route shows the exact layout and copy
  of its heading. Those screens were built before this document and still
  need a screen-by-screen check.
