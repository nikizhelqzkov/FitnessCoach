package bg.fitnesscoach.family.wear

import android.content.Context
import bg.fitnesscoach.family.wear.protocol.SessionMode
import bg.fitnesscoach.family.wear.protocol.WATCH_PROTOCOL_VERSION
import bg.fitnesscoach.family.wear.protocol.WatchAckMessage
import bg.fitnesscoach.family.wear.protocol.WatchCommandMessage
import bg.fitnesscoach.family.wear.protocol.WatchCommandName
import bg.fitnesscoach.family.wear.protocol.WatchMessage
import bg.fitnesscoach.family.wear.protocol.WatchPlanMessage
import bg.fitnesscoach.family.wear.protocol.WatchStateMessage
import bg.fitnesscoach.family.wear.protocol.WatchStep
import bg.fitnesscoach.family.wear.session.CueTracker
import bg.fitnesscoach.family.wear.session.PendingResult
import bg.fitnesscoach.family.wear.session.PendingResultStore
import bg.fitnesscoach.family.wear.session.SessionEngine
import bg.fitnesscoach.family.wear.session.SessionSnapshot
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class WearUiState(
  val phonePlan: WatchPlanMessage? = null,
  val plan: WatchPlanMessage? = null,
  val session: SessionSnapshot? = null,
  val pendingResults: Int = 0,
)

/** Runs one session on the main thread; the phone is optional and only mirrors state. */
class SessionController(
  private val context: Context,
  private val link: PhoneLink,
  private val store: PendingResultStore,
  private val haptics: Haptics,
  val heartRate: HeartRateMonitor,
  private val clock: () -> Long,
  private val scope: CoroutineScope,
) {
  private val state = MutableStateFlow(WearUiState())
  private var engine: SessionEngine? = null
  private var cues = CueTracker()
  private var ticker: Job? = null
  private var finished = false
  private val localCommands = mutableListOf<WatchCommandMessage>()

  val ui: StateFlow<WearUiState> = state.asStateFlow()

  fun startDemo(steps: List<WatchStep>) {
    startLocal(WatchPlanMessage(WATCH_PROTOCOL_VERSION, UUID.randomUUID().toString(), 0, SessionMode.INTERVALS, steps))
  }

  fun startPhonePlan() {
    state.value.phonePlan?.let(::startLocal)
  }

  fun command(name: WatchCommandName, actualReps: Int? = null) {
    val engine = engine ?: return
    val command = engine.localCommand(name, actualReps)
    engine.apply(command)
    localCommands += command
    scope.launch { link.send(command) }
    afterChange(engine, ackCommandId = null)
  }

  fun dismissSession() {
    if (engine?.state?.terminal == false) return
    engine = null
    state.update { it.copy(plan = null, session = null) }
  }

  fun onForeground() {
    if (engine?.state?.terminal == false) SessionService.start(context)
    resendPending()
  }

  /** Entry point for the Data Layer listener thread. */
  fun onPhoneMessage(message: WatchMessage) {
    scope.launch {
      when (message) {
        is WatchPlanMessage -> onPlan(message)
        is WatchCommandMessage -> onRemoteCommand(message)
        is WatchAckMessage -> onAck(message)
        is WatchStateMessage -> Unit // the watch owns the session state
      }
    }
  }

  private fun startLocal(plan: WatchPlanMessage) {
    if (engine?.state?.terminal == false) return
    begin(plan)
    command(WatchCommandName.START)
  }

  private fun begin(plan: WatchPlanMessage) {
    engine = SessionEngine(plan, clock)
    cues = CueTracker()
    finished = false
    localCommands.clear()
    state.update { it.copy(plan = plan, session = engine?.snapshot()) }
    SessionService.start(context)
    scope.launch { heartRate.start() }
    ticker?.cancel()
    ticker = scope.launch {
      while (isActive) {
        tick()
        delay(TICK_MS)
      }
    }
  }

  private fun tick() {
    val engine = engine ?: return
    if (engine.update()) afterChange(engine, ackCommandId = null) else refresh(engine)
  }

  private fun refresh(engine: SessionEngine) {
    val snapshot = engine.snapshot()
    cues.next(snapshot)?.let(haptics::play)
    state.update { it.copy(session = snapshot) }
  }

  private fun afterChange(engine: SessionEngine, ackCommandId: String?) {
    refresh(engine)
    if (engine.state.terminal && !finished) finish(engine, ackCommandId) else publishState(engine, ackCommandId)
  }

  private fun publishState(engine: SessionEngine, ackCommandId: String?) {
    val message = engine.stateMessage(ackCommandId, heartRate.currentBpm())
    scope.launch { link.send(message) }
  }

  private fun finish(engine: SessionEngine, ackCommandId: String?) {
    finished = true
    ticker?.cancel()
    ticker = null
    heartRate.stop()
    SessionService.stop(context)
    val result = PendingResult(engine.stateMessage(ackCommandId, heartRate.currentBpm()), localCommands.toList())
    scope.launch(Dispatchers.IO) {
      store.save(result)
      refreshPendingCount()
      deliver(result)
    }
  }

  private suspend fun onPlan(plan: WatchPlanMessage) {
    state.update { it.copy(phonePlan = plan) }
    link.send(SessionEngine(plan, clock).stateMessage())
    resendPending()
  }

  private fun onRemoteCommand(command: WatchCommandMessage) {
    val phonePlan = state.value.phonePlan
    val idle = engine?.state?.terminal != false
    if (idle && command.command == WatchCommandName.START && phonePlan?.sessionId == command.sessionId) begin(phonePlan)
    val engine = engine?.takeIf { it.sessionId == command.sessionId } ?: return
    engine.apply(command)
    scope.launch { link.send(engine.ack(command.commandId)) }
    afterChange(engine, command.commandId)
  }

  // Any ack for a finished session confirms that the phone has stored its final result.
  private fun onAck(ack: WatchAckMessage) {
    scope.launch(Dispatchers.IO) {
      if (store.clear(ack.sessionId)) refreshPendingCount()
    }
  }

  private fun resendPending() {
    scope.launch(Dispatchers.IO) {
      refreshPendingCount()
      store.all().forEach { deliver(it) }
    }
  }

  private suspend fun deliver(result: PendingResult) {
    result.commands.forEach { link.send(it) }
    link.send(result.state)
  }

  private fun refreshPendingCount() {
    val count = store.all().size
    state.update { it.copy(pendingResults = count) }
  }

  private companion object {
    const val TICK_MS = 200L
  }
}
