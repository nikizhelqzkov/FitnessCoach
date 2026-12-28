import { readFileSync } from 'node:fs';
import { CATALOG } from '@fc/content';
import type { BackupPayload, Plan, SessionRecord, WorkoutTemplate } from '@fc/contracts';
import { generatePlan } from '@fc/planner';
import { describe, expect, it } from 'vitest';
import { WebBackupCrypto } from '../../../../apps/web-family/src/backupCrypto';
import { makeProfile, PLAN_ID } from '../../../planner/src/test-fixtures';
import { BackupCryptoError } from '../ports';
import { MemoryStorage } from '../storage/memory';
import { Repository } from '../storage/repository';
import type { Collection, RawRecord } from '../storage/types';
import {
  backupFileName,
  BackupFormatError,
  buildBackup,
  checkNewPassphrase,
  decryptBackup,
  encryptBackup,
  parseEnvelope,
  passphraseStrength,
  readBackupData,
  restoreBackup,
} from './backup';
import { startLive, toCheckpoint } from './liveSession';

const session = JSON.parse(
  readFileSync(new URL('../../../contracts/fixtures/session.strength.v1.json', import.meta.url), 'utf8'),
) as SessionRecord;
const crypto = new WebBackupCrypto(globalThis.crypto);
const PASSPHRASE = 'зелена ябълка 42';
const META = { createdAtUtc: '2027-01-10T09:00:00.000Z', appVersion: '0.1.0' };
const OTHER_PROFILE_ID = '9d7e6f5a-4b3c-4d2e-8f1a-0b9c8d7e6f5a';
const CHECKPOINT_SESSION = '7e6d5c4b-3a29-4180-9f8e-7d6c5b4a3921';
const TEMPLATE: WorkoutTemplate = {
  schemaVersion: 1,
  id: '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b',
  profileId: makeProfile().id,
  name: 'Сутрешна',
  locationId: 'home',
  exerciseIds: ['bw.wall_pushup'],
  format: { mode: 'intervals', workSec: 20, rounds: 2 },
  createdAtUtc: '2027-01-04T08:00:00.000Z',
  updatedAtUtc: '2027-01-04T08:00:00.000Z',
};

function makePlan(): Plan {
  const res = generatePlan({
    profile: makeProfile(),
    catalog: CATALOG,
    startDate: '2027-01-04',
    seed: 'backup',
    planId: PLAN_ID,
    createdAtUtc: '2027-01-04T08:00:00.000Z',
  });
  if (res.status !== 'ok') throw new Error(res.status);
  return res.plan;
}

async function seeded(): Promise<Repository> {
  const repo = new Repository(new MemoryStorage());
  await repo.save('profiles', makeProfile());
  await repo.save('plans', makePlan());
  await repo.save('sessions', session);
  return repo;
}

async function otherDevice(): Promise<Repository> {
  const repo = new Repository(new MemoryStorage());
  await repo.save('profiles', makeProfile({ id: OTHER_PROFILE_ID, age: 30 }));
  return repo;
}

async function payloadOf(repo: Repository): Promise<BackupPayload> {
  const data = await readBackupData(repo);
  if (!data) throw new Error('no profile');
  return buildBackup(data, META);
}

describe('backup', { timeout: 30_000 }, () => {
  it('round-trips profile, plan and sessions through an encrypted file and replaces the data on another device', async () => {
    const original = await seeded();
    const payload = await payloadOf(original);
    expect(payload).toMatchObject({ format: 'fitnesscoach-backup', formatVersion: 1, ...META });
    expect(payload.plans).toHaveLength(1);
    expect(payload.sessions).toHaveLength(1);

    const file = await encryptBackup(crypto, payload, PASSPHRASE);
    expect(file).not.toContain(session.sessionId);
    const decrypted = await decryptBackup(crypto, parseEnvelope(file), PASSPHRASE);

    const target = await otherDevice();
    await restoreBackup(target, decrypted);
    expect(await readBackupData(target)).toEqual(await readBackupData(original));
    expect(await target.get('profiles', OTHER_PROFILE_ID)).toBeUndefined();
  });

  it('a wrong passphrase rejects with the typed error and changes nothing', async () => {
    const file = await encryptBackup(crypto, await payloadOf(await seeded()), PASSPHRASE);
    await expect(decryptBackup(crypto, parseEnvelope(file), 'друга парола 42')).rejects.toBeInstanceOf(BackupCryptoError);
  });

  it('restores a backup from the first release: a v1 profile without preferences is migrated to v2', async () => {
    const { preferences: _dropped, ...rest } = makeProfile();
    const payload = { ...(await payloadOf(await seeded())), profile: { ...rest, schemaVersion: 1 } };
    const target = await otherDevice();
    await restoreBackup(target, JSON.parse(JSON.stringify(payload)));
    expect(await target.get('profiles', rest.id)).toEqual(makeProfile());
    expect(await target.list('sessions', rest.id)).toHaveLength(1);
  });

  it.each([
    ['a corrupted session', (p: BackupPayload) => ({ ...p, sessions: [{ ...session, elapsedMs: -5 }] })],
    ['a record from a newer app version', (p: BackupPayload) => ({ ...p, sessions: [{ ...session, schemaVersion: 99 }] })],
    ['a record of another profile', (p: BackupPayload) => ({ ...p, sessions: [{ ...session, profileId: OTHER_PROFILE_ID }] })],
    ['an unknown format', (p: BackupPayload) => ({ ...p, format: 'something-else' })],
    ['a missing collection', ({ food: _food, ...p }: BackupPayload) => p],
  ])('rejects %s before touching existing data', async (_name, corrupt) => {
    const target = await otherDevice();
    const before = await readBackupData(target);
    await expect(restoreBackup(target, corrupt(await payloadOf(await seeded())))).rejects.toBeInstanceOf(BackupFormatError);
    expect(await readBackupData(target)).toEqual(before);
  });

  it('personal templates travel in the backup; the unfinished-session checkpoint never does', async () => {
    const original = await seeded();
    await original.save('templates', TEMPLATE);
    const workout = makePlan().days.find((d) => d.workout)?.workout;
    if (!workout) throw new Error('no workout');
    const started = { mono: 0, utcMs: Date.parse('2027-01-04T08:00:00.000Z') };
    const cp = toCheckpoint(startLive(CHECKPOINT_SESSION, started), { profileId: TEMPLATE.profileId, timezone: 'Europe/Sofia', workout }, 'sets', started);
    await original.save('checkpoints', cp);
    const payload = await payloadOf(original);
    expect(payload.templates).toEqual([TEMPLATE]);
    expect(Object.keys(payload)).not.toContain('checkpoints');
    expect(JSON.stringify(payload)).not.toContain(CHECKPOINT_SESSION);

    const target = await otherDevice();
    await target.save('checkpoints', { ...cp, profileId: OTHER_PROFILE_ID });
    await restoreBackup(target, await decryptBackup(crypto, parseEnvelope(await encryptBackup(crypto, payload, PASSPHRASE)), PASSPHRASE));
    expect(await target.list('templates', TEMPLATE.profileId)).toEqual([TEMPLATE]);
    expect(await target.get('checkpoints', 'active')).toBeUndefined();
  });

  it('restores a backup written before templates existed', async () => {
    const { templates: _none, ...older } = await payloadOf(await seeded());
    const target = await otherDevice();
    await restoreBackup(target, JSON.parse(JSON.stringify(older)));
    expect((await readBackupData(target))?.templates).toEqual([]);
    expect(await target.list('sessions', TEMPLATE.profileId)).toHaveLength(1);
  });

  it('puts the previous data back when writing the backup fails midway', async () => {
    class FailingSessions extends MemoryStorage {
      failing = false;
      override async put(c: Collection, record: RawRecord) {
        if (this.failing && c === 'sessions') throw new Error('disk full');
        return super.put(c, record);
      }
    }
    const adapter = new FailingSessions();
    const target = new Repository(adapter);
    await target.save('profiles', makeProfile({ id: OTHER_PROFILE_ID, age: 30 }));
    const before = await readBackupData(target);
    adapter.failing = true;
    await expect(restoreBackup(target, await payloadOf(await seeded()))).rejects.toThrow('disk full');
    expect(await readBackupData(target)).toEqual(before);
  });

  it('accepts only FitnessCoach envelopes with sane KDF parameters', () => {
    expect(() => parseEnvelope('not json')).toThrow(BackupFormatError);
    expect(() => parseEnvelope('{"format":"x"}')).toThrow(BackupFormatError);
    const envelope = JSON.parse(readFileSync(new URL('../../../contracts/fixtures/backup-envelope.v1.json', import.meta.url), 'utf8'));
    expect(parseEnvelope(JSON.stringify(envelope)).kdf.iterations).toBe(600_000);
    expect(() => parseEnvelope(JSON.stringify({ ...envelope, kdf: { ...envelope.kdf, iterations: 1e9 } }))).toThrow(BackupFormatError);
  });

  it('passphrase rules: at least 10 characters, typed twice, with a strength hint', () => {
    expect(checkNewPassphrase('кратка', 'кратка')).toBe('tooShort');
    expect(checkNewPassphrase('достатъчно дълга', 'достатъчно длъга')).toBe('mismatch');
    expect(checkNewPassphrase('достатъчно дълга', 'достатъчно дълга')).toBeUndefined();
    expect(passphraseStrength('123456789')).toBe('tooShort');
    expect(passphraseStrength('aaaaaaaaaaaa')).toBe('weak');
    expect(passphraseStrength('Ябълка-2026')).toBe('fair');
    expect(passphraseStrength('зелена ябълка на масата')).toBe('strong');
    expect(backupFileName('2027-01-10')).toBe('fitnesscoach-backup-2027-01-10.fcbackup');
  });
});
