import { LOAD_STEP_GROUPS } from '@fc/planner';
import { describe, expect, it } from 'vitest';
import { GYM, HOME_BARE } from '../../../planner/src/test-fixtures';
import { formatLoadSteps, groupValues, loadStepGroupsFor, parseLoadSteps, presentEquipment, withGroupValues } from './loadSteps';

const group = (id: string) => LOAD_STEP_GROUPS.find((g) => g.id === id)!;

describe('load steps input', () => {
  it.each([
    ['2, 4, 6, 8, 10', [2, 4, 6, 8, 10]],
    ['1,25; 2,5; 5', [1.25, 2.5, 5]],
    ['2,5 5 7,5', [2.5, 5, 7.5]],
    ['2.5, 5, 7.5,', [2.5, 5, 7.5]],
  ])('reads "%s" with a decimal comma', (input, values) => {
    expect(parseLoadSteps(input, 'list')).toEqual({ status: 'ok', values });
  });

  it.each([
    ['2,4,6', 'invalid'],
    ['0, 2', 'invalid'],
    ['-2', 'invalid'],
    ['abc', 'invalid'],
    ['4, 2, 6', 'notAscending'],
    ['2, 4, 4', 'duplicate'],
    ['10, 600', 'tooHeavy'],
    [Array.from({ length: 61 }, (_, i) => i + 1).join('; '), 'tooMany'],
  ])('rejects "%s"', (input, reason) => {
    expect(parseLoadSteps(input, 'list')).toEqual({ status: 'invalid', errorKey: `loadSteps.errors.${reason}` });
  });

  it('an increment is exactly one positive value; an empty field means "not entered"', () => {
    expect(parseLoadSteps('2,5', 'increment')).toEqual({ status: 'ok', values: [2.5] });
    expect(parseLoadSteps('2,5; 5', 'increment')).toEqual({ status: 'invalid', errorKey: 'loadSteps.errors.single' });
    expect(parseLoadSteps('   ', 'list')).toEqual({ status: 'empty' });
  });

  it('shows stored values with a decimal comma', () => {
    expect(formatLoadSteps([1.25, 2.5, 10])).toBe('1,25; 2,5; 10');
    expect(parseLoadSteps(formatLoadSteps([1.25, 2.5, 10]), 'list')).toEqual({ status: 'ok', values: [1.25, 2.5, 10] });
  });
});

describe('load steps per equipment', () => {
  it('offers fields only for equipment the person has', () => {
    expect(loadStepGroupsFor({ locations: [HOME_BARE] })).toEqual([]);
    expect(loadStepGroupsFor({ locations: [HOME_BARE, GYM] }).map((g) => g.id)).toEqual(['dumbbells', 'machines']);
  });

  it('a machine stack increment is stored under every machine the person has, keyed like the planner expects', () => {
    const present = presentEquipment({ locations: [GYM] });
    const steps = withGroupValues({ dumbbells: [2, 4] }, group('machines'), present, [5]);
    expect(steps.machine_leg_press).toEqual([5]);
    expect(steps.cable_station).toEqual([5]);
    expect(steps.dumbbells).toEqual([2, 4]);
    expect(groupValues(steps, group('machines'), present)).toEqual([5]);
    expect(Object.keys(withGroupValues(steps, group('machines'), present, undefined))).toEqual(['dumbbells']);
  });
});
