import { localize, type ExerciseCard, type Plan, type PlanDay, type Profile, type SessionCheckpoint, type Workout } from '@fc/contracts';
import { getExercise, HAS_DRAFT_CONTENT } from '@fc/content';
import { renderCalendarPdf, renderDayPdf, renderWeekPdf, type PdfContext } from '@fc/pdf';
import { addDays, daysBetween, isoWeekday, SESSION_MINUTE_CHOICES, type GenerateResult } from '@fc/planner';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ExerciseFigure } from '../components/ExerciseFigure';
import { ChoiceList, Chips, Toggle } from '../components/forms';
import { Banner, Body, Button, Card, Heading, Row, Screen, Title } from '../components/ui';
import { useDocumentPorts } from '../documentPorts';
import { useEnergy } from '../energy';
import { useI18n } from '../i18n';
import { useAppState } from '../state';
import { colors, spacing, type } from '../theme';

type T = (key: string, params?: Record<string, string | number>) => string;

export function dayLine(day: PlanDay, t: T): string {
  const wd = t(`weekdaysShort.${isoWeekday(day.date)}`);
  if (day.kind === 'rest' || !day.template) return `${wd} · ${t('pdf.restDay')}`;
  const templateLabel = t(`templates.${day.template}`);
  return `${wd} · ${templateLabel} · ${t('common.minutes', { count: day.plannedMinutes ?? 0 })}`;
}

function mainExercises(w: Workout): ExerciseCard[] {
  const ids = [...new Set(w.steps.flatMap((s) => (s.exerciseId ? [s.exerciseId] : [])))];
  return ids.map((id) => getExercise(id)).filter((c): c is ExerciseCard => !!c && c.kind === 'main');
}

export function WorkoutSummary({ day, onOpenExercise }: Readonly<{ day: PlanDay; onOpenExercise?: (id: string) => void }>) {
  const { t, locale } = useI18n();
  const energy = useEnergy();
  const w = day.workout;
  if (!w) return null;
  const kcal = energy?.planned(w);
  return (
    <Card>
      <Heading>{dayLine(day, t)}</Heading>
      {kcal && <Body muted>{t('energy.planned', kcal)}</Body>}
      {w.intervals && (
        <Body muted>{t('pdf.rounds', { rounds: w.intervals.rounds, work: w.intervals.workSec, rest: w.intervals.restSec })}</Body>
      )}
      {w.intensity === 'light' && <Body muted>{t('screens.plan.light')}</Body>}
      {mainExercises(w).map((c) => (
        <View key={c.id} style={styles.exRow}>
          <ExerciseFigure media={c.media} size={52} animated={false} label={localize(c.name, locale)} />
          <Text style={styles.exName} onPress={onOpenExercise ? () => onOpenExercise(c.id) : undefined}>
            {localize(c.name, locale)}
          </Text>
        </View>
      ))}
      {/* The planner repeats a code once per trimmed exercise; each reason is shown once. */}
      {[...new Set(w.reasonCodes)].map((code) => (
        <Body key={code} muted>
          {t(`reasons.${code}`)}
        </Body>
      ))}
    </Card>
  );
}

export function ResultScreen({
  result,
  onStart,
  onEdit,
}: Readonly<{
  result: Pick<GenerateResult, 'status'> & { reasonCodes?: string[] };
  onStart: () => void;
  onEdit: () => void;
}>) {
  const { t } = useI18n();
  const { plan } = useAppState();
  if (result.status !== 'ok' || !plan) {
    const blocked = result.status === 'blocked';
    return (
      <Screen underHeader>
        <Title>{blocked ? t('safety.blockedTitle') : t('onboarding.result.title')}</Title>
        {blocked && <Body>{t('safety.blockedBody')}</Body>}
        {(result.reasonCodes ?? [])
          .filter((c) => !c.startsWith('safety_'))
          .map((c) => (
            <Banner key={c}>{t(`reasons.${c}`)}</Banner>
          ))}
        <Body muted>{t('safety.emergency')}</Body>
        <Button label={t('onboarding.result.edit')} onPress={onEdit} />
      </Screen>
    );
  }
  const firstWeek = plan.days.slice(0, 7);
  return (
    <Screen underHeader>
      <Title>{t('onboarding.result.title')}</Title>
      {plan.reasonCodes.includes('safety_unsure') && <Banner>{t('safety.cautionBody')}</Banner>}
      {HAS_DRAFT_CONTENT && <Banner>{t('app.demoContent')}</Banner>}
      {firstWeek.map((d) => (d.workout ? <WorkoutSummary key={d.date} day={d} /> : <Body key={d.date} muted>{dayLine(d, t)}</Body>))}
      <Button label={t('onboarding.result.start')} onPress={onStart} />
      <Button variant="secondary" label={t('onboarding.result.edit')} onPress={onEdit} />
    </Screen>
  );
}

export function PlanOverviewScreen({ onOpenExercise }: Readonly<{ onOpenExercise: (id: string) => void }>) {
  const { t } = useI18n();
  const { plan, profile, today } = useAppState();
  if (!plan) {
    return (
      <Screen>
        <Title>{t('tabs.plan')}</Title>
        <Body muted>{t('screens.plan.empty')}</Body>
      </Screen>
    );
  }
  const from = today();
  const upcoming = plan.days.filter((d) => daysBetween(from, d.date) >= 0 && daysBetween(d.date, addDays(from, 6)) >= 0);
  return (
    <Screen>
      <Title>{t('tabs.plan')}</Title>
      <Heading>{t('screens.plan.next7')}</Heading>
      {upcoming.map((d) =>
        d.workout ? <WorkoutSummary key={d.date} day={d} onOpenExercise={onOpenExercise} /> : <Body key={d.date} muted>{dayLine(d, t)}</Body>,
      )}
      <Heading>{t('pdf.calendarTitle')}</Heading>
      <Body muted>{t('pdf.preliminary')}</Body>
      {Array.from({ length: 8 }, (_, w) => (
        <View key={w} style={styles.weekRow}>
          <Text style={styles.weekLabel}>{w + 1}</Text>
          {plan.days.slice(w * 7, w * 7 + 7).map((d) => (
            <Text
              key={d.date}
              style={[styles.cell, d.kind === 'training' && styles.cellOn, d.date === from && styles.cellToday]}
              accessibilityLabel={dayLine(d, t)}>
              {d.template ?? '·'}
            </Text>
          ))}
        </View>
      ))}
      <PdfActions plan={plan} profile={profile} />
    </Screen>
  );
}

interface PdfAction {
  label: string;
  job: string;
  render: (plan: Plan, date: string, ctx: PdfContext) => string;
}

const PDF_ACTIONS: readonly PdfAction[] = [
  { label: 'screens.plan.pdfDay', job: 'pdf.jobDay', render: renderDayPdf },
  { label: 'screens.plan.pdfWeek', job: 'pdf.jobWeek', render: renderWeekPdf },
  { label: 'screens.plan.pdfCalendar', job: 'pdf.jobCalendar', render: (plan, _date, ctx) => renderCalendarPdf(plan, ctx) },
];

/** Printable plan without personal data; shown only when the platform can print. */
function PdfActions({ plan, profile }: Readonly<{ plan: Plan; profile: Profile | undefined }>) {
  const { t, locale } = useI18n();
  const { today } = useAppState();
  const { pdfExporter } = useDocumentPorts();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!pdfExporter) return null;
  const print = (action: PdfAction) => {
    const date = today();
    const ctx: PdfContext = {
      t,
      locale,
      exercise: getExercise,
      issuedOn: date,
      weekdayOf: isoWeekday,
      locationLabel: (id) => {
        const kind = profile?.locations.find((l) => l.id === id)?.kind;
        return kind ? t(`locations.${kind}`) : '';
      },
    };
    setBusy(true);
    setFailed(false);
    pdfExporter
      .print(action.render(plan, date, ctx), t(action.job, { date }))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };
  return (
    <Card>
      <Heading>{t('screens.plan.pdfTitle')}</Heading>
      <Body muted>{t('screens.plan.pdfNote')}</Body>
      {PDF_ACTIONS.map((a) => (
        <Button key={a.label} variant="secondary" label={t(a.label)} disabled={busy} onPress={() => print(a)} />
      ))}
      {failed && <Banner>{t('screens.plan.pdfFailed')}</Banner>}
    </Card>
  );
}

function ResumeBanner({
  checkpoint,
  today,
  onResume,
  onFinished,
}: Readonly<{ checkpoint: SessionCheckpoint; today: string; onResume: () => void; onFinished: () => void }>) {
  const { t } = useI18n();
  const { finishCheckpoint, clearCheckpoint } = useAppState();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sameDay = checkpoint.localDate === today;
  const finish = () => {
    setBusy(true);
    finishCheckpoint().then(onFinished, () => {
      setFailed(true);
      setBusy(false);
    });
  };
  const discard = () =>
    Alert.alert(t('resume.discard'), t('resume.discardConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('resume.discard'), style: 'destructive', onPress: () => void clearCheckpoint() },
    ]);
  return (
    <Card>
      <Heading>{t('resume.title')}</Heading>
      <Body>{t('resume.body', { date: checkpoint.localDate })}</Body>
      {!sameDay && <Body muted>{t('resume.older')}</Body>}
      {sameDay && <Button label={t('resume.continue')} onPress={onResume} disabled={busy} />}
      <Button variant="secondary" label={t('resume.finish')} onPress={finish} disabled={busy} />
      <Button variant="danger" label={t('resume.discard')} onPress={discard} disabled={busy} />
      {failed && <Banner>{t('resume.failed')}</Banner>}
    </Card>
  );
}

function ChangeTodayCard({ day }: Readonly<{ day: PlanDay }>) {
  const { t } = useI18n();
  const { profile, changeToday } = useAppState();
  const [open, setOpen] = useState(false);
  const [locationId, setLocationId] = useState(day.locationId ?? '');
  const [minutes, setMinutes] = useState(day.plannedMinutes ?? SESSION_MINUTE_CHOICES[0] ?? 15);
  const [light, setLight] = useState(day.workout?.intensity === 'light');
  const [failure, setFailure] = useState<string[]>();
  if (!profile) return null;
  if (!open) return <Button variant="secondary" label={t('screens.today.change')} onPress={() => setOpen(true)} />;
  const apply = async () => {
    const res = await changeToday({ locationId, minutes, light });
    setFailure(res.ok ? undefined : res.reasonCodes);
    if (res.ok) setOpen(false);
  };
  return (
    <Card>
      <Heading>{t('screens.today.changeTitle')}</Heading>
      <Body muted>{t('screens.today.changeNote')}</Body>
      <Body>{t('screens.today.place')}</Body>
      <ChoiceList
        options={profile.locations.map((l) => ({ value: l.id, label: l.kind === 'custom' ? l.name : t(`locations.${l.kind}`) }))}
        selected={[locationId]}
        onToggle={setLocationId}
      />
      <Body>{t('screens.today.minutes')}</Body>
      <Chips options={SESSION_MINUTE_CHOICES.map((m) => ({ value: m, label: t('common.minutes', { count: m }) }))} value={minutes} onChange={setMinutes} />
      <Toggle label={t('screens.today.light')} value={light} onChange={setLight} />
      {failure && <Banner>{[t('screens.today.changeFailed'), ...failure.map((c) => t(`reasons.${c}`))].join(' ')}</Banner>}
      <Row>
        <Button label={t('screens.today.apply')} onPress={() => void apply()} />
        <Button variant="secondary" label={t('common.cancel')} onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}

export function TodayPlanScreen({
  onOpenExercise,
  onBrowse,
  onStart,
  onResume,
  onFree,
  onFood,
}: Readonly<{
  onOpenExercise: (id: string) => void;
  onBrowse: () => void;
  onStart: (date: string) => void;
  onResume: () => void;
  onFree: () => void;
  onFood: () => void;
}>) {
  const { t } = useI18n();
  const { plan, today, sessions, checkpoint, profile } = useAppState();
  const [notice, setNotice] = useState<string>();
  const date = today();
  const day = plan?.days.find((d) => d.date === date);
  const next = plan?.days.find((d) => daysBetween(date, d.date) > 0 && d.kind === 'training');
  const doneToday = sessions.some((s) => s.planDate === date && s.state === 'completed');
  return (
    <Screen>
      <Title>{t('tabs.today')}</Title>
      {checkpoint && <ResumeBanner checkpoint={checkpoint} today={date} onResume={onResume} onFinished={() => setNotice(t('resume.finished'))} />}
      {notice && <Banner>{notice}</Banner>}
      {day?.workout ? (
        <>
          <WorkoutSummary day={day} onOpenExercise={onOpenExercise} />
          {doneToday && <Banner>{t('screens.session.doneToday')}</Banner>}
          {!doneToday && !checkpoint && <Button label={t('screens.session.start')} onPress={() => onStart(date)} />}
          {!doneToday && !checkpoint && <ChangeTodayCard day={day} />}
        </>
      ) : (
        <Card>
          <Heading>{t('screens.today.restTitle')}</Heading>
          <Body>{t('screens.today.walk')}</Body>
          {next && <Body muted>{t('screens.today.next', { day: dayLine(next, t) })}</Body>}
        </Card>
      )}
      {!checkpoint && <Button variant="secondary" label={t('screens.today.free')} onPress={onFree} />}
      {profile?.tracking.journal && <Button variant="secondary" label={t('screens.today.food')} onPress={onFood} />}
      <Button variant="secondary" label={t('screens.today.browse')} onPress={onBrowse} />
      <Body muted>{t('safety.emergency')}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  exRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  exName: { flex: 1, fontSize: type.body, color: colors.text },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  weekLabel: { width: 20, fontSize: type.small, color: colors.textMuted },
  cell: {
    flex: 1,
    textAlign: 'center',
    paddingVertical: 6,
    fontSize: 13,
    borderRadius: 6,
    backgroundColor: colors.surface,
    color: colors.textMuted,
    overflow: 'hidden',
  },
  cellOn: { backgroundColor: '#EAF2EE', color: colors.primary, fontWeight: '700' },
  cellToday: { borderWidth: 2, borderColor: colors.accent },
});
