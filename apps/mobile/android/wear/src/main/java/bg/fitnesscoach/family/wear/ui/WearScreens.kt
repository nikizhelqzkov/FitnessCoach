package bg.fitnesscoach.family.wear.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.AlertDialog
import androidx.wear.compose.material3.AlertDialogDefaults
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TextButton
import bg.fitnesscoach.family.R
import bg.fitnesscoach.family.wear.HeartRate
import bg.fitnesscoach.family.wear.WearUiState
import bg.fitnesscoach.family.wear.protocol.SessionState
import bg.fitnesscoach.family.wear.protocol.StepKind
import bg.fitnesscoach.family.wear.protocol.WatchCommandName
import bg.fitnesscoach.family.wear.protocol.WatchPlanMessage
import bg.fitnesscoach.family.wear.protocol.WatchStep
import bg.fitnesscoach.family.wear.session.SessionSnapshot
import bg.fitnesscoach.family.wear.session.stepPosition
import java.text.NumberFormat
import java.util.Locale

class WearActions(
  val startDemo: () -> Unit,
  val startPhonePlan: () -> Unit,
  val command: (WatchCommandName, Int?) -> Unit,
  val dismiss: () -> Unit,
)

private const val MAX_REPS = 200

@Composable
fun WearAppUi(ui: WearUiState, heartRate: HeartRate, actions: WearActions) {
  MaterialTheme {
    AppScaffold {
      val plan = ui.plan
      val session = ui.session
      when {
        plan == null || session == null -> HomeScreen(ui, actions)
        session.state.terminal -> FinishedScreen(session, ui.pendingResults, actions)
        else -> SessionScreen(plan, session, heartRate, actions)
      }
    }
  }
}

@Composable
private fun ScrollingScreen(content: TransformingLazyColumnScope.() -> Unit) {
  val listState = rememberTransformingLazyColumnState()
  ScreenScaffold(scrollState = listState) { padding ->
    TransformingLazyColumn(state = listState, contentPadding = padding, content = content)
  }
}

@Composable
private fun HomeScreen(ui: WearUiState, actions: WearActions) {
  ScrollingScreen {
    item { ListHeader { Text(stringResource(R.string.app_name)) } }
    item { PhonePlanEntry(ui.phonePlan, actions.startPhonePlan) }
    item { WideButton(stringResource(R.string.demo_start), actions.startDemo) }
    if (ui.pendingResults > 0) {
      item { CenteredText(stringResource(R.string.results_pending), MaterialTheme.typography.bodySmall) }
    }
  }
}

@Composable
private fun PhonePlanEntry(plan: WatchPlanMessage?, onStart: () -> Unit) {
  if (plan == null) {
    CenteredText(stringResource(R.string.waiting_for_phone), MaterialTheme.typography.bodyMedium)
    return
  }
  val count = plan.steps.size
  Button(
    onClick = onStart,
    modifier = Modifier.fillMaxWidth(),
    secondaryLabel = { Text(pluralStringResource(R.plurals.step_count, count, count)) },
    label = { Text(stringResource(R.string.phone_plan)) },
  )
}

@Composable
private fun SessionScreen(plan: WatchPlanMessage, session: SessionSnapshot, heartRate: HeartRate, actions: WearActions) {
  var confirmEnd by remember { mutableStateOf(false) }
  ScrollingScreen {
    item { StepHeader(plan.steps, session) }
    item { StepBody(session, actions) }
    item { PauseButton(session.state, actions) }
    item { CenteredText(nextStepText(session), MaterialTheme.typography.bodySmall) }
    item { CenteredText(heartRateText(heartRate), MaterialTheme.typography.bodySmall) }
    item { WideButton(stringResource(R.string.skip)) { actions.command(WatchCommandName.SKIP, null) } }
    item { WideButton(stringResource(R.string.end)) { confirmEnd = true } }
  }
  AlertDialog(
    visible = confirmEnd,
    onDismissRequest = { confirmEnd = false },
    confirmButton = {
      AlertDialogDefaults.ConfirmButton(onClick = {
        confirmEnd = false
        actions.command(WatchCommandName.END, null)
      })
    },
    title = { Text(stringResource(R.string.end_confirm)) },
  )
}

@Composable
private fun FinishedScreen(session: SessionSnapshot, pendingResults: Int, actions: WearActions) {
  val title = if (session.state == SessionState.COMPLETED) R.string.session_completed else R.string.session_stopped
  ScrollingScreen {
    item { ListHeader { Text(stringResource(title)) } }
    item { CenteredText(durationText(session.activeMs), MaterialTheme.typography.numeralMedium) }
    if (pendingResults > 0) {
      item { CenteredText(stringResource(R.string.results_pending), MaterialTheme.typography.bodySmall) }
    }
    item { WideButton(stringResource(R.string.done), actions.dismiss) }
  }
}

@Composable
private fun StepHeader(steps: List<WatchStep>, session: SessionSnapshot) {
  Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
    positionText(steps, session.stepIndex)?.let { CenteredText(it, MaterialTheme.typography.labelSmall) }
    val title = if (session.resting) stringResource(R.string.rest) else session.step.title
    CenteredText(title, MaterialTheme.typography.titleMedium)
    if (session.state == SessionState.PAUSED) {
      CenteredText(stringResource(R.string.paused), MaterialTheme.typography.labelMedium)
    }
  }
}

@Composable
private fun StepBody(session: SessionSnapshot, actions: WearActions) {
  val remaining = session.remainingMs
  when {
    session.resting -> RestCountdown(remaining ?: 0, actions)
    remaining != null -> CenteredText(countdownText(remaining), MaterialTheme.typography.numeralLarge)
    session.step.kind == StepKind.SET -> SetControls(session, actions)
  }
}

@Composable
private fun RestCountdown(remainingMs: Long, actions: WearActions) {
  Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
    CenteredText(countdownText(remainingMs), MaterialTheme.typography.numeralLarge)
    FilledTonalButton(onClick = { actions.command(WatchCommandName.EXTEND_REST, null) }) {
      Text(stringResource(R.string.rest_extend))
    }
  }
}

@Composable
private fun SetControls(session: SessionSnapshot, actions: WearActions) {
  val step = session.step
  var reps by remember(session.stepIndex) { mutableIntStateOf(step.targetRepMax ?: step.targetRepMin ?: 0) }
  Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
    targetText(step)?.let { CenteredText(it, MaterialTheme.typography.bodyMedium) }
    step.lastLoadKg?.let { CenteredText(stringResource(R.string.last_load, kgText(it)), MaterialTheme.typography.bodySmall) }
    RepsStepper(reps) { reps = it.coerceIn(0, MAX_REPS) }
    Button(
      onClick = { actions.command(WatchCommandName.COMPLETE_SET, reps) },
      modifier = Modifier.fillMaxWidth(),
      enabled = session.state == SessionState.RUNNING,
    ) { Text(stringResource(R.string.set_done)) }
  }
}

@Composable
private fun RepsStepper(reps: Int, onChange: (Int) -> Unit) {
  val less = stringResource(R.string.reps_less)
  val more = stringResource(R.string.reps_more)
  Row(
    modifier = Modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.SpaceEvenly,
    verticalAlignment = Alignment.CenterVertically,
  ) {
    TextButton(onClick = { onChange(reps - 1) }, modifier = Modifier.semantics { contentDescription = less }) {
      Text(stringResource(R.string.minus_sign))
    }
    Text(stringResource(R.string.reps_value, reps), style = MaterialTheme.typography.titleMedium)
    TextButton(onClick = { onChange(reps + 1) }, modifier = Modifier.semantics { contentDescription = more }) {
      Text(stringResource(R.string.plus_sign))
    }
  }
}

@Composable
private fun PauseButton(state: SessionState, actions: WearActions) {
  val (command, label) = when (state) {
    SessionState.RUNNING -> WatchCommandName.PAUSE to R.string.pause
    SessionState.READY -> WatchCommandName.START to R.string.start
    else -> WatchCommandName.RESUME to R.string.resume
  }
  Button(onClick = { actions.command(command, null) }, modifier = Modifier.fillMaxWidth()) {
    Text(stringResource(label), modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
  }
}

@Composable
private fun WideButton(label: String, onClick: () -> Unit) {
  FilledTonalButton(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
    Text(label, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
  }
}

@Composable
private fun CenteredText(text: String, style: TextStyle) {
  Text(text, modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp), textAlign = TextAlign.Center, style = style)
}

@Composable
private fun positionText(steps: List<WatchStep>, index: Int): String? {
  val position = stepPosition(steps, index) ?: return null
  val format = if (position.kind == StepKind.SET) R.string.set_of else R.string.round_of
  return stringResource(format, position.number, position.total)
}

@Composable
private fun targetText(step: WatchStep): String? {
  val min = step.targetRepMin
  val max = step.targetRepMax
  return when {
    min != null && max != null && min != max -> stringResource(R.string.target_reps_range, min, max)
    (max ?: min) != null -> stringResource(R.string.target_reps, max ?: min ?: 0)
    else -> null
  }
}

@Composable
private fun nextStepText(session: SessionSnapshot): String =
  session.nextStep?.let { stringResource(R.string.next_step, it.title) } ?: stringResource(R.string.last_step)

@Composable
private fun heartRateText(heartRate: HeartRate): String = when (heartRate) {
  is HeartRate.Bpm -> stringResource(R.string.heart_rate_bpm, heartRate.value)
  HeartRate.Measuring -> stringResource(R.string.heart_rate_waiting)
  HeartRate.NoPermission -> stringResource(R.string.heart_rate_no_permission)
  HeartRate.Unavailable -> stringResource(R.string.heart_rate_unavailable)
}

@Composable
private fun kgText(kg: Double): String {
  val format = NumberFormat.getNumberInstance(LocalConfiguration.current.locales[0])
  format.maximumFractionDigits = 1
  return format.format(kg)
}

private fun countdownText(ms: Long): String = clockText((ms + 999) / 1_000)

private fun durationText(ms: Long): String = clockText(ms / 1_000)

private fun clockText(totalSeconds: Long): String =
  String.format(Locale.ROOT, "%d:%02d", totalSeconds / 60, totalSeconds % 60)
