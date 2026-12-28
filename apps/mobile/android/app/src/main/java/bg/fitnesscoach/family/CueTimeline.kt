package bg.fitnesscoach.family

data class CueStep(val durationMs: Long, val title: String, val phrase: String)

enum class CueEnd { FINISH, REST_READY }

/** Steps laid end to end in active time; cues sit at step ends and, with a countdown, 3-2-1 s before them. */
class CueTimeline(val steps: List<CueStep>, countdown: Boolean, val end: CueEnd, val endPhrase: String) {
  private val ends: LongArray = steps.runningFold(0L) { acc, step -> acc + step.durationMs }.drop(1).toLongArray()
  val totalMs: Long = ends.lastOrNull() ?: 0L
  private val countdownPoints: LongArray =
    if (!countdown) LongArray(0)
    else steps.indices.flatMap { i -> COUNTDOWN_SECONDS.filter { steps[i].durationMs > it * 1_000 }.map { ends[i] - it * 1_000 } }
      .sorted().toLongArray()

  /** Index of the step that contains [activeMs]; `steps.size` once the timeline is over. */
  fun stepAt(activeMs: Long): Int = ends.indexOfFirst { activeMs < it }.let { if (it < 0) steps.size else it }

  fun remainingMs(activeMs: Long): Long {
    val index = stepAt(activeMs)
    return if (index < steps.size) ends[index] - activeMs else 0L
  }

  fun countdownsBetween(fromExclusive: Long, toInclusive: Long): Int = countdownPoints.count { it > fromExclusive && it <= toInclusive }

  fun nextCueAfter(activeMs: Long): Long? {
    val boundary = ends.firstOrNull { it > activeMs }
    val countdown = countdownPoints.firstOrNull { it > activeMs }
    return listOfNotNull(boundary, countdown).minOrNull()
  }

  private companion object {
    val COUNTDOWN_SECONDS = listOf(3L, 2L, 1L)
  }
}

/** `activeMs` was the active time at monotonic instant `atMs`. */
data class CueAnchor(val running: Boolean, val activeMs: Long, val atMs: Long) {
  fun activeAt(nowMs: Long): Long = if (running) activeMs + maxOf(0L, nowMs - atMs) else activeMs
}

sealed interface Cue {
  data object Countdown : Cue
  data class StepStart(val index: Int) : Cue
  data object End : Cue
}

/**
 * Decides which cues are due from monotonic clock readings – never from counted ticks. After a gap longer
 * than [MAX_GAP_MS] missed countdown beeps are not replayed; a new step is still announced once.
 */
class CueSession(val timeline: CueTimeline, anchor: CueAnchor, announcedStep: Int) {
  var anchor: CueAnchor = anchor
    private set
  private var lastActive = minOf(anchor.activeMs, timeline.totalMs)
  private var announced = announcedStep
  var ended = anchor.activeMs >= timeline.totalMs
    private set

  fun activeAt(nowMs: Long): Long = minOf(anchor.activeAt(nowMs), timeline.totalMs)

  /** Pause, resume or skip: jumps forward are taken without replaying the cues in between. */
  fun reanchor(next: CueAnchor, nowMs: Long) {
    anchor = next
    lastActive = maxOf(lastActive, activeAt(nowMs))
  }

  fun advance(nowMs: Long): List<Cue> {
    if (!anchor.running) return emptyList()
    val active = activeAt(nowMs)
    val cues = mutableListOf<Cue>()
    if (active - lastActive in 1..MAX_GAP_MS) repeat(timeline.countdownsBetween(lastActive, active)) { cues += Cue.Countdown }
    lastActive = maxOf(lastActive, active)
    val index = timeline.stepAt(active)
    if (index < timeline.steps.size && index != announced) {
      announced = index
      cues += Cue.StepStart(index)
    }
    if (!ended && active >= timeline.totalMs) {
      ended = true
      cues += Cue.End
    }
    return cues
  }

  /** Time until the next cue or the next change of the whole seconds shown; null when nothing runs. */
  fun nextDelayMs(nowMs: Long): Long? {
    if (!anchor.running || ended) return null
    val active = activeAt(nowMs)
    val nextCue = timeline.nextCueAfter(active) ?: return null
    val remaining = timeline.remainingMs(active)
    val nextSecond = if (remaining > 0) (remaining - 1) % 1_000 + 1 else 1_000
    return minOf(nextCue - active, nextSecond).coerceAtLeast(1)
  }

  companion object {
    const val MAX_GAP_MS = 2_000L
  }
}
