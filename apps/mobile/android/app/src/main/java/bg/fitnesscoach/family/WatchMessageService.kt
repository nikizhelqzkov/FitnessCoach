package bg.fitnesscoach.family

import android.content.Context
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import java.io.File
import org.json.JSONException
import org.json.JSONObject

/** Receives the watch's messages; Play services only delivers them from the same app and signing key. */
class WatchMessageService : WearableListenerService() {
  override fun onMessageReceived(event: MessageEvent) {
    val path = event.path
    if (path !in WatchPaths.INBOUND || event.data.size > WatchInbox.MAX_MESSAGE_CHARS) return
    val json = event.data.decodeToString()
    WatchMessageHub.receive(applicationContext, json, WatchInbox.worthKeeping(path, stateOf(path, json)))
  }

  private fun stateOf(path: String, json: String): String? {
    if (path != WatchPaths.STATE) return null
    return try {
      JSONObject(json).optString("state").ifEmpty { null }
    } catch (e: JSONException) {
      null
    }
  }
}

/** Process-wide route for watch messages: to JS while it listens, otherwise into the [WatchInbox] file. */
object WatchMessageHub {
  private const val INBOX_FILE = "watch-inbox.jsonl"
  private var listener: ((String) -> Unit)? = null
  private var inbox: WatchInbox? = null

  @Synchronized
  fun listen(next: (String) -> Unit) {
    listener = next
  }

  @Synchronized
  fun unlisten(current: (String) -> Unit) {
    if (listener === current) listener = null
  }

  @Synchronized
  fun receive(context: Context, json: String, keep: Boolean) {
    val target = listener
    if (target != null) target(json) else if (keep) inboxOf(context).keep(json)
  }

  @Synchronized
  fun takePending(context: Context): List<String> = inboxOf(context).takeAll()

  private fun inboxOf(context: Context): WatchInbox =
    inbox ?: WatchInbox(File(context.filesDir, INBOX_FILE)).also { inbox = it }
}
