package expo.modules.t3voicebriefings

import android.content.Context
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val TURN_OFF_EVENT = "onTurnOff"

/** The JS task (registered in voiceBriefingsModule.ts) that never ends on its own. */
private const val KEEP_ALIVE_TASK = "VoiceBriefingsKeepAlive"

/** Voice briefings' Android side: when the phone may speak, and staying on in the background. */
class T3VoiceBriefingsModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "The app isn't ready." }

  /**
   * React Native stops JavaScript timers while the app is off screen unless a headless JS task
   * runs. Briefings wait on timers (a slow question, the app's own audio), so one runs for as
   * long as the service does.
   */
  private var keepAliveTaskId: Int? = null

  private fun startKeepAlive() {
    val react = appContext.reactContext as? ReactContext ?: return
    UiThreadUtil.runOnUiThread {
      if (keepAliveTaskId != null) return@runOnUiThread
      try {
        keepAliveTaskId = HeadlessJsTaskContext.getInstance(react).startTask(
          HeadlessJsTaskConfig(KEEP_ALIVE_TASK, Arguments.createMap(), 0, true),
        )
      } catch (error: Throwable) {
        // Includes the AssertionError React Native throws when the app's JS was torn down meanwhile.
        Log.w("VoiceBriefings", "Couldn't keep timers running in the background", error)
      }
    }
  }

  private fun finishKeepAlive() {
    val react = appContext.reactContext as? ReactContext ?: return
    UiThreadUtil.runOnUiThread {
      val id = keepAliveTaskId ?: return@runOnUiThread
      keepAliveTaskId = null
      HeadlessJsTaskContext.getInstance(react).finishTask(id)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("T3VoiceBriefings")

    Events(TURN_OFF_EVENT)

    OnCreate {
      VoiceBriefingService.onTurnOff = { sendEvent(TURN_OFF_EVENT) }
      VoiceBriefingService.onStopped = { finishKeepAlive() }
    }

    OnDestroy {
      VoiceBriefingService.onTurnOff = null
      VoiceBriefingService.onStopped = null
    }

    Function("speechBlocker") { SpeechGuard.blocker(context) }

    Function("startService") { title: String, text: String ->
      val started = VoiceBriefingService.start(context, title, text)
      if (started) startKeepAlive()
      started
    }

    Function("stopService") {
      VoiceBriefingService.stop(context)
      finishKeepAlive()
    }

    Function("isServiceRunning") { VoiceBriefingService.running }
  }
}
