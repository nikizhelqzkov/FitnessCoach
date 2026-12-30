package bg.fitnesscoach.family

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener

/** Tones, vibration and speech; the voice speaks only when an offline Bulgarian voice is installed. Music from other apps is lowered during cues. */
class CuePlayer(private val context: Context) : TextToSpeech.OnInitListener {
  private val tts = TextToSpeech(context, this)
  @Volatile var speechReady = false
    private set
  private val tones: ToneGenerator? = runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, TONE_VOLUME) }.getOrNull()
  private val audio: AudioManager? = context.getSystemService(AudioManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val focusRequest: AudioFocusRequest? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(CUE_ATTRIBUTES).build()
    } else {
      null
    }
  private val focus = FocusCounter(::requestFocus, ::abandonFocus)
  private var utterances = 0

  override fun onInit(status: Int) {
    if (status != TextToSpeech.SUCCESS) return
    val offline = tts.voices.orEmpty().firstOrNull { voice ->
      voice.locale.language == LANGUAGE &&
        !voice.isNetworkConnectionRequired &&
        TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features
    } ?: return
    tts.setAudioAttributes(CUE_ATTRIBUTES)
    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(utteranceId: String?) = Unit
      override fun onDone(utteranceId: String?) = focus.drop()
      @Deprecated("Deprecated in Java")
      override fun onError(utteranceId: String?) = focus.drop()
      override fun onError(utteranceId: String?, errorCode: Int) = focus.drop()
      override fun onStop(utteranceId: String?, interrupted: Boolean) = focus.drop()
    })
    speechReady = tts.setVoice(offline) == TextToSpeech.SUCCESS
  }

  fun speak(text: String) {
    if (!speechReady || text.isBlank()) return
    focus.hold()
    if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "$UTTERANCE_ID-${utterances++}") != TextToSpeech.SUCCESS) focus.drop()
  }

  fun beep(kind: String) {
    val tone = when (kind) {
      BEEP_COUNTDOWN -> ToneGenerator.TONE_PROP_BEEP
      BEEP_FINISH -> ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD
      else -> ToneGenerator.TONE_PROP_BEEP2
    }
    val generator = tones ?: return
    focus.hold()
    generator.startTone(tone, TONE_MS)
    main.postDelayed({ focus.drop() }, TONE_MS + TONE_TAIL_MS)
  }

  private fun requestFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      focusRequest?.let { audio?.requestAudioFocus(it) }
    } else {
      @Suppress("DEPRECATION")
      audio?.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
    }
  }

  private fun abandonFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      focusRequest?.let { audio?.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      audio?.abandonAudioFocus(null)
    }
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
    main.removeCallbacksAndMessages(null)
    tts.shutdown()
    tones?.release()
    focus.clear()
  }

  companion object {
    const val BEEP_COUNTDOWN = "countdown"
    const val BEEP_START = "start"
    const val BEEP_FINISH = "finish"
    private const val LANGUAGE = "bg"
    private const val UTTERANCE_ID = "fc-cue"
    private const val TONE_VOLUME = 90
    private const val TONE_MS = 180
    private const val TONE_TAIL_MS = 150L
    private val CUE_ATTRIBUTES: AudioAttributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build()
  }
}
