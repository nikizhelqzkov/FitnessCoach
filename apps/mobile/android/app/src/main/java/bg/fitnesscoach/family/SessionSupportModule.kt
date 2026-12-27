package bg.fitnesscoach.family

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.view.WindowManager
import bg.fitnesscoach.family.specs.NativeSessionSupportSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

class SessionSupportModule(context: ReactApplicationContext) :
  NativeSessionSupportSpec(context), TextToSpeech.OnInitListener {

  private val tts = TextToSpeech(context, this)
  @Volatile private var speechReady = false
  private val tones: ToneGenerator? = runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, TONE_VOLUME) }.getOrNull()

  override fun getName(): String = NAME

  override fun onInit(status: Int) {
    if (status != TextToSpeech.SUCCESS) return
    val offline = tts.voices.orEmpty().firstOrNull { voice ->
      voice.locale.language == LANGUAGE &&
        !voice.isNetworkConnectionRequired &&
        TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features
    } ?: return
    speechReady = tts.setVoice(offline) == TextToSpeech.SUCCESS
  }

  override fun monotonicNow(): Double = SystemClock.elapsedRealtime().toDouble()

  override fun speak(text: String) {
    if (speechReady) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
  }

  override fun beep(kind: String) {
    val tone = when (kind) {
      "countdown" -> ToneGenerator.TONE_PROP_BEEP
      "finish" -> ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD
      else -> ToneGenerator.TONE_PROP_BEEP2
    }
    tones?.startTone(tone, TONE_MS)
  }

  override fun vibrate(ms: Double) {
    val vibrator: Vibrator? =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (reactApplicationContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        reactApplicationContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      }
    if (vibrator?.hasVibrator() != true) return
    vibrator.vibrate(VibrationEffect.createOneShot(ms.toLong().coerceIn(1, 2_000), VibrationEffect.DEFAULT_AMPLITUDE))
  }

  override fun keepAwake(on: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }

  override fun speechAvailable(promise: Promise) {
    promise.resolve(speechReady)
  }

  override fun invalidate() {
    tts.shutdown()
    tones?.release()
    super.invalidate()
  }

  companion object {
    const val NAME = "FcSessionSupport"
    private const val LANGUAGE = "bg"
    private const val UTTERANCE_ID = "fc-cue"
    private const val TONE_VOLUME = 90
    private const val TONE_MS = 180
  }
}
