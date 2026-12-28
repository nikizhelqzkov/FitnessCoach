package bg.fitnesscoach.family.wear.session

import bg.fitnesscoach.family.wear.protocol.SessionState

enum class Cue(val vibrationMs: Long) {
  STEP(400),
  COUNTDOWN(80),
  FINISHED(800),
}

/** Emits at most one cue per observed snapshot; cues missed while the process slept are not replayed. */
class CueTracker {
  private var lastStep: Pair<Int, Boolean>? = null
  private var lastCountdown = 0L
  private var finished = false

  fun next(snapshot: SessionSnapshot): Cue? {
    if (snapshot.state == SessionState.COMPLETED) return finishedOnce()
    if (snapshot.state != SessionState.RUNNING) return null
    val step = snapshot.stepIndex to snapshot.resting
    if (step != lastStep) {
      lastStep = step
      lastCountdown = 0
      return Cue.STEP
    }
    val seconds = snapshot.remainingMs?.let { (it + 999) / 1_000 } ?: return null
    if (seconds !in 1..COUNTDOWN_SECONDS || seconds == lastCountdown) return null
    lastCountdown = seconds
    return Cue.COUNTDOWN
  }

  private fun finishedOnce(): Cue? {
    if (finished) return null
    finished = true
    return Cue.FINISHED
  }

  private companion object {
    const val COUNTDOWN_SECONDS = 3L
  }
}
