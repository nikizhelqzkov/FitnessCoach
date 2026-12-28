package bg.fitnesscoach.family.wear

import android.app.Application
import android.os.SystemClock
import bg.fitnesscoach.family.wear.session.PendingResultStore
import java.io.File
import kotlinx.coroutines.MainScope

class WearApp : Application() {
  lateinit var controller: SessionController
    private set

  override fun onCreate() {
    super.onCreate()
    controller = SessionController(
      context = this,
      link = PhoneLink(this),
      store = PendingResultStore(File(filesDir, "pending-results")),
      haptics = Haptics(this),
      heartRate = HeartRateMonitor(this),
      clock = SystemClock::elapsedRealtime,
      scope = MainScope(),
    )
  }
}
