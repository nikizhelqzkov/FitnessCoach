package bg.fitnesscoach.family

import android.content.Context
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationManagerCompat
import java.util.Locale

/**
 * Plays the cues of the active session on its own thread. Every wake-up re-reads
 * SystemClock.elapsedRealtime; a partial wake lock is held only while a timeline runs, because
 * Handler delays use uptime, which stops in deep sleep.
 */
class CueEngine(
  private val context: Context,
  private val texts: EngineTexts,
  private val onAction: (action: String, atMs: Long) -> Unit,
) {
  private val thread = HandlerThread("fc-session-cues").apply { start() }
  private val handler = Handler(thread.looper)
  private val player = CuePlayer(context)
  private val wakeLock = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG)
    .apply { setReferenceCounted(false) }

  // Touched only on [thread].
  private var session: CueSession? = null
  private var idleCaption = ""
  private var idlePaused = false
  private var shownText: String? = null
  private var shownAt = Long.MIN_VALUE / 2
  private val tick = Runnable { update() }
  private val publish = Runnable { publish(SystemClock.elapsedRealtime()) }

  fun setTimeline(timeline: CueTimeline, anchor: CueAnchor, announcedStep: Int) {
    handler.post {
      session = CueSession(timeline, anchor, announcedStep)
      // The wake lock timeout is sized for the timeline, so a new timeline takes a new one.
      if (wakeLock.isHeld) wakeLock.release()
      update()
    }
  }

  fun setStatus(anchor: CueAnchor) {
    handler.post {
      session?.reanchor(anchor, SystemClock.elapsedRealtime())
      update()
    }
  }

  fun setIdle(caption: String, paused: Boolean) {
    handler.post {
      session = null
      idleCaption = caption
      idlePaused = paused
      update()
    }
  }

  /** A notification button: applied here at once, then reported to JS with the same instant. */
  fun userAction(action: String) {
    handler.post {
      val now = SystemClock.elapsedRealtime()
      val current = session
      when (action) {
        SessionEngineService.ACTION_PAUSE -> {
          if (current?.anchor?.running == true) current.reanchor(CueAnchor(false, current.activeAt(now), now), now)
          idlePaused = true
        }
        SessionEngineService.ACTION_RESUME -> {
          if (current != null && !current.anchor.running) current.reanchor(CueAnchor(true, current.activeAt(now), now), now)
          idlePaused = false
        }
      }
      update()
      EVENT_OF[action]?.let { onAction(it, now) }
    }
  }

  fun release() {
    handler.post {
      handler.removeCallbacksAndMessages(null)
      if (wakeLock.isHeld) wakeLock.release()
      player.release()
      // An update queued before release may have re-posted the notification after the service ended.
      NotificationManagerCompat.from(context).cancel(SessionNotification.ID)
      thread.quitSafely()
    }
  }

  private fun update() {
    handler.removeCallbacks(tick)
    val now = SystemClock.elapsedRealtime()
    val current = session
    current?.advance(now)?.forEach { play(it, current.timeline) }
    holdCpu(current, now)
    publish(now)
    current?.nextDelayMs(now)?.let { handler.postDelayed(tick, it + WAKE_SLACK_MS) }
  }

  private fun play(cue: Cue, timeline: CueTimeline) {
    when (cue) {
      Cue.Countdown -> player.beep(CuePlayer.BEEP_COUNTDOWN)
      is Cue.StepStart -> {
        player.beep(CuePlayer.BEEP_START)
        player.vibrate(STEP_VIBRATION_MS)
        player.speak(timeline.steps[cue.index].phrase)
      }
      Cue.End -> when (timeline.end) {
        CueEnd.FINISH -> {
          player.beep(CuePlayer.BEEP_FINISH)
          player.speak(timeline.endPhrase)
        }
        CueEnd.REST_READY -> {
          player.beep(CuePlayer.BEEP_START)
          player.vibrate(REST_VIBRATION_MS)
          player.speak(timeline.endPhrase)
        }
      }
    }
  }

  private fun holdCpu(current: CueSession?, now: Long) {
    val left = current?.takeIf { it.anchor.running && !it.ended }?.let { it.timeline.totalMs - it.activeAt(now) }
    if (left == null) {
      if (wakeLock.isHeld) wakeLock.release()
    } else if (!wakeLock.isHeld) {
      wakeLock.acquire((left + WAKE_MARGIN_MS).coerceAtMost(MAX_WAKE_MS))
    }
  }

  private fun publish(now: Long) {
    val current = session
    val paused = current?.anchor?.running?.not() ?: idlePaused
    val text = current?.let { describe(it, now) } ?: idleCaption
    if (text == shownText) return
    val wait = MIN_NOTIFICATION_INTERVAL_MS - (now - shownAt)
    if (wait > 0) {
      handler.removeCallbacks(publish)
      handler.postDelayed(publish, wait)
      return
    }
    shownText = text
    shownAt = now
    SessionNotification.show(context, SessionNotification.build(context, texts, text, paused))
  }

  private fun describe(current: CueSession, now: Long): String {
    val active = current.activeAt(now)
    val index = current.timeline.stepAt(active)
    // A paused session can be moved past its end (skip) before advance() marks it ended.
    if (current.ended || index >= current.timeline.steps.size) return current.timeline.endPhrase
    val step = current.timeline.steps[index]
    val line = "${step.title} · ${clock(current.timeline.remainingMs(active))}"
    return if (current.anchor.running) line else "${texts.paused} · $line"
  }

  private fun clock(ms: Long): String {
    val total = (ms + 999) / 1_000
    return String.format(Locale.ROOT, "%d:%02d", total / 60, total % 60)
  }

  companion object {
    const val EVENT_PAUSE = "pause"
    const val EVENT_RESUME = "resume"
    const val EVENT_STOP = "stop"
    private val EVENT_OF = mapOf(
      SessionEngineService.ACTION_PAUSE to EVENT_PAUSE,
      SessionEngineService.ACTION_RESUME to EVENT_RESUME,
      SessionEngineService.ACTION_STOP to EVENT_STOP,
    )
    private const val WAKE_LOCK_TAG = "FitnessCoach:session"
    private const val WAKE_SLACK_MS = 2L
    private const val WAKE_MARGIN_MS = 60_000L
    private const val MAX_WAKE_MS = 4 * 60 * 60_000L
    private const val STEP_VIBRATION_MS = 150L
    private const val REST_VIBRATION_MS = 300L
    private const val MIN_NOTIFICATION_INTERVAL_MS = 1_000L
  }
}
