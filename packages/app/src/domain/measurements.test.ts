import type { Measurement } from '@fc/contracts';
import { describe, expect, it } from 'vitest';
import { chartData, checkMeasurement, formatDecimal, manualMeasurement, previousValue, seriesOf } from './measurements';

const PROFILE_ID = '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d';
let n = 0;

function weight(localDate: string, value: number, time = '07:00:00'): Measurement {
  n += 1;
  return manualMeasurement('weight', value, {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    profileId: PROFILE_ID,
    nowUtc: `${localDate}T${time}.000Z`,
    localDate,
  });
}

describe('measurements', () => {
  it('accepts a decimal comma within the limits and rounds to 0.1', () => {
    expect(checkMeasurement('weight', '80,5')).toEqual({ status: 'ok', value: 80.5 });
    expect(checkMeasurement('weight', ' 80.04 ')).toEqual({ status: 'ok', value: 80 });
    expect(checkMeasurement('waist', '92')).toEqual({ status: 'ok', value: 92 });
    expect(checkMeasurement('weight', '')).toEqual({ status: 'empty' });
    expect(checkMeasurement('weight', 'abc')).toEqual({ status: 'invalid' });
    expect(checkMeasurement('weight', '29,9')).toEqual({ status: 'invalid' });
    expect(checkMeasurement('weight', '351')).toEqual({ status: 'invalid' });
    expect(checkMeasurement('waist', '39')).toEqual({ status: 'invalid' });
  });

  it('asks to confirm a jump of more than 3 kg / 5 cm from the previous value', () => {
    expect(checkMeasurement('weight', '83,5', 80.5)).toEqual({ status: 'ok', value: 83.5 });
    expect(checkMeasurement('weight', '83,6', 80.5)).toEqual({ status: 'confirm', value: 83.6, diff: 3.1 });
    expect(checkMeasurement('weight', '75', 80.5)).toEqual({ status: 'confirm', value: 75, diff: -5.5 });
    expect(checkMeasurement('waist', '97', 92)).toEqual({ status: 'ok', value: 97 });
    expect(checkMeasurement('waist', '97,5', 92)).toEqual({ status: 'confirm', value: 97.5, diff: 5.5 });
  });

  it('the previous value skips the entry being edited', () => {
    const a = weight('2027-01-01', 80);
    const b = weight('2027-01-02', 81);
    const series = seriesOf([b, a, manualMeasurement('waist', 90, { id: a.id, profileId: PROFILE_ID, nowUtc: a.measuredAtUtc, localDate: a.localDate })], 'weight');
    expect(series.map((m) => m.value)).toEqual([80, 81]);
    expect(previousValue(series, '2027-01-03T00:00:00.000Z')).toBe(81);
    expect(previousValue(series, b.measuredAtUtc, b.id)).toBe(80);
    expect(previousValue(series, a.measuredAtUtc, a.id)).toBeUndefined();
  });

  it('charts the last 8 weeks with the last value per day and a 7-day moving average', () => {
    const series = seriesOf(
      [
        weight('2026-11-01', 90),
        weight('2026-12-30', 82),
        weight('2027-01-03', 81),
        weight('2027-01-03', 80, '19:00:00'),
        weight('2027-01-08', 79),
        weight('2027-01-10', 80.2),
      ],
      'weight',
    );
    const chart = chartData(series, '2027-01-10');
    expect(chart?.from).toBe('2026-11-16');
    expect(chart?.values).toEqual([
      { day: 44, value: 82 },
      { day: 48, value: 80 },
      { day: 53, value: 79 },
      { day: 55, value: 80.2 },
    ]);
    expect(chart?.average).toEqual([
      { day: 44, value: 82 },
      { day: 48, value: 81 },
      { day: 53, value: 79.5 },
      { day: 55, value: 79.6 },
    ]);
    expect(chart).toMatchObject({ min: 79, max: 82 });
    expect(chartData(series, '2027-04-01')).toBeUndefined();
  });

  it('formats with a decimal comma', () => {
    expect(formatDecimal(80.06)).toBe('80,1');
    expect(formatDecimal(-0.4)).toBe('-0,4');
    expect(formatDecimal(80)).toBe('80');
  });
});
