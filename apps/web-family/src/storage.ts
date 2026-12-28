import { COLLECTIONS, type Collection, type RawRecord, type StorageAdapter } from '@fc/app/src/storage/types';

const DB_NAME = 'fitnesscoach';
// Bump when COLLECTIONS grows so onupgradeneeded creates the new stores.
const DB_VERSION = 2;
const KEY_STORE = 'keys';
const KEY_ID = 'records';
const PROFILE_INDEX = 'byProfile';
const IV_BYTES = 12;

/** What IndexedDB holds: routing metadata in the clear, the health data only as AES-GCM ciphertext. */
export interface EncryptedRow {
  id: string;
  profileId: string;
  schemaVersion: number;
  updatedAtUtc: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function completion(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function isCryptoKey(value: unknown): value is CryptoKey {
  return typeof value === 'object' && value !== null && 'algorithm' in value && 'usages' in value;
}

/** Binds the ciphertext to its collection and metadata, so rows cannot be swapped or relabelled unnoticed. */
function associatedData(collection: Collection, r: Omit<RawRecord, 'json'>): Uint8Array<ArrayBuffer> {
  return encoder.encode(JSON.stringify([collection, r.id, r.profileId, r.schemaVersion, r.updatedAtUtc]));
}

const byUpdatedAt = (a: EncryptedRow, b: EncryptedRow) => Number(a.updatedAtUtc > b.updatedAtUtc) - Number(a.updatedAtUtc < b.updatedAtUtc);

export function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  const req = factory.open(DB_NAME, DB_VERSION);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const c of COLLECTIONS) {
      if (!db.objectStoreNames.contains(c)) db.createObjectStore(c, { keyPath: 'id' }).createIndex(PROFILE_INDEX, 'profileId');
    }
    if (!db.objectStoreNames.contains(KEY_STORE)) db.createObjectStore(KEY_STORE);
  };
  return request(req).then((db) => {
    db.onversionchange = () => db.close();
    return db;
  });
}

/** IndexedDB + WebCrypto AES-256-GCM; the key is non-extractable and lives in the same database as a CryptoKey. */
export class IndexedDbStorage implements StorageAdapter {
  private key: Promise<CryptoKey> | undefined;

  constructor(
    private readonly db: IDBDatabase,
    private readonly crypto: Crypto,
  ) {}

  async get(c: Collection, id: string) {
    const row = await request<EncryptedRow | undefined>(this.db.transaction(c).objectStore(c).get(id));
    return row ? this.decrypt(c, row) : undefined;
  }

  async put(c: Collection, record: RawRecord) {
    const row = await this.encrypt(c, record);
    const tx = this.db.transaction(c, 'readwrite');
    tx.objectStore(c).put(row);
    await completion(tx);
  }

  async list(c: Collection, profileId: string) {
    const rows = await request<EncryptedRow[]>(this.db.transaction(c).objectStore(c).index(PROFILE_INDEX).getAll(profileId));
    return Promise.all(rows.sort(byUpdatedAt).map((row) => this.decrypt(c, row)));
  }

  async listAll(c: Collection) {
    const rows = await request<EncryptedRow[]>(this.db.transaction(c).objectStore(c).getAll());
    return Promise.all(rows.sort(byUpdatedAt).map((row) => this.decrypt(c, row)));
  }

  async remove(c: Collection, id: string) {
    const tx = this.db.transaction(c, 'readwrite');
    tx.objectStore(c).delete(id);
    await completion(tx);
  }

  async wipeAll() {
    const stores = [...COLLECTIONS, KEY_STORE];
    const tx = this.db.transaction(stores, 'readwrite');
    for (const s of stores) tx.objectStore(s).clear();
    await completion(tx);
    this.key = undefined;
  }

  private cryptoKey(): Promise<CryptoKey> {
    this.key ??= this.loadOrCreateKey().catch((error: unknown) => {
      this.key = undefined;
      throw error;
    });
    return this.key;
  }

  private async loadOrCreateKey(): Promise<CryptoKey> {
    const fresh = await this.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const tx = this.db.transaction(KEY_STORE, 'readwrite');
    const store = tx.objectStore(KEY_STORE);
    const existing: unknown = await request(store.get(KEY_ID));
    if (!isCryptoKey(existing)) store.put(fresh, KEY_ID);
    await completion(tx);
    return isCryptoKey(existing) ? existing : fresh;
  }

  private async encrypt(c: Collection, r: RawRecord): Promise<EncryptedRow> {
    const iv = this.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ciphertext = await this.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: associatedData(c, r) },
      await this.cryptoKey(),
      encoder.encode(r.json),
    );
    return { id: r.id, profileId: r.profileId, schemaVersion: r.schemaVersion, updatedAtUtc: r.updatedAtUtc, iv, ciphertext };
  }

  private async decrypt(c: Collection, row: EncryptedRow): Promise<RawRecord> {
    const plain = await this.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: row.iv, additionalData: associatedData(c, row) },
      await this.cryptoKey(),
      row.ciphertext,
    );
    return { id: row.id, profileId: row.profileId, schemaVersion: row.schemaVersion, updatedAtUtc: row.updatedAtUtc, json: decoder.decode(plain) };
  }
}

export async function openWebStorage(factory: IDBFactory = indexedDB, crypto: Crypto = globalThis.crypto): Promise<IndexedDbStorage> {
  return new IndexedDbStorage(await openDatabase(factory), crypto);
}
