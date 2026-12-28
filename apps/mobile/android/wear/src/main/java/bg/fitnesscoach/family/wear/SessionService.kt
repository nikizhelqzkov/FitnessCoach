package bg.fitnesscoach.family.wear

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import bg.fitnesscoach.family.R

/** Keeps the session process alive with the screen off and shows it as a Wear Ongoing Activity. */
class SessionService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = SessionNotification.build(this)
    if (!startAsForeground(notification)) SessionNotification.show(this, notification)
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    NotificationManagerCompat.from(this).cancel(SessionNotification.ID)
    super.onDestroy()
  }

  // Android 14+ only allows a health foreground service after a body sensor permission was granted.
  private fun startAsForeground(notification: Notification): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !HeartRatePermission.granted(this)) return false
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
    fun start(context: Context): Boolean = try {
      context.startService(Intent(context, SessionService::class.java)) != null
    } catch (e: IllegalStateException) {
      false
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, SessionService::class.java))
    }
  }
}

object SessionNotification {
  const val ID = 1
  private const val CHANNEL = "session"

  fun build(context: Context): Notification {
    val manager = NotificationManagerCompat.from(context)
    manager.createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
        .setName(context.getString(R.string.notification_channel))
        .build(),
    )
    val touch = PendingIntent.getActivity(
      context,
      0,
      Intent(context, MainActivity::class.java),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_session)
      .setContentTitle(context.getString(R.string.app_name))
      .setContentText(context.getString(R.string.notification_text))
      .setCategory(NotificationCompat.CATEGORY_WORKOUT)
      .setOngoing(true)
      .setSilent(true)
      .setContentIntent(touch)
    OngoingActivity.Builder(context, ID, builder)
      .setStaticIcon(R.drawable.ic_session)
      .setTouchIntent(touch)
      .setStatus(Status.Builder().addTemplate(context.getString(R.string.notification_text)).build())
      .build()
      .apply(context)
    return builder.build()
  }

  fun show(context: Context, notification: Notification) {
    val allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    if (allowed) NotificationManagerCompat.from(context).notify(ID, notification)
  }
}
