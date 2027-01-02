import {
  localize,
  type CheckpointPhase,
  type Discomfort,
  type Feedback,
  type PlanDay,
  type Readiness,
  type SessionCheckpoint,
  type SessionRecord,
  type SetStep,
  type StopReason,
  type Technique,
  type TimedStep,
  type Workout,
} from '@fc/contracts';
import { CATALOG, getExercise } from '@fc/content';
import {
  buildWorkoutForDay,
  DEFAULT_OPTIONS,
  effectiveLoads,
  progressTimed,
  readinessAction,
  type ClockAnchor,
  type StrengthRuntime,
  type TimedRuntime,
} from '@fc/planner';
import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { ChoiceList, Chips } from '../../components/forms';
import { TvBar } from '../../components/TvBar';
import { Banner, Body, Button, Card, Heading, Row, Screen, Title } from '../../components/ui';
import { decideAfterSession, type Proposal } from '../../domain/adaptation';
import { newId } from '../../domain/ids';
import { endSummary, finishLive, recordBase, restoreLive, startLive, toCheckpoint, type LiveSession, type SessionContext } from '../../domain/liveSession';
import { timedSteps } from '../../domain/session';
import { canRunOnWatch, toWatchPlan, unconfirmedWork, watchStepTitle, withWatchFeedback } from '../../domain/watch';
import { useI18n } from '../../i18n';
import { useAppState } from '../../state';
import { useTvPresentation } from '../../tv';
import { ProposalCard } from './ProposalCard';
import { StrengthRunner, type StrengthOutcome } from './StrengthRunner';
import { TimedRunner, type TimedOutcome } from './TimedRunner';
import { useEngineSession } from './useEngineSession';
import { WatchRunner } from './WatchRunner';

/** Where a session comes from: today's plan, a free workout, or a checkpoint left by a killed process. */
export type SessionSource =
  | { kind: 'plan'; day: PlanDay }
  | { kind: 'free'; workout: Workout }
  | { kind: 'resume'; checkpoint: SessionCheckpoint };

type Phase =
  | { kind: 'readiness' }
  | { kind: 'warmup' }
  | { kind: 'sets' }
  | { kind: 'cooldown' }
  | { kind: 'watch'; sessionId: string; autoStart: boolean }
  | { kind: 'feedback'; stopped: boolean; workElapsed: number }
  | { kind: 'done'; proposal?: Proposal; applied: boolean };

function swapToEasier(steps: TimedStep[], index: number): TimedStep[] | undefined {
  const id = steps[index]?.exerciseId;
  const easier = id ? getExercise(id)?.easierId : undefined;
  if (!id || !easier) return undefined;
  return steps.map((s, i) =>
    i < index
      ? s
      : { ...s, ...(s.exerciseId === id ? { exerciseId: easier } : {}), ...(s.nextExerciseId === id ? { nextExerciseId: easier } : {}) },
  );
}

function FeedbackForm({
  stopped,
  alarming,
  workElapsed,
  onSave,
}: Readonly<{
  stopped: boolean;
  alarming: boolean;
  workElapsed: number;
  onSave: (f: Feedback, confirmedWork: number | undefined) => void;
}>) {
  const { t } = useI18n();
  const [effort, setEffort] = useState<number>();
  const [technique, setTechnique] = useState<Technique>();
  const [discomfort, setDiscomfort] = useState<Discomfort | undefined>(alarming ? 'alarming' : undefined);
  const [stopReason, setStopReason] = useState<StopReason | undefined>(alarming ? 'alarming_symptom' : undefined);
  const [confirmed, setConfirmed] = useState<number | undefined>();
  const ready = effort !== undefined && technique !== undefined && discomfort !== undefined && (!stopped || stopReason !== undefined);
  return (
    <Screen underHeader>
      <Title>{t('feedback.title')}</Title>
      {alarming && <Banner>{t('safety.emergency')}</Banner>}
      {workElapsed > 0 && (
        <Card>
          <Heading>{t('session.confirmIntervals')}</Heading>
          <Chips
            options={[
              { value: workElapsed, label: `${t('session.allDone')} (${workElapsed})` },
              ...Array.from({ length: workElapsed }, (_, i) => ({ value: i, label: String(i) })).reverse(),
            ]}
            value={confirmed}
            onChange={setConfirmed}
          />
        </Card>
      )}
      <Heading>{t('feedback.effort')}</Heading>
      <Chips
        options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))}
        value={effort}
        onChange={setEffort}
      />
      <Heading>{t('session.technique')}</Heading>
      <ChoiceList
        options={(['good', 'ok', 'poor'] as const).map((v) => ({ value: v, label: t(`feedback.technique.${v}`) }))}
        selected={technique ? [technique] : []}
        onToggle={setTechnique}
      />
      <Heading>{t('feedback.discomfortTitle')}</Heading>
      <ChoiceList
        options={(['none', 'mild', 'pain', 'alarming'] as const).map((v) => ({ value: v, label: t(`feedback.discomfort.${v}`) }))}
        selected={discomfort ? [discomfort] : []}
        onToggle={setDiscomfort}
      />
      {stopped && (
        <>
          <Heading>{t('feedback.stopReason')}</Heading>
          <ChoiceList
            options={(['fatigue', 'pain', 'alarming_symptom', 'interruption', 'time', 'equipment_busy', 'other'] as const).map((v) => ({
              value: v,
              label: t(`feedback.stopReasons.${v}`),
            }))}
            selected={stopReason ? [stopReason] : []}
            onToggle={setStopReason}
          />
        </>
      )}
      <Button
        label={t('feedback.save')}
        disabled={!ready}
        onPress={() =>
          onSave(
            { effort: effort as number, technique: technique as Technique, discomfort: discomfort as Discomfort, ...(stopReason ? { stopReason } : {}) },
            confirmed,
          )
        }
      />
    </Screen>
  );
}

interface FlowStart {
  workout?: Workout;
  planDate?: string;
  readiness?: Readiness;
  live?: LiveSession;
  phase: Phase;
}

function restoredPhase(cp: SessionCheckpoint, r: ReturnType<typeof restoreLive>, mono: number): Phase {
  if (cp.device === 'watch') return { kind: 'watch', sessionId: r.live.sessionId, autoStart: false };
  if (r.phase === 'feedback') return { kind: 'feedback', ...endSummary(r.live, r.workout, mono) };
  return { kind: r.phase };
}

function startFrom(source: SessionSource, now: ClockAnchor): FlowStart {
  if (source.kind === 'free') return { workout: source.workout, phase: { kind: 'readiness' } };
  if (source.kind === 'plan') return { ...(source.day.workout ? { workout: source.day.workout } : {}), planDate: source.day.date, phase: { kind: 'readiness' } };
  const r = restoreLive(source.checkpoint, now);
  const phase = restoredPhase(source.checkpoint, r, now.mono);
  return { workout: r.workout, live: r.live, phase, ...(r.planDate ? { planDate: r.planDate } : {}), ...(r.readiness ? { readiness: r.readiness } : {}) };
}

const isOver = (state: TimedRuntime['state']) => state === 'ready' || state === 'completed' || state === 'stopped';

function useVoiceAvailable(): boolean {
  const { platform } = useAppState();
  const [voice, setVoice] = useState(true);
  useEffect(() => {
    let alive = true;
    platform.speechAvailable().then(
      (ok) => alive && setVoice(ok),
      () => alive && setVoice(false),
    );
    return () => {
      alive = false;
    };
  }, [platform]);
  return voice;
}

function useWatchConnected(): boolean {
  const { wear } = useAppState();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!wear) return undefined;
    let alive = true;
    wear.isWatchConnected().then(
      (ok) => alive && setConnected(ok),
      () => alive && setConnected(false),
    );
    return () => {
      alive = false;
    };
  }, [wear]);
  return connected;
}

function ReadinessStep({
  readiness,
  onWatch,
  onChange,
  onBegin,
  onBeginWatch,
  onClose,
}: Readonly<{
  readiness?: Readiness;
  /** Offered only when a watch is connected and the workout fits the watch protocol. */
  onWatch: boolean;
  onChange: (r: Readiness) => void;
  onBegin: (light: boolean) => void;
  onBeginWatch: () => Promise<boolean>;
  onClose: () => void;
}>) {
  const { t } = useI18n();
  const voice = useVoiceAvailable();
  const watch = useWatchConnected() && onWatch;
  const [watchFailed, setWatchFailed] = useState(false);
  const action = readiness ? readinessAction(readiness) : undefined;
  const beginWatch = () =>
    onBeginWatch().then(
      (ok) => setWatchFailed(!ok),
      () => setWatchFailed(true),
    );
  return (
    <Screen underHeader>
      <Title>{t('readiness.question')}</Title>
      {!voice && <Banner>{t('cues.noVoice')}</Banner>}
      <ChoiceList
        options={(['normal', 'tired', 'pain', 'unwell'] as const).map((v) => ({ value: v, label: t(`readiness.${v}`) }))}
        selected={readiness ? [readiness] : []}
        onToggle={onChange}
      />
      {action?.action === 'proceed' && <Button label={t('session.start')} onPress={() => onBegin(false)} />}
      {action?.action === 'proceed' && watch && <Button variant="secondary" label={t('watch.start')} onPress={() => void beginWatch()} />}
      {watchFailed && <Banner>{t('watch.notReached')}</Banner>}
      {action?.action === 'proceed' && <TvBar />}
      {action?.action === 'offer_easier' && (
        <>
          <Body>{t('readiness.offerEasier')}</Body>
          <Row>
            <Button label={t('screens.session.easier')} onPress={() => onBegin(true)} />
            <Button variant="secondary" label={t('screens.session.rest')} onPress={onClose} />
          </Row>
        </>
      )}
      {action?.action === 'suggest_rest' && (
        <>
          <Banner>{t('readiness.suggestRest')}</Banner>
          <Button variant="secondary" label={t('screens.session.rest')} onPress={onClose} />
        </>
      )}
      {action?.action === 'stop' && (
        <>
          <Banner>{t('readiness.stop')}</Banner>
          <Body muted>{t('safety.emergency')}</Body>
          <Button variant="secondary" label={t('common.back')} onPress={onClose} />
        </>
      )}
    </Screen>
  );
}

/**
 * Runs one session. The live state is mirrored to a checkpoint at start, on every step/set change
 * and on pause/resume, so a killed process can continue or save what was done.
 */
export function SessionFlow({ source, onClose }: Readonly<{ source: SessionSource; onClose: () => void }>) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { profile, plan, platform, clock, sessions, wear } = app;
  const anchor = (): ClockAnchor => ({ mono: platform.monotonicNow(), utcMs: clock.nowUtcMs() });
  const [start] = useState(() => startFrom(source, anchor()));
  const [phase, setPhase] = useState<Phase>(start.phase);
  const [workout, setWorkout] = useState<Workout | undefined>(start.workout);
  const [readiness, setReadiness] = useState<Readiness | undefined>(start.readiness);
  const live = useRef<LiveSession | undefined>(start.live);
  // Runtimes from a checkpoint seed only the first runner of their kind after a restore.
  const restored = useRef({ timed: start.live?.timed, strength: start.live?.strength });
  const closed = useRef(false);
  const warned = useRef(false);
  const watchRecordId = useRef<string | undefined>(undefined);
  const beginning = useRef(false);
  const engineSession = useEngineSession();
  const restoredRunner = start.phase.kind === 'warmup' || start.phase.kind === 'sets' || start.phase.kind === 'cooldown';
  const startEngine = engineSession.start;
  useEffect(() => {
    if (restoredRunner) void startEngine();
  }, [restoredRunner, startEngine]);
  useTvPresentation();
  if (!profile || !workout) return null;
  const tone = profile.commandTone;
  const engine = engineSession.engine;
  const notice = engineSession.refused ? t('engine.refused') : undefined;
  const runnerExtras = { ...(engine ? { engine } : {}), ...(notice ? { notice } : {}) };

  const context = (w: Workout): SessionContext => ({
    profileId: profile.id,
    timezone: clock.timezone(),
    workout: w,
    ...(start.planDate ? { planDate: start.planDate } : {}),
    ...(readiness ? { readiness } : {}),
  });

  const persist = (cpPhase: CheckpointPhase) => {
    const l = live.current;
    if (closed.current || !l) return;
    app.saveCheckpoint(toCheckpoint(l, context(workout), cpPhase, anchor())).catch(() => {
      if (warned.current) return;
      warned.current = true;
      Alert.alert(t('session.checkpointFailed'));
    });
  };

  const begin = async (light: boolean) => {
    if (beginning.current) return;
    beginning.current = true;
    const w = (light && lightVariant()) || workout;
    setWorkout(w);
    await engineSession.start();
    live.current = startLive(newId(), anchor());
    setPhase(w.mode === 'strength' ? { kind: 'warmup' } : { kind: 'sets' });
  };

  const nameOf = (id: string) => {
    const c = getExercise(id);
    return c ? localize(c.name, locale) : id;
  };

  const beginOnWatch = async (): Promise<boolean> => {
    if (!wear || beginning.current) return false;
    beginning.current = true;
    const now = anchor();
    const l = startLive(newId(), now);
    const message = toWatchPlan(l.sessionId, workout, (s) => watchStepTitle(s, t, nameOf));
    try {
      // Stored first, so a result that arrives after an app restart can still be saved with its plan.
      await app.saveCheckpoint({ ...toCheckpoint(l, context(workout), 'sets', now), device: 'watch' });
      if (!(await wear.sendPlan(message))) {
        await app.clearCheckpoint();
        return false;
      }
    } finally {
      beginning.current = false;
    }
    live.current = l;
    setPhase({ kind: 'watch', sessionId: l.sessionId, autoStart: true });
    return true;
  };

  const onWatchFinished = (record: SessionRecord) => {
    watchRecordId.current = record.sessionId;
    setPhase({ kind: 'feedback', stopped: record.state !== 'completed', workElapsed: unconfirmedWork(record) });
  };

  const lightVariant = (): Workout | undefined => {
    if (source.kind !== 'plan' || !plan) return undefined;
    const day = source.day;
    const res = buildWorkoutForDay({ ...day, intensity: 'light' }, profile, CATALOG, plan.progression, `${plan.seed}:${day.date}:light`, {
      ...DEFAULT_OPTIONS,
      lastLoads: effectiveLoads(plan, sessions),
    });
    return res.ok ? res.workout : undefined;
  };

  const toFeedback = () => {
    const l = live.current;
    if (!l) return;
    engineSession.stop();
    setPhase({ kind: 'feedback', ...endSummary(l, workout, platform.monotonicNow()) });
    persist('feedback');
  };

  const endStrength = () => {
    if (live.current) live.current = { ...live.current, endedMono: platform.monotonicNow() };
    toFeedback();
  };

  const timedCheckpoint = (cpPhase: CheckpointPhase) => (runtime: TimedRuntime, steps: TimedStep[]) => {
    if (!live.current || isOver(runtime.state)) return;
    live.current = { ...live.current, timed: { runtime, steps } };
    persist(cpPhase);
  };

  const onIntervalsEnd = (o: TimedOutcome) => {
    if (live.current) live.current = { ...live.current, timed: { runtime: o.runtime, steps: o.steps }, alarming: o.alarming };
    restored.current.timed = undefined;
    toFeedback();
  };

  const onFrameEnd = (o: TimedOutcome) => {
    const l = live.current;
    if (!l) return;
    const { timed: _finished, ...rest } = l;
    live.current = { ...rest, auxPausedMs: l.auxPausedMs + progressTimed(o.runtime, platform.monotonicNow()).pausedMs, alarming: l.alarming || o.alarming };
    restored.current.timed = undefined;
    if (phase.kind === 'warmup' && o.runtime.state === 'completed' && !o.alarming) {
      setPhase({ kind: 'sets' });
      persist('sets');
    } else endStrength();
  };

  const strengthCheckpoint = (runtime: StrengthRuntime, sets: SetStep[]) => {
    if (!live.current || isOver(runtime.state)) return;
    live.current = { ...live.current, strength: { runtime, sets } };
    persist('sets');
  };

  const onStrengthEnd = (o: StrengthOutcome) => {
    const l = live.current;
    if (l) live.current = { ...l, strength: { runtime: o.runtime, sets: o.sets }, alarming: l.alarming || o.alarming };
    restored.current.strength = undefined;
    if (o.runtime.state === 'completed' && !o.alarming) {
      setPhase({ kind: 'cooldown' });
      persist('cooldown');
    } else endStrength();
  };

  const save = async (feedback: Feedback, confirmedWork: number | undefined) => {
    const watched = sessions.find((s) => s.sessionId === watchRecordId.current);
    const l = live.current;
    let record: SessionRecord;
    if (watched) record = withWatchFeedback(watched, feedback, confirmedWork, clock.nowUtcMs());
    else if (l) {
      record = finishLive({
        live: l,
        workout,
        base: recordBase(l, context(workout), plan),
        now: anchor(),
        feedback,
        ...(confirmedWork === undefined ? {} : { confirmedWork }),
      });
    } else return;
    await app.saveSession(record);
    closed.current = true;
    await app.clearCheckpoint();
    if (record.template === 'FREE' || !plan) {
      setPhase({ kind: 'done', applied: false });
      return;
    }
    const proposal = decideAfterSession({ record, history: sessions, plan, profile, today: app.today() });
    const automatic = (proposal.action === 'step_back' || proposal.action === 'easy_return') && proposal.change !== undefined;
    if (automatic) await app.applyProposal(proposal);
    setPhase({ kind: 'done', proposal, applied: automatic });
  };

  switch (phase.kind) {
    case 'readiness':
      return (
        <ReadinessStep
          {...(readiness ? { readiness } : {})}
          onWatch={canRunOnWatch(workout)}
          onChange={setReadiness}
          onBegin={(light) => void begin(light)}
          onBeginWatch={beginOnWatch}
          onClose={onClose}
        />
      );
    case 'watch':
      return <WatchRunner sessionId={phase.sessionId} workout={workout} autoStart={phase.autoStart} onFinished={onWatchFinished} />;
    case 'warmup':
    case 'cooldown': {
      const all = timedSteps(workout);
      const firstSet = workout.steps.findIndex((s) => s.type === 'set');
      const part = phase.kind === 'warmup' ? all.filter((s) => workout.steps.indexOf(s) < firstSet) : all.filter((s) => workout.steps.indexOf(s) > firstSet);
      const initial = restored.current.timed;
      return (
        <TimedRunner
          key={phase.kind}
          steps={part}
          tone={tone}
          {...(initial ? { initial } : {})}
          {...runnerExtras}
          onCheckpoint={timedCheckpoint(phase.kind)}
          onEnd={onFrameEnd}
        />
      );
    }
    case 'sets': {
      if (workout.mode === 'strength') {
        const initial = restored.current.strength;
        return (
          <StrengthRunner
            sets={workout.steps.filter((s): s is SetStep => s.type === 'set')}
            tone={tone}
            {...(initial ? { initial } : {})}
            {...runnerExtras}
            onCheckpoint={strengthCheckpoint}
            onEnd={onStrengthEnd}
          />
        );
      }
      const roundsProp = workout.intervals ? { rounds: workout.intervals.rounds } : {};
      const initial = restored.current.timed;
      return (
        <TimedRunner
          steps={timedSteps(workout)}
          tone={tone}
          {...roundsProp}
          {...(initial ? { initial } : {})}
          {...runnerExtras}
          onSwap={swapToEasier}
          onCheckpoint={timedCheckpoint('sets')}
          onEnd={onIntervalsEnd}
        />
      );
    }
    case 'feedback':
      return (
        <FeedbackForm
          stopped={phase.stopped}
          alarming={live.current?.alarming ?? false}
          workElapsed={phase.workElapsed}
          onSave={(f, c) => void save(f, c)}
        />
      );
    case 'done': {
      const p = phase.proposal;
      return (
        <Screen underHeader>
          <Title>{t('feedback.saved')}</Title>
          {p && (
            <ProposalCard
              proposal={p}
              applied={phase.applied}
              onAccept={() => void app.applyProposal(p).then(() => setPhase({ kind: 'done', proposal: p, applied: true }))}
              onDecline={onClose}
            />
          )}
          <Button label={t('common.continue')} onPress={onClose} />
        </Screen>
      );
    }
  }
}
