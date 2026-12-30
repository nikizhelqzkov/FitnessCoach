package bg.fitnesscoach.family

import org.junit.Assert.assertEquals
import org.junit.Test

class FocusCounterTest {
  private val events = mutableListOf<String>()
  private val counter = FocusCounter({ events += "duck" }, { events += "restore" })

  @Test
  fun `music is lowered once for overlapping cues and restored after the last one`() {
    counter.hold() // beep
    counter.hold() // speech right after it
    counter.drop() // beep ended
    assertEquals(listOf("duck"), events)
    counter.drop() // speech ended
    assertEquals(listOf("duck", "restore"), events)
  }

  @Test
  fun `extra releases are ignored and clear restores music once`() {
    counter.drop()
    assertEquals(emptyList<String>(), events)
    counter.hold()
    counter.hold()
    counter.clear()
    counter.clear()
    assertEquals(listOf("duck", "restore"), events)
  }
}
