import { localize, type ExerciseCard, type Plan, type PlanDay, type Profile, type Workout } from '@fc/contracts';
import { getExercise, HAS_DRAFT_CONTENT } from '@fc/content';
import { renderCalendarPdf, renderDayPdf, renderWeekPdf, type PdfContext } from '@fc/pdf';
import { addDays, daysBetween, isoWeekday, type GenerateResult } from '@fc/planner';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ExerciseFigure } from '../components/ExerciseFigure';
import { Banner, Body, Button, Card, Heading, Screen, Title } from '../components/ui';
import { useDocumentPorts } from '../documentPorts';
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
  const w = day.workout;
  if (!w) return null;
  return (
    <Card>
      <Heading>{dayLine(day, t)}</Heading>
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
      {w.reasonCodes.map((code) => (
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

export function TodayPlanScreen({
  onOpenExercise,
  onBrowse,
  onStart,
}: Readonly<{
  onOpenExercise: (id: string) => void;
  onBrowse: () => void;
  onStart: (date: string) => void;
}>) {
  const { t } = useI18n();
  const { plan, today, sessions } = useAppState();
  const date = today();
  const day = plan?.days.find((d) => d.date === date);
  const next = plan?.days.find((d) => daysBetween(date, d.date) > 0 && d.kind === 'training');
  const doneToday = sessions.some((s) => s.planDate === date && s.state === 'completed');
  return (
    <Screen>
      <Title>{t('tabs.today')}</Title>
      {day?.workout ? (
        <>
          <WorkoutSummary day={day} onOpenExercise={onOpenExercise} />
          {doneToday ? <Banner>{t('screens.session.doneToday')}</Banner> : <Button label={t('screens.session.start')} onPress={() => onStart(date)} />}
        </>
      ) : (
        <Card>
          <Heading>{t('screens.today.restTitle')}</Heading>
          <Body>{t('screens.today.walk')}</Body>
          {next && <Body muted>{t('screens.today.next', { day: dayLine(next, t) })}</Body>}
        </Card>
      )}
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
