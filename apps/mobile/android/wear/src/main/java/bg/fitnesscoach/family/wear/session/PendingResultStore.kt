package bg.fitnesscoach.family.wear.session

import bg.fitnesscoach.family.wear.protocol.WatchCodec
import bg.fitnesscoach.family.wear.protocol.WatchCommandMessage
import bg.fitnesscoach.family.wear.protocol.WatchStateMessage
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.serialization.Serializable

@Serializable
data class PendingResult(val state: WatchStateMessage, val commands: List<WatchCommandMessage>)

/** Final session results that the phone has not acknowledged yet, one small JSON file per session. */
class PendingResultStore(private val dir: File) {

  fun save(result: PendingResult) {
    dir.mkdirs()
    val target = fileFor(result.state.sessionId)
    val tmp = File(dir, "${target.name}.tmp")
    tmp.writeText(WatchCodec.json.encodeToString(PendingResult.serializer(), result))
    Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
  }

  fun all(): List<PendingResult> =
    dir.listFiles { file -> file.name.endsWith(SUFFIX) }.orEmpty().sortedBy { it.lastModified() }.mapNotNull(::read)

  fun clear(sessionId: String): Boolean = WatchCodec.isUuid(sessionId) && fileFor(sessionId).delete()

  private fun fileFor(sessionId: String): File {
    require(WatchCodec.isUuid(sessionId)) { "sessionId must be a UUID" }
    return File(dir, sessionId + SUFFIX)
  }

  private fun read(file: File): PendingResult? = try {
    WatchCodec.json.decodeFromString(PendingResult.serializer(), file.readText())
  } catch (e: IOException) {
    null
  } catch (e: IllegalArgumentException) {
    null
  }

  private companion object {
    const val SUFFIX = ".json"
  }
}
