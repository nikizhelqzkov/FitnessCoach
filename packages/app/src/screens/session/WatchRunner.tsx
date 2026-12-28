import { localize, type SessionRecord, type WatchCommandMessage, type WatchCommandName, type Workout } from '@fc/contracts';
import { getExercise } from '@fc/content';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { Banner, Body, Button, Row, Screen, Title } from '../../components/ui';
import { newId } from '../../domain/ids';
import { formatClock } from '../../domain/session';
import { isFinalState, toWatchPlan, trackWatchState, watchCommand, watchStepTitle, watchView, type WatchTrack } from '../../domain/watch';
import { useTicker } from '../../hooks';
import { useI18n } from '../../i18n';
import { useAppState } from '../../state';
import { colors, type } from '../../theme';

const RESEND_MS = 3_000;
const PLAN_SEQ = 1;

/**
 * Mirrors a session that runs on the watch. Commands keep their commandId when resent, so the watch
 * applies each one once; the final result is saved by the app-wide watch sync.
 */
export function WatchRunner({
  sessionId,
  workout,
  autoStart,
  onFinished,
}: Readonly<{ sessionId: string; workout: Workout; autoStart: boolean; onFinished: (record: SessionRecord) => void }>) {
  const { t, locale } = useI18n();
  const { wear, platform, sessions } = useAppState();
  const nameOf = useCallback((id: string) => {
    const c = getExercise(id);
    return c ? localize(c.name, locale) : id;
  }, [locale]);
  const plan = useMemo(() => toWatchPlan(sessionId, workout, (s) => watchStepTitle(s, t, nameOf)), [sessionId, workout, t, nameOf]);
  const [track, setTrack] = useState<WatchTrack>();
  const [pending, setPending] = useState<ReadonlyMap<string, WatchCommandMessage>>(new Map());
  const seq = useRef(PLAN_SEQ);

  const confirm = useCallback((commandId: string) => {
    setPending((prev) => {
      if (!prev.has(commandId)) return prev;
      const next = new Map(prev);
      next.delete(commandId);
      return next;
    });
  }, []);

  const send = useCallback(
    (name: WatchCommandName) => {
      if (!wear) return;
      seq.current += 1;
      const message = watchCommand(sessionId, seq.current, newId(), name);
      setPending((prev) => new Map(prev).set(message.commandId, message));
      void wear.sendCommand(message);
    },
    [wear, sessionId],
  );

  useEffect(() => {
    if (!wear) return undefined;
    return wear.onMessage((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.type === 'ack') confirm(m.ackCommandId);
      if (m.type !== 'state') return;
      setTrack((prev) => trackWatchState(prev, m, platform.monotonicNow()));
      if (m.ackCommandId) confirm(m.ackCommandId);
    });
  }, [wear, sessionId, platform, confirm]);

  const started = useRef(false);
  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    send('start');
  }, [autoStart, send]);

  const heard = track !== undefined;
  useEffect(() => {
    if (!wear || (pending.size === 0 && heard)) return undefined;
    const id = setInterval(() => {
      if (!heard) void wear.sendPlan(plan);
      pending.forEach((m) => void wear.sendCommand(m));
    }, RESEND_MS);
    return () => clearInterval(id);
  }, [wear, pending, heard, plan]);

  const record = sessions.find((s) => s.sessionId === sessionId);
  const finished = useRef(onFinished);
  finished.current = onFinished;
  useEffect(() => {
    if (record) finished.current(record);
  }, [record]);

  const state = track?.state.state;
  useTicker(500, state === 'running');
  const view = track ? watchView(plan, track, platform.monotonicNow()) : undefined;
  const final = track ? isFinalState(track.state) : false;

  const confirmEnd = () =>
    Alert.alert(t('session.stop'), t('session.stopConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('session.stop'), style: 'destructive', onPress: () => send('end') },
    ]);

  return (
    <Screen underHeader>
      <Title>{t('watch.title')}</Title>
      {!view && <Body muted>{t('watch.waiting')}</Body>}
      {view?.step && <Text style={styles.step}>{view.step.title}</Text>}
      {view?.remainingMs !== undefined && <Text style={styles.timer}>{formatClock(view.remainingMs)}</Text>}
      {view?.heartRateBpm !== undefined && <Body>{t('watch.heartRate', { bpm: view.heartRateBpm })}</Body>}
      {state === 'paused' && <Banner>{t('session.paused')}</Banner>}
      {final && <Body muted>{t('watch.saving')}</Body>}
      {pending.size > 0 && <Body muted>{t('watch.pending')}</Body>}
      {!final && (
        <>
          <Row>
            {state === 'paused' ? (
              <Button label={t('session.resume')} onPress={() => send('resume')} />
            ) : (
              <Button label={t('session.pause')} onPress={() => send('pause')} disabled={state !== 'running'} />
            )}
            <Button variant="secondary" label={t('session.skip')} onPress={() => send('skip')} disabled={!heard} />
          </Row>
          <Button variant="danger" label={t('session.stop')} onPress={confirmEnd} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { fontSize: type.heading, fontWeight: '700', color: colors.text, textAlign: 'center' },
  timer: { fontSize: type.timer, fontWeight: '800', color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
