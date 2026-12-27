import { COLLECTIONS, type Collection, type RawRecord, type StorageAdapter } from '@fc/app';
import { open, type DB } from '@op-engineering/op-sqlite';
import NativeSecureKey from '../specs/NativeSecureKey';

const DB_NAME = 'fitnesscoach.db';

function toRecord(row: Record<string, unknown>): RawRecord {
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    schemaVersion: Number(row.schema_version),
    updatedAtUtc: String(row.updated_at),
    json: String(row.json),
  };
}

/** SQLCipher-encrypted store; table names come from a fixed list, values are always bound parameters. */
class SqlCipherStorage implements StorageAdapter {
  constructor(private readonly db: DB) {}

  async get(c: Collection, id: string) {
    const res = await this.db.execute(`SELECT * FROM ${c} WHERE id = ?`, [id]);
    const row = res.rows[0];
    return row ? toRecord(row) : undefined;
  }

  async put(c: Collection, r: RawRecord) {
    await this.db.execute(
      `INSERT INTO ${c} (id, profile_id, schema_version, updated_at, json) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET profile_id = excluded.profile_id, schema_version = excluded.schema_version,
       updated_at = excluded.updated_at, json = excluded.json`,
      [r.id, r.profileId, r.schemaVersion, r.updatedAtUtc, r.json],
    );
  }

  async list(c: Collection, profileId: string) {
    const res = await this.db.execute(`SELECT * FROM ${c} WHERE profile_id = ? ORDER BY updated_at`, [profileId]);
    return res.rows.map(toRecord);
  }

  async listAll(c: Collection) {
    const res = await this.db.execute(`SELECT * FROM ${c} ORDER BY updated_at`);
    return res.rows.map(toRecord);
  }

  async remove(c: Collection, id: string) {
    await this.db.execute(`DELETE FROM ${c} WHERE id = ?`, [id]);
  }

  async wipeAll() {
    await this.db.transaction(async (tx) => {
      for (const c of COLLECTIONS) await tx.execute(`DELETE FROM ${c}`);
    });
  }
}

export async function openEncryptedStorage(): Promise<StorageAdapter> {
  const encryptionKey = await NativeSecureKey.getOrCreateDatabaseKey();
  const db = open({ name: DB_NAME, encryptionKey });
  for (const c of COLLECTIONS) {
    await db.execute(
      `CREATE TABLE IF NOT EXISTS ${c} (id TEXT PRIMARY KEY NOT NULL, profile_id TEXT NOT NULL,
       schema_version INTEGER NOT NULL, updated_at TEXT NOT NULL, json TEXT NOT NULL)`,
    );
    await db.execute(`CREATE INDEX IF NOT EXISTS ${c}_profile ON ${c} (profile_id)`);
  }
  return new SqlCipherStorage(db);
}
