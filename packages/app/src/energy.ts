import type { SessionRecord, Workout } from '@fc/contracts';
import { getExercise } from '@fc/content';
import { plannedKcal, sessionKcal } from '@fc/planner';
import { useMemo } from 'react';
import { bodyWeightKg } from './domain/energy';
import { useAppState } from './state';

const categoryOf = (id: string) => getExercise(id)?.category;

/** Calorie estimates for the person's current weight; undefined until a weight is known. */
export function useEnergy() {
  const { profile, measurements } = useAppState();
  const kg = bodyWeightKg(profile, measurements);
  return useMemo(
    () =>
      kg === undefined
        ? undefined
        : {
            kg,
            session: (record: SessionRecord) => sessionKcal(record, kg, categoryOf),
            planned: (workout: Workout) => plannedKcal(workout.steps, kg, categoryOf),
          },
    [kg],
  );
}
