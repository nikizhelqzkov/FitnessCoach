package bg.fitnesscoach.family

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/** Bulgarian texts from JS (i18n); strings.xml only covers the channel name and an empty title. */
data class EngineTexts(val title: String, val pause: String, val resume: String, val stop: String, val paused: String)

/** The ongoing session notification with Pause/Resume and Stop actions handled by [SessionEngineService]. */
object SessionNotification {
  const val ID = 0xFC5
  private const val CHANNEL = "session"

  fun build(context: Context, texts: EngineTexts, text: String, paused: Boolean): Notification {
    NotificationManagerCompat.from(context).createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
        .setName(context.getString(R.string.notification_channel))
        .build(),
    )
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val toggle = if (paused) SessionEngineService.ACTION_RESUME else SessionEngineService.ACTION_PAUSE
    return NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_session)
      .setContentTitle(texts.title.ifBlank { context.getString(R.string.notification_title) })
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_WORKOUT)
      .setOngoing(true)
      .setSilent(true)
      .setOnlyAlertOnce(true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(open)
      .addAction(0, if (paused) texts.resume else texts.pause, actionIntent(context, toggle))
      .addAction(0, texts.stop, actionIntent(context, SessionEngineService.ACTION_STOP))
      .build()
  }

  fun show(context: Context, notification: Notification) {
    val allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    if (allowed) NotificationManagerCompat.from(context).notify(ID, notification)
  }

  private fun actionIntent(context: Context, action: String): PendingIntent =
    PendingIntent.getService(
      context,
      action.hashCode(),
      Intent(context, SessionEngineService::class.java).setAction(action),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}
