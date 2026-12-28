package bg.fitnesscoach.family

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.FcVideoViewManagerDelegate
import com.facebook.react.viewmanagers.FcVideoViewManagerInterface

@ReactModule(name = FcVideoViewManager.NAME)
class FcVideoViewManager : SimpleViewManager<FcVideoView>(), FcVideoViewManagerInterface<FcVideoView> {
  private val delegate = FcVideoViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<FcVideoView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): FcVideoView = FcVideoView(context)

  @ReactProp(name = "asset")
  override fun setAsset(view: FcVideoView, value: String?) = view.setAsset(value)

  @ReactProp(name = "paused")
  override fun setPaused(view: FcVideoView, value: Boolean) = view.setPaused(value)

  override fun onDropViewInstance(view: FcVideoView) {
    view.dispose()
    super.onDropViewInstance(view)
  }

  companion object {
    const val NAME = "FcVideoView"
  }
}
