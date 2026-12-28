import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Workout {
  id: string;
  version: number;
  title: string;
  mode: string;
  device: string;
  startMs: number;
  endMs: number;
  timezone: string;
}

export interface Weight {
  id: string;
  version: number;
  kg: number;
  timeMs: number;
  timezone: string;
}

export interface ExternalWeight {
  externalId: string;
  kg: number;
  timeMs: number;
}

export interface Spec extends TurboModule {
  /** 'available' | 'unavailable' | 'update_required' */
  availability(): Promise<string>;
  /** Granted keys: 'write_exercise' | 'write_weight' | 'read_weight'. */
  granted(): Promise<string[]>;
  requestAccess(): Promise<string[]>;
  revokeAccess(): Promise<void>;
  /** Upserts by clientRecordId/clientRecordVersion. */
  writeWorkouts(items: Workout[]): Promise<void>;
  writeWeights(items: Weight[]): Promise<void>;
  deleteWeights(ids: string[]): Promise<void>;
  /** Weights since `sinceMs` written by other apps; our own origin is excluded. */
  readWeights(sinceMs: number): Promise<ExternalWeight[]>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcHealthStore');
