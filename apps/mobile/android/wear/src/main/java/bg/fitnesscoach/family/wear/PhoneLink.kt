package bg.fitnesscoach.family.wear

import android.content.Context
import bg.fitnesscoach.family.wear.protocol.WatchCodec
import bg.fitnesscoach.family.wear.protocol.WatchMessage
import bg.fitnesscoach.family.wear.protocol.WatchPaths
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.tasks.await

/** Wear Data Layer messages to the paired phone app (same applicationId and signing key). */
class PhoneLink(context: Context) {
  private val nodeClient = Wearable.getNodeClient(context)
  private val messageClient = Wearable.getMessageClient(context)

  /** Returns false when no connected phone received the message. */
  suspend fun send(message: WatchMessage): Boolean = try {
    val bytes = WatchCodec.encode(message).encodeToByteArray()
    val nodes = nodeClient.connectedNodes.await()
    nodes.forEach { messageClient.sendMessage(it.id, WatchPaths.of(message), bytes).await() }
    nodes.isNotEmpty()
  } catch (e: ApiException) {
    false
  }
}
