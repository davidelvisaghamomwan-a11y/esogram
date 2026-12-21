<!-- coderabbit-ai-generated:v1 -->

# Background sync on Android and iOS

Esogram asks Expo Background Task for a 15 minute minimum interval. Expo uses WorkManager on Android and BGTaskScheduler on iOS. A pending job needs a network connection; the operating system chooses when it runs. If the app process is already running, Esogram also requests a refresh when the device reconnects. An Android force stop or an iOS swipe quit can prevent background work until the app is reopened. The 15 minute setting is not a delivery deadline.

Data and storage has WiFi Only, WiFi + Data (default) and Off. Sync runs on any connected network by default. Battery saver and a low battery do not stop a refresh. Charging permits larger clips over WiFi. Mobile data clips must be at most 1 MB. The current media API does not produce a lower quality Reel rendition on demand.

The separate first screen cache stores at most 200 MB, including the metadata allowance. Entries are ignored after three days and expired files are deleted on a later refresh; stories also honor their own expiration. Cache reads require the same locally restored Firebase and device session. Signing out, turning sync off, or choosing Clear cache removes the background cache. Background Story snapshots only include verified stories marked for everyone.

The task requests ten Home posts, up to ten unique Story authors, five Reels, the Inbox list and the latest fifteen messages in each of its first three threads, one Activity page, and the user's avatar. Slow downloads may finish on a later run. Existing server push notifications keep handling likes, follows and messages, including links into the app; an alert may arrive before its content is cached. If the background task finds a new unread Activity row that is not already on screen as a push alert, it shows a local alert for that row. Closing the app also starts one sync at once, in addition to the scheduled OS job.

## API compatibility

- The authenticated `GET /api/threads?limit=10` and `GET /api/threads/:id/messages?limit=15` calls support smaller result sets. Existing clients still receive up to fifty threads and two hundred messages respectively.
- The system power checks use Expo Battery, bundled with the SDK 54 native app. Updating an installed app requires a fresh Android or iOS build.
