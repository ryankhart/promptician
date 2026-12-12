package expo.modules.t3voicebriefings

import android.app.NotificationManager
import android.content.Context
import android.media.AudioManager

/** Why the phone shouldn't speak a briefing now, or null when it may. */
object SpeechGuard {
  const val CALL = "call"
  const val SILENT = "silent"
  const val DO_NOT_DISTURB = "dnd"

  // AudioManager.MODE_CALL_SCREENING (30), MODE_CALL_REDIRECT and MODE_COMMUNICATION_REDIRECT (33).
  private val CALL_MODES = setOf(
    AudioManager.MODE_RINGTONE,
    AudioManager.MODE_IN_CALL,
    AudioManager.MODE_IN_COMMUNICATION,
    4,
    5,
    6,
  )

  fun blocker(context: Context): String? {
    val audio = context.getSystemService(AudioManager::class.java)
    val notifications = context.getSystemService(NotificationManager::class.java)
    return blockerFor(
      audioMode = audio?.mode ?: AudioManager.MODE_NORMAL,
      ringerMode = audio?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL,
      interruptionFilter =
        notifications?.currentInterruptionFilter ?: NotificationManager.INTERRUPTION_FILTER_ALL,
    )
  }

  /**
   * A call (ringing, in a call or a video call), silent or vibrate, and any Do not disturb mode
   * (priority only, alarms only, total silence) each keep the phone quiet.
   */
  fun blockerFor(audioMode: Int, ringerMode: Int, interruptionFilter: Int): String? = when {
    audioMode in CALL_MODES -> CALL
    ringerMode != AudioManager.RINGER_MODE_NORMAL -> SILENT
    interruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL -> DO_NOT_DISTURB
    else -> null
  }
}
