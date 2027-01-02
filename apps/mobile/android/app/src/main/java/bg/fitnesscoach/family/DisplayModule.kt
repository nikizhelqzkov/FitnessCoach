package bg.fitnesscoach.family

import android.content.ActivityNotFoundException
import android.content.Intent
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Display
import android.view.WindowManager
import bg.fitnesscoach.family.specs.NativeDisplaySpec
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

/** TV or monitor over casting/HDMI: opens the system cast settings and shows the workout view as a Presentation. */
class DisplayModule(context: ReactApplicationContext) : NativeDisplaySpec(context), LifecycleEventListener {
  private val displays: DisplayManager? = context.getSystemService(DisplayManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private var presentation: TvPresentation? = null
  // Kept so a TV that drops out and reconnects gets the big view back without a new request.
  private var wanted = false
  private var retries = 0
  private var reported: Boolean? = null
  private val listener = object : DisplayManager.DisplayListener {
    override fun onDisplayAdded(displayId: Int) = refresh()
    override fun onDisplayRemoved(displayId: Int) = refresh()
    override fun onDisplayChanged(displayId: Int) = refresh()
  }

  init {
    displays?.registerDisplayListener(listener, main)
    context.addLifecycleEventListener(this)
  }

  override fun getName(): String = NAME

  override fun openCastSettings(promise: Promise) {
    val intent = Intent(Settings.ACTION_CAST_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      (reactApplicationContext.currentActivity ?: reactApplicationContext).startActivity(intent)
      promise.resolve(true)
    } catch (e: ActivityNotFoundException) {
      promise.resolve(false)
    }
  }

  override fun isConnected(promise: Promise) {
    promise.resolve(tvDisplay() != null)
  }

  override fun present(on: Boolean) {
    main.post {
      wanted = on
      retries = 0
      if (on) show() else dismiss()
    }
  }

  private fun tvDisplay(): Display? = displays?.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)?.firstOrNull()

  private fun refresh() {
    val connected = tvDisplay() != null
    if (connected != reported) {
      reported = connected
      emitOnDisplayChange(connected)
    }
    if (wanted && connected) show()
  }

  private fun show() {
    val display = tvDisplay() ?: return
    val shown = presentation
    if (shown != null && shown.isShowing && shown.display.displayId == display.displayId) return
    dismiss()
    val activity = reactApplicationContext.currentActivity ?: return
    val host = (activity.application as? ReactApplication)?.reactHost ?: return
    val created = TvPresentation(activity, display, host)
    try {
      created.show()
      presentation = created
      retries = 0
    } catch (e: WindowManager.InvalidDisplayException) {
      created.release()
      // A reconnected TV is listed a moment before windows can be added to it.
      if (retries++ < MAX_RETRIES) main.postDelayed({ if (wanted) show() }, RETRY_MS)
    }
  }

  private fun dismiss() {
    presentation?.dismiss()
    presentation = null
  }

  override fun onHostResume() = Unit

  override fun onHostPause() = Unit

  override fun onHostDestroy() {
    main.post {
      wanted = false
      dismiss()
    }
  }

  override fun invalidate() {
    displays?.unregisterDisplayListener(listener)
    reactApplicationContext.removeLifecycleEventListener(this)
    main.post {
      wanted = false
      dismiss()
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "FcDisplay"
    private const val MAX_RETRIES = 5
    private const val RETRY_MS = 600L
  }
}
