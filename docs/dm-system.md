# Direct messages — design and behaviour

Instagram DM is fast because every element removes one step between "I want to
say something" and "it is sent".

## Why the screens look like this

| Choice | Reason |
| --- | --- |
| One-line top bar (back, face, name, calls, info) | The conversation is the content. Nothing else competes with it. |
| Own bubble blue `#3797F0`, other bubble `#EFEFEF` light / `#262626` dark | One glance tells sender and side. White on blue passes contrast; black on grey reads in sunlight. |
| Radius 18 with a 4 px tail on the bottom corner | Soft, but the tail still points at the sender. |
| Max width 75% | Long messages stay readable without a wall of colour. |
| Time 11 px grey only under the last bubble of a group | Fewer numbers, so the messages dominate. |
| Seen avatar under the last own message the other person read | One small face replaces a "Seen" label and shows who read it in a group. |
| 4 px between bubbles from one sender, 12 px between senders | A burst reads as one turn; a new turn is a new idea. |
| Floating composer pill | Light, thumb-sized, and the actions sit inside the reach of one hand. |
| Notes and stories row on top of the inbox | The fastest reply is a tap on a face, not a search. |
| Search pill above the list | A DM usually means "find this person fast". |

The exact rules are also in the header comment of
`components/dm/MessageBubble.tsx`, next to the code that draws them.

## Deep links

`esogram://` and `https://esogram.app` both answer every route. The files
under `app/direct/` are the routes, and `utils/deepLink.ts` parses the same
paths for the cold-start and warm-start listeners in `app/_layout.tsx`.

| Link | Screen |
| --- | --- |
| `/direct/inbox` | Pinned (max 3), normal inbox, Archived row, notes, requests tab |
| `/direct/pinned` | pin / unpin every chat, the 3-chat cap |
| `/direct/archived` | archived chats, Keep archived toggle |
| `/direct/archived/t/:threadId` | a chat opened from Archived, with its banner |
| `/direct/muted` | muted chats, still in the inbox |
| `/direct/t/:threadId/theme` | the 10 chat themes, full-screen preview, Apply for both people |
| `/direct/t/:threadId/wallpaper` | preset and custom wallpapers, blur / opacity / brightness |
| `/direct/t/:threadId/emoji` | the quick reaction a double-tap sends |
| `/direct/theme`, `/direct/wallpaper`, `/direct/emoji` | the same three screens on your latest chat |
| `/direct/t/:threadId/voice/:messageId` | one voice message, full screen: waveform, speed, transcription |
| `/direct/t/:threadId/voice/record` | opens the chat and starts a recording |
| `/direct/voice/history` | every voice message, grouped by day, searchable by transcription |
| `/settings/voice` | who can send, auto-transcribe, quality, auto-play, storage |
| `/direct/t/:threadId/stickers` | opens the picker on Stickers |
| `/direct/t/:threadId/gifs` | opens the picker on GIFs |
| `/direct/t/:threadId/emojis` | opens the picker on Emojis |
| `/direct/t/:threadId/avatars` | opens the picker on Avatars |
| `/direct/stickers/pack/:packId` | one sticker pack: Add pack, every sticker |
| `/direct/stickers/packs` | add or remove packs |
| `/direct/t/:threadId/poll/:pollId` | poll detail: results, voters, close, share |
| `/direct/t/:threadId/poll/create` | create a poll: 2–4 options, duration, multiple votes |
| `/direct/t/:threadId/question/:questionId` | answers, likes, answer field |
| `/direct/t/:threadId/question/create` | ask a question |
| `/direct/t/:threadId/quiz/:quizId` | quiz result and leaderboard |
| `/direct/t/:threadId/quiz/create` | create a quiz: correct option and time limit |
| `/direct/t/:threadId/gift/send` | gift picker, message (100), send for the coin price |
| `/direct/t/:threadId/gift/:giftId` | one gift, full screen: unwrap, Accept, Thank you |
| `/gift/shop` | balance, category tabs, 3-column grid, preview, coin packs |
| `/gift/history` | Sent / Received / Claimed, balance, earned, spent, buy, withdraw |
| `/live/:liveId/gift` | live picker, instant send, float-up, top gifters |
| `/post/:postId/gift` | gift a post or reel, “Gifted by Alex 🌹” |
| `/settings/gift` | allow gifts, badge, notifications, coins, blocked gifters |
| `/settings/stickers` | picker tabs, auto-play, recent, packs |
| `/settings/avatar/create` | avatar creator |
| `/settings/chats` | pin/archive/mute settings and the three clear actions |
| `/direct/search` | recent searches, people, conversations, message hits |
| `/direct/new` | pick one person, or several for a group |
| `/direct/requests` | requests: All Requests / Spam / Hidden tabs, hidden row |
| `/direct/requests/spam` | spam-filtered requests, with the reason on each row |
| `/direct/requests/hidden` | requests you hid; unhide or delete |
| `/direct/requests/blocked` | forwards to `/settings/blocked` |
| `/direct/requests/:threadId` | one request, accept / decline / block, blurred spam media |
| `/settings/message-requests` | who can message you, spam filter, keywords, clear all |
| `/direct/group/create` | group name, photo, members |
| `/direct/settings` | message controls, requests, privacy, media, hidden words |
| `/direct/t/:threadId` | the chat |
| `/direct/t/:threadId/info` | details: members, theme, media, starred, block, delete |
| `/direct/t/:threadId/media` | media, files (voice notes), links |
| `/direct/t/:threadId/call/audio` | audio call stage |
| `/direct/t/:threadId/call/video` | video call stage |
| `/direct/:username` | open or start a chat with a person |

Profile "Message" opens `/direct/:username`; the inbox icon in the home header
opens `/direct/inbox`. A notification carries
`esogram://direct/t/:threadId`.

## State

`store/dmStore.ts` holds threads, messages, notes, drafts, typing, presence,
recent searches and settings, and writes them to AsyncStorage under
`instaclone.dm.v1`. The same pattern as `store/profileStore.ts` (no `persist`
middleware, because its bundle ships `import.meta`).

Sending is optimistic: a bubble appears with `sending`, the transport marks it
`sent` and `delivered`, and the demo transport marks it `seen` when no socket is
configured. Reactions are one per person. Unsend keeps a "You unsent a message"
placeholder; delete removes the row. `Back` from any step keeps the draft,
because the composer writes it to the store on every change.

## Realtime and notifications

`lib/dm/realtime.ts` starts one Socket.io connection when
`EXPO_PUBLIC_DM_SOCKET_URL` is set. It forwards `dm:message`, `dm:read`,
`dm:typing` and `dm:presence` into the store. Without a server, nothing fakes an
incoming message; the seeded history in `lib/dmData.ts` is clearly demo content.

`lib/dm/notifications.ts` asks for permission once and shows a local banner for
a message that arrives while another screen is open. Push notifications for a
closed app need a development build and a server key (Expo Go cannot show them
on SDK 54). A notification tap routes through `utils/deepLink.ts`.

## Limits

- Camera, microphone, notifications and Socket.io need a device or a development
  build; the web preview shows the UI and the storage flow.
- Native calls use `react-native-webrtc` for peer audio/video, with offer/answer
  and ICE exchange carried through authenticated D1 signaling endpoints.
  Calls become connected only after the peer connection reports `connected`.
  Configure `EXPO_PUBLIC_TURN_URL`, `EXPO_PUBLIC_TURN_USERNAME`, and
  `EXPO_PUBLIC_TURN_CREDENTIAL` for relay fallback on restrictive mobile NATs.
  A successful CI build is not a substitute for two-device audio/video testing.
- `expo-av` is replaced by `expo-audio`, which is what SDK 54 ships. Voice notes
  record and play with `expo-audio`.
- Dark mode follows the app theme (black background, own bubble stays
  `#3797F0`, other bubble `#262626`).
