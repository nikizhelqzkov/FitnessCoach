package bg.fitnesscoach.family

import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.units.Mass
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

data class WorkoutInput(
  val id: String,
  val version: Long,
  val title: String,
  val mode: String,
  val device: String,
  val startMs: Long,
  val endMs: Long,
  val timezone: String,
)

data class WeightInput(val id: String, val version: Long, val kg: Double, val timeMs: Long, val timezone: String)

/** A weight as read from Health Connect, before our own records are filtered out. */
data class StoredWeight(val recordId: String, val originPackage: String, val kg: Double, val timeMs: Long)

/** Pure mapping between our records and Health Connect; clientRecordId/version make every write an idempotent upsert. */
object HealthMapping {
  const val AVAILABLE = "available"
  const val UNAVAILABLE = "unavailable"
  const val UPDATE_REQUIRED = "update_required"

  /** JS key → Health Connect permission; only what the app uses. */
  val PERMISSIONS: Map<String, String> = mapOf(
    "write_exercise" to HealthPermission.getWritePermission(ExerciseSessionRecord::class),
    "write_weight" to HealthPermission.getWritePermission(WeightRecord::class),
    "read_weight" to HealthPermission.getReadPermission(WeightRecord::class),
  )

  // Mixed and cardio sessions have no single matching type.
  private val EXERCISE_TYPES = mapOf(
    "strength" to ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
    "intervals" to ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING,
    "recovery" to ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING,
  )

  private val DEVICE_TYPES = mapOf("phone" to Device.TYPE_PHONE, "watch" to Device.TYPE_WATCH)

  private const val MAX_TITLE = 100

  fun exerciseType(mode: String): Int = EXERCISE_TYPES[mode] ?: ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT

  fun accessKeys(granted: Set<String>): List<String> = PERMISSIONS.filterValues { it in granted }.keys.toList()

  /** Offset of the zone at that instant; unknown zones leave it to Health Connect. */
  fun offset(timezone: String, at: Instant): ZoneOffset? =
    if (timezone in ZoneId.getAvailableZoneIds()) ZoneId.of(timezone).rules.getOffset(at) else null

  fun exerciseSession(w: WorkoutInput): ExerciseSessionRecord {
    val start = Instant.ofEpochMilli(w.startMs)
    val end = Instant.ofEpochMilli(w.endMs)
    val device = Device(type = DEVICE_TYPES[w.device] ?: Device.TYPE_UNKNOWN)
    return ExerciseSessionRecord(
      startTime = start,
      startZoneOffset = offset(w.timezone, start),
      endTime = end,
      endZoneOffset = offset(w.timezone, end),
      metadata = Metadata.activelyRecorded(device, w.id, w.version),
      exerciseType = exerciseType(w.mode),
      title = w.title.take(MAX_TITLE),
    )
  }

  fun weight(w: WeightInput): WeightRecord {
    val time = Instant.ofEpochMilli(w.timeMs)
    return WeightRecord(
      time = time,
      zoneOffset = offset(w.timezone, time),
      weight = Mass.kilograms(w.kg),
      metadata = Metadata.manualEntry(w.id, w.version),
    )
  }

  /** Our own records must never come back as imports. */
  fun external(stored: List<StoredWeight>, ownPackage: String): List<StoredWeight> =
    stored.filter { it.originPackage != ownPackage && it.recordId.isNotEmpty() }
}
