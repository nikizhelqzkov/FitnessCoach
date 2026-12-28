import type { Catalog, Location, Plan, PlanDay, Profile, SessionRecord, TemplateCode, WorkoutMode } from '@fc/contracts';
import { isoWeekday } from './dates';
import { buildWorkoutForDay, DEFAULT_OPTIONS, intensityOf, type PlannerOptions } from './generate';
import { effectiveLoads } from './replan';
import { SESSION_MINUTE_CHOICES } from './rules';
import { screenProfile } from './safety';
import { dayFamily, type DayFamily } from './schedule';

/** "Промени днес": today's place, length and a lighter day – the profile stays untouched. */
export interface DayOverride {
  locationId: string;
  minutes: number;
  light: boolean;
}

export type ChangeDayResult = { ok: true; plan: Plan; day: PlanDay } | { ok: false; reasonCodes: string[] };

const STRENGTH_FAMILY: ReadonlySet<TemplateCode> = new Set(['FA', 'FB', 'UPPER', 'LOWER', 'CARDIO']);

/** Same mapping as the calendar: gym days become G, other places never get G, strength days keep their split. */
export function templateForPlace(current: TemplateCode, family: DayFamily, location: Location): TemplateCode {
  if (family === 'strength') return STRENGTH_FAMILY.has(current) ? current : 'FA';
  const base = STRENGTH_FAMILY.has(current) ? 'A' : current;
  if (base === 'R') return 'R';
  if (location.kind === 'gym') return 'G';
  return base === 'G' ? 'A' : base;
}

function invalid(reasonCode: string): ChangeDayResult {
  return { ok: false, reasonCodes: [reasonCode] };
}

function modeOf(template: TemplateCode): WorkoutMode {
  if (template === 'R') return 'recovery';
  if (template === 'CARDIO') return 'cardio';
  return STRENGTH_FAMILY.has(template) ? 'strength' : 'intervals';
}

/** Rebuilds only one day through the normal generator, so safety, exclusions and equipment rules apply unchanged. */
export function changeDay(args: {
  plan: Plan;
  profile: Profile;
  catalog: Catalog;
  date: string;
  override: DayOverride;
  history: readonly SessionRecord[];
  options?: Partial<PlannerOptions>;
}): ChangeDayResult {
  const { plan, profile, override } = args;
  const screen = screenProfile(profile);
  if (screen.status === 'blocked') return { ok: false, reasonCodes: screen.reasonCodes };
  const index = plan.days.findIndex((d) => d.date === args.date);
  const day = plan.days[index];
  if (!day || day.kind !== 'training' || !day.template) return invalid('not_training_day');
  if (!SESSION_MINUTE_CHOICES.includes(override.minutes)) return invalid('invalid_minutes');
  const location = profile.locations.find((l) => l.id === override.locationId);
  if (!location) return invalid('unknown_location');

  const weekday = isoWeekday(args.date);
  const mode = profile.schedule.find((s) => s.weekday === weekday)?.mode ?? 'auto';
  const family = dayFamily(profile, { weekday, locationId: location.id, minutes: override.minutes, mode }, location);
  const template = templateForPlace(day.template, family, location);
  const reshaped: PlanDay = { ...day, template, mode: modeOf(template), locationId: location.id, plannedMinutes: override.minutes };
  const byRules = intensityOf(reshaped, plan.days[index - 1]);
  const res = buildWorkoutForDay(
    { ...reshaped, intensity: override.light || byRules === 'light' ? 'light' : 'normal' },
    profile,
    args.catalog,
    plan.progression,
    `${plan.seed}:${args.date}`,
    { ...DEFAULT_OPTIONS, ...args.options, lastLoads: effectiveLoads(plan, args.history) },
  );
  if (!res.ok) return { ok: false, reasonCodes: res.reasonCodes };

  const changed: PlanDay = {
    ...reshaped,
    mode: res.workout.mode,
    flags: [...new Set([...day.flags, 'changed_today' as const])],
    workout: { ...res.workout, reasonCodes: [...res.workout.reasonCodes, 'changed_today'] },
  };
  const days = plan.days.map((d, i) => (i === index ? changed : d));
  return { ok: true, plan: { ...plan, revision: plan.revision + 1, days }, day: changed };
}
