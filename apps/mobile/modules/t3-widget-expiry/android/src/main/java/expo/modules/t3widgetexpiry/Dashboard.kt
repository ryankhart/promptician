package expo.modules.t3widgetexpiry

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.*
import android.net.Uri
import android.os.Bundle
import android.text.format.DateFormat
import android.view.View
import android.widget.FrameLayout
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.Date

class LimitsProvider : DashboardProvider()
class AttentionProvider : DashboardProvider()
class MonitorProvider : DashboardProvider()

open class DashboardProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { Dashboard.update(context, it) }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    Dashboard.update(context, id)
  }

  override fun onDeleted(context: Context, ids: IntArray) {
    Dashboard.delete(context, ids)
  }

  override fun onRestored(context: Context, oldIds: IntArray, newIds: IntArray) {
    val copies = oldIds.map { Dashboard.settings(context, it) }
    Dashboard.delete(context, oldIds)
    newIds.forEachIndexed { index, id -> Dashboard.save(context, id, copies[index]) }
  }
}

private fun JSONObject.rows(key: String): List<JSONObject> {
  val list = optJSONArray(key) ?: return emptyList()
  return List(list.length()) { list.optJSONObject(it) }.filterNotNull()
}

private fun JSONObject.keysFor(key: String, fallback: List<String>): List<String> {
  val list = optJSONArray(key) ?: return fallback
  return List(list.length()) { list.optString(it) }
}

object Dashboard {
  private val providers = mapOf(
    "limits" to LimitsProvider::class.java,
    "attention" to AttentionProvider::class.java,
    "monitor" to MonitorProvider::class.java
  )

  private fun prefs(c: Context) = c.getSharedPreferences("dashboard", Context.MODE_PRIVATE)
  private fun installed(c: Context) = providers.mapValues { (_, type) ->
    AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, type))
  }
  fun kinds(c: Context) = installed(c).filterValues { it.isNotEmpty() }.keys.toList()
  fun kind(c: Context, id: Int) = providers.entries.firstOrNull {
    ComponentName(c, it.value) == AppWidgetManager.getInstance(c).getAppWidgetInfo(id)?.provider
  }?.key

  fun data(c: Context) = JSONObject(prefs(c).getString("snapshot", "{}")!!)
  fun settings(c: Context, id: Int) = JSONObject(prefs(c).getString("widget$id", "{}")!!)
  fun save(c: Context, id: Int, settings: JSONObject) {
    prefs(c).edit().putString("widget$id", settings.toString()).apply()
    if (id == 0) refresh(c) else update(c, id)
  }

  fun delete(c: Context, ids: IntArray) {
    val editor = prefs(c).edit()
    ids.forEach { editor.remove("widget$it") }
    if (kinds(c).isEmpty()) editor.remove("snapshot")
    editor.apply()
  }

  fun publish(c: Context, json: String) {
    val previous = prefs(c)
    if (previous.getString("snapshot", null) == json &&
      System.currentTimeMillis() - previous.getLong("time", 0) < 60000) return
    previous.edit().putString("snapshot", json).putLong("time", System.currentTimeMillis()).apply()
    val deadlines = data(c).rows("hosts").flatMap { it.rows("limits") }
      .flatMap { listOf(it.optLong("expiresAt"), it.optLong("resetAt")) }
      .distinct().sorted().filter { it > System.currentTimeMillis() }
    if (deadlines.joinToString() != previous.getString("deadlines", "")) {
      WidgetExpiryReceiver.schedule(c, "Dashboard", deadlines.toLongArray())
      previous.edit().putString("deadlines", deadlines.joinToString()).apply()
    }
    refresh(c)
  }

  fun refresh(c: Context) {
    installed(c).values.forEach { ids -> ids.forEach { update(c, it) } }
  }

  fun update(c: Context, id: Int) {
    val type = kind(c, id) ?: return
    val manager = AppWidgetManager.getInstance(c)
    val options = manager.getAppWidgetOptions(id)
    val landscape = c.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    val height = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT
      else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 180)
    manager.updateAppWidget(id, render(c, type, settings(c,id), height, id))
  }

  fun preview(context: Context, kind: String, settings: JSONObject): View =
    render(context, kind, settings, 190, 0).apply(context, FrameLayout(context))

  internal fun render(c: Context, kind: String, s: JSONObject, height: Int, id: Int): RemoteViews {
    val snapshot = data(c)
    val defaults = settings(c, AppWidgetManager.INVALID_APPWIDGET_ID)
    val day = when (s.optString("theme", defaults.optString("theme"))) {
      "midnight" -> false
      "daylight" -> true
      "app" -> snapshot.optBoolean("light")
      else -> c.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK != Configuration.UI_MODE_NIGHT_YES
    }
    val expanded = when (s.optString("layout", defaults.optString("layout"))) {
      "expanded" -> true
      "compact" -> false
      else -> height >= 160
    }
    val ink = Color.parseColor(if (day) "#172B2B" else "#F8F9FF")
    val dim = Color.parseColor(if (day) "#43545A" else "#BCC3D4")
    val bg = Color.parseColor(if (!day) "#131621" else when (kind) {
      "limits" -> "#DDF3E6"
      "attention" -> "#FFDFC9"
      else -> "#E0E6FD"
    })
    val card = RemoteViews(c.packageName, R.layout.dashboard)
    card.setInt(R.id.card, "setBackgroundResource", R.drawable.dashboard_card)
    if (android.os.Build.VERSION.SDK_INT >= 31) {
      card.setColorStateList(R.id.card, "setBackgroundTintList", android.content.res.ColorStateList.valueOf(bg))
    } else card.setInt(R.id.card, "setBackgroundColor", bg)
    fun RemoteViews.text(view: Int, value: CharSequence, color: Int = ink) {
      setTextViewText(view, value)
      setTextColor(view, color)
    }
    fun launch(url: String = ""): PendingIntent? {
      val intent = if (url.isBlank()) c.packageManager.getLaunchIntentForPackage(c.packageName)
        else Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(c.packageName)
      return intent?.let { PendingIntent.getActivity(c, id, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }
    }
    if (id != 0) card.setOnClickPendingIntent(R.id.card, launch())
    card.removeAllViews(R.id.content)
    card.text(R.id.heading, when (kind) {
      "limits" -> "Subscription Limits"
      "attention" -> "Needs Your Attention"
      else -> "System Monitor"
    })
    val all = snapshot.rows("hosts")
    val hosts = all.filter { s.optString("host").isEmpty() || it.optString("id") == s.optString("host") }
    val host = if (kind == "monitor" && s.optString("host").isBlank()) null else hosts.firstOrNull()
    val time = prefs(c).getLong("time", 0)
    val now = System.currentTimeMillis()
    val clock = DateFormat.getTimeFormat(c)
    val stamp = clock.format(Date(time))
    var footer = when {
      kind == "monitor" && s.optString("host").isBlank() -> "Choose a PC in widget settings"
      host == null -> "Open Promptician to connect"
      hosts.none { it.optBoolean("online") } -> "Offline · Last seen $stamp"
      now - time > 900000 -> "Last seen $stamp · Open to refresh"
      else -> "Updated $stamp"
    }
    var driveLine = ""
    var count = 0
    val room = ((height / c.resources.configuration.fontScale - 63) / if (expanded) 39 else 24).toInt().coerceIn(1, 10)
    fun row(label: String, value: String = "", detail: String = "", url: String = "", bar: Bitmap? = null, category: String? = null, shortLabel: Boolean = false) {
      val entry = RemoteViews(c.packageName, R.layout.dashboard_row)
      if (category != null) {
        entry.setViewVisibility(R.id.category_icon, View.VISIBLE)
        entry.setImageViewBitmap(R.id.category_icon, categoryIcon(category, day))
        entry.setViewPadding(R.id.detail, (20*c.resources.displayMetrics.density).toInt(),0,0,0)
      }
      if (shortLabel) {
        entry.setViewVisibility(R.id.label, View.GONE)
        entry.setViewVisibility(R.id.compact_label, View.VISIBLE)
      }
      entry.text(if (shortLabel) R.id.compact_label else R.id.label, label)
      entry.text(R.id.value, value, if (category == null) ink else dim)
      if (category != null) entry.setTextViewTextSize(R.id.value, android.util.TypedValue.COMPLEX_UNIT_SP, 17f)
      if (detail.isNotEmpty()) {
        entry.text(R.id.detail, detail, dim)
        entry.setViewVisibility(R.id.detail, View.VISIBLE)
      }
      if (bar != null) {
        entry.setImageViewBitmap(R.id.bar, bar)
        entry.setViewVisibility(R.id.bar, View.VISIBLE)
      }
      if (url.isNotEmpty() && id != 0) entry.setOnClickPendingIntent(R.id.entry, launch(url))
      card.addView(R.id.content, entry)
    }
    if (host != null) when (kind) {
      "limits" -> {
        val windows = hosts.sortedByDescending { it.optBoolean("online") }
          .flatMap { it.rows("limits") }.distinctBy { it.optString("id") }
        val defaultBars = windows.filter { it.optString("label").contains("week", true) }
          .distinctBy { it.optString("provider") }.map { it.optString("id") }
        val selected = s.keysFor("bars", defaultBars).mapNotNull { key ->
          windows.find { it.optString("id") == key }
        }
        count = selected.size
        val weekly = selected.all { it.optString("label").contains("week", true) } &&
          count == selected.distinctBy { it.optString("provider") }.size
        card.text(R.id.status, if (weekly) "Weekly · % left" else "% left", dim)
        val shortLabels = !expanded && weekly && selected.all { it.optString("provider").length <= 10 }
        selected.take(room).forEach { w ->
          val provider = w.optString("provider")
          val label = w.optString("label")
          val remaining = w.optInt("remaining").coerceIn(0,100)
          val reset = w.optLong("resetAt")
          val detail = if (expanded && s.optBoolean("timers", true) && reset > now)
            "Resets " + DateFormat.format("EEE", reset) + " " + clock.format(Date(reset)) else ""
          val name = if (weekly) provider else "$provider · $label"
          if (reset in 1..now || w.optLong("expiresAt") in 1..now || w.isNull("remaining")) row(name, "Refresh")
          else row(name, "$remaining%", detail, bar = progress(remaining,
            if (s.optBoolean("pace", true)) w.optInt("pace",-1) else -1, provider, day), shortLabel = shortLabels)
        }
        if (count == 0) footer = "Open Promptician to refresh limits"
      }
      "attention" -> {
        val order = listOf("approval","question","ballot","failure","done")
        val categories = s.keysFor("categories", order)
        val items = hosts.flatMap { it.rows("items") }.filter {
          it.optString("kind") in categories && (s.optString("project").isBlank() || it.optString("project") == s.optString("project"))
        }.sortedWith(compareBy<JSONObject> { order.indexOf(it.optString("kind")) }.thenByDescending { it.optLong("at") })
        count = items.size
        card.text(R.id.status, android.text.SpannableString("$count").apply {
          setSpan(android.text.style.StyleSpan(Typeface.BOLD),0,length,0)
        }, if (day) Color.WHITE else Color.parseColor("#402213"))
        card.setInt(R.id.status, "setBackgroundResource", if (day) R.drawable.dashboard_count_day else R.drawable.dashboard_count)
        if (count == 0) row("All caught up")
        else if (expanded) items.take(room).forEach {
          val category = it.optString("kind").replaceFirstChar { ch -> ch.uppercase() }
          val hidden = s.optBoolean("private")
          row(if (hidden) category else it.optString("title"), "›",
            if (hidden) "" else listOf(category,it.optString("project")).filter { part -> part.isNotBlank() }.joinToString(" · "),
            it.optString("url"), category = it.optString("kind"))
        } else {
          val waiting = items.count { it.optString("kind") in order.take(3) }
          val failed = items.count { it.optString("kind") == "failure" }
          val unread = count - waiting - failed
          row(listOfNotNull("$waiting waiting".takeIf { waiting > 0 },
            "$failed failed".takeIf { failed > 0 }, "$unread unread".takeIf { unread > 0 }).joinToString(" · "))
          count = 0
        }
      }
      else -> {
        card.text(R.id.status, host.optString("name"), dim)
        val metrics = host.optJSONObject("metrics") ?: JSONObject()
        val selected = s.keysFor("metrics", listOf("cpu","ram","gpu","vram"))
        val strip = RemoteViews(c.packageName, R.layout.dashboard_meters)
        selected.forEach { key ->
          val cell = RemoteViews(c.packageName, R.layout.dashboard_meter)
          val value = if (metrics.isNull(key)) "—" else metrics.optInt(key).toString()+"%"
          cell.text(R.id.number, value)
          cell.text(R.id.unit, key.uppercase(), dim)
          if (expanded && !metrics.isNull(key)) {
            cell.setImageViewBitmap(R.id.ring, ring(metrics.optInt(key),day))
            cell.setViewVisibility(R.id.ring, View.VISIBLE)
          }
          strip.addView(R.id.meters, cell)
        }
        if (selected.isNotEmpty()) card.addView(R.id.content, strip)
        val disks = host.rows("disks")
        val drives = s.keysFor("drives", disks.map { it.optString("id") })
        val visible = disks.filter { it.optString("id") in drives }
        val free = visible.take(2).joinToString(" · ") {
          it.optString("id") + " " + it.optString("free") + " free"
        }
        if (free.isNotEmpty()) {
          driveLine = free + if (visible.size > 2) " +${visible.size-2}" else ""
        }
      }
    }
    card.text(R.id.drives, driveLine, dim)
    card.setViewVisibility(R.id.drives, if (driveLine.isEmpty()) View.GONE else View.VISIBLE)
    val gap = if (driveLine.isEmpty()) 8 else 3
    card.setViewPadding(R.id.foot, 0, (gap * c.resources.displayMetrics.density).toInt(), 0, 0)
    card.text(R.id.foot, if (count > room) "+${count-room} more · $footer" else footer, dim)
    return card
  }

  private fun categoryIcon(kind: String, day: Boolean): Bitmap {
    val bitmap = Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val (symbol, color) = when(kind) {
      "approval" -> "!" to if(day) "#934407" else "#FFBE71"
      "question" -> "?" to if(day) "#2355A1" else "#8BBFFF"
      "ballot" -> "≡" to if(day) "#623BA0" else "#CDB6FF"
      "failure" -> "×" to if(day) "#AD2539" else "#FF9098"
      else -> "✓" to if(day) "#176343" else "#7AE3C7"
    }
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = Color.parseColor(color) }
    canvas.drawCircle(32f,32f,30f,paint)
    paint.color = if(day) Color.WHITE else Color.parseColor("#131621")
    paint.textSize = 44f
    paint.typeface = Typeface.DEFAULT_BOLD
    paint.textAlign = Paint.Align.CENTER
    canvas.drawText(symbol,32f,32f-(paint.ascent()+paint.descent())/2,paint)
    return bitmap
  }

  private fun ring(n: Int, day: Boolean): Bitmap {
    val bitmap = Bitmap.createBitmap(144,144,Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 12f
      color = if (day) 0x20000000 else 0x20FFFFFF
    }
    canvas.drawCircle(72f,72f,65f,paint)
    paint.color = Color.parseColor(when {
      n >= 85 -> if (day) "#AA4F19" else "#FFB476"
      day -> "#465FA8"
      else -> "#7AE3C7"
    })
    canvas.drawArc(7f,7f,137f,137f,-90f,n.coerceIn(0,100)*3.6f,false,paint)
    return bitmap
  }

  private fun progress(n: Int, pace: Int, provider: String, day: Boolean): Bitmap {
    val bitmap = Bitmap.createBitmap(400,36,Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    paint.color = if (day) 0x20000000 else 0x20FFFFFF
    canvas.drawRoundRect(0f,6f,400f,30f,12f,12f,paint)
    paint.color = Color.parseColor(when {
      n <= 10 -> "#E05252"
      provider.contains("claude",true) -> if (day) "#BD512C" else "#EE986E"
      provider.contains("codex",true) -> if (day) "#245F58" else "#E1E6EF"
      else -> if (day) "#7361C6" else "#AB96FA"
    })
    canvas.drawRoundRect(0f,6f,n*4f,30f,12f,12f,paint)
    if (pace in 0..100) {
      paint.color = if (day) Color.WHITE else Color.BLACK
      canvas.drawRect(pace*4f-6,0f,pace*4f+6,36f,paint)
      paint.color = if (day) Color.BLACK else Color.WHITE
      canvas.drawRect(pace*4f-3,0f,pace*4f+3,36f,paint)
    }
    return bitmap
  }
}
