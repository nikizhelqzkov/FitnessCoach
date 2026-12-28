package bg.fitnesscoach.family

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class WatchInboxTest {
  @get:Rule val folder = TemporaryFolder()

  private fun inbox() = WatchInbox(File(folder.root, "watch-inbox.jsonl"))

  @Test
  fun keepsMessagesInOrderAcrossInstancesAndEmptiesOnTake() {
    assertTrue(inbox().keep("""{"type":"command","seq":2}"""))
    assertTrue(inbox().keep("{\n\"type\":\"state\",\r\n\"seq\":3}"))
    assertEquals(listOf("""{"type":"command","seq":2}""", """{ "type":"state",  "seq":3}"""), inbox().takeAll())
    assertEquals(emptyList<String>(), inbox().takeAll())
  }

  @Test
  fun dropsTheOldestBeyondTheLimitAndRefusesOversizedMessages() {
    val box = inbox()
    repeat(WatchInbox.MAX_MESSAGES + 3) { box.keep("""{"seq":$it}""") }
    assertFalse(box.keep("x".repeat(WatchInbox.MAX_MESSAGE_CHARS + 1)))
    assertFalse(box.keep("  "))
    val kept = box.takeAll()
    assertEquals(WatchInbox.MAX_MESSAGES, kept.size)
    assertEquals("""{"seq":3}""", kept.first())
    assertEquals("""{"seq":${WatchInbox.MAX_MESSAGES + 2}}""", kept.last())
  }

  @Test
  fun keepsOnlyCommandsAndFinalStates() {
    assertTrue(WatchInbox.worthKeeping(WatchPaths.COMMAND, null))
    assertTrue(WatchInbox.worthKeeping(WatchPaths.STATE, "completed"))
    assertTrue(WatchInbox.worthKeeping(WatchPaths.STATE, "stopped"))
    assertFalse(WatchInbox.worthKeeping(WatchPaths.STATE, "running"))
    assertFalse(WatchInbox.worthKeeping(WatchPaths.STATE, null))
    assertFalse(WatchInbox.worthKeeping(WatchPaths.ACK, null))
  }

  @Test
  fun pathsMatchTheWatchProtocol() {
    assertEquals(setOf("/fc/v1/plan", "/fc/v1/command", "/fc/v1/ack"), WatchPaths.OUTBOUND)
    assertEquals(setOf("/fc/v1/state", "/fc/v1/ack", "/fc/v1/command"), WatchPaths.INBOUND)
    // The manifest's MESSAGE_RECEIVED filter uses pathPrefix /fc/v1/.
    assertTrue((WatchPaths.OUTBOUND + WatchPaths.INBOUND).all { it.startsWith("/fc/v1/") })
  }
}
