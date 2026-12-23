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
import android.media.AudioManager.STREAM_VOICE_CALL
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings

internal fun liveVoiceLevel(audio: AudioManager): Double {
  val stream = when (audio.mode) {
    AudioManager.MODE_IN_COMMUNICATION, AudioManager.MODE_IN_CALL -> STREAM_VOICE_CALL
    else -> STREAM_MUSIC
  }
  if (audio.isStreamMute(stream)) return 0.0
  // Android can keep calls audible at their lowest selectable step, often index 1.
  val min = if (stream == STREAM_VOICE_CALL && Build.VERSION.SDK_INT >= 28) {
    audio.getStreamMinVolume(stream)
  } else 0
  val max = audio.getStreamMaxVolume(stream)
  val index = audio.getStreamVolume(stream)
  if (max <= min) return if (index > 0) 1.0 else 0.0
  return ((index - min).toDouble() / (max - min)).coerceIn(0.0, 1.0)
}

internal class LiveVoiceVolume(
  private val activity: Activity,
  private val publish: (Double) -> Unit,
) : AudioDeviceCallback(), AutoCloseable {
  private val audio = requireNotNull(activity.getSystemService(AudioManager::class.java))
  private val stopWatchingMode: (() -> Unit)?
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
    stopWatchingMode = if (Build.VERSION.SDK_INT >= 31) {
      val listener = AudioManager.OnModeChangedListener { refresh() }
      audio.addOnModeChangedListener(activity.mainExecutor, listener)
      val remove = { audio.removeOnModeChangedListener(listener) }
      remove
    } else null
    activity.contentResolver.registerContentObserver(Settings.System.CONTENT_URI, true, settings)
    audio.registerAudioDeviceCallback(this, null)
    refresh()
  }

  override fun onAudioDevicesAdded(addedDevices: Array<AudioDeviceInfo>) = refresh()
  override fun onAudioDevicesRemoved(removedDevices: Array<AudioDeviceInfo>) = refresh()

  private fun refresh() {
    if (closed) return
    val level = liveVoiceLevel(audio)
    if (last == level) return
    last = level
    publish(level)
  }

  override fun close() {
    closed = true
    activity.unregisterReceiver(changes)
    activity.contentResolver.unregisterContentObserver(settings)
    audio.unregisterAudioDeviceCallback(this)
    stopWatchingMode?.invoke()
  }
}
