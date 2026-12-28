import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  BackupEnvelope,
  IsoUtc,
  type BackupPayload,
  type FoodEntry,
  type Measurement,
  type Plan,
  type Profile,
  type SessionRecord,
  type WorkoutTemplate,
} from '@fc/contracts';
import { z } from 'zod';
import type { BackupCrypto } from '../ports';
import { decodeEntity, StorageError, type Repository } from '../storage/repository';
import type { Collection, EntityOf } from '../storage/types';

/** Everything worth keeping. The unfinished-session checkpoint is left out: its clock anchors mean nothing on another device. */
export interface BackupData {
  profile: Profile;
  plans: Plan[];
  sessions: SessionRecord[];
  measurements: Measurement[];
  food: FoodEntry[];
  templates: WorkoutTemplate[];
}

export interface BackupMeta {
  createdAtUtc: string;
  appVersion: string;
}

export const BACKUP_MIME = 'application/json';
export const BACKUP_EXTENSION = '.fcbackup';
export const MIN_PASSPHRASE_LENGTH = 10;
// Upper bound for an untrusted envelope, so a crafted file cannot freeze the device.
const MAX_ITERATIONS = 5_000_000;

/** The file is not a FitnessCoach backup, or its content does not pass validation. */
export class BackupFormatError extends Error {
  readonly code = 'invalid_backup';

  constructor(options?: ErrorOptions) {
    super('invalid_backup', options);
    this.name = 'BackupFormatError';
  }
}

export function isBackupFormatError(error: unknown): boolean {
  return error instanceof BackupFormatError;
}

export function backupFileName(localDate: string): string {
  return `fitnesscoach-backup-${localDate}${BACKUP_EXTENSION}`;
}

export async function readBackupData(repository: Repository): Promise<BackupData | undefined> {
  const profile = (await repository.listAll('profiles'))[0];
  if (!profile) return undefined;
  return {
    profile,
    plans: await repository.list('plans', profile.id),
    sessions: await repository.list('sessions', profile.id),
    measurements: await repository.list('measurements', profile.id),
    food: await repository.list('food', profile.id),
    templates: await repository.list('templates', profile.id),
  };
}

export function buildBackup(data: BackupData, meta: BackupMeta): BackupPayload {
  return { format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, ...meta, ...data };
}

/** Records may come from an older app version; each one is migrated and validated individually. */
const VersionedRecord = z.looseObject({ schemaVersion: z.number().int().min(1) });
type VersionedRecord = z.infer<typeof VersionedRecord>;

const BackupWire = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  createdAtUtc: IsoUtc,
  appVersion: z.string().min(1).max(40),
  profile: VersionedRecord,
  plans: z.array(VersionedRecord),
  sessions: z.array(VersionedRecord),
  measurements: z.array(VersionedRecord),
  food: z.array(VersionedRecord),
  templates: z.array(VersionedRecord).default([]),
});

function decode<C extends Collection>(c: C, record: VersionedRecord): EntityOf<C> {
  return decodeEntity(c, record, record.schemaVersion, String(record.id ?? record.sessionId ?? '?'));
}

/** Validates (and migrates) everything before anything on the device is touched. */
export function parseBackup(input: unknown): BackupPayload {
  const wire = BackupWire.safeParse(input);
  if (!wire.success) throw new BackupFormatError({ cause: wire.error });
  const w = wire.data;
  try {
    const payload: BackupPayload = {
      format: w.format,
      formatVersion: w.formatVersion,
      createdAtUtc: w.createdAtUtc,
      appVersion: w.appVersion,
      profile: decode('profiles', w.profile),
      plans: w.plans.map((r) => decode('plans', r)),
      sessions: w.sessions.map((r) => decode('sessions', r)),
      measurements: w.measurements.map((r) => decode('measurements', r)),
      food: w.food.map((r) => decode('food', r)),
      templates: w.templates.map((r) => decode('templates', r)),
    };
    const owned = [...payload.plans, ...payload.sessions, ...payload.measurements, ...payload.food, ...payload.templates];
    if (owned.some((r) => r.profileId !== payload.profile.id)) throw new BackupFormatError();
    return payload;
  } catch (error) {
    if (error instanceof StorageError) throw new BackupFormatError({ cause: error });
    throw error;
  }
}

async function writeAll(repository: Repository, data: BackupData): Promise<void> {
  await repository.save('profiles', data.profile);
  for (const plan of data.plans) await repository.save('plans', plan);
  for (const session of data.sessions) await repository.save('sessions', session);
  for (const m of data.measurements) await repository.save('measurements', m);
  for (const f of data.food) await repository.save('food', f);
  for (const t of data.templates) await repository.save('templates', t);
}

/** Replaces all local data with the backup; puts the previous data back if writing fails. */
export async function restoreBackup(repository: Repository, input: unknown): Promise<BackupPayload> {
  const payload = parseBackup(input);
  // Unreadable current data must not block a restore – that is exactly when a backup is needed.
  const previous = await readBackupData(repository).catch(() => undefined);
  await repository.wipeAll();
  try {
    await writeAll(repository, payload);
  } catch (error) {
    await repository.wipeAll();
    if (previous) await writeAll(repository, previous);
    throw error;
  }
  return payload;
}

export function parseEnvelope(text: string): BackupEnvelope {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    throw new BackupFormatError({ cause });
  }
  const parsed = BackupEnvelope.safeParse(json);
  if (!parsed.success) throw new BackupFormatError({ cause: parsed.error });
  if (parsed.data.kdf.iterations > MAX_ITERATIONS) throw new BackupFormatError();
  return parsed.data;
}

export async function encryptBackup(crypto: BackupCrypto, payload: BackupPayload, passphrase: string): Promise<string> {
  return JSON.stringify(await crypto.encrypt(JSON.stringify(payload), passphrase));
}

export async function decryptBackup(crypto: BackupCrypto, envelope: BackupEnvelope, passphrase: string): Promise<BackupPayload> {
  const plaintext = await crypto.decrypt(envelope, passphrase);
  let json: unknown;
  try {
    json = JSON.parse(plaintext);
  } catch (cause) {
    throw new BackupFormatError({ cause });
  }
  return parseBackup(json);
}

export type PassphraseIssue = 'tooShort' | 'mismatch';

export function checkNewPassphrase(passphrase: string, repeat: string): PassphraseIssue | undefined {
  if ([...passphrase].length < MIN_PASSPHRASE_LENGTH) return 'tooShort';
  if (passphrase !== repeat) return 'mismatch';
  return undefined;
}

export type PassphraseStrength = 'tooShort' | 'weak' | 'fair' | 'strong';

const isDigit = (c: string) => c >= '0' && c <= '9';
const CHARACTER_CLASSES: readonly ((c: string) => boolean)[] = [
  (c) => c !== c.toUpperCase(),
  (c) => c !== c.toLowerCase(),
  isDigit,
  (c) => c.toLowerCase() === c.toUpperCase() && !isDigit(c),
];

/** A hint only: length matters most, then variety. */
export function passphraseStrength(passphrase: string): PassphraseStrength {
  const chars = [...passphrase];
  if (chars.length < MIN_PASSPHRASE_LENGTH) return 'tooShort';
  const classes = CHARACTER_CLASSES.filter((inClass) => chars.some(inClass)).length;
  if (new Set(chars).size < 6) return 'weak';
  if (chars.length >= 16 || (chars.length >= 12 && classes >= 3)) return 'strong';
  return 'fair';
}
