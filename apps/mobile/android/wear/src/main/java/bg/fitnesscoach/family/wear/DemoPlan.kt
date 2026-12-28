package bg.fitnesscoach.family.wear

import android.content.Context
import androidx.annotation.StringRes
import bg.fitnesscoach.family.R
import bg.fitnesscoach.family.wear.protocol.StepKind
import bg.fitnesscoach.family.wear.protocol.WatchStep

/** 3 × 20 s work / 40 s rest, so the watch can be tried without the phone. */
object DemoPlan {
  private data class DemoStep(val kind: StepKind, @param:StringRes val title: Int, val seconds: Long)

  private val STEPS = listOf(
    DemoStep(StepKind.WORK, R.string.demo_work, 20),
    DemoStep(StepKind.REST, R.string.demo_rest, 40),
    DemoStep(StepKind.WORK, R.string.demo_work, 20),
    DemoStep(StepKind.REST, R.string.demo_rest, 40),
    DemoStep(StepKind.WORK, R.string.demo_work, 20),
  )

  fun steps(context: Context): List<WatchStep> = STEPS.mapIndexed { index, step ->
    WatchStep(
      id = "demo-${index + 1}",
      kind = step.kind,
      title = context.getString(step.title),
      durationMs = step.seconds * 1_000,
    )
  }
}
