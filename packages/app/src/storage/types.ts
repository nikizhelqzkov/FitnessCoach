import { FoodEntry, Measurement, Plan, Profile, SessionCheckpoint, SessionRecord, WorkoutTemplate } from '@fc/contracts';
import type { z } from 'zod';

export const COLLECTIONS = ['profiles', 'plans', 'sessions', 'measurements', 'food', 'templates', 'checkpoints'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export interface RawRecord {
  id: string;
  profileId: string;
  schemaVersion: number;
  updatedAtUtc: string;
  json: string;
}

/** Platform port: SQLCipher on Android, IndexedDB + WebCrypto on web, memory in tests. */
export interface StorageAdapter {
  get(collection: Collection, id: string): Promise<RawRecord | undefined>;
  put(collection: Collection, record: RawRecord): Promise<void>;
  list(collection: Collection, profileId: string): Promise<RawRecord[]>;
  listAll(collection: Collection): Promise<RawRecord[]>;
  remove(collection: Collection, id: string): Promise<void>;
  wipeAll(): Promise<void>;
}

export const SCHEMAS = {
  profiles: Profile,
  plans: Plan,
  sessions: SessionRecord,
  measurements: Measurement,
  food: FoodEntry,
  templates: WorkoutTemplate,
  checkpoints: SessionCheckpoint,
} satisfies Record<Collection, z.ZodType>;

export type EntityOf<C extends Collection> = z.infer<(typeof SCHEMAS)[C]>;
