package bg.fitnesscoach.family.wear.session

import bg.fitnesscoach.family.wear.protocol.StepKind
import bg.fitnesscoach.family.wear.protocol.WatchStep

data class StepPosition(val kind: StepKind, val number: Int, val total: Int)

/** Round of an interval (rest belongs to the preceding work) or set number of the same exercise. */
fun stepPosition(steps: List<WatchStep>, index: Int): StepPosition? {
  val step = steps.getOrNull(index) ?: return null
  val inGroup: (WatchStep) -> Boolean = when (step.kind) {
    StepKind.SET -> { other -> other.kind == StepKind.SET && other.title == step.title }
    StepKind.WORK, StepKind.REST -> { other -> other.kind == StepKind.WORK }
    else -> return null
  }
  val total = steps.count(inGroup)
  if (total == 0) return null
  val number = steps.take(index + 1).count(inGroup).coerceAtLeast(1)
  val kind = if (step.kind == StepKind.SET) StepKind.SET else StepKind.WORK
  return StepPosition(kind, number, total)
}
