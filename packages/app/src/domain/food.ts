import type { FoodEntry } from '@fc/contracts';
import { parseDecimal } from './inputs';

export type FoodState = FoodEntry['state'];
export const FOOD_STATES: readonly FoodState[] = ['raw', 'cooked', 'unknown'];

/** kcal = grams × kcal/100 g; undefined when either value is missing (0 kcal/100 g is 0 for any portion). */
export function entryKcal(entry: Pick<FoodEntry, 'portionGrams' | 'kcalPer100g'>): number | undefined {
  if (entry.kcalPer100g === 0) return 0;
  if (entry.portionGrams === undefined || entry.kcalPer100g === undefined) return undefined;
  return Math.round((entry.portionGrams * entry.kcalPer100g) / 100);
}

export interface DayTotals {
  /** Sum of the known values only. */
  kcal: number;
  /** False when any entry of the day has no kcal value – the sum is then a lower bound. */
  complete: boolean;
  unknown: number;
  waterMl: number;
  habits: number;
  count: number;
}

export function dayTotals(entries: readonly FoodEntry[]): DayTotals {
  const kcals = entries.map(entryKcal);
  const known = kcals.filter((k): k is number => k !== undefined);
  return {
    kcal: known.reduce((a, b) => a + b, 0),
    complete: known.length === entries.length,
    unknown: entries.length - known.length,
    waterMl: entries.reduce((a, e) => a + (e.waterMl ?? 0), 0),
    habits: entries.filter((e) => e.habitDone === true).length,
    count: entries.length,
  };
}

export function entriesOn(entries: readonly FoodEntry[], localDate: string): FoodEntry[] {
  return entries.filter((e) => e.localDate === localDate).sort((a, b) => a.time.localeCompare(b.time));
}

/** "HH:MM" of an instant in the given IANA zone. */
export function localTimeOf(utcMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(
    new Date(utcMs),
  );
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

/** What the user types; every number is text so a decimal comma survives editing. */
export interface FoodDraft {
  time: string;
  description: string;
  grams: string;
  kcalPer100g: string;
  state: FoodState;
  waterMl: string;
  habitDone: boolean;
}

export type FoodField = 'time' | 'description' | 'grams' | 'kcalPer100g' | 'waterMl';

export type FoodValues = Pick<FoodEntry, 'time' | 'description' | 'state' | 'portionGrams' | 'kcalPer100g' | 'waterMl' | 'habitDone'>;

export type FoodCheck = { ok: true; value: FoodValues } | { ok: false; invalid: FoodField[] };

export function emptyFoodDraft(time: string): FoodDraft {
  return { time, description: '', grams: '', kcalPer100g: '', state: 'unknown', waterMl: '', habitDone: false };
}

const commaText = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

export function draftFromEntry(e: FoodEntry): FoodDraft {
  return {
    time: e.time,
    description: e.description,
    grams: commaText(e.portionGrams),
    kcalPer100g: commaText(e.kcalPer100g),
    state: e.state,
    waterMl: commaText(e.waterMl),
    habitDone: e.habitDone === true,
  };
}

function normaliseTime(input: string): string | undefined {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(input.trim());
  if (!m) return undefined;
  const [h, min] = [Number(m[1]), Number(m[2])];
  return h <= 23 && min <= 59 ? `${String(h).padStart(2, '0')}:${m[2]}` : undefined;
}

type Optional = { ok: true; value: number | undefined } | { ok: false };

function optionalNumber(input: string, min: number, max: number, integer = false): Optional {
  if (input.trim() === '') return { ok: true, value: undefined };
  const n = parseDecimal(input);
  if (n === undefined || n < min || n > max || (integer && !Number.isInteger(n))) return { ok: false };
  return { ok: true, value: n };
}

export function checkFoodDraft(d: FoodDraft): FoodCheck {
  const time = normaliseTime(d.time);
  const description = d.description.trim();
  const grams = optionalNumber(d.grams, 0.1, 5000);
  const kcal = optionalNumber(d.kcalPer100g, 0, 1000);
  const water = optionalNumber(d.waterMl, 0, 5000, true);
  const invalid: FoodField[] = [];
  if (!time) invalid.push('time');
  if (description.length === 0 || description.length > 200) invalid.push('description');
  if (!grams.ok) invalid.push('grams');
  if (!kcal.ok) invalid.push('kcalPer100g');
  if (!water.ok) invalid.push('waterMl');
  if (!time || !grams.ok || !kcal.ok || !water.ok || invalid.length > 0) return { ok: false, invalid };
  return {
    ok: true,
    value: {
      time,
      description,
      state: d.state,
      ...(grams.value === undefined ? {} : { portionGrams: grams.value }),
      ...(kcal.value === undefined ? {} : { kcalPer100g: kcal.value }),
      ...(water.value === undefined ? {} : { waterMl: water.value }),
      habitDone: d.habitDone,
    },
  };
}
