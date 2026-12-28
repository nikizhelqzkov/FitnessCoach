package bg.fitnesscoach.family.wear.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

class WatchProtocolException(message: String, cause: Throwable? = null) : Exception(message, cause)

object WatchCodec {
  private const val MAX_STEPS = 400
  private const val MAX_TITLE = 40
  private val REPS = 0..200
  private val UUID = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", RegexOption.IGNORE_CASE)

  val json = Json {
    ignoreUnknownKeys = true
    classDiscriminator = "type"
    explicitNulls = false
    encodeDefaults = false
  }

  fun encode(message: WatchMessage): String = json.encodeToString(WatchMessage.serializer(), message)

  fun decode(text: String): WatchMessage {
    val element = try {
      json.parseToJsonElement(text) as? JsonObject
    } catch (e: IllegalArgumentException) {
      throw WatchProtocolException("Malformed JSON", e)
    } ?: throw WatchProtocolException("Message is not a JSON object")
    val version = (element["protocolVersion"] as? JsonPrimitive)?.intOrNull
    if (version != WATCH_PROTOCOL_VERSION) throw WatchProtocolException("Unsupported protocolVersion $version")
    val message = try {
      json.decodeFromJsonElement(WatchMessage.serializer(), element)
    } catch (e: IllegalArgumentException) {
      throw WatchProtocolException("Invalid message", e)
    }
    return message.also(::validate)
  }

  fun decodeOrNull(text: String): WatchMessage? = try {
    decode(text)
  } catch (e: WatchProtocolException) {
    null
  }

  fun isUuid(value: String): Boolean = UUID.matches(value)

  private fun validate(message: WatchMessage) {
    ensure(isUuid(message.sessionId), "sessionId")
    ensure(message.seq >= 0, "seq")
    when (message) {
      is WatchPlanMessage -> validatePlan(message)
      is WatchCommandMessage -> validateCommand(message)
      is WatchStateMessage -> validateState(message)
      is WatchAckMessage -> ensure(isUuid(message.ackCommandId), "ackCommandId")
    }
  }

  private fun validatePlan(plan: WatchPlanMessage) {
    ensure(plan.steps.size in 1..MAX_STEPS, "steps")
    plan.steps.forEach { step ->
      ensure(step.id.isNotEmpty(), "step.id")
      ensure(step.title.length <= MAX_TITLE, "step.title")
      ensure(step.durationMs == null || step.durationMs > 0, "step.durationMs")
    }
  }

  private fun validateCommand(command: WatchCommandMessage) {
    ensure(isUuid(command.commandId), "commandId")
    ensure(command.actualReps == null || command.actualReps in REPS, "actualReps")
  }

  private fun validateState(state: WatchStateMessage) {
    ensure(state.stepIndex >= 0, "stepIndex")
    ensure(minOf(state.elapsedMs, state.activeMs, state.pausedMs) >= 0, "durations")
    ensure(state.ackCommandId == null || isUuid(state.ackCommandId), "ackCommandId")
    ensure(state.heartRateBpm == null || state.heartRateBpm in HEART_RATE_BPM, "heartRateBpm")
  }

  private fun ensure(valid: Boolean, field: String) {
    if (!valid) throw WatchProtocolException("Invalid $field")
  }
}
