package bg.fitnesscoach.family.wear

import bg.fitnesscoach.family.wear.protocol.WatchCodec
import bg.fitnesscoach.family.wear.protocol.WatchPaths
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService

class PhoneMessageService : WearableListenerService() {
  override fun onMessageReceived(event: MessageEvent) {
    val message = WatchCodec.decodeOrNull(event.data.decodeToString()) ?: return
    if (WatchPaths.of(message) != event.path) return
    (application as WearApp).controller.onPhoneMessage(message)
  }
}
