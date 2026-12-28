import type { FoodEntry, Measurement } from '@fc/contracts';
import type React from 'react';
import { useCallback, useMemo } from 'react';
import type { AppData } from './state';
import type { Repository } from './storage/repository';

type SetData = React.Dispatch<React.SetStateAction<AppData>>;

export interface JournalActions {
  saveMeasurements(items: Measurement[]): Promise<void>;
  deleteMeasurement(id: string): Promise<void>;
  saveFood(entry: FoodEntry): Promise<void>;
  deleteFood(id: string): Promise<void>;
}

function replaceAll<T extends { id: string }>(list: readonly T[], items: readonly T[]): T[] {
  const ids = new Set(items.map((i) => i.id));
  return [...list.filter((x) => !ids.has(x.id)), ...items];
}

export function useJournalActions(repository: Repository, setData: SetData): JournalActions {
  const saveMeasurements = useCallback(
    async (items: Measurement[]) => {
      for (const m of items) await repository.save('measurements', m);
      setData((prev) => ({ ...prev, measurements: replaceAll(prev.measurements, items) }));
    },
    [repository, setData],
  );
  const deleteMeasurement = useCallback(
    async (id: string) => {
      await repository.remove('measurements', id);
      setData((prev) => ({ ...prev, measurements: prev.measurements.filter((m) => m.id !== id) }));
    },
    [repository, setData],
  );
  const saveFood = useCallback(
    async (entry: FoodEntry) => {
      await repository.save('food', entry);
      setData((prev) => ({ ...prev, food: replaceAll(prev.food, [entry]) }));
    },
    [repository, setData],
  );
  const deleteFood = useCallback(
    async (id: string) => {
      await repository.remove('food', id);
      setData((prev) => ({ ...prev, food: prev.food.filter((e) => e.id !== id) }));
    },
    [repository, setData],
  );
  return useMemo(() => ({ saveMeasurements, deleteMeasurement, saveFood, deleteFood }), [saveMeasurements, deleteMeasurement, saveFood, deleteFood]);
}
