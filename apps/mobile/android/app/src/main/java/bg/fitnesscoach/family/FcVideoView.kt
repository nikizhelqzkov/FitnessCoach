package bg.fitnesscoach.family

import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.util.Log
import android.view.Surface
import android.view.TextureView
import android.widget.FrameLayout
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.uimanager.ThemedReactContext
import java.io.IOException

/** Muted, looping player for bundled demo clips (assets/video/<file>.mp4). RN styles the container, not the texture. */
class FcVideoView(private val reactContext: ThemedReactContext) :
  FrameLayout(reactContext), TextureView.SurfaceTextureListener, LifecycleEventListener {

  private val texture = TextureView(reactContext)
  private var player: MediaPlayer? = null
  private var surface: Surface? = null
  private var asset: String? = null
  private var paused = false
  private var prepared = false
  private var hostPaused = false

  init {
    texture.surfaceTextureListener = this
    addView(texture)
    reactContext.addLifecycleEventListener(this)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val w = right - left
    val h = bottom - top
    texture.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
    texture.layout(0, 0, w, h)
  }

  fun setAsset(value: String?) {
    if (value == asset) return
    asset = value?.takeIf { SAFE_NAME.matches(it) }
    restart()
  }

  fun setPaused(value: Boolean) {
    paused = value
    applyPlayback()
  }

  fun dispose() {
    releasePlayer()
    surface?.release()
    surface = null
    reactContext.removeLifecycleEventListener(this)
  }

  private fun restart() {
    releasePlayer()
    val name = asset ?: return
    val target = surface ?: return
    try {
      reactContext.assets.openFd("video/$name").use { fd ->
        player = MediaPlayer().apply {
          setDataSource(fd.fileDescriptor, fd.startOffset, fd.length)
          setSurface(target)
          isLooping = true
          setVolume(0f, 0f)
          setOnPreparedListener {
            prepared = true
            applyPlayback()
          }
          prepareAsync()
        }
      }
    } catch (e: IOException) {
      Log.w(TAG, "Demo clip not available: $name", e)
      releasePlayer()
    }
  }

  private fun applyPlayback() {
    val p = player ?: return
    if (!prepared) return
    val shouldPlay = !paused && !hostPaused
    if (shouldPlay && !p.isPlaying) p.start()
    if (!shouldPlay && p.isPlaying) p.pause()
  }

  private fun releasePlayer() {
    prepared = false
    player?.release()
    player = null
  }

  override fun onSurfaceTextureAvailable(st: SurfaceTexture, width: Int, height: Int) {
    surface = Surface(st)
    restart()
  }

  override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, width: Int, height: Int) = Unit

  override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
    releasePlayer()
    surface?.release()
    surface = null
    return true
  }

  override fun onSurfaceTextureUpdated(st: SurfaceTexture) = Unit

  override fun onHostResume() {
    hostPaused = false
    applyPlayback()
  }

  override fun onHostPause() {
    hostPaused = true
    applyPlayback()
  }

  override fun onHostDestroy() = dispose()

  companion object {
    private const val TAG = "FcVideoView"
    private val SAFE_NAME = Regex("^[a-z0-9._-]+\\.mp4$")
  }
}
