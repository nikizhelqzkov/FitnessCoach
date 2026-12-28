package bg.fitnesscoach.family

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech

/** Tones, vibration and speech; the voice speaks only when an offline Bulgarian voice is installed. */
class CuePlayer(private val context: Context) : TextToSpeech.OnInitListener {
  private val tts = TextToSpeech(context, this)
  @Volatile var speechReady = false
    private set
  private val tones: ToneGenerator? = runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, TONE_VOLUME) }.getOrNull()

  override fun onInit(status: Int) {
    if (status != TextToSpeech.SUCCESS) return
    val offline = tts.voices.orEmpty().firstOrNull { voice ->
      voice.locale.language == LANGUAGE &&
        !voice.isNetworkConnectionRequired &&
        TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features
    } ?: return
    speechReady = tts.setVoice(offline) == TextToSpeech.SUCCESS
  }

  fun speak(text: String) {
    if (speechReady && text.isNotBlank()) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
  }

  fun beep(kind: String) {
    val tone = when (kind) {
      BEEP_COUNTDOWN -> ToneGenerator.TONE_PROP_BEEP
      BEEP_FINISH -> ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD
      else -> ToneGenerator.TONE_PROP_BEEP2
    }
    tones?.startTone(tone, TONE_MS)
  }

  fun vibrate(ms: Long) {
    val vibrator: Vibrator? =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      }
    if (vibrator?.hasVibrator() != true) return
    vibrator.vibrate(VibrationEffect.createOneShot(ms.coerceIn(1, 2_000), VibrationEffect.DEFAULT_AMPLITUDE))
  }

  fun release() {
    tts.shutdown()
    tones?.release()
  }

  companion object {
    const val BEEP_COUNTDOWN = "countdown"
    const val BEEP_START = "start"
    const val BEEP_FINISH = "finish"
    private const val LANGUAGE = "bg"
    private const val UTTERANCE_ID = "fc-cue"
    private const val TONE_VOLUME = 90
    private const val TONE_MS = 180
  }
}
