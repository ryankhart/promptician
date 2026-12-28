package com.t3tools.selection

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.util.TypedValue
import android.view.ActionMode
import android.view.Gravity
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewTreeObserver
import android.widget.LinearLayout
import android.widget.PopupWindow
import android.widget.TextView
import androidx.core.graphics.PathParser
import android.content.res.ColorStateList
import kotlin.math.roundToInt

internal class SelectionActions(
  val text: TextView,
  val original: ActionMode.Callback2,
  val labels: Map<String, String>,
  val dark: Boolean,
) : ActionMode.Callback2(), ViewTreeObserver.OnPreDrawListener, View.OnAttachStateChangeListener {
  private val density = text.resources.displayMetrics.density
  private fun dp(value: Int) = (density * value).roundToInt()
  private val surface = Color.parseColor(if (dark) "#262132" else "#f5f2fa")
  private val ink = Color.parseColor(if (dark) "#f6f5fb" else "#28272d")
  private val edge = Color.parseColor(if (dark) "#635478" else "#dcd7e5")
  private val popup = PopupWindow()
  private val visible = Rect()
  private val frame = Rect()
  private val lastVisible = Rect()
  private val lastFrame = Rect()
  private val location = IntArray(2)
  private val selection = Path()
  private val bounds = RectF()
  private var active: ActionMode? = null
  private var nativeMenu = false
  private var below = false
  private var lastStart = -1
  private var lastEnd = -1
  private var lastWidth = -1
  private var lastX = -1
  private var lastY = -1
  private var lastLayout: android.text.Layout? = null

  override fun onCreateActionMode(mode: ActionMode, menu: Menu) =
    original.onCreateActionMode(mode, menu)

  override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean {
    val changed = original.onPrepareActionMode(mode, menu)
    lastStart = -1
    return changed
  }

  override fun onActionItemClicked(mode: ActionMode, item: MenuItem) =
    original.onActionItemClicked(mode, item)

  override fun onDestroyActionMode(mode: ActionMode) {
    release()
    original.onDestroyActionMode(mode)
  }

  private fun item(menu: Menu, key: String): MenuItem? {
    val label = labels[key] ?: return null
    for (i in 0 until menu.size()) {
      val entry = menu.getItem(i)
      if (entry.isVisible && entry.title?.toString() == label) return entry
    }
    return null
  }

  override fun onGetContentRect(mode: ActionMode, view: View, out: Rect) {
    original.onGetContentRect(mode, view, out)
    if (nativeMenu || item(mode.menu, "dictate") == null || item(mode.menu, "cite") == null) {
      release()
      return
    }
    if (active == null) {
      active = mode
      text.addOnAttachStateChangeListener(this)
      text.viewTreeObserver.addOnPreDrawListener(this)
      text.postInvalidateOnAnimation()
    }
    // Android hides the floating menu for an offscreen rect but keeps its selection handles.
    out.set(-10000, -10000, -9999, -9999)
  }

  private fun release() {
    active = null
    text.removeOnAttachStateChangeListener(this)
    if (text.viewTreeObserver.isAlive) text.viewTreeObserver.removeOnPreDrawListener(this)
    popup.dismiss()
  }

  override fun onViewDetachedFromWindow(v: View) = release()
  override fun onViewAttachedToWindow(v: View) = Unit

  private fun more(mode: ActionMode) {
    nativeMenu = true
    release()
    mode.invalidateContentRect()
  }

  override fun onPreDraw(): Boolean {
    val mode = active ?: return true
    val layout = text.layout
    val start = minOf(text.selectionStart, text.selectionEnd)
    val end = maxOf(text.selectionStart, text.selectionEnd)
    if (layout == null || start < 0 || start == end || end > layout.text.length ||
      !text.hasWindowFocus() || !text.getLocalVisibleRect(visible)) {
      popup.dismiss()
      return true
    }
    text.getLocationOnScreen(location)
    val x = location[0] + text.totalPaddingLeft - text.scrollX
    val y = location[1] + text.totalPaddingTop - text.scrollY
    text.getWindowVisibleDisplayFrame(frame)
    val width = text.width
    if (popup.isShowing && start == lastStart && end == lastEnd && x == lastX && y == lastY &&
      width == lastWidth && layout === lastLayout && visible == lastVisible && frame == lastFrame) return true
    lastStart = start
    lastEnd = end
    lastX = x
    lastY = y
    lastWidth = width
    lastLayout = layout
    lastVisible.set(visible)
    lastFrame.set(frame)
    visible.offset(location[0], location[1])
    layout.getSelectionPath(start, end, selection)
    selection.computeBounds(bounds, true)
    bounds.offset(x.toFloat(), y.toFloat())
    if (!bounds.intersect(RectF(visible))) {
      popup.dismiss()
      return true
    }
    val w = minOf(frame.width() - dp(12), dp(356))
    val h = dp(120)
    val top = bounds.top.roundToInt() - h - dp(2)
    val bottom = bounds.bottom.roundToInt() + dp(17)
    val flip = top < frame.top && bottom + h <= frame.bottom
    if (w < dp(245) || frame.height() < h) {
      more(mode)
      return true
    }
    val left = (bounds.centerX().roundToInt() - w / 2).coerceIn(frame.left + dp(6), frame.right - dp(6) - w)
    val anchor = (bounds.centerX().roundToInt() - left).coerceIn(dp(24), w - dp(24))
    if (popup.contentView == null || below != flip || popup.width != w) {
      popup.dismiss()
      below = flip
      popup.contentView = panel(mode)
      popup.width = w
      popup.height = h
      popup.isClippingEnabled = false
    }
    val panel = popup.contentView as Panel
    panel.tip = anchor
    text.rootView.getLocationOnScreen(location)
    val px = left - location[0]
    val py = (if (flip) bottom else top).coerceIn(frame.top, frame.bottom - h) - location[1]
    if (popup.isShowing) popup.update(px, py, w, h)
    else popup.showAtLocation(text, Gravity.TOP or Gravity.LEFT, px, py)
    return true
  }

  private inner class Panel : LinearLayout(text.context) {
    var tip = 0
      set(value) { field = value; invalidate() }

    init {
      orientation = VERTICAL
      setWillNotDraw(false)
      setPadding(dp(6), dp(if (below) 14 else 6), dp(6), dp(if (below) 6 else 14))
    }

    override fun onDraw(canvas: Canvas) {
      val paint = Paint(Paint.ANTI_ALIAS_FLAG)
      val top = if (below) dp(8).toFloat() else 1f
      val bottom = if (below) height - 1f else height - dp(8).toFloat()
      val path = Path()
      val base = if (below) top else bottom
      path.moveTo(tip - dp(8).toFloat(), base)
      path.lineTo(tip.toFloat(), if (below) 1f else height - 1f)
      path.lineTo(tip + dp(8).toFloat(), base)
      path.close()
      val body = Path()
      body.addRoundRect(1f, top, width - 1f, bottom, dp(19).toFloat(), dp(19).toFloat(), Path.Direction.CW)
      body.op(path, Path.Op.UNION)
      paint.color = surface
      canvas.drawPath(body, paint)
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = density
      paint.color = edge
      canvas.drawPath(body, paint)
    }
  }

  private fun panel(mode: ActionMode): Panel {
    val context = text.context
    val actions = LinearLayout(context)
    val tools = LinearLayout(context)
    fun add(row: LinearLayout, key: String, label: String, icon: String, weight: Float) {
      val primary = row === actions
      val foreground = when (key) {
        "dictate" -> Color.WHITE
        "cite" -> Color.parseColor(if (dark) "#e2d1ff" else "#6034c4")
        else -> ink
      }
      val fill = when (key) {
        "dictate" -> Color.parseColor(if (dark) "#7540d6" else "#6739cd")
        "cite" -> Color.parseColor(if (dark) "#39295a" else "#e9dfff")
        else -> Color.TRANSPARENT
      }
      val button = LinearLayout(context).apply {
        orientation = if (primary) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        contentDescription = label
        isFocusable = true
        val shape = GradientDrawable().apply {
          setColor(fill)
          cornerRadius = dp(14).toFloat()
        }
        background = RippleDrawable(ColorStateList.valueOf(0x30888888), shape, null)
        setOnClickListener {
          if (active !== mode) return@setOnClickListener
          val entry = if (key == "copy") mode.menu.findItem(android.R.id.copy) else item(mode.menu, key)
          if (entry == null || !entry.isEnabled || !mode.menu.performIdentifierAction(entry.itemId, Menu.FLAG_PERFORM_NO_CLOSE)) more(mode)
        }
      }
      val path = PathParser.createPathFromPathData(icon)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = foreground
        style = Paint.Style.STROKE
        strokeWidth = if (key == "more") 3.5f else 1.8f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
      }
      val glyph = object : View(context) {
        override fun onDraw(canvas: Canvas) {
          canvas.scale(width / 24f, height / 24f)
          canvas.drawPath(path, paint)
        }
      }
      button.addView(glyph, dp(18), dp(18))
      val title = TextView(context).apply {
        setTextColor(foreground)
        setText(label)
        gravity = Gravity.CENTER
        maxLines = 2
        includeFontPadding = false
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        setPadding(if (primary) dp(5) else 0, if (primary) 0 else dp(3), 0, 0)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, if (primary) 15f else 12f)
        if (android.os.Build.VERSION.SDK_INT >= 26) {
          setAutoSizeTextTypeUniformWithConfiguration(10, if (primary) 15 else 12, 1, TypedValue.COMPLEX_UNIT_SP)
        }
      }
      button.addView(title)
      row.addView(button, LinearLayout.LayoutParams(0, -1, weight))
    }
    add(actions, "cite", labels.getValue("cite"), "M4 6h6v7l-4 5H4l3-5H4z M14 6h6v7l-4 5h-2l3-5h-3z", 2f)
    actions.addView(View(context), dp(4), 1)
    add(actions, "dictate", labels.getValue("dictate"), "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3 M9 22h6", 3f)
    mode.menu.findItem(android.R.id.copy)?.let {
      add(tools, "copy", it.title.toString(), "M9 9h12v12H9z M5 15H3V3h12v2", 1f)
    }
    if (item(mode.menu, "markdown") != null) {
      add(tools, "markdown", labels.getValue("markdown"), "M2 5h20v14H2z M5 15V9l3 4 3-4v6 M17 9v6m-2-2 2 2 2-2", 1.7f)
    }
    if (item(mode.menu, "read") != null) {
      add(tools, "read", labels.getValue("listen"), "M3 9h4l5-4v14l-5-4H3z M15 9q3 3 0 6 M18 6q6 6 0 12", 1.2f)
    }
    add(tools, "more", labels.getValue("more"), "M4 12h.1m7.9 0h.1m7.9 0h.1", 1f)
    return Panel().apply {
      addView(if (below) actions else tools, -1, dp(50))
      addView(if (below) tools else actions, -1, dp(50))
    }
  }
}
