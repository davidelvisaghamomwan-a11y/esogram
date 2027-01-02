# Instagram-style story UI (branch: new-instagram-design)

## Components

All live in `components/igstory/`.

| Component | File | What it does |
| --- | --- | --- |
| `InstagramStoryViewer` | `InstagramStoryViewer.tsx` | Full-screen viewer: photo, video, text items; progress; taps; hold to pause; swipes; reply. |
| `StoryRing` | `ui/StoryRing.tsx` | Avatar ring. Unseen = warm gradient, seen = grey, close friends = green. |
| `StoryProgressBar` | `ui/StoryProgressBar.tsx` | One segment per item; current item fills from an animated value. |
| `StoryHeader` | `ui/StoryHeader.tsx` | Ring + avatar, name, time posted, close. Name/avatar open the profile. |
| `StoryReplyBar` | `ui/StoryReplyBar.tsx` | Reply box; pauses the story while typing; Send appears only with text. |
| `IgStoryTray` | `ui/StoryTray.tsx` | Home story row, same props as the old tray. |
| `storyPeopleOrder` | `storyPeopleOrder.ts` | Order of people for swiping; same rules as the home story row. |

Preview route: `app/story/ig-preview.tsx` (`/story/ig-preview?username=NAME`).

## Matched to the reference video

Reference: the user's Instagram Android screen recording (83 s). Each design point below follows it.

- **Home tray** (`ui/StoryTray.tsx`, wired into `app/(tabs)/home.jsx`): "Your story" first with a blue + badge; gradient ring for unseen, grey for seen, green for close friends; one-line names under rings.
- **Viewer** (`InstagramStoryViewer.tsx`): thin progress bars, username and time at the top; others' stories show a "Send message" bar with a heart (wired to like).
- **Owner bar**: Activity (opens insights), Create, and More.
- **More sheet** (owner): Delete (red), Story settings, Cancel.
- **Creator** (`app/story/ig-create.tsx`): "Add to story" with a Recents grid and a Text tile; editor with Aa, background swatches, and the bottom bar "Your story" | green "Close friends" | round send arrow.

Not in the new design yet (left out on purpose): Facebook and Send buttons in the owner bar, Boost, Highlight, Add mentions, and Save video. Each needs a backend or a share flow that isn't built.

## Gestures

- Tap right / left: next / previous item. Past the ends: next / previous person.
- Press and hold: pause (progress and video freeze; resume uses time left).
- Swipe left / right: next / previous person.
- Swipe down: close.
- A broken photo or video is skipped after a short pause and never closes the viewer.

## Colours

- Viewer background: black. Text: white. Secondary text: light grey.
- Ring colours are listed at the top of `ui/StoryRing.tsx`.
- The viewer is always dark, like Instagram's story screen.

## Not yet built

- Video stories in the creator (photos and text only for now).
- Swipe order is computed per open; it is not live-updated while the viewer is open.
