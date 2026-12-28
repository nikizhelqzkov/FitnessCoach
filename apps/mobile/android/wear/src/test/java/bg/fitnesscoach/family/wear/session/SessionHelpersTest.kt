package bg.fitnesscoach.family.wear.session

import bg.fitnesscoach.family.wear.protocol.SessionMode
import bg.fitnesscoach.family.wear.protocol.SessionState
import bg.fitnesscoach.family.wear.protocol.StepKind
import bg.fitnesscoach.family.wear.protocol.WatchCommandMessage
import bg.fitnesscoach.family.wear.protocol.WatchCommandName
import bg.fitnesscoach.family.wear.protocol.WatchPlanMessage
import bg.fitnesscoach.family.wear.protocol.WatchStateMessage
import bg.fitnesscoach.family.wear.protocol.WatchStep
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SessionHelpersTest {
  @get:Rule
  val tmp = TemporaryFolder()

  private val sessionId = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d"

  private fun step(kind: StepKind, title: String = kind.name, seconds: Long? = 20) =
    WatchStep(title + kind, kind, title, durationMs = seconds?.times(1_000))

  @Test
  fun `rounds count work steps and rest belongs to the preceding work`() {
    val steps = listOf(
      step(StepKind.WARMUP),
      step(StepKind.WORK),
      step(StepKind.REST),
      step(StepKind.WORK),
      step(StepKind.REST),
      step(StepKind.WORK),
    )
    assertNull(stepPosition(steps, 0))
    assertEquals(StepPosition(StepKind.WORK, 1, 3), stepPosition(steps, 2))
    assertEquals(StepPosition(StepKind.WORK, 3, 3), stepPosition(steps, 5))
  }

  @Test
  fun `sets are numbered per exercise`() {
    val steps = listOf(
      step(StepKind.SET, "Клек", null),
      step(StepKind.SET, "Клек", null),
      step(StepKind.SET, "Гребане", null),
    )
    assertEquals(StepPosition(StepKind.SET, 2, 2), stepPosition(steps, 1))
    assertEquals(StepPosition(StepKind.SET, 1, 1), stepPosition(steps, 2))
  }

  @Test
  fun `cues mark step changes, the last three seconds and the finish once`() {
    var now = 0L
    val plan = WatchPlanMessage(1, sessionId, 1, SessionMode.INTERVALS, listOf(step(StepKind.WORK, seconds = 5), step(StepKind.REST, seconds = 5)))
    val engine = SessionEngine(plan) { now }
    engine.apply(WatchCommandMessage(1, sessionId, 1, "7c6b5a49-3827-4615-a5f4-e3d2c1b0a998", WatchCommandName.START))
    val tracker = CueTracker()
    val cues = (0..12_000L step 250).mapNotNull { t ->
      now = t
      tracker.next(engine.snapshot())
    }
    val expected = listOf(Cue.STEP, Cue.COUNTDOWN, Cue.COUNTDOWN, Cue.COUNTDOWN, Cue.STEP, Cue.COUNTDOWN, Cue.COUNTDOWN, Cue.COUNTDOWN, Cue.FINISHED)
    assertEquals(expected, cues)
    assertEquals(SessionState.COMPLETED, engine.state)
  }

  @Test
  fun `pending results survive until cleared for their session`() {
    val dir = File(tmp.root, "pending")
    val store = PendingResultStore(dir)
    val state = WatchStateMessage(1, sessionId, 9, SessionState.COMPLETED, 4, 95_000, 92_000, 3_000)
    val command = WatchCommandMessage(1, sessionId, 3, "7c6b5a49-3827-4615-a5f4-e3d2c1b0a998", WatchCommandName.COMPLETE_SET, 10)
    store.save(PendingResult(state, listOf(command)))
    assertEquals(listOf(PendingResult(state, listOf(command))), PendingResultStore(dir).all())
    assertFalse(store.clear("../../etc"))
    assertFalse(store.clear("2d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d"))
    assertTrue(store.clear(sessionId))
    assertEquals(emptyList<PendingResult>(), store.all())
  }
}
