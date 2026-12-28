import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { Repository } from '@fc/app/src/storage/repository';
import type { RawRecord } from '@fc/app/src/storage/types';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import { IndexedDbStorage, openDatabase, openWebStorage, type EncryptedRow } from './storage';

const MARKER = 'пулс-и-ограничения';

function record(id: string, profileId: string, updatedAtUtc: string): RawRecord {
  return { id, profileId, schemaVersion: 1, updatedAtUtc, json: JSON.stringify({ id, note: MARKER }) };
}

async function rawRows(factory: IDBFactory, store: string): Promise<unknown[]> {
  const db = await openDatabase(factory);
  return new Promise((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('read failed'));
  });
}

describe('IndexedDbStorage', () => {
  it('round-trips records and lists them per profile ordered by update time', async () => {
    const storage = await openWebStorage(new IDBFactory());
    await storage.put('sessions', record('s2', 'p1', '2026-12-28T10:00:00.000Z'));
    await storage.put('sessions', record('s1', 'p1', '2026-12-27T10:00:00.000Z'));
    await storage.put('sessions', record('s3', 'p2', '2026-12-26T10:00:00.000Z'));
    expect(await storage.get('sessions', 's1')).toEqual(record('s1', 'p1', '2026-12-27T10:00:00.000Z'));
    expect(await storage.get('sessions', 'missing')).toBeUndefined();
    expect((await storage.list('sessions', 'p1')).map((r) => r.id)).toEqual(['s1', 's2']);
    expect((await storage.listAll('sessions')).map((r) => r.id)).toEqual(['s3', 's1', 's2']);
    expect(await storage.list('plans', 'p1')).toEqual([]);
  });

  it('overwrites by id and removes single records', async () => {
    const storage = await openWebStorage(new IDBFactory());
    await storage.put('plans', record('a', 'p1', '2026-12-01T00:00:00.000Z'));
    await storage.put('plans', { ...record('a', 'p1', '2026-12-02T00:00:00.000Z'), json: '{"v":2}' });
    await storage.put('plans', record('b', 'p1', '2026-12-03T00:00:00.000Z'));
    expect((await storage.get('plans', 'a'))?.json).toBe('{"v":2}');
    await storage.remove('plans', 'a');
    expect((await storage.listAll('plans')).map((r) => r.id)).toEqual(['b']);
  });

  it('keeps only ciphertext and a non-extractable key in IndexedDB', async () => {
    const factory = new IDBFactory();
    const storage = await openWebStorage(factory);
    const r = record('s1', 'p1', '2026-12-28T10:00:00.000Z');
    await storage.put('sessions', r);
    const [row] = (await rawRows(factory, 'sessions')) as EncryptedRow[];
    expect(row).toBeDefined();
    const stored = row as EncryptedRow;
    expect(Object.keys(stored).sort()).toEqual(['ciphertext', 'id', 'iv', 'profileId', 'schemaVersion', 'updatedAtUtc']);
    expect(stored.iv).toHaveLength(12);
    const bytes = new TextDecoder().decode(stored.ciphertext);
    expect(bytes).not.toContain(MARKER);
    expect(bytes).not.toContain(r.json);
    expect(JSON.stringify(Object.values(stored))).not.toContain(MARKER);
    const [key] = (await rawRows(factory, 'keys')) as CryptoKey[];
    expect(key?.extractable).toBe(false);
    expect(key?.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
  });

  it('uses a fresh IV for every write', async () => {
    const factory = new IDBFactory();
    const storage = await openWebStorage(factory);
    await storage.put('sessions', record('s1', 'p1', '2026-12-28T10:00:00.000Z'));
    await storage.put('sessions', record('s2', 'p1', '2026-12-28T10:00:00.000Z'));
    const rows = (await rawRows(factory, 'sessions')) as EncryptedRow[];
    expect(new Set(rows.map((r) => [...r.iv].join(','))).size).toBe(2);
  });

  it('survives reopening the database, as after a page reload', async () => {
    const factory = new IDBFactory();
    await (await openWebStorage(factory)).put('profiles', record('p1', 'p1', '2026-12-28T10:00:00.000Z'));
    const reopened = await openWebStorage(factory);
    expect(await reopened.get('profiles', 'p1')).toEqual(record('p1', 'p1', '2026-12-28T10:00:00.000Z'));
  });

  it('rejects rows whose metadata was changed outside the app', async () => {
    const factory = new IDBFactory();
    const storage = await openWebStorage(factory);
    await storage.put('sessions', record('s1', 'p1', '2026-12-28T10:00:00.000Z'));
    const [row] = (await rawRows(factory, 'sessions')) as EncryptedRow[];
    const db = await openDatabase(factory);
    await new Promise<void>((resolve) => {
      const tx = db.transaction('sessions', 'readwrite');
      tx.objectStore('sessions').put({ ...row, profileId: 'p2' });
      tx.oncomplete = () => resolve();
    });
    await expect(storage.get('sessions', 's1')).rejects.toThrow();
  });

  it('wipeAll deletes every record and the key, and keeps working afterwards', async () => {
    const factory = new IDBFactory();
    const storage = await openWebStorage(factory);
    await storage.put('profiles', record('p1', 'p1', '2026-12-28T10:00:00.000Z'));
    await storage.put('sessions', record('s1', 'p1', '2026-12-28T10:00:00.000Z'));
    await storage.wipeAll();
    expect(await storage.listAll('profiles')).toEqual([]);
    expect(await storage.listAll('sessions')).toEqual([]);
    expect(await rawRows(factory, 'keys')).toEqual([]);
    await storage.put('profiles', record('p2', 'p2', '2026-12-28T11:00:00.000Z'));
    expect(await rawRows(factory, 'keys')).toHaveLength(1);
    expect((await new IndexedDbStorage(await openDatabase(factory), globalThis.crypto).listAll('profiles')).map((r) => r.id)).toEqual(['p2']);
  });

  it('backs the validated Repository with a real profile', async () => {
    const repo = new Repository(await openWebStorage(new IDBFactory()));
    const profile = makeProfile();
    await repo.save('profiles', profile);
    expect(await repo.listAll('profiles')).toEqual([profile]);
  });
});
