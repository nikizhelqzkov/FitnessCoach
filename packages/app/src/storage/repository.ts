import { SCHEMAS, type Collection, type EntityOf, type RawRecord, type StorageAdapter } from './types';

type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/** Per collection: migrations[n] upgrades schemaVersion n → n+1. */
export const MIGRATIONS: Record<Collection, Record<number, Migration>> = {
  profiles: {
    1: (old) => ({ ...old, schemaVersion: 2, preferences: { demoMedia: 'video' } }),
  },
  plans: {},
  sessions: {},
  measurements: {},
  food: {},
};

export const CURRENT_VERSION: Record<Collection, number> = {
  profiles: 2,
  plans: 1,
  sessions: 1,
  measurements: 1,
  food: 1,
};

export class StorageError extends Error {
  constructor(
    readonly code: 'invalid_record' | 'future_version' | 'missing_migration',
    readonly collection: Collection,
    readonly id: string,
  ) {
    super(`${code} in ${collection}/${id}`);
  }
}

function migrate(c: Collection, raw: RawRecord): Record<string, unknown> {
  let value = JSON.parse(raw.json) as Record<string, unknown>;
  let version = raw.schemaVersion;
  if (version > CURRENT_VERSION[c]) throw new StorageError('future_version', c, raw.id);
  while (version < CURRENT_VERSION[c]) {
    const step = MIGRATIONS[c][version];
    if (!step) throw new StorageError('missing_migration', c, raw.id);
    value = step(value);
    version++;
  }
  return value;
}

type Meta = { id: string; profileId: string; updatedAtUtc: string };

function metaOf<C extends Collection>(c: C, entity: EntityOf<C>): Meta {
  const e = entity as Record<string, unknown>;
  const id = (c === 'sessions' ? e.sessionId : e.id) as string;
  const profileId = (c === 'profiles' ? e.id : e.profileId) as string;
  const updatedAtUtc = (e.updatedAtUtc ?? e.createdAtUtc) as string;
  return { id, profileId, updatedAtUtc };
}

/** Validates every record at the boundary – stored data is never trusted blindly. */
export class Repository {
  constructor(private readonly adapter: StorageAdapter) {}

  async save<C extends Collection>(c: C, entity: EntityOf<C>): Promise<void> {
    const valid = SCHEMAS[c].parse(entity) as EntityOf<C>;
    const meta = metaOf(c, valid);
    await this.adapter.put(c, { ...meta, schemaVersion: CURRENT_VERSION[c], json: JSON.stringify(valid) });
  }

  async get<C extends Collection>(c: C, id: string): Promise<EntityOf<C> | undefined> {
    const raw = await this.adapter.get(c, id);
    return raw ? this.decode(c, raw) : undefined;
  }

  async list<C extends Collection>(c: C, profileId: string): Promise<EntityOf<C>[]> {
    const raws = await this.adapter.list(c, profileId);
    return raws.map((r) => this.decode(c, r));
  }

  async listAll<C extends Collection>(c: C): Promise<EntityOf<C>[]> {
    const raws = await this.adapter.listAll(c);
    return raws.map((r) => this.decode(c, r));
  }

  async remove(c: Collection, id: string): Promise<void> {
    await this.adapter.remove(c, id);
  }

  async wipeAll(): Promise<void> {
    await this.adapter.wipeAll();
  }

  private decode<C extends Collection>(c: C, raw: RawRecord): EntityOf<C> {
    const parsed = SCHEMAS[c].safeParse(migrate(c, raw));
    if (!parsed.success) throw new StorageError('invalid_record', c, raw.id);
    return parsed.data as EntityOf<C>;
  }
}
