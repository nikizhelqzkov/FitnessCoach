package bg.fitnesscoach.family

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import bg.fitnesscoach.family.specs.NativeSessionEngineSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import androidx.core.content.ContextCompat

class SessionEngineModule(context: ReactApplicationContext) : NativeSessionEngineSpec(context) {

  override fun getName(): String = NAME

  override fun start(texts: ReadableMap, promise: Promise) {
    val context = reactApplicationContext.applicationContext
    // Android 14+ only promotes a `health` service after a fitness permission was granted.
    val healthAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
    if (!healthAllowed) {
      promise.resolve(false)
      return
    }
    SessionEngineHub.start(context, textsOf(texts), ::emitAction) { ok -> promise.resolve(ok) }
  }

  override fun setTimeline(timeline: ReadableMap, status: ReadableMap) {
    val steps = timeline.getArray("steps") ?: return
    val parsed = (0 until steps.size()).mapNotNull { i ->
      steps.getMap(i)?.let { CueStep(it.getDouble("durationMs").toLong(), it.string("title"), it.string("phrase")) }
    }
    if (parsed.isEmpty() || parsed.any { it.durationMs <= 0 }) return
    val end = if (timeline.string("endKind") == END_REST_READY) CueEnd.REST_READY else CueEnd.FINISH
    val cues = CueTimeline(parsed, timeline.getBoolean("countdown"), end, timeline.string("endPhrase"))
    SessionEngineHub.current()?.setTimeline(cues, anchorOf(status), timeline.getDouble("announcedStep").toInt())
  }

  override fun setStatus(status: ReadableMap) {
    SessionEngineHub.current()?.setStatus(anchorOf(status))
  }

  override fun setIdle(caption: String, paused: Boolean) {
    SessionEngineHub.current()?.setIdle(caption, paused)
  }

  override fun stop() {
    SessionEngineHub.stop(reactApplicationContext.applicationContext)
  }

  override fun invalidate() {
    SessionEngineHub.stop(reactApplicationContext.applicationContext)
    super.invalidate()
  }

  private fun emitAction(action: String, atMs: Long) {
    emitOnAction(Arguments.createMap().apply {
      putString("action", action)
      putDouble("at", atMs.toDouble())
    })
  }

  private fun textsOf(map: ReadableMap) = EngineTexts(
    title = map.string("title"),
    pause = map.string("pause"),
    resume = map.string("resume"),
    stop = map.string("stop"),
    paused = map.string("paused"),
  )

  private fun anchorOf(map: ReadableMap) =
    CueAnchor(map.getBoolean("running"), map.getDouble("activeMs").toLong(), map.getDouble("at").toLong())

  private fun ReadableMap.string(key: String): String = getString(key).orEmpty()

  companion object {
    const val NAME = "FcSessionEngine"
    private const val END_REST_READY = "rest_ready"
  }
}
