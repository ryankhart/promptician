package expo.modules.t3voicebriefings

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
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * While voice briefings are on, this keeps the app running and connected after it leaves the
 * screen, so it can still hear that a thread finished and speak about it. Android lets an app
 * start this only while it is on screen; its notification says so and has a Turn off button.
 */
class VoiceBriefingService : Service() {
  companion object {
    private const val TAG = "VoiceBriefings"
    private const val CHANNEL = "voice-briefings"
    private const val NOTIFICATION_ID = 73101
    private const val ACTION_TURN_OFF = "expo.modules.t3voicebriefings.TURN_OFF"
    private const val EXTRA_TITLE = "title"
    private const val EXTRA_TEXT = "text"

    @Volatile var running = false
      private set

    /** The Turn off button was tapped; the app saves the setting as off. */
    @Volatile var onTurnOff: (() -> Unit)? = null

    /** The service ended, however that happened; the app stops keeping its timers running. */
    @Volatile var onStopped: (() -> Unit)? = null

    /** False when Android refused, such as when the app is no longer on screen. */
    fun start(context: Context, title: String, text: String): Boolean = try {
      ContextCompat.startForegroundService(
        context,
        Intent(context, VoiceBriefingService::class.java)
          .putExtra(EXTRA_TITLE, title)
          .putExtra(EXTRA_TEXT, text),
      )
      true
    } catch (error: Exception) {
      Log.w(TAG, "Voice briefings couldn't keep running in the background", error)
      false
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, VoiceBriefingService::class.java))
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_TURN_OFF) {
      onTurnOff?.invoke()
      stopSelf()
      return START_NOT_STICKY
    }
    val notification = notification(
      intent?.getStringExtra(EXTRA_TITLE) ?: "Voice briefings are on",
      intent?.getStringExtra(EXTRA_TEXT).orEmpty(),
    )
    try {
      ServiceCompat.startForeground(
        this,
        NOTIFICATION_ID,
        notification,
        if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0,
      )
      running = true
      Log.i(TAG, "Running in the background")
    } catch (error: Exception) {
      Log.w(TAG, "Voice briefings couldn't keep running in the background", error)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  // Swiping the app away ends briefings until it is opened again.
  override fun onTaskRemoved(rootIntent: Intent?) {
    stopSelf()
  }

  override fun onDestroy() {
    running = false
    onStopped?.invoke()
    Log.i(TAG, "Stopped")
    super.onDestroy()
  }

  private fun notification(title: String, text: String): Notification {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, "Voice briefings", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shows while voice briefings keep the app listening for updates"
          setShowBadge(false)
        },
      )
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, NOTIFICATION_ID, it, PendingIntent.FLAG_IMMUTABLE)
    }
    val turnOff = PendingIntent.getService(
      this,
      NOTIFICATION_ID,
      Intent(this, VoiceBriefingService::class.java).setAction(ACTION_TURN_OFF),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    return NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(smallIcon())
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setOngoing(true)
      .setSilent(true)
      .setShowWhen(false)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(open)
      .addAction(0, "Turn off", turnOff)
      .build()
  }

  // The app's own notification icon (expo-notifications writes it as notification_icon).
  private fun smallIcon(): Int =
    resources.getIdentifier("notification_icon", "drawable", packageName)
      .takeIf { it != 0 } ?: applicationInfo.icon
}
