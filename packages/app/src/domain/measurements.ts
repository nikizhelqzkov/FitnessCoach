import type { Measurement } from '@fc/contracts';
import { addDays, daysBetween } from '@fc/planner';
import { parseDecimal } from './inputs';

export type MeasurementType = Measurement['type'];
export const MEASUREMENT_TYPES: readonly MeasurementType[] = ['weight', 'waist'];

interface Limits {
  unit: Measurement['unit'];
  min: number;
  max: number;
  /** A larger change from the previous value is confirmed – usually a typo. */
  jump: number;
}

// Weight as in the profile schema; waist well inside the Measurement schema.
export const MEASUREMENT_LIMITS: Record<MeasurementType, Limits> = {
  weight: { unit: 'kg', min: 30, max: 350, jump: 3 },
  waist: { unit: 'cm', min: 40, max: 250, jump: 5 },
};

export type MeasurementCheck =
  | { status: 'empty' }
  | { status: 'invalid' }
  | { status: 'ok'; value: number }
  | { status: 'confirm'; value: number; diff: number };

const round1 = (n: number) => Math.round(n * 10) / 10;

export function formatDecimal(n: number): string {
  return String(round1(n)).replace('.', ',');
}

export function checkMeasurement(type: MeasurementType, input: string, previous?: number): MeasurementCheck {
  if (input.trim() === '') return { status: 'empty' };
  const parsed = parseDecimal(input);
  const limits = MEASUREMENT_LIMITS[type];
  if (parsed === undefined) return { status: 'invalid' };
  const value = round1(parsed);
  if (value < limits.min || value > limits.max) return { status: 'invalid' };
  const diff = previous === undefined ? 0 : round1(value - previous);
  return Math.abs(diff) > limits.jump ? { status: 'confirm', value, diff } : { status: 'ok', value };
}

/** One type, oldest first. */
export function seriesOf(all: readonly Measurement[], type: MeasurementType): Measurement[] {
  return all.filter((m) => m.type === type).sort((a, b) => a.measuredAtUtc.localeCompare(b.measuredAtUtc));
}

/** The value measured at or before `atUtc` (the one being edited is skipped). */
export function previousValue(series: readonly Measurement[], atUtc: string, skipId?: string): number | undefined {
  return series.filter((m) => m.id !== skipId && m.measuredAtUtc <= atUtc).at(-1)?.value;
}

export interface ChartPoint {
  /** 0 = first day of the window, CHART_DAYS − 1 = today. */
  day: number;
  value: number;
}

export interface ChartData {
  from: string;
  to: string;
  values: ChartPoint[];
  /** Mean of the daily values in the 7 days up to and including each measured day. */
  average: ChartPoint[];
  min: number;
  max: number;
}

export const CHART_DAYS = 56;
const AVERAGE_DAYS = 7;

/** Last value of each day; earlier values of the same day were corrections or repeats. */
function dailyValues(series: readonly Measurement[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const m of series) byDay.set(m.localDate, m.value);
  return byDay;
}

export function chartData(series: readonly Measurement[], today: string): ChartData | undefined {
  const from = addDays(today, -(CHART_DAYS - 1));
  const daily = dailyValues(series);
  const inWindow = (date: string) => daysBetween(from, date) >= 0 && daysBetween(date, today) >= 0;
  const values = [...daily]
    .filter(([date]) => inWindow(date))
    .map(([date, value]) => ({ day: daysBetween(from, date), value }))
    .sort((a, b) => a.day - b.day);
  if (values.length === 0) return undefined;
  const average = values.map(({ day }) => {
    const end = addDays(from, day);
    const recent = [...daily].filter(([date]) => daysBetween(date, end) >= 0 && daysBetween(date, end) < AVERAGE_DAYS).map(([, v]) => v);
    return { day, value: round1(recent.reduce((a, b) => a + b, 0) / recent.length) };
  });
  const all = [...values, ...average].map((p) => p.value);
  return { from, to: today, values, average, min: Math.min(...all), max: Math.max(...all) };
}

export interface MeasurementContext {
  id: string;
  profileId: string;
  nowUtc: string;
  localDate: string;
}

export function manualMeasurement(type: MeasurementType, value: number, ctx: MeasurementContext): Measurement {
  return {
    schemaVersion: 1,
    id: ctx.id,
    profileId: ctx.profileId,
    type,
    value,
    unit: MEASUREMENT_LIMITS[type].unit,
    measuredAtUtc: ctx.nowUtc,
    localDate: ctx.localDate,
    source: 'manual',
    updatedAtUtc: ctx.nowUtc,
  };
}
