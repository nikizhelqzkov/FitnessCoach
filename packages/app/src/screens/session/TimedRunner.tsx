import { localize, type CommandTone, type TimedStep } from '@fc/contracts';
import { getExercise } from '@fc/content';
import { createTimedRuntime, cuesBetween, progressTimed, reduceTimed, type TimedCommand, type TimedRuntime } from '@fc/planner';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ExerciseDemo } from '../../components/ExerciseDemo';
import { ExerciseGuide } from '../../components/ExerciseGuide';
import { MusicBar } from '../../components/MusicBar';
import { ProgressRing } from '../../components/ProgressRing';
import { TvBar } from '../../components/TvBar';
import { Banner, Body, Button, Card, Pill, Row, Screen } from '../../components/ui';
import { cuePhrase, exerciseGuide, formatClock } from '../../domain/session';
import { timedTimeline, type EngineStatus, type SessionEngine } from '../../domain/sessionEngine';
import { useTicker } from '../../hooks';
import { useI18n } from '../../i18n';
import { useAppState, useDemoMedia, useVoiceGuide } from '../../state';
import { colors, phaseColors, radius, spacing, type } from '../../theme';
import { usePublishTv } from '../../tv';

const RING = 236;

export interface TimedOutcome {
  runtime: TimedRuntime;
  steps: TimedStep[];
  alarming: boolean;
}

function engineStatus(rt: TimedRuntime, now: number): EngineStatus {
  return { running: rt.state === 'running', activeMs: progressTimed(rt, now).activeMs, at: now };
}

export function TimedRunner({
  steps,
  tone,
  rounds,
  initial,
  engine,
  notice,
  onSwap,
  onCheckpoint,
  onEnd,
}: Readonly<{
  steps: TimedStep[];
  tone: CommandTone;
  rounds?: number;
  /** A restored runtime (paused) and the steps as they were, including swaps. */
  initial?: { runtime: TimedRuntime; steps: TimedStep[] };
  /** While set, the foreground service plays the cues and the screen stays silent. */
  engine?: SessionEngine;
  notice?: string;
  onSwap?: (steps: TimedStep[], stepIndex: number) => TimedStep[] | undefined;
  /** Called at start, at every step change and on every command (pause, resume, skip, swap). */
  onCheckpoint?: (runtime: TimedRuntime, steps: TimedStep[]) => void;
  onEnd: (outcome: TimedOutcome) => void;
}>) {
  const { t, locale } = useI18n();
  const { platform } = useAppState();
  const [current, setCurrent] = useState(initial?.steps ?? steps);
  const durations = useMemo(() => current.map((s) => s.durationMs), [current]);
  const [rt, setRt] = useState<TimedRuntime>(() => initial?.runtime ?? createTimedRuntime(durations));
  const lastActive = useRef(0);
  const lastStep = useRef(-1);
  const ended = useRef(false);
  const checkpoint = useRef(onCheckpoint);
  checkpoint.current = onCheckpoint;
  const nameOf = useCallback((id: string) => {
    const c = getExercise(id);
    return c ? localize(c.name, locale) : id;
  }, [locale]);
  const voiceGuide = useVoiceGuide();
  const describe = useMemo(() => {
    if (voiceGuide !== 'full') return undefined;
    return (id: string) => {
      const c = getExercise(id);
      return c ? exerciseGuide(c, locale) : '';
    };
  }, [voiceGuide, locale]);
  // Bumped by "back" so the engine gets a fresh timeline and announces the step again.
  const [rewinds, setRewinds] = useState(0);

  const running = rt.state === 'running';
  useTicker(200, running || rt.state === 'paused');
  const now = platform.monotonicNow();
  const p = progressTimed(rt, now);
  const step = current[p.stepIndex];

  const dispatch = useCallback(
    (type: TimedCommand['type']) => setRt((prev) => reduceTimed(prev, { type, at: platform.monotonicNow() })),
    [platform],
  );

  useEffect(() => {
    platform.keepAwake(true);
    setRt((prev) => reduceTimed(prev, { type: 'start', at: platform.monotonicNow() }));
    return () => platform.keepAwake(false);
  }, [platform]);

  useEffect(() => {
    checkpoint.current?.(rt, current);
  }, [rt, p.stepIndex, current]);

  const rtRef = useRef(rt);
  rtRef.current = rt;
  useEffect(() => {
    if (!engine) return;
    const at = platform.monotonicNow();
    engine.setTimeline(timedTimeline(current, tone, t, nameOf, lastStep.current, describe), engineStatus(rtRef.current, at));
  }, [engine, current, tone, t, nameOf, platform, describe, rewinds]);

  useEffect(() => {
    engine?.setStatus(engineStatus(rt, platform.monotonicNow()));
  }, [engine, rt, platform]);

  const stopRef = useRef<(alarming: boolean) => void>(() => undefined);
  useEffect(() => {
    if (!engine) return undefined;
    return engine.onAction((a) => {
      if (a.action === 'stop') stopRef.current(false);
      else setRt((prev) => reduceTimed(prev, { type: a.action, at: a.at }));
    });
  }, [engine]);

  useEffect(() => {
    if (!running) return;
    const cues = engine ? [] : cuesBetween(durations, lastActive.current, p.activeMs);
    for (const cue of cues) {
      if (cue.type === 'countdown') platform.beep('countdown');
      if (cue.type === 'finished') platform.beep('finish');
    }
    lastActive.current = p.activeMs;
    if (p.stepIndex !== lastStep.current && !p.finished) {
      lastStep.current = p.stepIndex;
      if (!engine) {
        platform.beep('start');
        platform.vibrate(150);
        platform.speak(cuePhrase(step, tone, t, nameOf, describe, current[p.stepIndex - 1]));
      }
    }
    if (p.finished && !ended.current) {
      ended.current = true;
      if (!engine) platform.speak(cuePhrase(undefined, tone, t, nameOf));
      const done = reduceTimed(rt, { type: 'complete', at: now });
      setRt(done);
      onEnd({ runtime: done, steps: current, alarming: false });
    }
  });

  const stop = (alarming: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const stopped = reduceTimed(rt, { type: 'stop', at: platform.monotonicNow() });
    setRt(stopped);
    onEnd({ runtime: stopped, steps: current, alarming });
  };
  stopRef.current = stop;

  const confirmStop = () =>
    Alert.alert(t('session.stop'), t('session.stopConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('session.stop'), style: 'destructive', onPress: () => stop(false) },
    ]);

  const alarming = () => {
    stop(true);
    Alert.alert(t('session.alarmingTitle'), t('safety.emergency'));
  };

  const back = () => {
    lastStep.current = -1;
    dispatch('back');
    setRewinds((n) => n + 1);
  };

  const card = step?.exerciseId ? getExercise(step.exerciseId) : undefined;
  const next = step?.nextExerciseId ? getExercise(step.nextExerciseId) : undefined;
  const isRest = step?.kind === 'rest';
  const tint = phaseColors[step?.kind ?? 'work'];
  const clock = formatClock(p.stepRemainingMs);
  const stepProgress = step && step.durationMs > 0 ? 1 - p.stepRemainingMs / step.durationMs : 0;
  const roundLine = step?.round && rounds ? t('session.round', { current: step.round, total: rounds }) : undefined;
  const demo = useDemoMedia();
  usePublishTv({
    locale,
    phase: step?.kind ?? 'work',
    clock,
    progress: stepProgress,
    exerciseId: step?.exerciseId,
    nextExerciseId: step?.nextExerciseId,
    caption: roundLine,
    demo,
    moving: running && !isRest,
    paused: rt.state === 'paused',
  });
  return (
    <Screen underHeader>
      <View style={[styles.hero, { backgroundColor: tint.soft }]}>
        {step && <Pill color={tint.strong}>{t(`stepKinds.${step.kind}`)}</Pill>}
        <ProgressRing size={RING} progress={stepProgress} color={tint.strong}>
          <Text style={styles.timer} accessibilityRole="timer" accessibilityLabel={clock}>
            {clock}
          </Text>
        </ProgressRing>
        {card && (
          <View style={styles.figure}>
            <ExerciseDemo card={card} size={180} animated={running && !isRest} />
            <Text style={styles.name}>{localize(card.name, locale)}</Text>
          </View>
        )}
        {roundLine ? <Body muted>{roundLine}</Body> : null}
      </View>
      {rt.state === 'paused' && <Banner>{t('session.paused')}</Banner>}
      {rt.state === 'paused' && initial && rt.seq === initial.runtime.seq && <Body muted>{t('session.resumePaused')}</Body>}
      {isRest && next ? (
        <Card>
          <Text style={styles.upNext}>{t('session.upNext')}</Text>
          <View style={styles.figure}>
            <ExerciseDemo card={next} size={160} animated={running} />
            <Text style={styles.name}>{localize(next.name, locale)}</Text>
          </View>
          <ExerciseGuide card={next} mistakes={false} />
        </Card>
      ) : (
        next && <Body>{t('session.next', { name: localize(next.name, locale) })}</Body>
      )}
      <View style={styles.bar}>
        <View style={[styles.barFill, { backgroundColor: tint.strong, width: `${Math.round((p.activeMs / rt.totalMs) * 100)}%` }]} />
      </View>
      <Row>
        {running ? (
          <Button label={t('session.pause')} onPress={() => dispatch('pause')} />
        ) : (
          <Button label={t('session.resume')} onPress={() => dispatch('resume')} disabled={rt.state !== 'paused'} />
        )}
        <Button variant="secondary" label={t('session.back')} onPress={back} />
        <Button variant="secondary" label={t('session.skip')} onPress={() => dispatch('skip')} />
        {onSwap && card?.easierId ? (
          <Button
            variant="secondary"
            label={t('session.swap')}
            onPress={() => {
              const swapped = onSwap(current, p.stepIndex);
              if (swapped) setCurrent(swapped);
            }}
          />
        ) : null}
      </Row>
      <Row>
        <Button variant="danger" label={t('session.stop')} onPress={confirmStop} />
        <Button variant="danger" label={t('session.alarming')} onPress={alarming} />
      </Row>
      <MusicBar />
      <TvBar />
      {card && (
        <Card>
          <ExerciseGuide card={card} />
        </Card>
      )}
      <Body muted>{t('session.keepAwake')}</Body>
      {notice ? <Body muted>{notice}</Body> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.m, padding: spacing.m, gap: spacing.m, alignItems: 'center' },
  timer: { fontSize: type.ringTimer, fontWeight: '800', color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
  figure: { alignItems: 'center', gap: spacing.s },
  name: { fontSize: type.heading, fontWeight: '700', color: colors.text, textAlign: 'center' },
  upNext: { fontSize: type.small, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1 },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 10 },
});
