import { z } from 'zod';
import { IsoUtc } from './common';
import { Plan } from './plan';
import { Profile } from './profile';
import { SessionRecord } from './session';
import { WorkoutTemplate } from './template';
import { FoodEntry, Measurement } from './watch';

export const BACKUP_FORMAT = 'fitnesscoach-backup' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;

export const BackupPayload = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  createdAtUtc: IsoUtc,
  appVersion: z.string().min(1),
  profile: Profile,
  plans: z.array(Plan),
  sessions: z.array(SessionRecord),
  measurements: z.array(Measurement),
  food: z.array(FoodEntry),
  /** Added later in format version 1; backups written before carry none. */
  templates: z.array(WorkoutTemplate).default([]),
});
export type BackupPayload = z.infer<typeof BackupPayload>;

/** Encrypted envelope written to disk. Only ciphertext and KDF parameters, never plaintext. */
export const BackupEnvelope = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  kdf: z.object({
    name: z.literal('PBKDF2-SHA256'),
    iterations: z.number().int().min(100_000),
    saltB64: z.string().min(16),
  }),
  cipher: z.object({
    name: z.literal('AES-256-GCM'),
    ivB64: z.string().min(12),
  }),
  ciphertextB64: z.string().min(1),
});
export type BackupEnvelope = z.infer<typeof BackupEnvelope>;
