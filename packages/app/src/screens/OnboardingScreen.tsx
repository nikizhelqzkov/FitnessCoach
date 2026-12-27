import {
  EQUIPMENT,
  EXCLUDABLE_TAGS,
  GOALS,
  SUPPORT_EQUIPMENT,
  type Comfort,
  type Equipment,
  type Location,
  type LocationKind,
  type SafetyAnswers,
  type ScheduleDay,
  type Tracking,
} from '@fc/contracts';
import { isAggressiveWeightGoal, suggestStyle } from '@fc/planner';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ChoiceList, NumberField, Toggle, type Option } from '../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen, Title } from '../components/ui';
import { checkAge, checkHeight, checkWeight, parseDecimal, type FieldCheck } from '../domain/inputs';
import { stepComplete, visibleSteps, type OnboardingDraft, type StepId } from '../domain/onboarding';
import { useI18n } from '../i18n';
import { colors, spacing, type } from '../theme';

type Update = (patch: Partial<OnboardingDraft>) => void;
type T = (key: string, params?: Record<string, string | number>) => string;

const HOME_EQUIPMENT: Equipment[] = [
  'wall', 'chair', 'mat', 'pullup_bar', 'bands', 'band_anchor', 'dumbbells', 'kettlebell', 'bench', 'stationary_bike', 'treadmill',
];
const LOCATION_KINDS: LocationKind[] = ['home', 'outdoor', 'gym'];
const MINUTES = [15, 30, 45, 60];

const toggleIn = <V,>(list: readonly V[], v: V): V[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function AgeStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const [text, setText] = useState(d.age ? String(d.age) : '');
  const check = checkAge(text);
  return (
    <>
      <Toggle label={t('onboarding.age.confirm')} value={d.adultConfirmed} onChange={(v) => set({ adultConfirmed: v })} />
      <NumberField
        label={t('onboarding.age.label')}
        value={text}
        onChangeText={(s) => {
          setText(s);
          const c = checkAge(s);
          set({ age: c.status === 'ok' ? c.value : undefined });
        }}
        error={check.status === 'invalid' ? t(check.errorKey) : undefined}
      />
      <Body muted>{t('onboarding.age.hint')}</Body>
    </>
  );
}

function StyleStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  return (
    <>
      <ChoiceList
        options={(['fitness', 'calisthenics', 'mixed', 'suggest'] as const).map((v) => ({ value: v, label: t(`styles.${v}`) }))}
        selected={d.styleChoice ? [d.styleChoice] : []}
        onToggle={(v) => set({ styleChoice: v, confirmedStyle: undefined })}
      />
      <Heading>{t('onboarding.style.tone')}</Heading>
      <ChoiceList
        options={(['calm', 'military'] as const).map((v) => ({ value: v, label: t(`tones.${v}`) }))}
        selected={[d.commandTone]}
        onToggle={(v) => set({ commandTone: v })}
      />
    </>
  );
}

function StyleConfirmStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const suggestion = suggestStyle({
    goal: d.goal ?? 'general_fitness',
    experience: d.weightExperience ?? 'beginner',
    locations: d.locations,
  });
  return (
    <Card>
      <Heading>{t('onboarding.style.suggestion', { style: t(`styles.${suggestion.style}`) })}</Heading>
      <Body>{t(`reasons.${suggestion.reasonCode}`)}</Body>
      <Toggle
        label={t('onboarding.style.accept')}
        value={d.confirmedStyle === suggestion.style}
        onChange={(v) => set({ confirmedStyle: v ? suggestion.style : undefined })}
      />
    </Card>
  );
}

function ConfirmableNumber({
  label,
  initial,
  check,
  onValue,
  t,
}: {
  label: string;
  initial?: number;
  check: (s: string) => FieldCheck;
  onValue: (v: number | undefined) => void;
  t: T;
}) {
  const [text, setText] = useState(initial !== undefined ? String(initial).replace('.', ',') : '');
  const c = check(text);
  return (
    <>
      <NumberField
        label={label}
        value={text}
        onChangeText={(s) => {
          setText(s);
          const r = check(s);
          onValue(r.status === 'ok' ? r.value : undefined);
        }}
        error={c.status === 'invalid' ? t(c.errorKey) : undefined}
      />
      {c.status === 'confirm' && (
        <Card>
          <Body>{t(c.messageKey, { value: c.value, suggestion: c.suggestion ?? c.value })}</Body>
          <Row>
            {c.suggestion !== undefined && (
              <Button
                label={t('onboarding.body.useSuggestion', { value: c.suggestion })}
                onPress={() => {
                  setText(String(c.suggestion).replace('.', ','));
                  onValue(c.suggestion);
                }}
              />
            )}
            <Button variant="secondary" label={t('onboarding.body.keep', { value: c.value })} onPress={() => onValue(c.value)} />
          </Row>
        </Card>
      )}
    </>
  );
}

function BodyStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const [target, setTarget] = useState(d.targetWeightChangeKg !== undefined ? String(d.targetWeightChangeKg) : '');
  return (
    <>
      <Body muted>{t('onboarding.body.hint')}</Body>
      <ConfirmableNumber label={t('onboarding.body.height')} initial={d.heightCm} check={checkHeight} onValue={(v) => set({ heightCm: v })} t={t} />
      <ConfirmableNumber label={t('onboarding.body.weight')} initial={d.weightKg} check={checkWeight} onValue={(v) => set({ weightKg: v })} t={t} />
      <NumberField
        label={t('onboarding.body.target')}
        value={target}
        onChangeText={(s) => {
          setTarget(s);
          const neg = s.trim().startsWith('-');
          const n = parseDecimal(s.replace('-', ''));
          set({ targetWeightChangeKg: n === undefined ? undefined : neg ? -n : n });
        }}
      />
      {isAggressiveWeightGoal(d.targetWeightChangeKg) && <Banner>{t('safety.aggressiveGoal')}</Banner>}
    </>
  );
}

function ActivityStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const comfort = (v: Comfort) => ({ value: v, label: t(`comfort.${v}`) });
  const comforts = (['yes', 'with_help', 'no', 'unknown'] as const).map(comfort);
  return (
    <>
      <Heading>{t('onboarding.activity.days')}</Heading>
      <ChoiceList
        options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 5 ? '5+' : String(n) }))}
        selected={d.recentTrainingDaysPerWeek !== undefined ? [Math.min(5, d.recentTrainingDaysPerWeek)] : []}
        onToggle={(n) => set({ recentTrainingDaysPerWeek: n })}
      />
      <Heading>{t('onboarding.activity.chair')}</Heading>
      <ChoiceList options={comforts} selected={[d.chairStandComfort]} onToggle={(v) => set({ chairStandComfort: v })} />
      <Heading>{t('onboarding.activity.wall')}</Heading>
      <ChoiceList options={comforts} selected={[d.wallSupportComfort]} onToggle={(v) => set({ wallSupportComfort: v })} />
    </>
  );
}

function SafetyStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const keys = Object.keys(d.safety) as (keyof SafetyAnswers)[];
  return (
    <>
      <Body muted>{t('onboarding.safety.hint')}</Body>
      <ChoiceList
        multi
        options={keys.map((k) => ({ value: k, label: t(`onboarding.safety.${k}`) }))}
        selected={keys.filter((k) => d.safety[k])}
        onToggle={(k) => set({ safety: { ...d.safety, [k]: !d.safety[k] } })}
      />
      <Body muted>{t('safety.emergency')}</Body>
      <Heading>{t('onboarding.safety.excluded')}</Heading>
      <ChoiceList
        multi
        options={EXCLUDABLE_TAGS.map((tag) => ({ value: tag, label: t(`excludable.${tag}`) }))}
        selected={d.excludedTags}
        onToggle={(tag) => set({ excludedTags: toggleIn(d.excludedTags, tag) })}
      />
    </>
  );
}

function LocationsStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const kinds = d.locations.map((l) => l.kind);
  const toggleKind = (kind: LocationKind) => {
    const exists = d.locations.some((l) => l.kind === kind);
    const locations: Location[] = exists
      ? d.locations.filter((l) => l.kind !== kind)
      : [...d.locations, { id: kind, kind, name: kind, equipment: [], floorAvailable: kind !== 'outdoor', noiseSensitive: false }];
    set({ locations, schedule: d.schedule.filter((s) => locations.some((l) => l.id === s.locationId)) });
  };
  const patch = (id: string, p: Partial<Location>) => set({ locations: d.locations.map((l) => (l.id === id ? { ...l, ...p } : l)) });
  return (
    <>
      <Body muted>{t('onboarding.locations.hint')}</Body>
      <ChoiceList multi options={LOCATION_KINDS.map((k) => ({ value: k, label: t(`locations.${k}`) }))} selected={kinds} onToggle={toggleKind} />
      {d.locations.map((l) => {
        const list = l.kind === 'gym' ? [...EQUIPMENT] : HOME_EQUIPMENT;
        const hasSupport = l.equipment.some((e) => SUPPORT_EQUIPMENT.includes(e));
        return (
          <Card key={l.id}>
            <Heading>{t(`locations.${l.kind}`)}</Heading>
            <ChoiceList
              multi
              options={list.map((e): Option<Equipment> => ({ value: e, label: t(`equipment.${e}`) }))}
              selected={l.equipment}
              onToggle={(e) => patch(l.id, { equipment: toggleIn(l.equipment, e) })}
            />
            {hasSupport && (
              <Toggle
                label={t('onboarding.locations.confirmSupport')}
                value={d.supportsConfirmed[l.id] === true}
                onChange={(v) => set({ supportsConfirmed: { ...d.supportsConfirmed, [l.id]: v } })}
              />
            )}
            <Toggle label={t('onboarding.locations.floor')} value={l.floorAvailable} onChange={(v) => patch(l.id, { floorAvailable: v })} />
            <Toggle label={t('onboarding.locations.noise')} value={l.noiseSensitive} onChange={(v) => patch(l.id, { noiseSensitive: v })} />
          </Card>
        );
      })}
    </>
  );
}

function ScheduleStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const setDay = (weekday: number, sd: ScheduleDay | undefined) =>
    set({ schedule: [...d.schedule.filter((s) => s.weekday !== weekday), ...(sd ? [sd] : [])] });
  return (
    <>
      <Body muted>{t('onboarding.schedule.hint')}</Body>
      {[1, 2, 3, 4, 5, 6, 7].map((w) => {
        const sd = d.schedule.find((s) => s.weekday === w);
        return (
          <Card key={w}>
            <Heading>{t(`weekdays.${w}`)}</Heading>
            <ChoiceList
              options={[{ value: '', label: t('onboarding.schedule.off') }, ...d.locations.map((l) => ({ value: l.id, label: t(`locations.${l.kind}`) }))]}
              selected={[sd?.locationId ?? '']}
              onToggle={(id) => setDay(w, id ? { weekday: w, locationId: id, minutes: sd?.minutes ?? 15, mode: 'auto' } : undefined)}
            />
            {sd && (
              <View style={styles.minutes}>
                {MINUTES.map((m) => (
                  <Text
                    key={m}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: sd.minutes === m }}
                    onPress={() => setDay(w, { ...sd, minutes: m })}
                    style={[styles.chip, sd.minutes === m && styles.chipOn]}>
                    {t('common.minutes', { count: m })}
                  </Text>
                ))}
              </View>
            )}
          </Card>
        );
      })}
    </>
  );
}

function TrackingStep({ d, set, t }: { d: OnboardingDraft; set: Update; t: T }) {
  const keys = Object.keys(d.tracking) as (keyof Tracking)[];
  return (
    <>
      <Body muted>{t('onboarding.tracking.hint')}</Body>
      <ChoiceList
        multi
        options={keys.map((k) => ({ value: k, label: t(`trackingOptions.${k}`) }))}
        selected={keys.filter((k) => d.tracking[k])}
        onToggle={(k) => set({ tracking: { ...d.tracking, [k]: !d.tracking[k] } })}
      />
    </>
  );
}

function StepBody({ step, d, set, t }: { step: StepId; d: OnboardingDraft; set: Update; t: T }) {
  switch (step) {
    case 'age':
      return <AgeStep d={d} set={set} t={t} />;
    case 'goal':
      return (
        <ChoiceList options={GOALS.map((g) => ({ value: g, label: t(`goals.${g}`) }))} selected={d.goal ? [d.goal] : []} onToggle={(g) => set({ goal: g })} />
      );
    case 'style':
      return <StyleStep d={d} set={set} t={t} />;
    case 'experience':
      return (
        <ChoiceList
          options={(['beginner', 'returning', 'regular'] as const).map((v) => ({ value: v, label: t(`experience.${v}`) }))}
          selected={d.weightExperience ? [d.weightExperience] : []}
          onToggle={(v) => set({ weightExperience: v })}
        />
      );
    case 'body':
      return <BodyStep d={d} set={set} t={t} />;
    case 'day':
      return (
        <ChoiceList
          options={(['sedentary', 'active', 'physical', 'shifts'] as const).map((v) => ({ value: v, label: t(`activity.${v}`) }))}
          selected={d.dailyActivity ? [d.dailyActivity] : []}
          onToggle={(v) => set({ dailyActivity: v })}
        />
      );
    case 'activity':
      return <ActivityStep d={d} set={set} t={t} />;
    case 'safety':
      return <SafetyStep d={d} set={set} t={t} />;
    case 'locations':
      return <LocationsStep d={d} set={set} t={t} />;
    case 'styleConfirm':
      return <StyleConfirmStep d={d} set={set} t={t} />;
    case 'schedule':
      return <ScheduleStep d={d} set={set} t={t} />;
    case 'tracking':
      return <TrackingStep d={d} set={set} t={t} />;
  }
}

export function OnboardingScreen({
  initial,
  onFinish,
}: {
  initial: OnboardingDraft;
  onFinish: (draft: OnboardingDraft) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(initial);
  const [index, setIndex] = useState(0);
  const steps = visibleSteps(draft);
  const step = steps[Math.min(index, steps.length - 1)] as StepId;
  const set: Update = (patch) => setDraft((prev) => ({ ...prev, ...patch }));
  const last = index >= steps.length - 1;
  return (
    <Screen underHeader>
      <Text style={styles.progress}>{t('common.stepOf', { current: index + 1, total: steps.length })}</Text>
      <Title>{t(step === 'styleConfirm' ? 'onboarding.style.q' : `onboarding.${step}.q`)}</Title>
      <StepBody step={step} d={draft} set={set} t={t} />
      <Row>
        {index > 0 && <Button variant="secondary" label={t('common.back')} onPress={() => setIndex(index - 1)} />}
        <Button
          label={last ? t('onboarding.finish') : t('common.continue')}
          disabled={!stepComplete(step, draft)}
          onPress={() => (last ? onFinish(draft) : setIndex(index + 1))}
        />
      </Row>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: { fontSize: type.small, color: colors.textMuted },
  minutes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: {
    fontSize: type.body,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.border,
    color: colors.text,
    overflow: 'hidden',
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary, color: colors.onPrimary, fontWeight: '700' },
});
