import { FREE_MAX_EXERCISES, localize, type FreeFormat, type FreeWorkoutSpec, type WorkoutTemplate, type Workout, type WorkSeconds } from '@fc/contracts';
import { CATALOG, getExercise } from '@fc/content';
import {
  buildFreeWorkout,
  effectiveLoads,
  FREE_REP_CHOICES,
  FREE_ROUND_CHOICES,
  FREE_SET_CHOICES,
  freeCandidates,
  lastLoadsFrom,
  screenProfile,
  toIsoUtc,
  WORK_STEPS,
  type FreeMode,
} from '@fc/planner';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { ChoiceList, Chips, TextField } from '../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen } from '../components/ui';
import { newId } from '../domain/ids';
import { makeTemplate, specOf } from '../domain/templates';
import { useI18n } from '../i18n';
import { useAppState } from '../state';

interface FormatState {
  mode: FreeMode;
  workSec: WorkSeconds;
  rounds: number;
  sets: number;
  reps: number;
}

const DEFAULT_FORMAT: FormatState = { mode: 'intervals', workSec: 20, rounds: 2, sets: 3, reps: 10 };

function toFormat(f: FormatState): FreeFormat {
  return f.mode === 'intervals' ? { mode: 'intervals', workSec: f.workSec, rounds: f.rounds } : { mode: 'strength', sets: f.sets, reps: f.reps };
}

function fromFormat(f: FreeFormat): FormatState {
  return { ...DEFAULT_FORMAT, ...f };
}

function TemplateList({ onUse }: Readonly<{ onUse: (t: WorkoutTemplate) => void }>) {
  const { t } = useI18n();
  const { templates, deleteTemplate } = useAppState();
  const remove = (tpl: WorkoutTemplate) =>
    Alert.alert(t('free.delete'), t('free.deleteConfirm', { name: tpl.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('free.delete'), style: 'destructive', onPress: () => void deleteTemplate(tpl.id) },
    ]);
  const summary = (f: FreeFormat, count: number) =>
    f.mode === 'intervals'
      ? t('free.summaryIntervals', { count, rounds: f.rounds, work: f.workSec, rest: 60 - f.workSec })
      : t('free.summaryStrength', { count, sets: f.sets, reps: f.reps });
  return (
    <Card>
      <Heading>{t('free.templates')}</Heading>
      {templates.length === 0 && <Body muted>{t('free.noTemplates')}</Body>}
      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <Heading>{tpl.name}</Heading>
          <Body muted>{summary(tpl.format, tpl.exerciseIds.length)}</Body>
          <Row>
            <Button variant="secondary" label={t('free.use')} onPress={() => onUse(tpl)} />
            <Button variant="danger" label={t('free.delete')} onPress={() => remove(tpl)} />
          </Row>
        </Card>
      ))}
    </Card>
  );
}

function FormatPicker({ value, onChange }: Readonly<{ value: FormatState; onChange: (f: FormatState) => void }>) {
  const { t } = useI18n();
  const chips = (xs: readonly number[]) => xs.map((v) => ({ value: v, label: String(v) }));
  return (
    <>
      <Body>{t('free.mode')}</Body>
      <Chips
        options={(['intervals', 'strength'] as const).map((m) => ({ value: m, label: t(`free.${m}`) }))}
        value={value.mode}
        onChange={(mode) => onChange({ ...value, mode })}
      />
      {value.mode === 'intervals' ? (
        <>
          <Body>{t('free.work')}</Body>
          <Chips options={WORK_STEPS.map((w) => ({ value: w, label: `${w}/${60 - w}` }))} value={value.workSec} onChange={(workSec) => onChange({ ...value, workSec })} />
          <Body>{t('free.rounds')}</Body>
          <Chips options={chips(FREE_ROUND_CHOICES)} value={value.rounds} onChange={(rounds) => onChange({ ...value, rounds })} />
        </>
      ) : (
        <>
          <Body>{t('free.sets')}</Body>
          <Chips options={chips(FREE_SET_CHOICES)} value={value.sets} onChange={(sets) => onChange({ ...value, sets })} />
          <Body>{t('free.reps')}</Body>
          <Chips options={chips(FREE_REP_CHOICES)} value={value.reps} onChange={(reps) => onChange({ ...value, reps })} />
        </>
      )}
    </>
  );
}

/** Compose a workout from the catalog (only exercises allowed here), run it, or keep it as a personal template. */
export function FreeWorkoutScreen({ onStart }: Readonly<{ onStart: (workout: Workout) => void }>) {
  const { t, locale } = useI18n();
  const { profile, plan, sessions, clock, saveTemplate } = useAppState();
  const [locationId, setLocationId] = useState(profile?.locations[0]?.id ?? '');
  const [format, setFormat] = useState<FormatState>(DEFAULT_FORMAT);
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string>();
  if (!profile) return null;
  if (screenProfile(profile).status === 'blocked') {
    return (
      <Screen underHeader>
        <Banner>{t('free.blocked')}</Banner>
      </Screen>
    );
  }
  const candidates = freeCandidates(profile, CATALOG, locationId, format.mode);
  const keepAllowed = (loc: string, mode: FreeMode) => {
    const allowed = new Set(freeCandidates(profile, CATALOG, loc, mode).map((c) => c.id));
    setPicked((p) => p.filter((id) => allowed.has(id)));
  };
  const spec: FreeWorkoutSpec = { locationId, exerciseIds: picked, format: toFormat(format) };
  const loads = plan ? effectiveLoads(plan, sessions) : lastLoadsFrom(sessions);
  const built = picked.length > 0 ? buildFreeWorkout({ spec, profile, catalog: CATALOG, lastLoads: loads }) : undefined;
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(0, FREE_MAX_EXERCISES)));
  const use = (tpl: WorkoutTemplate) => {
    const s = specOf(tpl);
    setLocationId(s.locationId);
    setFormat(fromFormat(s.format));
    setPicked(s.exerciseIds);
    setName(tpl.name);
  };
  const saveAsTemplate = () => {
    const res = makeTemplate({ id: newId(), profileId: profile.id, name, spec, nowUtc: toIsoUtc(clock.nowUtcMs()) });
    if (!res.ok) {
      setNotice(t(res.errorKey));
      return;
    }
    saveTemplate(res.template).then(
      () => setNotice(t('free.templateSaved', { name: res.template.name })),
      () => setNotice(t('free.invalid')),
    );
  };
  const nameOf = (id: string) => {
    const c = getExercise(id);
    return c ? localize(c.name, locale) : id;
  };
  return (
    <Screen underHeader>
      <Body muted>{t('free.intro')}</Body>
      <TemplateList onUse={use} />
      <Heading>{t('free.place')}</Heading>
      <ChoiceList
        options={profile.locations.map((l) => ({ value: l.id, label: l.kind === 'custom' ? l.name : t(`locations.${l.kind}`) }))}
        selected={[locationId]}
        onToggle={(id) => {
          setLocationId(id);
          keepAllowed(id, format.mode);
        }}
      />
      <FormatPicker
        value={format}
        onChange={(f) => {
          setFormat(f);
          keepAllowed(locationId, f.mode);
        }}
      />
      <Heading>{t('free.pick', { max: FREE_MAX_EXERCISES })}</Heading>
      {candidates.length === 0 && <Banner>{t('free.none')}</Banner>}
      <ChoiceList
        multi
        options={candidates.map((c) => ({ value: c.id, label: localize(c.name, locale), description: `${t(`patterns.${c.pattern}`)} · ${t('screens.exercise.level', { n: c.level })}` }))}
        selected={picked}
        onToggle={toggle}
      />
      <Body>{t('free.selected', { count: picked.length })}</Body>
      {picked.length > 0 && <Body muted>{picked.map((id, i) => `${i + 1}. ${nameOf(id)}`).join('\n')}</Body>}
      {built?.ok && <Body muted>{t('free.frame', { minutes: Math.round(built.workout.estimatedSec / 60) })}</Body>}
      {built && !built.ok && <Banner>{built.reasonCodes.map((c) => t(`reasons.${c}`)).join(' ')}</Banner>}
      <Button label={t('free.start')} disabled={!built?.ok} onPress={() => built?.ok && onStart(built.workout)} />
      <TextField label={t('free.templateName')} value={name} onChangeText={setName} />
      <Button variant="secondary" label={t('free.saveTemplate')} disabled={picked.length === 0} onPress={saveAsTemplate} />
      {notice && <Banner>{notice}</Banner>}
    </Screen>
  );
}
