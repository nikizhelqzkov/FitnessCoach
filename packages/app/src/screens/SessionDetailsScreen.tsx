import { localize, type SessionRecord, type SetSessionStep } from '@fc/contracts';
import { getExercise } from '@fc/content';
import { editSavedSet, strengthReport } from '@fc/planner';
import React, { useState } from 'react';
import { Stepper } from '../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen, Title } from '../components/ui';
import { decideAfterSession, type Proposal } from '../domain/adaptation';
import { useEnergy } from '../energy';
import { useI18n } from '../i18n';
import { useAppState } from '../state';
import { ProposalCard } from './session/ProposalCard';

const LOAD_STEP = 0.5;

function setNumber(record: SessionRecord, step: SetSessionStep): number {
  const sameExercise = record.steps.filter((s): s is SetSessionStep => s.type === 'set' && s.exerciseId === step.exerciseId);
  return sameExercise.indexOf(step) + 1;
}

function SetRow({
  record,
  step,
  editable,
  onSave,
}: Readonly<{ record: SessionRecord; step: SetSessionStep; editable: boolean; onSave: (reps: number, load: number | undefined) => void }>) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const [reps, setReps] = useState(step.actualReps ?? 0);
  const [load, setLoad] = useState(step.loadKg ?? 0);
  const card = getExercise(step.exerciseId);
  const name = card ? localize(card.name, locale) : step.exerciseId;
  const loadable = step.loadBasis !== 'bodyweight' && step.loadBasis !== 'band';
  const title = `${t('screens.progress.setTitle', { name, n: setNumber(record, step) })}${step.setType === 'warmup' ? ` · ${t('stepKinds.warmup')}` : ''}`;
  const line =
    step.completion === 'completed'
      ? t('screens.progress.setLine', {
          reps: step.actualReps ?? '–',
          load: step.loadKg === undefined ? '–' : t('common.kg', { value: step.loadKg }),
          rir: step.repsInReserve ?? '–',
          technique: step.technique ? t(`feedback.technique.${step.technique}`) : '–',
        })
      : t('screens.progress.setSkipped');
  return (
    <Card>
      <Heading>{title}</Heading>
      <Body>{line}</Body>
      {editable && step.completion === 'completed' && !editing && (
        <Button variant="secondary" label={t('screens.progress.edit')} onPress={() => setEditing(true)} />
      )}
      {editing && (
        <>
          <Row>
            <Stepper label={t('session.reps')} value={reps} step={1} onChange={setReps} />
            {loadable && <Stepper label={t('session.load')} value={load} step={LOAD_STEP} onChange={setLoad} />}
          </Row>
          <Row>
            <Button
              label={t('common.save')}
              onPress={() => {
                setEditing(false);
                onSave(reps, loadable ? load : undefined);
              }}
            />
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setEditing(false)} />
          </Row>
        </>
      )}
    </Card>
  );
}

/** One saved session with its sets; reps and load of a completed set can be corrected on the same day. */
export function SessionDetailsScreen({ sessionId, onClose }: Readonly<{ sessionId: string; onClose: () => void }>) {
  const { t } = useI18n();
  const { sessions, plan, profile, today, clock, saveSession, applyProposal } = useAppState();
  const [proposal, setProposal] = useState<{ value: Proposal; applied: boolean }>();
  const [saved, setSaved] = useState(false);
  const energy = useEnergy();
  const record = sessions.find((s) => s.sessionId === sessionId);
  if (!record) {
    return (
      <Screen underHeader>
        <Body muted>{t('screens.progress.notFound')}</Body>
      </Screen>
    );
  }
  const editable = record.localDate === today();
  const sets = record.steps.filter((s): s is SetSessionStep => s.type === 'set');
  const work = record.steps.filter((s) => s.type === 'timed' && s.kind === 'work');
  const report = strengthReport(record);

  const correct = async (step: SetSessionStep, reps: number, load: number | undefined) => {
    const fixed = editSavedSet(record, step.id, { actualReps: reps, ...(load === undefined ? {} : { loadKg: load }) }, today(), clock.nowUtcMs());
    if (!fixed) return;
    await saveSession(fixed);
    setSaved(true);
    if (plan && profile) setProposal({ value: decideAfterSession({ record: fixed, history: sessions, plan, profile, today: today() }), applied: false });
  };

  return (
    <Screen underHeader>
      <Title>{`${record.localDate} · ${record.template ? t(`templates.${record.template}`) : ''}`}</Title>
      <Body>{t('screens.progress.line', { minutes: Math.round(record.activeMs / 60000), effort: record.feedback?.effort ?? '–' })}</Body>
      {energy ? (
        <>
          <Heading>{t('energy.session', { kcal: energy.session(record) })}</Heading>
          <Body muted>{t('energy.note', { kg: String(energy.kg).replace('.', ',') })}</Body>
        </>
      ) : (
        <Body muted>{t('energy.needsWeight')}</Body>
      )}
      {record.state === 'stopped' && <Body muted>{t('screens.progress.stopped')}</Body>}
      {sets.length > 0 && <Heading>{t('screens.progress.report', { reps: report.reps, volume: String(report.volumeKg).replace('.', ',') })}</Heading>}
      {work.length > 0 && (
        <Body>{t('screens.progress.intervals', { done: work.filter((s) => s.completion === 'completed').length, total: work.length })}</Body>
      )}
      {editable && sets.length > 0 && <Body muted>{t('screens.progress.editNote')}</Body>}
      {saved && <Banner>{t('screens.progress.setSaved')}</Banner>}
      {proposal && (
        <ProposalCard
          proposal={proposal.value}
          applied={proposal.applied}
          onAccept={() => void applyProposal(proposal.value).then(() => setProposal({ ...proposal, applied: true }))}
          onDecline={() => setProposal(undefined)}
        />
      )}
      {sets.map((s) => (
        <SetRow key={s.id} record={record} step={s} editable={editable} onSave={(reps, load) => void correct(s, reps, load)} />
      ))}
      <Button variant="secondary" label={t('common.back')} onPress={onClose} />
    </Screen>
  );
}
