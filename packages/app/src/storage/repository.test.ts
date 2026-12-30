import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeProfile } from '../../../planner/src/test-fixtures';
import { MemoryStorage } from './memory';
import { MIGRATIONS, Repository, StorageError } from './repository';

const session = JSON.parse(
  readFileSync(new URL('../../../contracts/fixtures/session.strength.v1.json', import.meta.url), 'utf8'),
);

describe('Repository', () => {
  it('round-trips a profile and a session per owner', async () => {
    const repo = new Repository(new MemoryStorage());
    const profile = makeProfile();
    await repo.save('profiles', profile);
    await repo.save('sessions', session);
    expect(await repo.get('profiles', profile.id)).toEqual(profile);
    expect(await repo.list('sessions', profile.id)).toHaveLength(1);
    expect(await repo.list('sessions', '00000000-0000-4000-8000-000000000000')).toHaveLength(0);
  });

  it('rejects invalid data on write and corrupted data on read', async () => {
    const adapter = new MemoryStorage();
    const repo = new Repository(adapter);
    await expect(repo.save('sessions', { ...session, elapsedMs: -5 })).rejects.toThrow();
    await adapter.put('sessions', { id: 'x', profileId: 'p', schemaVersion: 1, updatedAtUtc: '', json: '{"foo":1}' });
    await expect(repo.get('sessions', 'x')).rejects.toBeInstanceOf(StorageError);
  });

  it('refuses records written by a newer app version', async () => {
    const adapter = new MemoryStorage();
    await adapter.put('sessions', { id: 'x', profileId: 'p', schemaVersion: 99, updatedAtUtc: '', json: JSON.stringify(session) });
    await expect(new Repository(adapter).get('sessions', 'x')).rejects.toMatchObject({ code: 'future_version' });
  });

  it('migrates a v1 profile written by the first release to v2 with default preferences', async () => {
    const adapter = new MemoryStorage();
    const { preferences: _dropped, ...v2 } = makeProfile();
    const v1 = { ...v2, schemaVersion: 1 };
    await adapter.put('profiles', { id: v1.id, profileId: v1.id, schemaVersion: 1, updatedAtUtc: v1.updatedAtUtc, json: JSON.stringify(v1) });
    expect(await new Repository(adapter).get('profiles', v1.id)).toEqual(makeProfile());
  });

  it('migrates a v2 profile to v3 keeping its demo choice and reading descriptions aloud by default', async () => {
    const adapter = new MemoryStorage();
    const v3 = makeProfile({ preferences: { demoMedia: 'illustration', voiceGuide: 'full' } });
    const v2 = { ...v3, schemaVersion: 2, preferences: { demoMedia: 'illustration' } };
    await adapter.put('profiles', { id: v2.id, profileId: v2.id, schemaVersion: 2, updatedAtUtc: v2.updatedAtUtc, json: JSON.stringify(v2) });
    expect(await new Repository(adapter).get('profiles', v2.id)).toEqual(v3);
  });

  it('wipeAll deletes everything', async () => {
    expect(MIGRATIONS.sessions).toEqual({});
    const repo = new Repository(new MemoryStorage());
    await repo.save('sessions', session);
    await repo.wipeAll();
    expect(await repo.list('sessions', session.profileId)).toHaveLength(0);
  });
});
