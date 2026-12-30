package bg.fitnesscoach.family

import android.content.ActivityNotFoundException
import android.content.Intent
import android.media.AudioManager
import android.view.KeyEvent
import bg.fitnesscoach.family.specs.NativeMusicSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

/** Remote for the person's own music app: media keys go to whichever app is playing; nothing is bundled. */
class MusicModule(context: ReactApplicationContext) : NativeMusicSpec(context) {
  override fun getName(): String = NAME

  override fun openPlayer(promise: Promise) {
    val intent = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MUSIC).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      (reactApplicationContext.currentActivity ?: reactApplicationContext).startActivity(intent)
      promise.resolve(true)
    } catch (e: ActivityNotFoundException) {
      promise.resolve(false)
    }
  }

  override fun press(key: String) {
    val code = MEDIA_KEYS[key] ?: return
    val audio = reactApplicationContext.getSystemService(AudioManager::class.java) ?: return
    audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
    audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
  }

  companion object {
    const val NAME = "FcMusic"
    val MEDIA_KEYS = mapOf(
      "play_pause" to KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
      "next" to KeyEvent.KEYCODE_MEDIA_NEXT,
      "previous" to KeyEvent.KEYCODE_MEDIA_PREVIOUS,
    )
  }
}
