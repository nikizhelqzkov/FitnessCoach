package bg.fitnesscoach.family

import android.app.Activity
import android.app.Presentation
import android.content.res.Configuration
import android.os.Bundle
import android.view.ContextThemeWrapper
import android.view.Display
import com.facebook.react.ReactHost
import com.facebook.react.interfaces.fabric.ReactSurface

/** Second screen on a TV: a separate React surface that follows the running session through a shared JS feed. */
class TvPresentation(private val activity: Activity, display: Display, private val host: ReactHost) : Presentation(activity, display) {
  private var surface: ReactSurface? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // React Native draws with the phone's density; laying out with the TV's would clip the view.
    val phoneDensity = Configuration().apply { densityDpi = activity.resources.configuration.densityDpi }
    val surfaceContext = ContextThemeWrapper(context, context.theme).apply { applyOverrideConfiguration(phoneDensity) }
    val created = host.createSurface(surfaceContext, COMPONENT, null)
    created.view?.let(::setContentView)
    created.start()
    surface = created
  }

  /** Stops the React surface; also needed when show() failed, since onStop then never runs. */
  fun release() {
    surface?.let {
      it.stop()
      it.detach()
    }
    surface = null
  }

  override fun onStop() {
    release()
    super.onStop()
  }

  companion object {
    const val COMPONENT = "FitnessCoachTv"
  }
}
