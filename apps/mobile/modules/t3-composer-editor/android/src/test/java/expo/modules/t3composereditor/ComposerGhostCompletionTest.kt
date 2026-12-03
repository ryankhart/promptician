package expo.modules.t3composereditor

import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.View
import android.view.ViewGroup
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], manifest = Config.NONE)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ComposerGhostCompletionTest {
  private val editor = SelectionAwareEditText(RuntimeEnvironment.getApplication()).apply {
    layoutParams = ViewGroup.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.WRAP_CONTENT,
    )
    textSize = 16f
    setPadding(0, 0, 0, 0)
  }

  private fun layOut(width: Int = 400) {
    editor.measure(
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
    )
    editor.layout(0, 0, width, editor.measuredHeight)
  }

  private fun tap(x: Float, y: Float, upX: Float = x, heldMs: Long = 10): Boolean {
    val down = MotionEvent.obtain(0, 0, MotionEvent.ACTION_DOWN, x, y, 0)
    val move = MotionEvent.obtain(0, 5, MotionEvent.ACTION_MOVE, upX, y, 0)
    val up = MotionEvent.obtain(0, heldMs, MotionEvent.ACTION_UP, upX, y, 0)
    return try {
      val downTaken = editor.ghost.handleTouch(down)
      editor.ghost.handleTouch(move)
      editor.ghost.handleTouch(up) && downTaken
    } finally {
      down.recycle()
      move.recycle()
      up.recycle()
    }
  }

  private fun lineMiddle() = (editor.layout.getLineTop(0) + editor.layout.getLineBottom(0)) / 2f

  @Test
  fun remainderFollowsTypingAlongTheCompletion() {
    assertEquals(" login bug", ghostCompletionRemainder("fix the", "fix the", " login bug"))
    assertEquals("gin bug", ghostCompletionRemainder("fix the lo", "fix the", " login bug"))
    assertNull(ghostCompletionRemainder("fix the x", "fix the", " login bug"))
    assertNull(ghostCompletionRemainder("fix th", "fix the", " login bug"))
    assertNull(ghostCompletionRemainder("fix the login bug", "fix the", " login bug"))
    assertNull(ghostCompletionRemainder("fix the", "fix the", ""))
  }

  @Test
  fun tapOnTheGhostAppendsItAndPutsTheCaretAtTheEnd() {
    editor.setText("fix the")
    editor.setSelection(editor.length())
    editor.ghost.set("fix the", " login bug")
    layOut()
    val layout = editor.layout
    val endX = layout.getPrimaryHorizontal(editor.length())
    val y = (layout.getLineTop(0) + layout.getLineBottom(0)) / 2f

    assertTrue(tap(endX + 20f, y))
    assertEquals("fix the login bug", editor.text.toString())
    assertEquals(editor.length(), editor.selectionStart)
  }

  @Test
  fun tapOnTheTextIsNotTaken() {
    editor.setText("fix the")
    editor.setSelection(editor.length())
    editor.ghost.set("fix the", " login bug")
    layOut()
    val y = (editor.layout.getLineTop(0) + editor.layout.getLineBottom(0)) / 2f

    assertFalse(tap(1f, y))
    // Just before the ghost is still the draft's last letter.
    assertFalse(tap(editor.layout.getPrimaryHorizontal(editor.length()) - 3f, y))
    assertEquals("fix the", editor.text.toString())
  }

  @Test
  fun hiddenAndUntappableWithTheCaretAwayFromTheEnd() {
    editor.setText("fix the")
    editor.setSelection(2)
    editor.ghost.set("fix the", " login bug")
    layOut()
    val layout = editor.layout
    val y = (layout.getLineTop(0) + layout.getLineBottom(0)) / 2f

    assertFalse(tap(layout.getPrimaryHorizontal(editor.length()) + 20f, y))
    assertFalse(editor.ghost.accept())
  }

  @Test
  fun blankSpacePastAShortGhostIsNotTaken() {
    editor.setText("fix the")
    editor.setSelection(editor.length())
    editor.ghost.set("fix the", " bug")
    layOut(width = 1000)

    assertFalse(tap(950f, lineMiddle()))
    assertEquals("fix the", editor.text.toString())
  }

  @Test
  fun aDragThatStartsOnTheGhostDoesNotAcceptIt() {
    editor.setText("fix the")
    editor.setSelection(editor.length())
    editor.ghost.set("fix the", " login bug")
    layOut()
    val start = editor.layout.getPrimaryHorizontal(editor.length()) + 20f

    tap(start, lineMiddle(), upX = start + 200f)
    assertEquals("fix the", editor.text.toString())
  }

  @Test
  fun aLongPressOnTheGhostDoesNotAcceptIt() {
    editor.setText("fix the")
    editor.setSelection(editor.length())
    editor.ghost.set("fix the", " login bug")
    layOut()
    val x = editor.layout.getPrimaryHorizontal(editor.length()) + 20f

    tap(x, lineMiddle(), heldMs = ViewConfiguration.getLongPressTimeout() + 100L)
    assertEquals("fix the", editor.text.toString())
  }

  @Test
  fun aRightToLeftCompletionStartsAtTheCaret() {
    editor.setText("Translate to Hebrew:")
    editor.setSelection(editor.length())
    editor.ghost.set("Translate to Hebrew:", " שלום עולם")
    layOut(width = 1000)
    val endX = editor.layout.getPrimaryHorizontal(editor.length())

    assertFalse(tap(950f, lineMiddle()))
    assertTrue(tap(endX + 20f, lineMiddle()))
    assertEquals("Translate to Hebrew: שלום עולם", editor.text.toString())
  }

  @Test
  fun aLongCompletionNeverAddsALine() {
    editor.setText("fix the")
    editor.setSelection(editor.length())
    layOut(width = 300)
    val before = editor.measuredHeight
    editor.ghost.set("fix the", " login bug ".repeat(12))
    layOut(width = 300)

    assertEquals(before, editor.measuredHeight)
    assertTrue(tap(editor.layout.getPrimaryHorizontal(editor.length()) + 20f, lineMiddle()))
    assertEquals("fix the" + " login bug ".repeat(12).trimEnd(), editor.text.toString().trimEnd())
  }
}
