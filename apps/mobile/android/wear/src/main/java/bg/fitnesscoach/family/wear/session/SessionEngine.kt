package bg.fitnesscoach.family.wear.session

import bg.fitnesscoach.family.wear.protocol.HEART_RATE_BPM
import bg.fitnesscoach.family.wear.protocol.SessionState
import bg.fitnesscoach.family.wear.protocol.StepKind
import bg.fitnesscoach.family.wear.protocol.WATCH_PROTOCOL_VERSION
import bg.fitnesscoach.family.wear.protocol.WatchAckMessage
import bg.fitnesscoach.family.wear.protocol.WatchCommandMessage
import bg.fitnesscoach.family.wear.protocol.WatchCommandName
import bg.fitnesscoach.family.wear.protocol.WatchPlanMessage
import bg.fitnesscoach.family.wear.protocol.WatchStateMessage
import bg.fitnesscoach.family.wear.protocol.WatchStep
import java.util.UUID

data class SetResult(val stepId: String, val actualReps: Int?)

data class SessionSnapshot(
  val state: SessionState,
  val stepIndex: Int,
  val step: WatchStep,
  val nextStep: WatchStep?,
  val resting: Boolean,
  val remainingMs: Long?,
  val elapsedMs: Long,
  val activeMs: Long,
  val pausedMs: Long,
)

/** Session runtime: every duration is derived from the injected monotonic clock, never from counted ticks. */
class SessionEngine(val plan: WatchPlanMessage, private val clock: () -> Long) {
  private val steps = plan.steps
  var state = SessionState.READY
    private set
  var stepIndex = 0
    private set
  private var startedAt = 0L
  private var endedAt: Long? = null
  private var pausedAccumMs = 0L
  private var pauseStartedAt: Long? = null
  private var stepStartActiveMs = 0L
  private var restEndActiveMs: Long? = null
  private var seq = 0L
  private val seenCommandIds = LinkedHashSet<String>()
  private val results = mutableListOf<SetResult>()

  val sessionId: String get() = plan.sessionId
  val setResults: List<SetResult> get() = results.toList()

  fun elapsedMs(now: Long = clock()): Long = if (state == SessionState.READY) 0 else (endedAt ?: now) - startedAt

  fun pausedMs(now: Long = clock()): Long = pausedAccumMs + (pauseStartedAt?.let { (endedAt ?: now) - it } ?: 0)

  fun activeMs(now: Long = clock()): Long = elapsedMs(now) - pausedMs(now)

  /** Returns false for a foreign session or an already seen commandId (applied at most once). */
  fun apply(command: WatchCommandMessage): Boolean {
    if (command.sessionId != sessionId || !remember(command.commandId)) return false
    val now = clock()
    update(now)
    if (state.terminal) return true
    when (command.command) {
      WatchCommandName.START -> start(now)
      WatchCommandName.PAUSE -> pause(now)
      WatchCommandName.RESUME -> resume(now)
      WatchCommandName.SKIP -> skip(now)
      WatchCommandName.COMPLETE_SET -> completeSet(command.actualReps, now)
      WatchCommandName.EXTEND_REST -> restEndActiveMs = restEndActiveMs?.plus(REST_EXTENSION_MS)
      WatchCommandName.END -> finish(SessionState.STOPPED, now)
    }
    return true
  }

  /** Moves past every step boundary that already elapsed; true when the step, rest phase or state changed. */
  fun update(): Boolean = update(clock())

  /** Brings the engine up to date and describes it. */
  fun snapshot(): SessionSnapshot {
    val now = clock()
    update(now)
    val active = activeMs(now)
    return SessionSnapshot(
      state = state,
      stepIndex = stepIndex,
      step = steps[stepIndex],
      nextStep = steps.getOrNull(stepIndex + 1),
      resting = restEndActiveMs != null,
      remainingMs = currentBoundary()?.let { maxOf(0, it - active) },
      elapsedMs = elapsedMs(now),
      activeMs = active,
      pausedMs = pausedMs(now),
    )
  }

  fun stateMessage(ackCommandId: String? = null, heartRateBpm: Int? = null): WatchStateMessage {
    val now = clock()
    update(now)
    return WatchStateMessage(
      protocolVersion = WATCH_PROTOCOL_VERSION,
      sessionId = sessionId,
      seq = nextSeq(),
      state = state,
      stepIndex = stepIndex,
      elapsedMs = elapsedMs(now),
      activeMs = activeMs(now),
      pausedMs = pausedMs(now),
      ackCommandId = ackCommandId,
      heartRateBpm = heartRateBpm?.takeIf { it in HEART_RATE_BPM },
    )
  }

  fun localCommand(name: WatchCommandName, actualReps: Int? = null): WatchCommandMessage =
    WatchCommandMessage(WATCH_PROTOCOL_VERSION, sessionId, nextSeq(), UUID.randomUUID().toString(), name, actualReps)

  fun ack(commandId: String): WatchAckMessage = WatchAckMessage(WATCH_PROTOCOL_VERSION, sessionId, nextSeq(), commandId)

  private fun nextSeq(): Long = ++seq

  private fun update(now: Long): Boolean {
    if (state != SessionState.RUNNING) return false
    val before = position()
    val active = activeMs(now)
    var boundary = currentBoundary()
    while (state == SessionState.RUNNING && boundary != null && active >= boundary) {
      moveTo(stepIndex + 1, boundary, startedAt + pausedAccumMs + boundary)
      boundary = currentBoundary()
    }
    return position() != before
  }

  private fun position() = Triple(state, stepIndex, restEndActiveMs != null)

  // Active time at which the current step or its rest ends; null while the person has to act.
  private fun currentBoundary(): Long? {
    restEndActiveMs?.let { return it }
    val step = steps[stepIndex]
    if (step.kind == StepKind.SET) return null
    return step.durationMs?.let { stepStartActiveMs + it }
  }

  private fun moveTo(index: Int, atActiveMs: Long, at: Long) {
    restEndActiveMs = null
    if (index > steps.lastIndex) {
      finish(SessionState.COMPLETED, at)
    } else {
      stepIndex = index
      stepStartActiveMs = atActiveMs
    }
  }

  private fun start(now: Long) {
    if (state != SessionState.READY) return
    state = SessionState.RUNNING
    startedAt = now
  }

  private fun pause(now: Long) {
    if (state != SessionState.RUNNING) return
    state = SessionState.PAUSED
    pauseStartedAt = now
  }

  private fun resume(now: Long) {
    val since = pauseStartedAt ?: return
    pausedAccumMs += now - since
    pauseStartedAt = null
    state = SessionState.RUNNING
  }

  private fun skip(now: Long) {
    if (state == SessionState.RUNNING || state == SessionState.PAUSED) moveTo(stepIndex + 1, activeMs(now), now)
  }

  private fun completeSet(actualReps: Int?, now: Long) {
    val step = steps[stepIndex]
    if (state != SessionState.RUNNING || step.kind != StepKind.SET || restEndActiveMs != null) return
    results += SetResult(step.id, actualReps)
    val active = activeMs(now)
    val restMs = (step.restTargetSec ?: 0) * 1_000L
    if (restMs > 0 && stepIndex < steps.lastIndex) restEndActiveMs = active + restMs else moveTo(stepIndex + 1, active, now)
  }

  private fun finish(final: SessionState, at: Long) {
    if (state == SessionState.READY) startedAt = at
    pauseStartedAt?.let { pausedAccumMs += at - it }
    pauseStartedAt = null
    endedAt = at
    state = final
  }

  private fun remember(commandId: String): Boolean {
    if (!seenCommandIds.add(commandId)) return false
    if (seenCommandIds.size > MAX_REMEMBERED_COMMANDS) seenCommandIds.remove(seenCommandIds.first())
    return true
  }

  companion object {
    const val REST_EXTENSION_MS = 30_000L
    const val MAX_REMEMBERED_COMMANDS = 64
  }
}
