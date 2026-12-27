import { localize, type CommandTone, type SessionRecord, type SetStep, type Technique } from '@fc/contracts';
import { getExercise } from '@fc/content';
import { createStrengthRuntime, reduceStrength, restStatus, type StrengthCommand, type StrengthRuntime } from '@fc/planner';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { ExerciseFigure } from '../../components/ExerciseFigure';
import { Chips } from '../../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen } from '../../components/ui';
import { formatClock } from '../../domain/session';
import { useTicker } from '../../hooks';
import { useI18n } from '../../i18n';
import { useAppState } from '../../state';
import { colors, spacing, touch, type } from '../../theme';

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
    if (done && done.type === 'set' && done.actualReps !== undefined) {
      return { reps: done.actualReps, ...(done.loadKg !== undefined ? { load: done.loadKg } : {}) };
    }
  }
  return undefined;
}

function Stepper({ label, value, onChange, step, min = 0 }: { label: string; value: number; onChange: (v: number) => void; step: number; min?: number }) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} −`} style={styles.stepperBtn} onPress={() => onChange(Math.max(min, value - step))}>
          <Text style={styles.stepperBtnText}>−</Text>
        </Pressable>
        <Text style={styles.stepperValue}>{value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} +`} style={styles.stepperBtn} onPress={() => onChange(value + step)}>
          <Text style={styles.stepperBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function StrengthRunner({ sets: initialSets, tone, onEnd }: { sets: SetStep[]; tone: CommandTone; onEnd: (o: StrengthOutcome) => void }) {
  const { t, locale } = useI18n();
  const { platform, sessions } = useAppState();
  const [sets, setSets] = useState(initialSets);
  const [rt, setRt] = useState<StrengthRuntime>(() => createStrengthRuntime(initialSets.map((s) => s.id)));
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
  useTicker(500, rt.phase === 'rest');

  const at = () => platform.monotonicNow();
  const send = useCallback((cmd: StrengthCommand) => setRt((r) => reduceStrength(r, cmd)), []);

  useEffect(() => {
    platform.keepAwake(true);
    send({ type: 'start', at: platform.monotonicNow() });
    return () => platform.keepAwake(false);
  }, [platform, send]);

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
  useEffect(() => {
    if (rt.phase === 'rest' && rest.ready && !restAnnounced.current) {
      restAnnounced.current = true;
      platform.beep('start');
      platform.vibrate(300);
      platform.speak(t(`cues.${tone}.restOver`));
    }
  });

  const finish = (type: 'finish' | 'stop', alarming = false) => {
    if (ended.current) return;
    ended.current = true;
    const done = reduceStrength(rt, { type, at: at() });
    setRt(done);
    onEnd({ runtime: done, sets, alarming });
  };

  useEffect(() => {
    if (!currentId && rt.phase === 'rest' && rt.state === 'running') {
      platform.speak(t(`cues.${tone}.finished`));
      finish('finish');
    }
  });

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
      </Screen>
    );
  }

  const addSet = () => {
    const id = `${current.id}+${Date.now().toString(36)}`;
    setSets((s) => [...s, { ...current, id, setIndex: current.setCount + 1, setCount: current.setCount + 1 }]);
    send({ type: 'add_set', at: at(), newSetId: id });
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
          <ExerciseFigure media={card.media} size={160} label={name} />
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
  stepper: { flex: 1, gap: spacing.xs },
  stepperLabel: { fontSize: type.small, color: colors.textMuted },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  stepperBtn: {
    minWidth: touch.minHeight,
    minHeight: touch.minHeight,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: { fontSize: type.title, color: colors.primary, fontWeight: '700' },
  stepperValue: { fontSize: type.title, fontWeight: '800', color: colors.text, minWidth: 56, textAlign: 'center' },
});
