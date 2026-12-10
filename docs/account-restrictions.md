# Suspended and restricted accounts

## Routes

| Route | File | Purpose |
| --- | --- | --- |
| `/account/suspended` | `app/account/suspended.tsx` | Full-screen block, reason, dates, countdown and actions |
| `/account/suspended/appeal` | `app/account/suspended/appeal.tsx` | Review form with ID and proof upload |
| `/account/suspended/status` | `app/account/suspended/status.tsx` | Decision card and timeline |
| `/account/suspended/learn` | `app/account/suspended/learn.tsx` | Articles and Help Center links |
| `/account/restricted` | `app/account/restricted.tsx` | Yellow restriction page and action list |
| `/account/restricted/learn` | `app/account/restricted/learn.tsx` | What a restriction changes |
| `/settings/account-status` | `app/settings/account-status.tsx` | Standing, countdown and violation history |
| `/account/disabled` | `app/account/disabled.tsx` | Legacy production enablement screen |

## Deep links

Both schemes use the same paths:

```text
instaclone://account/suspended
instaclone://account/suspended/appeal
instaclone://account/suspended/status
instaclone://account/suspended/learn
instaclone://account/restricted
instaclone://account/restricted/learn
instaclone://settings/account-status
https://instaclone.app/account/suspended
https://instaclone.app/account/restricted
https://instaclone.app/settings/account-status
```

`utils/deepLink.ts` parses these before the legacy disabled block and builds
share links with `generateSuspendedLink`, `generateRestrictedLink`,
`generatePermanentSuspensionLink` and `generateAccountStatusLink`.

`?type=permanent` opens the permanent suspended copy. `?preview=suspended` and
`?preview=restricted` on the status page open a demo state. A preview never
locks the device.

## State

`store/suspendedStore.ts` owns:

```ts
status: 'active' | 'suspended' | 'restricted'
suspendedInfo: SuspendedInfo | null
restrictedInfo: RestrictedInfo | null
appeal: AppealRecord | null
violations: Violation[]
publicStatuses: Record<string, PublicAccountStanding>
preview: boolean
```

The store persists to `AsyncStorage` under `instaclone.account.suspended.v1`.
The appeal text is also saved as a draft in `expo-secure-store` under
`instaclone.appeal.draft.v1`. ID images stay in the app's local file store.

An expired temporary suspension or restriction becomes `active` on hydrate.
An approved appeal calls `completeRestore`, clears the block and writes a
"Welcome back" toast.

## API

The screen first uses the live Worker routes and then the brief's mock paths:

| Method | Live Worker route | Mock route | Result |
| --- | --- | --- | --- |
| GET | `/api/account/status` | `/account/status` | Suspended or restricted state |
| GET | `/api/account/restrictions` | `/account/restrictions` | Restriction detail |
| POST | `/api/account/appeals` | `/account/appeal` | Appeal record |
| POST | `/api/data/download` | `/data/download` | Download request |

A missing route or an offline network uses the fixture in
`data/mockSuspended.ts`; the screens stay usable. HTTP 400/409/422 from an
appeal stays a visible form error.

The login screen maps a 403 with `account_disabled`, `account_suspended` or
`account_banned` to `suspendedInfoFromError` and opens `/account/suspended`.

## Root guard

`app/_layout.tsx` redirects any normal route to `/account/suspended` when the
status is `suspended` and the state is not a preview. These routes stay open:

- `/account/suspended/*`
- `/account/restricted/*`
- `/login`, `/signup`, `/createaccount`, `/forgot-password`
- `/settings/account/delete`
- `/settings/data/download`
- `/settings/help`

The old disabled state no longer wins the guard. It remains as a legacy route.

## Restricted action gates

`lib/restrictedActions.ts` exposes:

```ts
guardRestrictedAction(action) // false + toast + warning haptic if blocked
useRestrictedActionBlocked(action)
```

A gate is applied before the mutation in:

| Action | Surfaces |
| --- | --- |
| `post` | Create sheet, Home create, Profile create, PostCard "Create reel", profile store `addPost` / `addReel` |
| `comment` | Comment sheet, comment replies, Reels comments, Live comments, comment stores |
| `like` | Post heart and double tap, comment likes, Reels, Stories, Live hearts, profile/feed stores |
| `follow` | Profile header, suggestions, search, followers, notifications, profile store |
| `dm` | DM composer, photo and voice sends, DM store |
| `live` | Create sheet, Home Live, Go Live screen |

`components/suspended/RestrictedToast.tsx` renders the toast on every route.
It slides in, shakes, gives a warning haptic and offers `Learn More`.
`components/suspended/RestrictedBanner.tsx` slides down on Home and the signed-in
Profile. Dismissal lasts for the current day.

## Public visibility

`publicStatuses` drives the visitor view. The demo marks `theo_wanders` as
suspended.

| Surface | Suspended account | Restricted account |
| --- | --- | --- |
| Profile | `SuspendedProfile`: avatar, "This account is suspended", no posts, no Follow | Normal profile; old posts stay visible |
| Search | Hidden | Visible |
| Feed, Stories and suggestions | Hidden | Visible |
| Comments and likes | Hidden | Old ones visible |
| DM | "Account suspended"; send and receive closed | Read stays open; send depends on `dm` |
| Follow | Not offered | Other people may follow |
