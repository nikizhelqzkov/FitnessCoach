package bg.fitnesscoach.family

import java.io.File
import java.io.IOException

/** Data Layer paths of protocol v1; the same strings as the :wear module's WatchPaths. */
object WatchPaths {
  const val PLAN = "/fc/v1/plan"
  const val COMMAND = "/fc/v1/command"
  const val STATE = "/fc/v1/state"
  const val ACK = "/fc/v1/ack"
  val OUTBOUND = setOf(PLAN, COMMAND, ACK)
  val INBOUND = setOf(STATE, ACK, COMMAND)
}

/**
 * Watch messages (UTF-8 JSON, one per line) that arrived while JS was not listening. Only commands and
 * final states are worth keeping: they are what the phone needs to save a result; the watch resends
 * the final state until it is acknowledged, so a lost write is repaired by the next resend.
 */
class WatchInbox(private val file: File) {

  @Synchronized
  fun keep(json: String): Boolean {
    if (json.isBlank() || json.length > MAX_MESSAGE_CHARS) return false
    // Raw line breaks are only whitespace between JSON tokens, never inside strings.
    val line = json.replace('\n', ' ').replace('\r', ' ')
    return try {
      write((read() + line).takeLast(MAX_MESSAGES))
      true
    } catch (e: IOException) {
      false
    }
  }

  /** Everything kept, oldest first; the store is emptied. */
  @Synchronized
  @Throws(IOException::class)
  fun takeAll(): List<String> {
    val lines = read()
    if (file.exists() && !file.delete()) throw IOException("watch inbox not cleared")
    return lines
  }

  private fun read(): List<String> =
    if (file.exists()) file.readLines(Charsets.UTF_8).filter { it.isNotBlank() } else emptyList()

  private fun write(lines: List<String>) {
    val tmp = File(file.parentFile, "${file.name}.tmp")
    tmp.writeText(lines.joinToString(separator = "\n", postfix = "\n"), Charsets.UTF_8)
    if (!tmp.renameTo(file)) throw IOException("watch inbox not replaced")
  }

  companion object {
    const val MAX_MESSAGES = 512
    const val MAX_MESSAGE_CHARS = 64 * 1024
    private val FINAL_STATES = setOf("completed", "stopped")

    /** [state] is the `state` field of a state message (null when absent or unreadable). */
    fun worthKeeping(path: String, state: String?): Boolean =
      path == WatchPaths.COMMAND || (path == WatchPaths.STATE && state in FINAL_STATES)
  }
}
