package expo.modules.t3nativecontrols

import android.content.Context
import android.view.ActionMode
import android.view.View
import android.widget.TextView
import com.t3tools.selection.SelectionActions
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class T3SelectionToolbarModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3SelectionToolbar")
    View(SelectionHost::class) {
      Prop("labels") { view: SelectionHost, labels: Map<String, String> -> view.labels = labels }
      Prop("dark") { view: SelectionHost, dark: Boolean -> view.dark = dark }
    }
  }
}

class SelectionHost(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var labels = emptyMap<String, String>()
  var dark = false

  override fun startActionModeForChild(child: View, callback: ActionMode.Callback, type: Int): ActionMode? {
    if (type != ActionMode.TYPE_FLOATING || child !is TextView || callback !is ActionMode.Callback2) {
      return super.startActionModeForChild(child, callback, type)
    }
    return super.startActionModeForChild(child, SelectionActions(child, callback, labels, dark), type)
  }
}
