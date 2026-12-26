package com.esogram.background

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Keeps the app process alive while an upload, call, playback or live
 * broadcast is active. Android 14+ requires the matching foreground service
 * type and permission for each kind of work.
 */
class BackgroundWorkService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP && work.isEmpty()) {
      stopForegroundCompat()
      stopSelf()
      return START_NOT_STICKY
    }
    val entry = work.values.firstOrNull()
    if (entry == null) {
      stopForegroundCompat()
      stopSelf()
      return START_NOT_STICKY
    }
    val notification = buildNotification(entry.first, entry.second)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, notification, serviceTypes())
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (_: Exception) {
      // A missing permission or a background start limit must not crash the app.
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    stopForegroundCompat()
    super.onDestroy()
  }

  private fun stopForegroundCompat() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
  }

  private fun serviceTypes(): Int {
    var types = 0
    if (work.containsKey("upload")) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
    if (work.containsKey("playback")) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
    if (work.containsKey("call") || work.containsKey("live")) {
      types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
      if (work.containsKey("live")) {
        types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
      }
    }
    return if (types == 0) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else types
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Active work",
      NotificationManager.IMPORTANCE_LOW
    )
    channel.description = "Shows uploads, calls, playback and live broadcasts that keep running in the background."
    manager.createNotificationChannel(channel)
  }

  private fun buildNotification(title: String, body: String): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(
        this,
        0,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    builder
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
    if (contentIntent != null) builder.setContentIntent(contentIntent)
    return builder.build()
  }

  companion object {
    private const val CHANNEL_ID = "esogram_background_work"
    private const val NOTIFICATION_ID = 4217
    private const val ACTION_START = "com.esogram.background.START"
    private const val ACTION_STOP = "com.esogram.background.STOP"
    private const val EXTRA_KIND = "kind"
    private const val EXTRA_TITLE = "title"
    private const val EXTRA_BODY = "body"

    private val work = LinkedHashMap<String, Pair<String, String>>()

    @Synchronized
    fun start(context: Context, kind: String, title: String, body: String) {
      work[kind] = title to body
      val intent = Intent(context, BackgroundWorkService::class.java).apply {
        action = ACTION_START
        putExtra(EXTRA_KIND, kind)
        putExtra(EXTRA_TITLE, title)
        putExtra(EXTRA_BODY, body)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    @Synchronized
    fun stop(context: Context, kind: String) {
      work.remove(kind)
      val intent = Intent(context, BackgroundWorkService::class.java).apply {
        action = ACTION_STOP
        putExtra(EXTRA_KIND, kind)
      }
      if (work.isEmpty()) {
        context.stopService(intent)
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }
  }
}
