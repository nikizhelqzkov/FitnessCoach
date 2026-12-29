import { localize, type CommandTone, type SessionRecord, type SetStep, type Technique } from '@fc/contracts';
import { getExercise } from '@fc/content';
import { createStrengthRuntime, reduceStrength, restStatus, type StrengthCommand, type StrengthRuntime } from '@fc/planner';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { ExerciseDemo } from '../../components/ExerciseDemo';
import { Chips, Stepper } from '../../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen } from '../../components/ui';
import { formatClock } from '../../domain/session';
import { restTimeline, type SessionEngine } from '../../domain/sessionEngine';
import { useTicker } from '../../hooks';
import { useI18n } from '../../i18n';
import { useAppState } from '../../state';
import { colors, type } from '../../theme';

export interface StrengthOutcome {
  runtime: StrengthRuntime;
  sets: SetStep[];
  alarming: boolean;
}

const LOAD_STEP = 0.5;

function previousSet(history: readonly SessionRecord[], step: SetStep): { reps: number; load?: number } | undefined {
  const ordered = [...history].sort((a, b) => (a.endedAtUtc ?? a.updatedAtUtc).localeCompare(b.endedAtUtc ?? b.updatedAtUtc));
  for (let i = ordered.length - 1; i >= 0; i--) {
    const r = ordered[i] as SessionRecord;
    const done = [...r.steps]
      .reverse()
      .find((s) => s.type === 'set' && s.exerciseId === step.exerciseId && s.setType === 'working' && s.completion === 'completed');
    if (done?.type === 'set' && done.actualReps !== undefined) {
      return { reps: done.actualReps, ...(done.loadKg !== undefined ? { load: done.loadKg } : {}) };
    }
  }
  return undefined;
}

/** The extra set follows the last set of the current exercise; that whole block becomes "of N + 1". */
function withExtraSet(sets: readonly SetStep[], order: readonly string[], index: number, stamp: string) {
  const byId = new Map(sets.map((s) => [s.id, s]));
  const current = byId.get(order[index] ?? '');
  if (!current) return undefined;
  const inBlock = (id: string | undefined) => {
    const s = id === undefined ? undefined : byId.get(id);
    return s?.exerciseId === current.exerciseId && s.setType === current.setType;
  };
  let first = index;
  while (inBlock(order[first - 1])) first--;
  let last = index;
  while (inBlock(order[last + 1])) last++;
  const block = new Set(order.slice(first, last + 1));
  const tail = byId.get(order[last] ?? '') ?? current;
  const total = block.size + 1;
  const extra: SetStep = { ...tail, id: `${tail.id}+${stamp}`, setIndex: total, setCount: total };
  return { extra, afterSetId: tail.id, sets: [...sets.map((s) => (block.has(s.id) ? { ...s, setCount: total } : s)), extra] };
}

export function StrengthRunner({
  sets: initialSets,
  tone,
  initial,
  engine,
  notice,
  onCheckpoint,
  onEnd,
}: Readonly<{
  sets: SetStep[];
  tone: CommandTone;
  /** A restored runtime (paused) and the sets as they were, including added ones. */
  initial?: { runtime: StrengthRuntime; sets: SetStep[] };
  /** While set, the foreground service signals the end of a rest and the screen stays silent. */
  engine?: SessionEngine;
  notice?: string;
  /** Called on every command: start, set done/skipped, rest, added set, pause/resume. */
  onCheckpoint?: (runtime: StrengthRuntime, sets: SetStep[]) => void;
  onEnd: (o: StrengthOutcome) => void;
}>) {
  const { t, locale } = useI18n();
  const { platform, sessions } = useAppState();
  const [sets, setSets] = useState(initial?.sets ?? initialSets);
  const [rt, setRt] = useState<StrengthRuntime>(() => initial?.runtime ?? createStrengthRuntime(initialSets.map((s) => s.id)));
  const byId = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const currentId = rt.setIds[rt.index];
  const current = currentId ? byId.get(currentId) : undefined;
  const prev = current ? previousSet(sessions, current) : undefined;
  const [reps, setReps] = useState(0);
  const [load, setLoad] = useState(0);
  const [rir, setRir] = useState<number | undefined>();
  const [technique, setTechnique] = useState<Technique | undefined>();
  const restAnnounced = useRef(false);
  const ended = useRef(false);
  const checkpoint = useRef(onCheckpoint);
  checkpoint.current = onCheckpoint;
  useTicker(500, rt.phase === 'rest');

  const at = () => platform.monotonicNow();
  const send = useCallback((cmd: StrengthCommand) => setRt((r) => reduceStrength(r, cmd)), []);
  const nameOf = useCallback((id: string) => {
    const c = getExercise(id);
    return c ? localize(c.name, locale) : id;
  }, [locale]);

  useEffect(() => {
    platform.keepAwake(true);
    send({ type: 'start', at: platform.monotonicNow() });
    return () => platform.keepAwake(false);
  }, [platform, send]);

  useEffect(() => {
    checkpoint.current?.(rt, sets);
  }, [rt, sets]);

  useEffect(() => {
    if (!current || rt.phase !== 'work') return;
    setReps(prev?.reps ?? current.targetRepMin);
    setLoad(current.suggestedLoadKg ?? prev?.load ?? 0);
    setRir(undefined);
    setTechnique(undefined);
    restAnnounced.current = false;
    const card = getExercise(current.exerciseId);
    if (card) platform.speak(localize(card.name, locale));
  }, [currentId, rt.phase]);

  const rest = restStatus(rt, at());
  const currentName = current ? nameOf(current.exerciseId) : '';
  const setCaption = current ? `${currentName} · ${t('session.setOf', { current: current.setIndex, total: current.setCount })}` : '';
  // Runs before the readiness check below, so even an immediately finished rest is left to the engine.
  useEffect(() => {
    if (!engine || rt.state === 'ready') return;
    if (rt.state !== 'running') engine.setIdle(t('session.paused'), true);
    else if (rt.phase === 'rest' && rt.restStartedAt !== null && !restAnnounced.current) {
      const title = currentName ? `${t('session.restTimer')} · ${currentName}` : t('session.restTimer');
      engine.setTimeline(restTimeline(rt.restTargetMs + rt.restExtraMs, title, tone, t), { running: true, activeMs: 0, at: rt.restStartedAt });
    } else engine.setIdle(rt.phase === 'rest' ? t('session.restReady') : setCaption, false);
  }, [engine, rt, currentName, setCaption, tone, t]);

  useEffect(() => {
    if (rt.phase === 'rest' && rest.ready && !restAnnounced.current) {
      restAnnounced.current = true;
      if (engine) return;
      platform.beep('start');
      platform.vibrate(300);
      platform.speak(t(`cues.${tone}.restOver`));
    }
  });

  const finishRef = useRef<(type: 'finish' | 'stop') => void>(() => undefined);
  useEffect(() => {
    if (!engine) return undefined;
    return engine.onAction((a) => {
      if (a.action === 'stop') finishRef.current('stop');
      else send({ type: a.action, at: a.at });
    });
  }, [engine, send]);

  const finish = (type: 'finish' | 'stop', alarming = false) => {
    if (ended.current) return;
    ended.current = true;
    const done = reduceStrength(rt, { type, at: at() });
    setRt(done);
    onEnd({ runtime: done, sets, alarming });
  };
  finishRef.current = finish;

  useEffect(() => {
    if (!currentId && rt.phase === 'rest' && rt.state === 'running') {
      platform.speak(t(`cues.${tone}.finished`));
      finish('finish');
    }
  });

  if (rt.state === 'paused') {
    return (
      <Screen underHeader>
        <Banner>{t('session.paused')}</Banner>
        <Body muted>{t('session.resumePaused')}</Body>
        <Button label={t('session.resume')} onPress={() => send({ type: 'resume', at: at() })} />
        <Button variant="danger" label={t('session.stop')} onPress={() => finish('stop')} />
      </Screen>
    );
  }

  if (!current) return null;
  const card = getExercise(current.exerciseId);
  const name = card ? localize(card.name, locale) : current.exerciseId;
  const loadable = current.loadBasis !== 'bodyweight' && current.loadBasis !== 'band';

  if (rt.phase === 'rest') {
    return (
      <Screen underHeader>
        <Text style={styles.kind}>{t('session.restTimer')}</Text>
        <Text style={styles.timer}>{formatClock(rest.ready ? rest.elapsedMs : rest.remainingMs)}</Text>
        {rest.ready && <Banner>{t('session.restReady')}</Banner>}
        <Body>{t('session.next', { name })}</Body>
        <Row>
          <Button label={t('session.nextSet')} onPress={() => send({ type: 'next_set', at: at() })} />
          <Button variant="secondary" label={t('session.extendRest')} onPress={() => send({ type: 'extend_rest', at: at(), ms: 30_000 })} />
        </Row>
        <Button variant="danger" label={t('session.stop')} onPress={() => finish('stop')} />
        {notice ? <Body muted>{notice}</Body> : null}
      </Screen>
    );
  }

  const addSet = () => {
    const added = withExtraSet(sets, rt.setIds, rt.index, Date.now().toString(36));
    if (!added) return;
    setSets(added.sets);
    send({ type: 'add_set', at: at(), newSetId: added.extra.id, afterSetId: added.afterSetId });
  };

  return (
    <Screen underHeader>
      <Heading>{name}</Heading>
      <Body>
        {t('session.setOf', { current: current.setIndex, total: current.setCount })} · {t('session.target', { min: current.targetRepMin, max: current.targetRepMax })}
        {current.perSide ? ` ${t('session.perSide')}` : ''}
        {current.setType === 'warmup' ? ` · ${t('stepKinds.warmup')}` : ''}
      </Body>
      {prev && <Body muted>{t('session.previousSet', { reps: prev.reps, load: prev.load !== undefined ? t('common.kg', { value: prev.load }) : '–' })}</Body>}
      {card && (
        <Card style={styles.figureCard}>
          <ExerciseDemo card={card} size={160} />
        </Card>
      )}
      <Row>
        <Stepper label={t('session.reps')} value={reps} step={1} onChange={setReps} />
        {loadable && <Stepper label={t('session.load')} value={load} step={LOAD_STEP} onChange={setLoad} />}
      </Row>
      <Body>{t('session.rir')}</Body>
      <Chips options={[0, 1, 2, 3, 4].map((v) => ({ value: v, label: v === 4 ? '4+' : String(v) }))} value={rir} onChange={setRir} />
      <Body>{t('session.technique')}</Body>
      <Chips options={(['good', 'ok', 'poor'] as const).map((v) => ({ value: v, label: t(`feedback.technique.${v}`) }))} value={technique} onChange={setTechnique} />
      <Button
        label={t('session.completeSet')}
        onPress={() =>
          send({
            type: 'complete_set',
            at: at(),
            restTargetSec: current.restTargetSec,
            result: {
              actualReps: reps,
              ...(loadable ? { loadKg: load } : {}),
              ...(rir !== undefined ? { repsInReserve: rir } : {}),
              ...(technique ? { technique } : {}),
            },
          })
        }
      />
      <Row>
        <Button variant="secondary" label={t('session.skip')} onPress={() => send({ type: 'skip_set', at: at(), restTargetSec: 0 })} />
        <Button variant="secondary" label={t('session.addSet')} onPress={addSet} />
      </Row>
      <Row>
        <Button
          variant="danger"
          label={t('session.stop')}
          onPress={() =>
            Alert.alert(t('session.stop'), t('session.stopConfirm'), [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('session.stop'), style: 'destructive', onPress: () => finish('stop') },
            ])
          }
        />
        <Button
          variant="danger"
          label={t('session.alarming')}
          onPress={() => {
            finish('stop', true);
            Alert.alert(t('session.alarmingTitle'), t('safety.emergency'));
          }}
        />
      </Row>
    </Screen>
  );
}

const styles = StyleSheet.create({
  kind: { fontSize: type.heading, fontWeight: '700', color: colors.textMuted, textAlign: 'center' },
  timer: { fontSize: type.timer, fontWeight: '800', color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
  figureCard: { alignItems: 'center' },
});
