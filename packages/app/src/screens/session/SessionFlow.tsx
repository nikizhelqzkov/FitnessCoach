import {
  localize,
  type Discomfort,
  type Feedback,
  type PlanDay,
  type Readiness,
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
  createSessionRecord,
  createStrengthRuntime,
  DEFAULT_OPTIONS,
  finalizeStrengthSession,
  finalizeTimedSession,
  lastLoadsFrom,
  progressTimed,
  readinessAction,
  reduceStrength,
  strengthElapsed,
} from '@fc/planner';
import React, { useEffect, useRef, useState } from 'react';
import { ChoiceList, Chips } from '../../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen, Title } from '../../components/ui';
import { decideAfterSession, type Proposal } from '../../domain/adaptation';
import { newId } from '../../domain/ids';
import { elapsedWorkCount, timedSteps } from '../../domain/session';
import { useI18n } from '../../i18n';
import { useAppState } from '../../state';
import { StrengthRunner, type StrengthOutcome } from './StrengthRunner';
import { TimedRunner, type TimedOutcome } from './TimedRunner';

type Phase =
  | { kind: 'readiness' }
  | { kind: 'warmup' }
  | { kind: 'sets' }
  | { kind: 'cooldown' }
  | { kind: 'feedback'; record: SessionRecord; workElapsed: number; alarming: boolean }
  | { kind: 'done'; proposal: Proposal; applied: boolean };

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

export function SessionFlow({ day, onClose }: Readonly<{ day: PlanDay; onClose: () => void }>) {
  const { t, locale } = useI18n();
  const { profile, plan, platform, clock, sessions, saveSession, applyProposal, today } = useAppState();
  const [phase, setPhase] = useState<Phase>({ kind: 'readiness' });
  const [workout, setWorkout] = useState<Workout | undefined>(day.workout);
  const [readiness, setReadiness] = useState<Readiness>();
  const startUtc = useRef(0);
  const startMono = useRef(0);
  const timedOutcome = useRef<TimedOutcome>(undefined);
  const strengthOutcome = useRef<StrengthOutcome>(undefined);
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
  if (!profile || !plan || !workout) return null;
  const tone = profile.commandTone;

  const begin = (w: Workout) => {
    setWorkout(w);
    startUtc.current = clock.nowUtcMs();
    startMono.current = platform.monotonicNow();
    setPhase(w.mode === 'strength' ? { kind: 'warmup' } : { kind: 'sets' });
  };

  const lightWorkout = (): Workout | undefined => {
    const res = buildWorkoutForDay({ ...day, intensity: 'light' }, profile, CATALOG, plan.progression, `${plan.seed}:${day.date}:light`, {
      ...DEFAULT_OPTIONS,
      lastLoads: lastLoadsFrom(sessions),
    });
    return res.ok ? res.workout : undefined;
  };

  const baseRecord = (w: Workout) => ({
    ...createSessionRecord({
      sessionId: newId(),
      profileId: profile.id,
      workout: w,
      timezone: clock.timezone(),
      sourceDevice: 'phone',
      nowUtcMs: startUtc.current,
      plan: { id: plan.id, revision: plan.revision, date: day.date },
      versionOf: (id) => getExercise(id)?.version ?? 1,
    }),
    ...(readiness ? { readiness } : {}),
  });

  const onTimedEnd = (o: TimedOutcome) => {
    const w = { ...workout, steps: o.steps };
    const record = baseRecord(w);
    const p = progressTimed(o.runtime, platform.monotonicNow());
    setPhase({
      kind: 'feedback',
      record: { ...record, steps: record.steps, state: o.runtime.state === 'completed' ? 'completed' : 'stopped' },
      workElapsed: elapsedWorkCount(o.steps, p.activeMs),
      alarming: o.alarming,
    });
    timedOutcome.current = o;
  };

  const onStrengthEnd = (o: StrengthOutcome) => {
    strengthOutcome.current = o;
    if (o.runtime.state === 'completed' && !o.alarming) setPhase({ kind: 'cooldown' });
    else finishStrength();
  };

  const finishStrength = () => {
    const o = strengthOutcome.current;
    const record = baseRecord(workout);
    setPhase({
      kind: 'feedback',
      record: { ...record, state: o?.runtime.state === 'completed' ? 'completed' : 'stopped' },
      workElapsed: 0,
      alarming: o?.alarming ?? false,
    });
  };

  const save = async (feedback: Feedback, confirmedWork: number | undefined) => {
    if (phase.kind !== 'feedback') return;
    const nowUtc = clock.nowUtcMs();
    const nowMono = platform.monotonicNow();
    let record: SessionRecord;
    if (timedOutcome.current) {
      record = finalizeTimedSession(phase.record, timedOutcome.current.runtime, nowMono, nowUtc, startUtc.current, {
        ...(confirmedWork !== undefined ? { confirmedWorkCount: confirmedWork } : {}),
      }, feedback);
    } else {
      const o = strengthOutcome.current;
      const setIds = workout.steps.filter((s) => s.type === 'set').map((s) => s.id);
      const rt = o?.runtime ?? reduceStrength(createStrengthRuntime(setIds), { type: 'stop', at: nowMono });
      const extra = (o?.sets ?? []).filter((s) => !phase.record.steps.some((r) => r.id === s.id));
      const extraSteps = baseRecord({ ...workout, steps: extra }).steps;
      const paused = strengthElapsed(rt, nowMono).pausedMs;
      record = finalizeStrengthSession(
        phase.record,
        rt,
        { elapsedMs: nowMono - startMono.current, pausedMs: paused },
        nowUtc,
        startUtc.current,
        extraSteps,
        feedback,
      );
    }
    await saveSession(record);
    const proposal = decideAfterSession({ record, history: sessions, plan, profile, today: today() });
    const automatic = (proposal.action === 'step_back' || proposal.action === 'easy_return') && proposal.change !== undefined;
    if (automatic) await applyProposal(proposal);
    setPhase({ kind: 'done', proposal, applied: automatic });
  };

  switch (phase.kind) {
    case 'readiness': {
      const action = readiness ? readinessAction(readiness) : undefined;
      return (
        <Screen underHeader>
          <Title>{t('readiness.question')}</Title>
          {!voice && <Banner>{t('cues.noVoice')}</Banner>}
          <ChoiceList
            options={(['normal', 'tired', 'pain', 'unwell'] as const).map((v) => ({ value: v, label: t(`readiness.${v}`) }))}
            selected={readiness ? [readiness] : []}
            onToggle={setReadiness}
          />
          {action?.action === 'proceed' && <Button label={t('session.start')} onPress={() => begin(workout)} />}
          {action?.action === 'offer_easier' && (
            <>
              <Body>{t('readiness.offerEasier')}</Body>
              <Row>
                <Button label={t('screens.session.easier')} onPress={() => begin(lightWorkout() ?? workout)} />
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
    case 'warmup':
    case 'cooldown': {
      const all = timedSteps(workout);
      const firstSet = workout.steps.findIndex((s) => s.type === 'set');
      const part = phase.kind === 'warmup' ? all.filter((s) => workout.steps.indexOf(s) < firstSet) : all.filter((s) => workout.steps.indexOf(s) > firstSet);
      return (
        <TimedRunner
          key={phase.kind}
          steps={part}
          tone={tone}
          onEnd={(o) => {
            if (phase.kind === 'warmup' && o.runtime.state === 'completed') setPhase({ kind: 'sets' });
            else finishStrength();
          }}
        />
      );
    }
    case 'sets': {
      if (workout.mode === 'strength') {
        return <StrengthRunner sets={workout.steps.filter((s): s is SetStep => s.type === 'set')} tone={tone} onEnd={onStrengthEnd} />;
      }
      const roundsProp = workout.intervals ? { rounds: workout.intervals.rounds } : {};
      return (
        <TimedRunner
          steps={timedSteps(workout)}
          tone={tone}
          {...roundsProp}
          onSwap={(i) => swapToEasier(timedSteps(workout), i)}
          onEnd={onTimedEnd}
        />
      );
    }
    case 'feedback':
      return (
        <FeedbackForm
          stopped={phase.record.state === 'stopped'}
          alarming={phase.alarming}
          workElapsed={phase.workElapsed}
          onSave={(f, c) => void save(f, c)}
        />
      );
    case 'done': {
      const p = phase.proposal;
      const patternLabel = p.change?.kind === 'level' ? t(`patterns.${p.change.pattern}`) : '';
      return (
        <Screen underHeader>
          <Title>{t('feedback.saved')}</Title>
          <Card>
            <Heading>{t('feedback.proposal')}</Heading>
            <Body>{t(`reasons.${p.reasonCode}`)}</Body>
            {p.change?.kind === 'work_rest' && <Body>{`${p.change.fromWorkSec}/${60 - p.change.fromWorkSec} → ${p.change.toWorkSec}/${60 - p.change.toWorkSec}`}</Body>}
            {p.change?.kind === 'level' && <Body>{`${patternLabel}: ${p.change.fromLevel} → ${p.change.toLevel}`}</Body>}
            {p.change?.kind === 'load' && (
              <Body>{`${localize(getExercise(p.change.exerciseId)?.name ?? { bg: p.change.exerciseId }, locale)}: ${p.change.fromKg} → ${p.change.toKg} kg`}</Body>
            )}
            {p.requiresConfirmation && !phase.applied && (
              <Row>
                <Button
                  label={t('feedback.accept')}
                  onPress={() => void applyProposal(p).then(() => setPhase({ kind: 'done', proposal: p, applied: true }))}
                />
                <Button variant="secondary" label={t('feedback.decline')} onPress={onClose} />
              </Row>
            )}
          </Card>
          <Button label={t('common.continue')} onPress={onClose} />
        </Screen>
      );
    }
  }
}
