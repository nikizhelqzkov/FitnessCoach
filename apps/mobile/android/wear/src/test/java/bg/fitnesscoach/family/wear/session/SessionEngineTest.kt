package bg.fitnesscoach.family.wear.session

import bg.fitnesscoach.family.wear.protocol.SessionMode
import bg.fitnesscoach.family.wear.protocol.SessionState
import bg.fitnesscoach.family.wear.protocol.StepKind
import bg.fitnesscoach.family.wear.protocol.WatchCommandMessage
import bg.fitnesscoach.family.wear.protocol.WatchCommandName
import bg.fitnesscoach.family.wear.protocol.WatchPlanMessage
import bg.fitnesscoach.family.wear.protocol.WatchStep
import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionEngineTest {
  private val sessionId = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d"
  private var now = 0L

  private fun timed(id: String, kind: StepKind, seconds: Long) = WatchStep(id, kind, id, durationMs = seconds * 1_000)

  private fun set(id: String, restSec: Int?) = WatchStep(id, StepKind.SET, "Клек", targetRepMin = 8, targetRepMax = 12, restTargetSec = restSec)

  private fun engine(vararg steps: WatchStep) =
    SessionEngine(WatchPlanMessage(1, sessionId, 1, SessionMode.MIXED, steps.toList())) { now }

  private fun intervals() = engine(timed("w1", StepKind.WORK, 20), timed("r1", StepKind.REST, 40), timed("w2", StepKind.WORK, 20))

  private fun command(name: WatchCommandName, id: String = UUID.randomUUID().toString(), reps: Int? = null, session: String = sessionId) =
    WatchCommandMessage(1, session, 0, id, name, reps)

  private fun SessionEngine.at(ms: Long, name: WatchCommandName, id: String = UUID.randomUUID().toString(), reps: Int? = null): Boolean {
    now = ms
    return apply(command(name, id, reps))
  }

  private fun SessionEngine.assertTimesAddUp() = assertEquals(elapsedMs(), activeMs() + pausedMs())

  @Test
  fun `a 60 s pause extends wall time but not active time`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START)
    engine.at(5_000, WatchCommandName.PAUSE)
    engine.at(65_000, WatchCommandName.RESUME)
    now = 70_000
    val snapshot = engine.snapshot()
    assertEquals(70_000, snapshot.elapsedMs)
    assertEquals(10_000, snapshot.activeMs)
    assertEquals(60_000, snapshot.pausedMs)
    assertEquals(0, snapshot.stepIndex)
    assertEquals(10_000L, snapshot.remainingMs)
    now = 80_000
    assertEquals(1, engine.snapshot().stepIndex)
    assertEquals(40_000L, engine.snapshot().remainingMs)
  }

  @Test
  fun `skip moves to the next step and keeps real active time`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START)
    engine.at(3_000, WatchCommandName.SKIP)
    val snapshot = engine.snapshot()
    assertEquals(1, snapshot.stepIndex)
    assertEquals(40_000L, snapshot.remainingMs)
    assertEquals(3_000, snapshot.activeMs)
    now = 43_000
    assertEquals(2, engine.snapshot().stepIndex)
  }

  @Test
  fun `a duplicate commandId is applied once`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START)
    assertTrue(engine.at(5_000, WatchCommandName.PAUSE, id = "7c6b5a49-3827-4615-a5f4-e3d2c1b0a998"))
    engine.at(10_000, WatchCommandName.RESUME)
    assertFalse(engine.at(12_000, WatchCommandName.PAUSE, id = "7c6b5a49-3827-4615-a5f4-e3d2c1b0a998"))
    assertEquals(SessionState.RUNNING, engine.state)
    assertEquals(5_000, engine.pausedMs())
  }

  @Test
  fun `commands for another session are ignored`() {
    val engine = intervals()
    now = 0
    assertFalse(engine.apply(command(WatchCommandName.START, session = UUID.randomUUID().toString())))
    assertEquals(SessionState.READY, engine.state)
  }

  @Test
  fun `complete_set starts the rest and extend_rest adds 30 s`() {
    val engine = engine(set("s1", restSec = 60), set("s2", restSec = 60))
    engine.at(0, WatchCommandName.START)
    assertNull(engine.snapshot().remainingMs)
    engine.at(10_000, WatchCommandName.COMPLETE_SET, reps = 10)
    assertTrue(engine.snapshot().resting)
    assertEquals(60_000L, engine.snapshot().remainingMs)
    engine.at(20_000, WatchCommandName.EXTEND_REST)
    assertEquals(80_000L, engine.snapshot().remainingMs)
    now = 99_999
    assertTrue(engine.snapshot().resting)
    now = 100_000
    val next = engine.snapshot()
    assertEquals(1, next.stepIndex)
    assertFalse(next.resting)
    assertNull(next.remainingMs)
    assertEquals(listOf(SetResult("s1", 10)), engine.setResults)
  }

  @Test
  fun `the last set completes the session without a rest`() {
    val engine = engine(set("s1", restSec = 90))
    engine.at(0, WatchCommandName.START)
    engine.at(30_000, WatchCommandName.COMPLETE_SET, reps = 8)
    assertEquals(SessionState.COMPLETED, engine.state)
    assertEquals(30_000, engine.elapsedMs())
  }

  @Test
  fun `timed plan completes exactly at the last boundary`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START)
    engine.at(10_000, WatchCommandName.PAUSE)
    engine.at(20_000, WatchCommandName.RESUME)
    now = 500_000
    assertTrue(engine.update())
    assertEquals(SessionState.COMPLETED, engine.state)
    assertEquals(90_000, engine.elapsedMs())
    assertEquals(80_000, engine.activeMs())
    assertEquals(10_000, engine.pausedMs())
  }

  @Test
  fun `end while paused closes the pause and freezes the times`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START)
    engine.at(10_000, WatchCommandName.PAUSE)
    engine.at(30_000, WatchCommandName.END)
    now = 100_000
    assertEquals(SessionState.STOPPED, engine.state)
    assertEquals(30_000, engine.elapsedMs())
    assertEquals(10_000, engine.activeMs())
    assertEquals(20_000, engine.pausedMs())
    engine.at(110_000, WatchCommandName.START)
    assertEquals(SessionState.STOPPED, engine.state)
  }

  @Test
  fun `end before start stops with zero durations`() {
    val engine = intervals()
    engine.at(50_000, WatchCommandName.END)
    now = 60_000
    val state = engine.stateMessage()
    assertEquals(SessionState.STOPPED, state.state)
    assertEquals(0, state.elapsedMs)
    assertEquals(0, state.activeMs)
  }

  @Test
  fun `elapsed always equals active plus paused`() {
    val engine = intervals()
    engine.assertTimesAddUp()
    engine.at(1_000, WatchCommandName.START)
    val pattern = listOf(WatchCommandName.PAUSE, WatchCommandName.RESUME, WatchCommandName.SKIP)
    for (step in 1..30) {
      engine.at(1_000L + step * 1_700L, pattern[step % pattern.size])
      engine.assertTimesAddUp()
      now += 900
      engine.assertTimesAddUp()
    }
    now += 1_000_000
    engine.assertTimesAddUp()
  }

  @Test
  fun `seq increases on every emitted message`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START)
    val seqs = mutableListOf<Long>()
    repeat(5) {
      now += 7_000
      seqs += engine.stateMessage().seq
      seqs += engine.localCommand(WatchCommandName.SKIP).seq
      seqs += engine.ack(UUID.randomUUID().toString()).seq
    }
    assertEquals(seqs.sorted().distinct(), seqs)
  }

  @Test
  fun `state message carries the ack and only plausible heart rate`() {
    val engine = intervals()
    engine.at(0, WatchCommandName.START, id = "7c6b5a49-3827-4615-a5f4-e3d2c1b0a998")
    now = 12_000
    val state = engine.stateMessage(ackCommandId = "7c6b5a49-3827-4615-a5f4-e3d2c1b0a998", heartRateBpm = 118)
    assertEquals(sessionId, state.sessionId)
    assertEquals(SessionState.RUNNING, state.state)
    assertEquals(12_000, state.activeMs)
    assertEquals(118, state.heartRateBpm)
    assertEquals("7c6b5a49-3827-4615-a5f4-e3d2c1b0a998", state.ackCommandId)
    assertNull(engine.stateMessage(heartRateBpm = 300).heartRateBpm)
  }
}
