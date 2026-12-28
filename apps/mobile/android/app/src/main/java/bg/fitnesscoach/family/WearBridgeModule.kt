package bg.fitnesscoach.family

import bg.fitnesscoach.family.specs.NativeWearBridgeSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.Wearable
import java.io.IOException

/** Wear Data Layer link to the paired watch app (same applicationId and signing key), protocol v1. */
class WearBridgeModule(context: ReactApplicationContext) : NativeWearBridgeSpec(context) {
  private val nodes by lazy { Wearable.getNodeClient(reactApplicationContext) }
  private val messages by lazy { Wearable.getMessageClient(reactApplicationContext) }
  private val forward: (String) -> Unit = { json -> emitOnMessage(json) }

  override fun getName(): String = NAME

  override fun isWatchConnected(promise: Promise) {
    nodes.connectedNodes.addOnCompleteListener { task ->
      promise.resolve(task.isSuccessful && task.result.isNotEmpty())
    }
  }

  override fun send(path: String, json: String, promise: Promise) {
    if (path !in WatchPaths.OUTBOUND) {
      promise.resolve(false)
      return
    }
    val bytes = json.toByteArray(Charsets.UTF_8)
    nodes.connectedNodes
      .continueWithTask { found -> Tasks.whenAllComplete(found.result.map { messages.sendMessage(it.id, path, bytes) }) }
      .addOnCompleteListener { sent -> promise.resolve(sent.isSuccessful && sent.result.any { it.isSuccessful }) }
  }

  override fun setListening(on: Boolean) {
    if (on) WatchMessageHub.listen(forward) else WatchMessageHub.unlisten(forward)
  }

  override fun takePending(promise: Promise) {
    try {
      val pending = Arguments.createArray()
      WatchMessageHub.takePending(reactApplicationContext).forEach(pending::pushString)
      promise.resolve(pending)
    } catch (e: IOException) {
      promise.reject(E_INBOX, "watch inbox unavailable")
    }
  }

  override fun invalidate() {
    WatchMessageHub.unlisten(forward)
    super.invalidate()
  }

  companion object {
    const val NAME = "FcWearBridge"
    private const val E_INBOX = "E_WATCH_INBOX"
  }
}
