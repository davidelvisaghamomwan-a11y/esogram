# Esogram account persistence

Firebase Authentication identifies the account. The Cloudflare Worker verifies the token and derives the D1 owner. D1 is the cross-device source of truth; AsyncStorage is an offline cache namespaced by Firebase UID. R2 stores media bytes while D1 stores media keys and metadata.

| D1 settings key | Account data |
| --- | --- |
| `feedHiddenIds` | Dismissed feed posts |
| `reelsAccountState` | Saved, muted, viewed and hidden Reel preferences |
| `followPreferences` | Follow preferences and followed-at metadata |
| `storyAccountState` | Story drafts, settings, reminders, interactions and locally created story metadata |
| `giftSettings` | Gift receipt and display preferences |
| `creatorSubscriptionDetails` | Creator plan labels and prices; active membership remains in D1 `subscriptions` |
| `cameraDefaultMode` | Preferred camera start mode |
| `mediaQuality` | Upload quality preference |
| `homeFeedView` | Selected Home feed view; Favorites remain in their dedicated D1 API |
| `feedVideoPreferences` | Global mute, autoplay and data-saver preferences |
| `postNotifications` | Per-creator post notification bell preferences |
| `responsivePreferences` | Text size, reduced motion, high contrast and feed layout preferences |
| `feedPhotoPreferences` | High-quality upload and automatic alt-text preferences |
| `profileExtras` | Saved collections, archive metadata, activity, link-click counts and profile preference mirrors |

Dedicated relational D1 routes remain authoritative for posts, likes, saves, follows, messages, notifications, wallet balances, coin ledger entries and Stripe subscription entitlements. JSON settings are not a replacement for transaction tables.

On account changes, stores reset in-memory account state, wait for Firebase restoration, load only the active UID's D1 data/cache, and ignore stale hydration responses. Passwords, Firebase tokens and card details are never stored in these settings. New setting keys must satisfy the Worker 1–40 character alphanumeric/hyphen key rule; large or transactional data needs dedicated relational tables.
