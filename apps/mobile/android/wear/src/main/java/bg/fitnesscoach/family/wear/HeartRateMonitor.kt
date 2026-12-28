package bg.fitnesscoach.family.wear

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.health.services.client.HealthServices
import androidx.health.services.client.HealthServicesException
import androidx.health.services.client.MeasureCallback
import androidx.health.services.client.data.Availability
import androidx.health.services.client.data.DataPointContainer
import androidx.health.services.client.data.DataType
import androidx.health.services.client.data.DataTypeAvailability
import androidx.health.services.client.data.DeltaDataType
import androidx.health.services.client.getCapabilities
import bg.fitnesscoach.family.wear.protocol.HEART_RATE_BPM
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

sealed interface HeartRate {
  data object NoPermission : HeartRate
  data object Unavailable : HeartRate
  data object Measuring : HeartRate
  data class Bpm(val value: Int) : HeartRate
}

object HeartRatePermission {
  private const val READ_HEART_RATE = "android.permission.health.READ_HEART_RATE"

  // Wear OS 6 (API 36) replaced BODY_SENSORS with the granular health permission.
  val name: String
    get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) READ_HEART_RATE else Manifest.permission.BODY_SENSORS

  fun granted(context: Context): Boolean =
    ContextCompat.checkSelfPermission(context, name) == PackageManager.PERMISSION_GRANTED
}

/** Shows only values reported by Health Services; nothing is estimated or filled in. */
class HeartRateMonitor(private val context: Context) {
  private val client by lazy { HealthServices.getClient(context).measureClient }
  private val reading = MutableStateFlow<HeartRate>(HeartRate.Unavailable)
  private var registered = false

  val heartRate: StateFlow<HeartRate> = reading.asStateFlow()

  private val callback = object : MeasureCallback {
    override fun onAvailabilityChanged(dataType: DeltaDataType<*, *>, availability: Availability) {
      if (availability is DataTypeAvailability && availability != DataTypeAvailability.AVAILABLE) {
        reading.value = HeartRate.Unavailable
      }
    }

    override fun onDataReceived(data: DataPointContainer) {
      val bpm = data.getData(DataType.HEART_RATE_BPM).lastOrNull()?.value?.roundToInt() ?: return
      if (bpm in HEART_RATE_BPM) reading.value = HeartRate.Bpm(bpm)
    }

    override fun onRegistrationFailed(throwable: Throwable) {
      registered = false
      reading.value = HeartRate.Unavailable
    }
  }

  fun currentBpm(): Int? = (reading.value as? HeartRate.Bpm)?.value

  suspend fun start() {
    if (registered) return
    if (!HeartRatePermission.granted(context)) {
      reading.value = HeartRate.NoPermission
      return
    }
    reading.value = if (register()) HeartRate.Measuring else HeartRate.Unavailable
  }

  fun stop() {
    if (!registered) return
    registered = false
    client.unregisterMeasureCallbackAsync(DataType.HEART_RATE_BPM, callback)
  }

  private suspend fun register(): Boolean = try {
    val supported = DataType.HEART_RATE_BPM in client.getCapabilities().supportedDataTypesMeasure
    if (supported) client.registerMeasureCallback(DataType.HEART_RATE_BPM, callback)
    registered = supported
    supported
  } catch (e: HealthServicesException) {
    false
  } catch (e: SecurityException) {
    false
  } catch (e: IllegalStateException) {
    false
  }
}
