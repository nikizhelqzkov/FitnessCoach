package bg.fitnesscoach.family.wear.protocol

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchCodecTest {
  // Gradle runs unit tests from the module directory (apps/mobile/android/wear).
  private val fixture = File("../../../../packages/contracts/fixtures/watch-messages.v1.json")

  private fun fixtureMessages(): List<JsonObject> =
    Json.parseToJsonElement(fixture.readText()).jsonArray.map { it.jsonObject }

  private fun fixtureOfType(type: String): JsonObject =
    fixtureMessages().first { it.getValue("type").jsonPrimitive.content == type }

  private fun JsonObject.with(key: String, value: JsonPrimitive) = JsonObject(this + (key to value))

  @Test
  fun `every shared fixture decodes and round-trips unchanged`() {
    val messages = fixtureMessages()
    assertTrue(messages.isNotEmpty())
    messages.forEach { original ->
      val decoded = WatchCodec.decode(original.toString())
      val encoded = WatchCodec.encode(decoded)
      assertEquals(decoded, WatchCodec.decode(encoded))
      assertEquals(original, Json.parseToJsonElement(encoded))
    }
  }

  @Test
  fun `fixtures cover all four message types`() {
    val types = fixtureMessages().map { WatchCodec.decode(it.toString())::class }.toSet()
    assertEquals(
      setOf(WatchPlanMessage::class, WatchCommandMessage::class, WatchStateMessage::class, WatchAckMessage::class),
      types,
    )
  }

  @Test
  fun `rejects protocol version 2`() {
    fixtureMessages().forEach { message ->
      val v2 = message.with("protocolVersion", JsonPrimitive(2)).toString()
      assertThrows(WatchProtocolException::class.java) { WatchCodec.decode(v2) }
      assertNull(WatchCodec.decodeOrNull(v2))
    }
  }

  @Test
  fun `ignores unknown fields for forward compatibility`() {
    val original = fixtureOfType("state")
    val extended = original.with("batteryPercent", JsonPrimitive(80)).toString()
    assertEquals(WatchCodec.decode(original.toString()), WatchCodec.decode(extended))
  }

  @Test
  fun `rejects values outside the shared schema`() {
    val command = fixtureOfType("command")
    val state = fixtureOfType("state")
    val invalid = listOf(
      command.with("commandId", JsonPrimitive("not-a-uuid")),
      command.with("command", JsonPrimitive("jump")),
      command.with("actualReps", JsonPrimitive(201)),
      state.with("heartRateBpm", JsonPrimitive(300)),
      state.with("seq", JsonPrimitive(-1)),
      state.with("type", JsonPrimitive("telemetry")),
      JsonObject(state - "elapsedMs"),
    )
    invalid.forEach { message -> assertNull(message.toString(), WatchCodec.decodeOrNull(message.toString())) }
    assertNull(WatchCodec.decodeOrNull("[]"))
    assertNull(WatchCodec.decodeOrNull("{"))
  }

  @Test
  fun `plan needs between 1 and 400 steps with short titles`() {
    val plan = WatchCodec.decode(fixtureOfType("plan").toString()) as WatchPlanMessage
    val empty = plan.copy(steps = emptyList())
    val tooMany = plan.copy(steps = List(401) { plan.steps.first() })
    val longTitle = plan.copy(steps = listOf(plan.steps.first().copy(title = "x".repeat(41))))
    listOf(empty, tooMany, longTitle).forEach { assertNull(WatchCodec.decodeOrNull(WatchCodec.encode(it))) }
  }

  @Test
  fun `each message type has its own path`() {
    val paths = fixtureMessages().associate { json ->
      val message = WatchCodec.decode(json.toString())
      message::class to WatchPaths.of(message)
    }
    assertEquals("/fc/v1/plan", paths[WatchPlanMessage::class])
    assertEquals("/fc/v1/command", paths[WatchCommandMessage::class])
    assertEquals("/fc/v1/state", paths[WatchStateMessage::class])
    assertEquals("/fc/v1/ack", paths[WatchAckMessage::class])
  }
}
