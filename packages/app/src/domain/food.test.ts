import type { FoodEntry } from '@fc/contracts';
import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/memory';
import { Repository } from '../storage/repository';
import { checkFoodDraft, dayTotals, draftFromEntry, emptyFoodDraft, entriesOn, entryKcal, localTimeOf } from './food';

const PROFILE_ID = '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d';

function entry(overrides: Partial<FoodEntry> = {}): FoodEntry {
  return {
    schemaVersion: 2,
    id: '2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e',
    profileId: PROFILE_ID,
    localDate: '2027-01-04',
    time: '08:30',
    description: 'Кисело мляко',
    portionGrams: 150,
    kcalPer100g: 80,
    state: 'unknown',
    updatedAtUtc: '2027-01-04T06:30:00.000Z',
    ...overrides,
  };
}

describe('food journal', () => {
  it('150 g × 80 kcal/100 g = 120 kcal', () => {
    expect(entryKcal({ portionGrams: 150, kcalPer100g: 80 })).toBe(120);
    expect(entryKcal({ portionGrams: 33, kcalPer100g: 52 })).toBe(17);
  });

  it('a missing value is unknown, never zero; 0 kcal/100 g is 0 for any portion', () => {
    expect(entryKcal({ portionGrams: 150 })).toBeUndefined();
    expect(entryKcal({ kcalPer100g: 80 })).toBeUndefined();
    expect(entryKcal({})).toBeUndefined();
    expect(entryKcal({ kcalPer100g: 0 })).toBe(0);
  });

  it('a day with an unknown entry is incomplete and sums only the known values', () => {
    const day = [
      entry(),
      entry({ id: '3d4e5f60-7182-4c9d-8e1f-2a3b4c5d6e7f', time: '12:00', description: 'Баница', portionGrams: undefined, waterMl: 300, habitDone: true }),
      entry({ id: '4e5f6071-8293-4dae-8f20-3b4c5d6e7f80', time: '15:00', description: 'Вода', portionGrams: undefined, kcalPer100g: 0, waterMl: 500 }),
    ];
    expect(dayTotals(day)).toEqual({ kcal: 120, complete: false, unknown: 1, waterMl: 800, habits: 1, count: 3 });
    expect(dayTotals([entry()])).toMatchObject({ kcal: 120, complete: true, unknown: 0 });
    expect(dayTotals([])).toMatchObject({ kcal: 0, complete: true, count: 0 });
  });

  it('lists one day in time order', () => {
    const a = entry({ id: '5f607182-93a4-4ebf-9031-4c5d6e7f8091', time: '19:10' });
    const b = entry({ time: '07:05' });
    const other = entry({ id: '60718293-a4b5-4fc0-8142-5d6e7f8091a2', localDate: '2027-01-05' });
    expect(entriesOn([a, other, b], '2027-01-04').map((e) => e.time)).toEqual(['07:05', '19:10']);
  });

  it('validates the quick entry with a decimal comma; only time and description are required', () => {
    const draft = { ...emptyFoodDraft('8:05'), description: ' Ориз ', grams: '150', kcalPer100g: '130,5', state: 'cooked' as const };
    expect(checkFoodDraft(draft)).toEqual({
      ok: true,
      value: { time: '08:05', description: 'Ориз', state: 'cooked', portionGrams: 150, kcalPer100g: 130.5, habitDone: false },
    });
    expect(checkFoodDraft({ ...emptyFoodDraft('12:00'), description: 'Ябълка' })).toEqual({
      ok: true,
      value: { time: '12:00', description: 'Ябълка', state: 'unknown', habitDone: false },
    });
    expect(checkFoodDraft({ ...emptyFoodDraft('25:00'), grams: '-1', kcalPer100g: '2000', waterMl: '1,5' })).toEqual({
      ok: false,
      invalid: ['time', 'description', 'grams', 'kcalPer100g', 'waterMl'],
    });
  });

  it('edits keep the decimal comma', () => {
    expect(draftFromEntry(entry({ portionGrams: 62.5, habitDone: true }))).toMatchObject({ grams: '62,5', kcalPer100g: '80', habitDone: true });
  });

  it('local time follows the time zone', () => {
    expect(localTimeOf(Date.parse('2027-01-04T06:30:00Z'), 'Europe/Sofia')).toBe('08:30');
    expect(localTimeOf(Date.parse('2027-07-04T21:59:00Z'), 'Europe/Sofia')).toBe('00:59');
  });

  it('a v1 entry written before the habit check is migrated to v2 without inventing an answer', async () => {
    const adapter = new MemoryStorage();
    const { habitDone: _none, ...v2 } = entry();
    const v1 = { ...v2, schemaVersion: 1 };
    await adapter.put('food', { id: v1.id, profileId: PROFILE_ID, schemaVersion: 1, updatedAtUtc: v1.updatedAtUtc, json: JSON.stringify(v1) });
    const migrated = await new Repository(adapter).get('food', v1.id);
    expect(migrated).toEqual({ ...v2, schemaVersion: 2 });
    expect(migrated).not.toHaveProperty('habitDone');
  });
});
