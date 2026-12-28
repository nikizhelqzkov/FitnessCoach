package bg.fitnesscoach.family

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CueTimelineTest {
  private val work = CueStep(10_000, "Работа", "Старт")
  private val rest = CueStep(5_000, "Почивка", "Почивка")
  private val timeline = CueTimeline(listOf(work, rest), countdown = true, end = CueEnd.FINISH, endPhrase = "Край")

  private fun session(atMs: Long = 1_000, announced: Int = -1) =
    CueSession(timeline, CueAnchor(running = true, activeMs = 0, atMs = atMs), announced)

  /** Advances in [stepMs] increments and returns every cue with the active time it was played at. */
  private fun run(s: CueSession, fromMs: Long, toMs: Long, stepMs: Long = 100): List<Pair<Long, Cue>> =
    (fromMs..toMs step stepMs).flatMap { now -> s.advance(now).map { s.activeAt(now) to it } }

  @Test
  fun cuesSitAtStepEndsWithCountdownBeforeThem() {
    assertEquals(15_000L, timeline.totalMs)
    assertEquals(0, timeline.stepAt(0))
    assertEquals(1, timeline.stepAt(10_000))
    assertEquals(2, timeline.stepAt(15_000))
    assertEquals(7_000L, timeline.nextCueAfter(0))
    assertEquals(10_000L, timeline.nextCueAfter(9_000))
    assertEquals(12_000L, timeline.nextCueAfter(10_000))
    assertNull(timeline.nextCueAfter(15_000))
    assertEquals(6, timeline.countdownsBetween(0, 15_000))
  }

  @Test
  fun shortStepsOnlyCountDownTheSecondsTheyHave() {
    val short = CueTimeline(listOf(CueStep(2_000, "a", "a")), countdown = true, end = CueEnd.FINISH, endPhrase = "")
    assertEquals(1, short.countdownsBetween(0, 2_000))
    val silent = CueTimeline(listOf(work), countdown = false, end = CueEnd.REST_READY, endPhrase = "")
    assertEquals(0, silent.countdownsBetween(0, 10_000))
  }

  @Test
  fun everyCueIsPlayedOnceAtItsTime() {
    val s = session()
    val cues = run(s, 1_000, 20_000)
    val expected = listOf(
      0L to Cue.StepStart(0),
      7_000L to Cue.Countdown, 8_000L to Cue.Countdown, 9_000L to Cue.Countdown,
      10_000L to Cue.StepStart(1),
      12_000L to Cue.Countdown, 13_000L to Cue.Countdown, 14_000L to Cue.Countdown,
      15_000L to Cue.End,
    )
    assertEquals(expected, cues)
    assertTrue(s.advance(25_000).isEmpty())
    assertNull(s.nextDelayMs(25_000))
  }

  @Test
  fun repeatedWakeUpsAtTheSameInstantAddNothing() {
    val s = session()
    assertEquals(listOf<Cue>(Cue.StepStart(0)), s.advance(1_000))
    assertTrue(s.advance(1_000).isEmpty())
    assertTrue(s.advance(7_900).isEmpty())
    assertEquals(listOf<Cue>(Cue.Countdown), s.advance(8_000))
    assertTrue(s.advance(8_000).isEmpty())
  }

  @Test
  fun pauseShiftsTheCuesByThePausedTime() {
    val s = session(announced = 0)
    assertTrue(run(s, 1_000, 3_000).isEmpty())
    s.reanchor(CueAnchor(running = false, activeMs = 2_000, atMs = 3_000), 3_000)
    assertTrue(s.advance(60_000).isEmpty())
    assertNull(s.nextDelayMs(60_000))
    s.reanchor(CueAnchor(running = true, activeMs = 2_000, atMs = 60_000), 60_000)
    assertTrue(s.advance(64_999).isEmpty())
    // Without the pause the first countdown beep would have come at 8 000.
    assertEquals(listOf<Cue>(Cue.Countdown), s.advance(65_000))
  }

  @Test
  fun skipJumpsToTheNextStepWithoutReplayingCountdowns() {
    val s = session(announced = 0)
    assertTrue(s.advance(4_000).isEmpty())
    s.reanchor(CueAnchor(running = true, activeMs = 10_000, atMs = 4_000), 4_000)
    assertEquals(listOf<Cue>(Cue.StepStart(1)), s.advance(4_000))
    assertEquals(listOf<Cue>(Cue.Countdown), s.advance(6_000))
  }

  @Test
  fun aLongStallAnnouncesTheNewStepOnceAndDropsStaleBeeps() {
    val s = session(announced = 0)
    assertTrue(s.advance(1_000).isEmpty())
    assertEquals(listOf<Cue>(Cue.StepStart(1)), s.advance(12_500))
    assertEquals(listOf<Cue>(Cue.Countdown), s.advance(13_000))
  }

  @Test
  fun nextWakeUpIsTheNextCueOrTheNextShownSecond() {
    val s = session(announced = 0)
    assertEquals(1_000L, s.nextDelayMs(1_000))
    assertEquals(500L, s.nextDelayMs(7_500))
    assertEquals(1L, s.nextDelayMs(10_999))
  }

  @Test
  fun aRestoredSessionKeepsItsPositionAndAnnouncedStep() {
    val s = CueSession(timeline, CueAnchor(running = false, activeMs = 11_000, atMs = 0), announcedStep = 1)
    assertEquals(11_000L, s.activeAt(99_000))
    s.reanchor(CueAnchor(running = true, activeMs = 11_000, atMs = 100_000), 100_000)
    assertTrue(s.advance(100_000).isEmpty())
    assertEquals(listOf<Cue>(Cue.Countdown), s.advance(101_000))
  }
}
