package bg.fitnesscoach.family

import android.os.SystemClock
import android.view.WindowManager
import bg.fitnesscoach.family.specs.NativeSessionSupportSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

class SessionSupportModule(context: ReactApplicationContext) : NativeSessionSupportSpec(context) {

  private val cues = CuePlayer(context)

  override fun getName(): String = NAME

  override fun monotonicNow(): Double = SystemClock.elapsedRealtime().toDouble()

  override fun speak(text: String) = cues.speak(text)

  override fun beep(kind: String) = cues.beep(kind)

  override fun vibrate(ms: Double) = cues.vibrate(ms.toLong())

  override fun keepAwake(on: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }

  override fun speechAvailable(promise: Promise) {
    promise.resolve(cues.speechReady)
  }

  override fun invalidate() {
    cues.release()
    super.invalidate()
  }

  companion object {
    const val NAME = "FcSessionSupport"
  }
}
