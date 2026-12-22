package expo.modules.t3nativecontrols

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.database.ContentObserver
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioManager.STREAM_MUSIC
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings

internal fun mediaLevel(audio: AudioManager): Double {
  if (audio.isStreamMute(STREAM_MUSIC)) return 0.0
  val max = audio.getStreamMaxVolume(STREAM_MUSIC).coerceAtLeast(1)
  return (audio.getStreamVolume(STREAM_MUSIC).toDouble() / max).coerceIn(0.0, 1.0)
}

internal class LiveVoiceVolume(
  private val activity: Activity,
  private val publish: (Double) -> Unit,
) : AudioDeviceCallback(), AutoCloseable {
  private val audio = requireNotNull(activity.getSystemService(AudioManager::class.java))
  private val previous = activity.volumeControlStream
  private var last: Double? = null
  private var closed = false
  // The settings write lags the rocker. Keep it as a fallback on devices without this broadcast.
  private val changes = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = refresh()
  }
  private val settings = object : ContentObserver(Handler(Looper.getMainLooper())) {
    override fun onChange(selfChange: Boolean) = refresh()
  }

  init {
    val filter = IntentFilter("android.media.VOLUME_CHANGED_ACTION")
    if (Build.VERSION.SDK_INT >= 33) {
      activity.registerReceiver(changes, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      activity.registerReceiver(changes, filter)
    }
    activity.volumeControlStream = STREAM_MUSIC
    activity.contentResolver.registerContentObserver(Settings.System.CONTENT_URI, true, settings)
    audio.registerAudioDeviceCallback(this, null)
    refresh()
  }

  override fun onAudioDevicesAdded(addedDevices: Array<AudioDeviceInfo>) = refresh()
  override fun onAudioDevicesRemoved(removedDevices: Array<AudioDeviceInfo>) = refresh()

  private fun refresh() {
    if (closed) return
    val level = mediaLevel(audio)
    if (last == level) return
    last = level
    publish(level)
  }

  override fun close() {
    closed = true
    activity.unregisterReceiver(changes)
    activity.contentResolver.unregisterContentObserver(settings)
    audio.unregisterAudioDeviceCallback(this)
    if (activity.volumeControlStream == STREAM_MUSIC) activity.volumeControlStream = previous
  }
}
