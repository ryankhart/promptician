// Custom build: ghost-text completion of the draft, drawn after the caret.
package expo.modules.t3composereditor

import android.graphics.Canvas
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import kotlin.math.abs

/**
 * What is left of [completion] after [text], given that it continues [base]: null once typing
 * left it, deleted into [base], or finished it.
 */
internal fun ghostCompletionRemainder(text: String, base: String, completion: String): String? {
  if (completion.isEmpty() || !text.startsWith(base)) return null
  val full = base + completion
  if (!full.startsWith(text)) return null
  return full.substring(text.length).takeIf { it.isNotBlank() }
}

/**
 * Draws the completion in the hint colour after the text's last character, on that same line
 * and cut off with an ellipsis where the line ends, while the caret sits at the end. It never
 * adds a line, so showing or hiding it cannot resize the composer. A tap on it appends all of
 * it as if typed.
 */
internal class ComposerGhostCompletion(private val editor: EditText) {
  private var base = ""
  private var completion = ""
  private var pressed = false
  /** A touch that started on the ghost and then dragged: neither a tap nor the editor's. */
  private var moved = false
  private var downX = 0f
  private var downY = 0f
  private var cachedKey: String? = null
  private var cachedLayout: StaticLayout? = null

  private class Placement(
    val layout: StaticLayout,
    /** Content coordinates of the ghost's top-left corner. */
    val left: Float,
    val top: Float,
  )

  fun set(nextBase: String, nextCompletion: String) {
    if (nextBase == base && nextCompletion == completion) return
    base = nextBase
    completion = nextCompletion
    editor.invalidate()
  }

  private fun remainder(): String? {
    if (completion.isEmpty()) return null
    val content = editor.text ?: return null
    val end = content.length
    if (editor.selectionStart != end || editor.selectionEnd != end) return null
    return ghostCompletionRemainder(content.toString(), base, completion)
  }

  private fun placement(): Placement? {
    val rest = remainder() ?: return null
    val textLayout = editor.layout ?: return null
    val width = textLayout.width
    if (width <= 0) return null
    val end = editor.text.length
    val lastLine = textLayout.getLineForOffset(end)
    // Right-to-left text would need the ghost on the other side; it gets none.
    if (textLayout.getParagraphDirection(lastLine) == Layout.DIR_RIGHT_TO_LEFT) return null
    val endX = textLayout.getPrimaryHorizontal(end).toInt().coerceIn(0, width)
    val room = width - endX
    // Too little room for a readable word: show nothing rather than a bare ellipsis.
    if (room < editor.textSize * 3) return null
    val key =
      "$rest\u0000$room\u0000${editor.textSize}\u0000${editor.currentHintTextColor}" +
        "\u0000${System.identityHashCode(editor.typeface)}"
    val layout =
      cachedLayout.takeIf { key == cachedKey }
        ?: StaticLayout.Builder
          .obtain(
            rest,
            0,
            rest.length,
            TextPaint(editor.paint).apply { color = editor.currentHintTextColor },
            room,
          )
          .setIncludePad(false)
          // The draft's paragraph runs left to right, so the ghost starts at the caret even when
          // its own words are right-to-left (a translation into Hebrew).
          .setTextDirection(TextDirectionHeuristics.LTR)
          .setAlignment(Layout.Alignment.ALIGN_NORMAL)
          .setMaxLines(1)
          .setEllipsize(TextUtils.TruncateAt.END)
          .setEllipsizedWidth(room)
          .build()
          .also {
            cachedKey = key
            cachedLayout = it
          }
    val box = editor.height - editor.extendedPaddingTop - editor.extendedPaddingBottom
    val verticalOffset =
      if ((editor.gravity and Gravity.VERTICAL_GRAVITY_MASK) == Gravity.CENTER_VERTICAL &&
        textLayout.height < box
      ) {
        (box - textLayout.height) / 2
      } else {
        0
      }
    // Share the text line's baseline, whatever line spacing the editor uses.
    val baselineShift = textLayout.getLineBaseline(lastLine) - layout.getLineBaseline(0)
    return Placement(
      layout = layout,
      left = (editor.compoundPaddingLeft + endX).toFloat(),
      top = (editor.extendedPaddingTop + verticalOffset + baselineShift).toFloat(),
    )
  }

  fun draw(canvas: Canvas) {
    val placement = placement() ?: return
    canvas.save()
    canvas.translate(placement.left, placement.top)
    placement.layout.draw(canvas)
    canvas.restore()
  }

  /** Whether the point lies on the drawn grey text, give or take a finger's slop. */
  private fun contains(x: Float, y: Float): Boolean {
    val placement = placement() ?: return false
    val slop = 8 * editor.resources.displayMetrics.density
    val localX = x + editor.scrollX - placement.left
    val localY = y + editor.scrollY - placement.top
    // No slop to the left or above: that is the draft's own text, where a tap moves the caret.
    return localX >= placement.layout.getLineLeft(0) &&
      localX <= placement.layout.getLineRight(0) + slop &&
      localY >= 0 &&
      localY <= placement.layout.height + slop
  }

  /** Takes a touch that starts on the ghost, so the caret does not move; true when consumed. */
  fun handleTouch(event: MotionEvent): Boolean =
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        pressed = editor.isEnabled && contains(event.x, event.y)
        downX = event.x
        downY = event.y
        pressed
      }
      MotionEvent.ACTION_MOVE -> {
        val touchSlop = ViewConfiguration.get(editor.context).scaledTouchSlop
        if (pressed && (abs(event.x - downX) > touchSlop || abs(event.y - downY) > touchSlop)) {
          // A drag that started on the ghost is not a tap; keep it from reaching the editor.
          pressed = false
          moved = true
        }
        pressed || moved
      }
      MotionEvent.ACTION_UP -> {
        val wasPressed = pressed
        val wasMoved = moved
        pressed = false
        moved = false
        // A long press is not a tap either, so holding on the ghost never inserts it.
        val held = event.eventTime - event.downTime > ViewConfiguration.getLongPressTimeout()
        if (wasPressed && !held && contains(event.x, event.y)) accept()
        wasPressed || wasMoved
      }
      MotionEvent.ACTION_CANCEL -> {
        val consumed = pressed || moved
        pressed = false
        moved = false
        consumed
      }
      else -> pressed || moved
    }

  /** Appends the rest of the completion as an edit, which reaches JS like typing does. */
  fun accept(): Boolean {
    val rest = remainder() ?: return false
    val content = editor.text ?: return false
    // Finish the keyboard's word in progress first, or it may rewrite the inserted text on
    // the next key (Samsung Keyboard does).
    BaseInputConnection.removeComposingSpans(content)
    content.insert(content.length, rest)
    editor.setSelection(content.length)
    editor.context.getSystemService(InputMethodManager::class.java)?.restartInput(editor)
    return true
  }
}
