package bg.fitnesscoach.family

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import bg.fitnesscoach.family.specs.NativeHealthStoreSpec
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableArray
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Health Connect (Android 9+, a system module from Android 14). Permissions are asked only when JS requests them. */
class HealthStoreModule(context: ReactApplicationContext) : NativeHealthStoreSpec(context), ActivityEventListener {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val contract by lazy { PermissionController.createRequestPermissionResultContract() }

  // Touched only on the UI thread (launch and onActivityResult).
  private var pendingRequest: Promise? = null

  init {
    context.addActivityEventListener(this)
  }

  override fun getName(): String = NAME

  private fun sdkStatus(): Int =
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) HealthConnectClient.SDK_UNAVAILABLE
    else HealthConnectClient.getSdkStatus(reactApplicationContext)

  private fun client(): HealthConnectClient = HealthConnectClient.getOrCreate(reactApplicationContext)

  override fun availability(promise: Promise) {
    val status = when (sdkStatus()) {
      HealthConnectClient.SDK_AVAILABLE -> HealthMapping.AVAILABLE
      HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> HealthMapping.UPDATE_REQUIRED
      else -> HealthMapping.UNAVAILABLE
    }
    promise.resolve(status)
  }

  override fun granted(promise: Promise) = launchFor(promise) { grantedKeys() }

  override fun requestAccess(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val activity = reactApplicationContext.currentActivity
      when {
        sdkStatus() != HealthConnectClient.SDK_AVAILABLE -> promise.reject(E_UNAVAILABLE, "Health Connect is not available")
        activity == null -> promise.reject(E_NO_ACTIVITY, "No foreground activity")
        pendingRequest != null -> promise.reject(E_BUSY, "A permission request is already open")
        else -> launchRequest(activity, promise)
      }
    }
  }

  private fun launchRequest(activity: Activity, promise: Promise) {
    try {
      pendingRequest = promise
      activity.startActivityForResult(contract.createIntent(activity, HealthMapping.PERMISSIONS.values.toSet()), REQUEST_PERMISSIONS)
    } catch (e: ActivityNotFoundException) {
      pendingRequest = null
      promise.reject(E_UNAVAILABLE, "Health Connect permission screen not found", e)
    }
  }

  // The dialog result is ignored: what counts is what is granted now, including earlier grants.
  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_PERMISSIONS) return
    val promise = pendingRequest ?: return
    pendingRequest = null
    launchFor(promise) { grantedKeys() }
  }

  override fun onNewIntent(intent: Intent) = Unit

  override fun revokeAccess(promise: Promise) = launchFor(promise) {
    client().permissionController.revokeAllPermissions()
    null
  }

  override fun writeWorkouts(items: ReadableArray, promise: Promise) = launchFor(promise) {
    val records = maps(items).map { HealthMapping.exerciseSession(workoutOf(it)) }
    if (records.isNotEmpty()) client().insertRecords(records)
    null
  }

  override fun writeWeights(items: ReadableArray, promise: Promise) = launchFor(promise) {
    val records = maps(items).map { HealthMapping.weight(weightOf(it)) }
    if (records.isNotEmpty()) client().insertRecords(records)
    null
  }

  override fun deleteWeights(ids: ReadableArray, promise: Promise) = launchFor(promise) {
    val clientIds = (0 until ids.size()).mapNotNull { ids.getString(it) }
    if (clientIds.isNotEmpty()) client().deleteRecords(WeightRecord::class, emptyList(), clientIds)
    null
  }

  override fun readWeights(sinceMs: Double, promise: Promise) = launchFor(promise) {
    val stored = mutableListOf<StoredWeight>()
    val range = TimeRangeFilter.after(Instant.ofEpochMilli(sinceMs.toLong()))
    var token: String? = null
    var pages = 0
    do {
      val response = client().readRecords(ReadRecordsRequest(WeightRecord::class, range, pageToken = token))
      response.records.mapTo(stored) {
        StoredWeight(it.metadata.id, it.metadata.dataOrigin.packageName, it.weight.inKilograms, it.time.toEpochMilli())
      }
      token = response.pageToken
      pages++
    } while (token != null && pages < MAX_PAGES)
    toArray(HealthMapping.external(stored, reactApplicationContext.packageName))
  }

  private suspend fun grantedKeys(): WritableArray {
    val keys = HealthMapping.accessKeys(client().permissionController.getGrantedPermissions())
    return Arguments.createArray().apply { keys.forEach(::pushString) }
  }

  private fun launchFor(promise: Promise, block: suspend () -> Any?) {
    scope.launch {
      try {
        promise.resolve(block())
      } catch (e: CancellationException) {
        promise.reject(E_FAILED, "Cancelled", e)
        throw e
      } catch (e: SecurityException) {
        promise.reject(E_NOT_PERMITTED, "Permission missing", e)
      } catch (e: Exception) {
        promise.reject(E_FAILED, e.javaClass.simpleName, e)
      }
    }
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(this)
    scope.cancel()
    super.invalidate()
  }

  companion object {
    const val NAME = "FcHealthStore"
    private const val REQUEST_PERMISSIONS = 4711
    private const val MAX_PAGES = 20
    private const val E_UNAVAILABLE = "E_HEALTH_UNAVAILABLE"
    private const val E_NO_ACTIVITY = "E_NO_ACTIVITY"
    private const val E_BUSY = "E_BUSY"
    private const val E_NOT_PERMITTED = "E_HEALTH_NOT_PERMITTED"
    private const val E_FAILED = "E_HEALTH_FAILED"

    private fun maps(array: ReadableArray): List<ReadableMap> = (0 until array.size()).mapNotNull { array.getMap(it) }

    private fun ReadableMap.text(key: String): String = getString(key) ?: throw IllegalArgumentException("missing $key")

    private fun ReadableMap.long(key: String): Long = getDouble(key).toLong()

    private fun workoutOf(m: ReadableMap) = WorkoutInput(
      id = m.text("id"),
      version = m.long("version"),
      title = m.text("title"),
      mode = m.text("mode"),
      device = m.text("device"),
      startMs = m.long("startMs"),
      endMs = m.long("endMs"),
      timezone = m.text("timezone"),
    )

    private fun weightOf(m: ReadableMap) =
      WeightInput(id = m.text("id"), version = m.long("version"), kg = m.getDouble("kg"), timeMs = m.long("timeMs"), timezone = m.text("timezone"))

    private fun toArray(weights: List<StoredWeight>): WritableArray = Arguments.createArray().apply {
      weights.forEach { w ->
        pushMap(
          Arguments.createMap().apply {
            putString("externalId", w.recordId)
            putDouble("kg", w.kg)
            putDouble("timeMs", w.timeMs.toDouble())
          },
        )
      }
    }
  }
}
