package expo.modules.t3voicetranscription

import android.app.*
import android.content.*
import android.media.*
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.IBinder

// AudioTrack has no system transport controls of its own. Keep one session across speech chunks.
class EdgePlaybackService : Service() {
  companion object {
    private const val CHANNEL = "read-aloud"
    private val main = Handler(Looper.getMainLooper())
    private var owner: String? = null
    private var control: ((Boolean) -> Unit)? = null
    private var service: EdgePlaybackService? = null
    private var playing = false

    fun update(context: Context, id: String, active: Boolean?, callback: (Boolean) -> Unit) {
      main.post {
        if (active == null) {
          if (owner == id) {
            owner = null
            control = null
            service?.stopSelf()
          }
        } else if (active || owner == id) {
          val changed = owner != id
          owner = id
          control = callback
          playing = active
          if (changed) {
            runCatching { context.startForegroundService(Intent(context, EdgePlaybackService::class.java)) }
              .onFailure { owner = null; control = null }
          }
          service?.refresh()
        }
      }
    }
  }

  private lateinit var session: MediaSession
  override fun onCreate() {
    super.onCreate()
    service = this
    session = MediaSession(this, "Read aloud").apply {
      setCallback(object : MediaSession.Callback() {
        override fun onPlay() { control?.invoke(true) }
        override fun onPause() { control?.invoke(false) }
      })
      setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, "Read aloud").build())
      isActive = true
    }
    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(CHANNEL, "Read aloud", NotificationManager.IMPORTANCE_LOW))
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle("Read aloud").setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken))
      .setOnlyAlertOnce(true).build()
    startForeground(41837, notification)
    if (owner == null) stopSelf(startId) else refresh()
    return START_NOT_STICKY
  }

  private fun refresh() {
    session.setPlaybackState(PlaybackState.Builder()
      .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE)
      .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
        PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (playing) 1f else 0f).build())
  }

  override fun onDestroy() {
    if (service === this) service = null
    session.release()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}

internal class EdgeAudioFocus(private val context: Context, private val pause: () -> Unit) : BroadcastReceiver() {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
    .setOnAudioFocusChangeListener({ if (it < 0) pause() }, Handler(Looper.getMainLooper())).build()

  fun acquire(): Boolean {
    if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
    context.registerReceiver(this, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), Context.RECEIVER_NOT_EXPORTED)
    return true
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) pause()
  }

  fun release() {
    context.unregisterReceiver(this)
    audio.abandonAudioFocusRequest(focus)
  }
}
