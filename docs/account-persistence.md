# Esogram account persistence

## Source of truth

- Firebase Authentication identifies the signed-in account. The client never supplies the D1 owner ID.
- Cloudflare Worker verifies the Firebase ID token and derives the account owner.
- Cloudflare D1 `user_settings` stores account preferences and JSON-backed account state.
- Cloudflare R2 stores media bytes. D1 stores media keys and metadata.
- AsyncStorage is an offline cache only. Every cache key includes the Firebase UID.

## Account-state keys

| D1 setting key | Data |
| --- | --- |
| `feedHiddenIds` | Posts dismissed with “Not interested” |
| `reelsAccountState` | Saved Reel IDs, local like mirror, mute, viewed and hidden IDs |
| `followPreferences` | Follow preferences and followed-at metadata |
| `storyAccountState` | Story drafts, settings, reminders, reactions/votes/answers, and locally created story metadata |
| `giftSettings` | Gift receipt and display preferences |
| `profileExtras` | Saved collections, profile archive metadata, activity, link-click counts, profile notification preferences, and story/Reel like mirrors |

Existing dedicated D1 endpoints remain authoritative for posts, likes, saves, follows, messages, stories, notifications, wallet balances, coin ledger entries, and Stripe subscription entitlements. These JSON settings are not a replacement for transaction tables or payment verification.

## Account-switch rules

1. Wait for Firebase auth restoration before loading account state.
2. Reset in-memory state when the Firebase UID changes.
3. Load the new UID's D1 state, falling back only to that UID's offline cache.
4. Ignore responses after the active UID changes.
5. Never use a global AsyncStorage key for account-owned state.
6. Logout clears in-memory account state but does not delete D1 records.
7. Do not store passwords, Firebase tokens, card data, or other credentials in D1 settings or local caches.

## Operational notes

The Worker settings API is authenticated and derives `user_id` from the verified Firebase token. New state keys must remain within the Worker key validation rule (1–40 alphanumeric or hyphen characters). Large or transactional datasets must receive dedicated relational D1 tables and routes rather than being placed in a JSON setting.
