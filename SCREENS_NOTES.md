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
4. **Screen count.** §02 says 56 but cuts the "Other" list at "+14 more".
   `lib/spec/screens.ts` lists the 56 named screens. The 14 hidden ones are not
   guessed. Their work lives in the routes that already exist under §03 names.
5. **Tests.** The app had no test runner. `scripts/screens.test.mts` runs on
   Node alone (Node 22.6+ strips the types), like `scripts/media-plan.test.mts`.
   Run it with `npm run test:screens`.

## Where things live

| Thing | File |
| --- | --- |
| Screen map (56) | `lib/spec/screens.ts` |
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

- `/browser`, `/browser/settings`, `/browser/permission`,
  `/browser/camera-access`, `/browser/security-error`, `/browser/page-error`
- `/pay/add-card`, `/pay/methods`, `/pay/confirm`, `/pay/checkout`,
  `/pay/shipping`, `/pay/autofill`, `/pay/autofill-settings`
- `/broadcast/:channelId`, `/broadcast/:channelId/controls`
- `/family`, `/family/pair`
- `/ai`, `/ai/settings`
- `/permissions/camera`
- `/direct/call/ended`
- `/explore/friend-map`
- `/vr/:worldId`
- `/create/lock-camera`
- `/sheet`
- `/profile/edit-bio`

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
- **New-line copy.** Screen titles and button labels follow §03. Where §03
  wrote "Meta", the text says "Esogram".
