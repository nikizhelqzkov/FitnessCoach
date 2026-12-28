package bg.fitnesscoach.family

import android.app.Activity
import android.os.Bundle
import android.util.TypedValue
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding

/** Privacy rationale that Health Connect opens from its permission screen and app settings. */
class HealthPrivacyActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val pad = dp(PADDING_DP)
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      addView(text(R.string.health_privacy_title, TITLE_SP))
      addView(text(R.string.health_privacy_body, BODY_SP))
    }
    val root = ScrollView(this).apply { addView(column) }
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
      view.updatePadding(left = bars.left + pad, top = bars.top + pad, right = bars.right + pad, bottom = bars.bottom + pad)
      insets
    }
    setContentView(root)
  }

  private fun text(res: Int, sp: Float) = TextView(this).apply {
    setText(res)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
    setLineSpacing(0f, LINE_SPACING)
    setPadding(0, 0, 0, dp(PADDING_DP))
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  private companion object {
    const val PADDING_DP = 16
    const val TITLE_SP = 24f
    const val BODY_SP = 18f
    const val LINE_SPACING = 1.3f
  }
}
