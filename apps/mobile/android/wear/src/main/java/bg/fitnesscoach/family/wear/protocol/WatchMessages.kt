package bg.fitnesscoach.family.wear.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Mirrors packages/contracts/src/watch.ts and session.ts – field and enum names must stay identical.
const val WATCH_PROTOCOL_VERSION = 1
val HEART_RATE_BPM = 20..250

object WatchPaths {
  const val PLAN = "/fc/v1/plan"
  const val COMMAND = "/fc/v1/command"
  const val STATE = "/fc/v1/state"
  const val ACK = "/fc/v1/ack"

  fun of(message: WatchMessage): String = when (message) {
    is WatchPlanMessage -> PLAN
    is WatchCommandMessage -> COMMAND
    is WatchStateMessage -> STATE
    is WatchAckMessage -> ACK
  }
}

@Serializable
enum class SessionMode {
  @SerialName("intervals") INTERVALS,
  @SerialName("strength") STRENGTH,
  @SerialName("mixed") MIXED,
  @SerialName("cardio") CARDIO,
  @SerialName("recovery") RECOVERY,
}

@Serializable
enum class SessionState(val terminal: Boolean = false) {
  @SerialName("ready") READY,
  @SerialName("running") RUNNING,
  @SerialName("paused") PAUSED,
  @SerialName("completed") COMPLETED(terminal = true),
  @SerialName("stopped") STOPPED(terminal = true),
}

@Serializable
enum class StepKind {
  @SerialName("warmup") WARMUP,
  @SerialName("work") WORK,
  @SerialName("rest") REST,
  @SerialName("cooldown") COOLDOWN,
  @SerialName("mobility") MOBILITY,
  @SerialName("steady") STEADY,
  @SerialName("set") SET,
}

@Serializable
enum class WatchCommandName {
  @SerialName("start") START,
  @SerialName("pause") PAUSE,
  @SerialName("resume") RESUME,
  @SerialName("skip") SKIP,
  @SerialName("complete_set") COMPLETE_SET,
  @SerialName("extend_rest") EXTEND_REST,
  @SerialName("end") END,
}

@Serializable
data class WatchStep(
  val id: String,
  val kind: StepKind,
  val title: String,
  val durationMs: Long? = null,
  val targetRepMin: Int? = null,
  val targetRepMax: Int? = null,
  val lastLoadKg: Double? = null,
  val restTargetSec: Int? = null,
)

@Serializable
sealed interface WatchMessage {
  val protocolVersion: Int
  val sessionId: String
  val seq: Long
}

@Serializable
@SerialName("plan")
data class WatchPlanMessage(
  override val protocolVersion: Int,
  override val sessionId: String,
  override val seq: Long,
  val mode: SessionMode,
  val steps: List<WatchStep>,
) : WatchMessage

@Serializable
@SerialName("command")
data class WatchCommandMessage(
  override val protocolVersion: Int,
  override val sessionId: String,
  override val seq: Long,
  val commandId: String,
  val command: WatchCommandName,
  val actualReps: Int? = null,
) : WatchMessage

@Serializable
@SerialName("state")
data class WatchStateMessage(
  override val protocolVersion: Int,
  override val sessionId: String,
  override val seq: Long,
  val state: SessionState,
  val stepIndex: Int,
  val elapsedMs: Long,
  val activeMs: Long,
  val pausedMs: Long,
  val ackCommandId: String? = null,
  val heartRateBpm: Int? = null,
) : WatchMessage

@Serializable
@SerialName("ack")
data class WatchAckMessage(
  override val protocolVersion: Int,
  override val sessionId: String,
  override val seq: Long,
  val ackCommandId: String,
) : WatchMessage
