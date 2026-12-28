package bg.fitnesscoach.family

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat

/**
 * Foreground service of type `health` for an active session. It is started while the app is visible,
 * so it has while-in-use capabilities and may keep playing audio with the screen off (Android 17).
 */
class SessionEngineService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (val action = intent?.action) {
      ACTION_PAUSE, ACTION_RESUME, ACTION_STOP -> SessionEngineHub.userAction(this, action)
      else -> {
        val foreground = enterForeground()
        SessionEngineHub.onServiceStarted(foreground)
        if (!foreground) stopSelf()
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    NotificationManagerCompat.from(this).cancel(SessionNotification.ID)
    super.onDestroy()
  }

  private fun enterForeground(): Boolean {
    val texts = SessionEngineHub.texts() ?: return false
    val notification = SessionNotification.build(this, texts, "", paused = false)
    return try {
      ServiceCompat.startForeground(this, SessionNotification.ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
      true
    } catch (e: SecurityException) {
      false
    } catch (e: IllegalStateException) {
      false
    }
  }

  companion object {
    const val ACTION_PAUSE = "bg.fitnesscoach.family.session.PAUSE"
    const val ACTION_RESUME = "bg.fitnesscoach.family.session.RESUME"
    const val ACTION_STOP = "bg.fitnesscoach.family.session.STOP"
  }
}

/** Process-wide link between the TurboModule (JS side) and the service; one engine at a time. */
object SessionEngineHub {
  private var engine: CueEngine? = null
  private var texts: EngineTexts? = null
  private var pendingStart: ((Boolean) -> Unit)? = null

  /**
   * Plain startService while the app is in the foreground: if Android refuses the foreground
   * promotion the service just stops, without the crash a missed startForegroundService would cause.
   */
  @Synchronized
  fun start(context: Context, texts: EngineTexts, onAction: (String, Long) -> Unit, onResult: (Boolean) -> Unit) {
    if (engine != null || pendingStart != null) stopLocked(context)
    this.texts = texts
    engine = CueEngine(context, texts) { action, at ->
      onAction(action, at)
      if (action == CueEngine.EVENT_STOP) stop(context)
    }
    pendingStart = onResult
    val started = try {
      context.startService(Intent(context, SessionEngineService::class.java)) != null
    } catch (e: IllegalStateException) {
      false
    } catch (e: SecurityException) {
      false
    }
    if (!started) onServiceStartedLocked(false, context)
  }

  @Synchronized
  fun texts(): EngineTexts? = texts

  @Synchronized
  fun onServiceStarted(foreground: Boolean) {
    val result = pendingStart ?: return
    pendingStart = null
    if (!foreground) {
      engine?.release()
      engine = null
    }
    result(foreground)
  }

  @Synchronized
  fun current(): CueEngine? = engine

  @Synchronized
  fun userAction(context: Context, action: String) {
    val active = engine
    if (active == null) context.stopService(Intent(context, SessionEngineService::class.java))
    else active.userAction(action)
  }

  @Synchronized
  fun stop(context: Context) = stopLocked(context)

  private fun onServiceStartedLocked(foreground: Boolean, context: Context) {
    onServiceStarted(foreground)
    if (!foreground) context.stopService(Intent(context, SessionEngineService::class.java))
  }

  private fun stopLocked(context: Context) {
    pendingStart?.invoke(false)
    pendingStart = null
    engine?.release()
    engine = null
    texts = null
    context.stopService(Intent(context, SessionEngineService::class.java))
  }
}
