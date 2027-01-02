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
| `storyPeopleOrder` | `storyPeopleOrder.ts` | Order of people for swiping; same rules as the home story row. |

Preview route: `app/story/ig-preview.tsx` (`/story/ig-preview?username=NAME`).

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

- Viewers list and story insights for your own stories.
- Story editor.
- Swipe order is computed per open; it is not live-updated while the viewer is open.
