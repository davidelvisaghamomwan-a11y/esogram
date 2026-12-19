<!-- coderabbit-ai-generated:v1 -->

# Verify Android push on a phone

Use the **Android APK built from the push commit** and the **Worker deployed
from that same commit**. The repository's Android APK and Deploy Esogram Worker
workflows build and deploy those components when the change lands on main.
Use the signed release APK if updating an installed copy of Esogram. Expo Go
and the web Preview cannot run this test.

1. Install the APK on an Android phone with Google Play services. Sign in as
   account A. Allow notifications, and check that both **Activity** and
   **Messages** are enabled in Android's Esogram notification settings.
2. On a separate device or browser, sign in as account B. Open a real DM with
   A and find an existing post by A. Keep the phone online.
3. On A's phone, press Home and swipe Esogram out of Recents. For a stricter
   test with USB debugging enabled, press Home, then run
   `adb shell am kill com.esogram.app` and verify
   `adb shell pidof com.esogram.app` returns no PID before sending.
4. As B, send A a new message. A's phone should receive a Messages alert while
   Esogram is closed. Tap it. The app should launch into the exact chat and
   show the new message. Check that the read chat no longer has an unread
   count and that its alert has cleared.
5. Close the app again as in step 3. As B, like A's post. A's phone should
   receive an Activity alert. Tap it and verify that the exact post opens.
   Read any remaining Activity alerts and check that the Esogram notification
   dot clears. Numeric icon badges depend on the Android launcher.
6. Sign out on A's phone while online. With the app closed, send another new
   message as B. A's signed-out phone should receive no Esogram message alert.

Record the APK build SHA, Android version, and result for each step.
Swiping away or killing a background process and using **Settings → Force
stop** (or `adb shell am force-stop`) are different Android states. Android
keeps a force-stopped package stopped until the user opens or otherwise
interacts with it. Test delivery after closing or killing the process, then
reopen the app after any Force stop.
