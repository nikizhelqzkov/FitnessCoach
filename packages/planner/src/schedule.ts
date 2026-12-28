import type { DayFlag, Location, Profile, ScheduleDay, TemplateCode, WorkoutMode } from '@fc/contracts';
import { PLAN_DAYS } from '@fc/contracts';
import { addDays, isoWeekday } from './dates';

export type DayFamily = 'strength' | 'intervals';

export interface CalendarDay {
  date: string;
  week: number;
  kind: 'training' | 'rest';
  template?: TemplateCode;
  mode?: WorkoutMode;
  locationId?: string;
  minutes?: number;
  flags: DayFlag[];
  walkSuggested: boolean;
}

const LOADABLE = new Set(['dumbbells', 'kettlebell', 'barbell']);

export function dayFamily(profile: Profile, sd: ScheduleDay, location: Location | undefined): DayFamily {
  if (sd.mode === 'fitness') return 'strength';
  if (sd.mode === 'calisthenics') return 'intervals';
  switch (profile.trainingStyle) {
    case 'fitness':
      return 'strength';
    case 'calisthenics':
      return 'intervals';
    case 'mixed':
      if (!location) return 'intervals';
      return location.kind === 'gym' || location.equipment.some((e) => LOADABLE.has(e)) ? 'strength' : 'intervals';
  }
}

function strengthSequence(profile: Profile, strengthDaysPerWeek: number): TemplateCode[] {
  const split =
    strengthDaysPerWeek >= 4 &&
    (profile.goal === 'strength' || profile.goal === 'muscle') &&
    profile.weightExperience !== 'beginner';
  if (split) return ['UPPER', 'LOWER'];
  return ['FA', 'FB'];
}

function intervalWeek(count: number, weekIndex: number): TemplateCode[] {
  if (count <= 0) return [];
  if (count === 1) return [weekIndex % 2 === 0 ? 'A' : 'B'];
  if (count === 2) return ['A', 'B'];
  const base: TemplateCode[] = ['A', 'B', 'C', 'D', 'R', 'R', 'R'];
  return base.slice(0, count);
}

function weekFlags(week: number, firstTrainingInWeek: boolean): DayFlag[] {
  const flags: DayFlag[] = [];
  if (week === 1 && firstTrainingInWeek) flags.push('baseline_test');
  if (week === 4) flags.push('deload');
  if ((week === 4 || week === 8) && firstTrainingInWeek) flags.push('retest');
  if (week === 5 && firstTrainingInWeek) flags.push('emphasis_choice');
  if (week === 8) flags.push('final');
  return flags;
}

interface TemplateCounters {
  strength: number;
  weekStrength: number;
  weekInterval: number;
}

type DayTemplate = { template: TemplateCode; mode: WorkoutMode };

function strengthDay(c: TemplateCounters, sequence: readonly TemplateCode[], cardioTail: boolean): DayTemplate {
  const cardio = cardioTail && c.weekStrength >= 2;
  c.weekStrength++;
  if (cardio) return { template: 'CARDIO', mode: 'cardio' };
  const template = sequence[c.strength % sequence.length] as TemplateCode;
  c.strength++;
  return { template, mode: 'strength' };
}

function intervalDay(c: TemplateCounters, weekTemplates: readonly TemplateCode[], location: Location | undefined): DayTemplate {
  let template: TemplateCode = weekTemplates[c.weekInterval % Math.max(1, weekTemplates.length)] ?? 'A';
  c.weekInterval++;
  if (template !== 'R' && location?.kind === 'gym') template = 'G';
  return { template, mode: template === 'R' ? 'recovery' : 'intervals' };
}

/**
 * Preliminary 56-day calendar. Recovery has priority over filling every free day:
 * extra calisthenics days become recovery; light intensity is decided during concretisation.
 */
export function buildCalendar(profile: Profile, startDate: string): CalendarDay[] {
  const byWeekday = new Map(profile.schedule.map((s) => [s.weekday, s]));
  const locations = new Map(profile.locations.map((l) => [l.id, l]));
  const families = new Map(
    profile.schedule.map((s) => [s.weekday, dayFamily(profile, s, locations.get(s.locationId))]),
  );
  const strengthPerWeek = [...families.values()].filter((f) => f === 'strength').length;
  const intervalsPerWeek = [...families.values()].filter((f) => f === 'intervals').length;
  const strengthSeq = strengthSequence(profile, strengthPerWeek);
  const cardioTail = (profile.goal === 'endurance' || profile.goal === 'weight_management') && strengthPerWeek >= 3;

  const days: CalendarDay[] = [];
  const counters: TemplateCounters = { strength: 0, weekStrength: 0, weekInterval: 0 };
  let weekIntervals: TemplateCode[] = [];
  let firstInWeek = true;

  for (let d = 0; d < PLAN_DAYS; d++) {
    const date = addDays(startDate, d);
    const week = Math.floor(d / 7) + 1;
    if (d % 7 === 0) {
      weekIntervals = intervalWeek(intervalsPerWeek, week - 1);
      counters.weekInterval = 0;
      counters.weekStrength = 0;
      firstInWeek = true;
    }
    const sd = byWeekday.get(isoWeekday(date));
    if (!sd) {
      days.push({ date, week, kind: 'rest', flags: week === 4 ? ['deload'] : [], walkSuggested: true });
      continue;
    }
    const family = families.get(sd.weekday) ?? 'intervals';
    const { template, mode } =
      family === 'strength'
        ? strengthDay(counters, strengthSeq, cardioTail)
        : intervalDay(counters, weekIntervals, locations.get(sd.locationId));

    days.push({
      date,
      week,
      kind: 'training',
      template,
      mode,
      locationId: sd.locationId,
      minutes: sd.minutes,
      flags: weekFlags(week, firstInWeek),
      walkSuggested: false,
    });
    firstInWeek = false;
  }
  return days;
}
