package expo.modules.t3voicebriefings

import android.app.NotificationManager
import android.media.AudioManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SpeechGuardTest {
  private fun blocker(
    mode: Int = AudioManager.MODE_NORMAL,
    ringer: Int = AudioManager.RINGER_MODE_NORMAL,
    filter: Int = NotificationManager.INTERRUPTION_FILTER_ALL,
  ) = SpeechGuard.blockerFor(mode, ringer, filter)

  @Test
  fun speaksWhenNothingHoldsItBack() {
    assertNull(blocker())
    // Unknown means the phone didn't say; treat it as no Do not disturb.
    assertNull(blocker(filter = NotificationManager.INTERRUPTION_FILTER_UNKNOWN))
  }

  @Test
  fun neverSpeaksOverACall() {
    assertEquals(SpeechGuard.CALL, blocker(mode = AudioManager.MODE_IN_CALL))
    assertEquals(SpeechGuard.CALL, blocker(mode = AudioManager.MODE_IN_COMMUNICATION))
    assertEquals(SpeechGuard.CALL, blocker(mode = AudioManager.MODE_RINGTONE))
    assertEquals(SpeechGuard.CALL, blocker(mode = 4))
  }

  @Test
  fun respectsSilentAndVibrate() {
    assertEquals(SpeechGuard.SILENT, blocker(ringer = AudioManager.RINGER_MODE_SILENT))
    assertEquals(SpeechGuard.SILENT, blocker(ringer = AudioManager.RINGER_MODE_VIBRATE))
  }

  @Test
  fun respectsEveryDoNotDisturbMode() {
    for (filter in listOf(
      NotificationManager.INTERRUPTION_FILTER_PRIORITY,
      NotificationManager.INTERRUPTION_FILTER_ALARMS,
      NotificationManager.INTERRUPTION_FILTER_NONE,
    )) {
      assertEquals(SpeechGuard.DO_NOT_DISTURB, blocker(filter = filter))
    }
  }
}
