package expo.modules.t3widgetexpiry

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class T3WidgetExpiryModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3WidgetExpiry")
    Function("dashboardKinds") {
      appContext.reactContext?.let { Dashboard.kinds(it) } ?: emptyList<String>()
    }
    AsyncFunction("publishDashboard") { json: String ->
      appContext.reactContext?.let { Dashboard.publish(it, json) }
    }
    Function("openWidgetDefaults") {
      appContext.currentActivity?.let { activity ->
        activity.startActivity(android.content.Intent(activity, DashboardDefaults::class.java))
      }
    }
    Function("schedule") { name: String, deadlines: List<Double> ->
      val context = appContext.reactContext ?: return@Function
      WidgetExpiryReceiver.schedule(context, name, deadlines.map { it.toLong() }.toLongArray())
    }
    Function("hasInstalledWidget") { name: String ->
      val context = appContext.reactContext ?: appContext.currentActivity ?: return@Function true
      WidgetExpiryReceiver.hasInstalledWidget(context, name)
    }
  }
}
