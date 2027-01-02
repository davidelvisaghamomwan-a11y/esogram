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
| `StoryActivitySheet` | `StoryActivitySheet.tsx` | Dark sheet over your own story: story thumbnail and time, views count, download, send, delete, optional Boost, and the real viewer list. |
| `IgStoryTray` | `ui/StoryTray.tsx` | Home story row, same props as the old tray. |
| `storyPeopleOrder` | `storyPeopleOrder.ts` | Order of people for swiping; same rules as the home story row. |

Preview route: `app/story/ig-preview.tsx` (`/story/ig-preview?username=NAME`).

## Matched to the reference video

Reference: the user's Instagram Android screen recording (83 s). Each design point below follows it.

- **Home tray** (`ui/StoryTray.tsx`, wired into `app/(tabs)/home.jsx`): "Your story" first with a blue + badge; gradient ring for unseen, grey for seen, green for close friends; one-line names under rings.
- **Other people's story** (`InstagramStoryViewer.tsx`): thin progress bars, avatar + bold username, music line only when the story has audio, and a close X at the top right. A black "Watch full reel + duration" pill shows only when the story shares a reel and opens that reel. The bottom row has the outlined "Send message" pill, heart, and send icon above the Android nav bar. Reply and heart send to the owner and show a sent message/checkmark. Swiping to another person turns like a cube.
- **Viewer controls**: tap left/right for the previous/next segment, press and hold to pause, swipe down to close.
- **Owner bar**: Activity (opens the Activity sheet over the story), Create, Send, and More.
- **More sheet** (owner): dark rounded sheet with a drag handle. Rows have an icon and a label, with a thin divider between them. Order: Delete (red), Save video / photo, Highlight, Share as post, Copy link, Share, Add mentions, Story settings, Boost story. Rows without an app function are hidden: Share as post, Add mentions and Boost story are hidden today.
- **Creator** (`app/story/ig-create.tsx`): "Add to story" with a Recents grid and a Text tile; editor with Aa, background swatches, and the bottom bar "Your story" | green "Close friends" | round send arrow.

Not in the new design yet (left out on purpose): Facebook. Story Boost is hidden in the Activity and More sheets because the app has no story boost function (only post boosts exist).

## Gestures

- Tap right / left: next / previous item. Past the ends: next / previous person.
- Press and hold: pause (progress and video freeze; resume uses time left).
- Swipe left / right: next / previous person with a cube turn.
- Swipe down: close.
- A broken photo or video is skipped after a short pause and never closes the viewer.

## Colours

- Viewer background: black. Text: white. Secondary text: light grey.
- Ring colours are listed at the top of `ui/StoryRing.tsx`.
- The viewer is always dark, like Instagram's story screen.

## Not yet built

- Video stories in the creator (photos and text only for now).
- Swipe order is computed per open; it is not live-updated while the viewer is open.
