package bg.fitnesscoach.family.wear

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import bg.fitnesscoach.family.wear.protocol.SessionState
import bg.fitnesscoach.family.wear.ui.WearActions
import bg.fitnesscoach.family.wear.ui.WearAppUi

class MainActivity : ComponentActivity() {
  private val controller: SessionController get() = (application as WearApp).controller
  private var afterPermissions: (() -> Unit)? = null

  private val permissionRequest = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
    afterPermissions?.invoke()
    afterPermissions = null
  }

  private val actions by lazy {
    WearActions(
      startDemo = { withPermissions { controller.startDemo(DemoPlan.steps(this)) } },
      startPhonePlan = { withPermissions { controller.startPhonePlan() } },
      command = controller::command,
      dismiss = controller::dismissSession,
    )
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContent {
      val ui by controller.ui.collectAsState()
      val heartRate by controller.heartRate.heartRate.collectAsState()
      val active = ui.session?.state == SessionState.RUNNING || ui.session?.state == SessionState.PAUSED
      LaunchedEffect(active) { keepScreenOn(active) }
      WearAppUi(ui, heartRate, actions)
    }
  }

  override fun onResume() {
    super.onResume()
    controller.onForeground()
  }

  // The session starts either way; a denied permission only hides heart rate and the foreground service.
  private fun withPermissions(action: () -> Unit) {
    val missing = sessionPermissions().filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
    if (missing.isEmpty()) return action()
    afterPermissions = action
    permissionRequest.launch(missing.toTypedArray())
  }

  private fun sessionPermissions(): List<String> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      listOf(HeartRatePermission.name, Manifest.permission.POST_NOTIFICATIONS)
    } else {
      listOf(HeartRatePermission.name)
    }

  private fun keepScreenOn(on: Boolean) {
    if (on) {
      window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    } else {
      window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }
}
