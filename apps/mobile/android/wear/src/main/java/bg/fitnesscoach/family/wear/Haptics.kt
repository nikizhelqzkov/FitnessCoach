package bg.fitnesscoach.family.wear

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import bg.fitnesscoach.family.wear.session.Cue

class Haptics(context: Context) {
  private val vibrator: Vibrator? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      context.getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Vibrator::class.java)
    }

  fun play(cue: Cue) {
    val target = vibrator?.takeIf { it.hasVibrator() } ?: return
    target.vibrate(VibrationEffect.createOneShot(cue.vibrationMs, VibrationEffect.DEFAULT_AMPLITUDE))
  }
}
