package expo.modules.t3widgetexpiry

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class DashboardTest {
  private val context: Context get() = RuntimeEnvironment.getApplication()

  private fun preview(kind: String, hosts: String, options: String): View {
    context.getSharedPreferences("dashboard", Context.MODE_PRIVATE).edit()
      .putString("snapshot", """{"hosts":$hosts}""").apply()
    return Dashboard.preview(context, kind, JSONObject(options))
  }

  @Test
  fun launcherReapplyClearsDeselectedDrives() {
    val root = preview("monitor",
      """[{"id":"pc","online":true,"disks":[{"id":"C:","free":"42 GB"}]}]""",
      """{"host":"pc","drives":["C:"]}""")
    val drives = root.findViewById<TextView>(R.id.drives)
    assertEquals(View.VISIBLE, drives.visibility)
    val options = JSONObject("""{"host":"pc","drives":[]}""")
    Dashboard.render(context, "monitor", options, 190, 0).reapply(context, root)
    assertEquals(View.GONE, drives.visibility)
    assertEquals("", drives.text.toString())
  }

  @Test
  fun missingMachineNeverFallsBackToAnotherComputersReadings() {
    val root = preview("monitor",
      """[{"id":"other","online":true,"name":"Other","metrics":{"cpu":91}}]""",
      """{"host":"desktop","metrics":["cpu"]}""")
    assertEquals(0, root.findViewById<ViewGroup>(R.id.content).childCount)
  }

  @Test
  fun savedOrderSkipsMissingSessionWithoutReplacingItWithAnotherBar() {
    val root = preview("limits", """[{"online":true,"limits":[
      {"id":"weekly","provider":"Codex","label":"Weekly","remaining":71},
      {"id":"extra","provider":"Claude","label":"Fable","remaining":11},
      {"id":"gemini","provider":"Gemini","label":"Weekly","remaining":83}
    ]}]""", """{"bars":["gemini","session","weekly"]}""")
    val rows = root.findViewById<ViewGroup>(R.id.content)
    assertEquals(2, rows.childCount)
    assertEquals("83%", rows.getChildAt(0).findViewById<TextView>(R.id.value).text)
    assertEquals("71%", rows.getChildAt(1).findViewById<TextView>(R.id.value).text)
  }

  @Test
  fun closedAppDoesNotPresentExpiredQuotaAsCurrent() {
    val root = preview("limits", """[{"online":true,"limits":[
      {"id":"weekly","provider":"Codex","label":"Weekly","remaining":71,"expiresAt":1}
    ]}]""", "{}")
    assertEquals("Refresh", root.findViewById<TextView>(R.id.value).text)
  }

  @Test
  fun privacyRemovesBothThreadAndProjectFromRenderedRows() {
    val root = preview("attention",
      """[{"online":true,"items":[{"title":"Secret","project":"Secret","kind":"approval"}]}]""",
      """{"private":true,"layout":"expanded"}""")
    for (id in listOf(R.id.label, R.id.detail)) {
      assertFalse(root.findViewById<TextView>(id).text.contains("Secret"))
    }
  }
}
