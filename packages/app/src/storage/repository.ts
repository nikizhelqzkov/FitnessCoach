import { SCHEMAS, type Collection, type EntityOf, type RawRecord, type StorageAdapter } from './types';

type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/** Per collection: migrations[n] upgrades schemaVersion n → n+1. */
export const MIGRATIONS: Record<Collection, Record<number, Migration>> = {
  profiles: {
    1: (old) => ({ ...old, schemaVersion: 2, preferences: { demoMedia: 'video' } }),
    2: (old) => ({ ...old, schemaVersion: 3, preferences: { ...(old.preferences as object), voiceGuide: 'full' } }),
  },
  plans: {},
  sessions: {},
  measurements: {},
  food: {
    1: (old) => ({ ...old, schemaVersion: 2 }),
  },
  templates: {},
  checkpoints: {
    1: (old) => ({ ...old, schemaVersion: 2 }),
  },
};

export const CURRENT_VERSION: Record<Collection, number> = {
  profiles: 3,
  plans: 1,
  sessions: 1,
  measurements: 1,
  food: 2,
  templates: 1,
  checkpoints: 2,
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

function migrate(c: Collection, old: Record<string, unknown>, schemaVersion: number, id: string): Record<string, unknown> {
  let value = old;
  let version = schemaVersion;
  if (version > CURRENT_VERSION[c]) throw new StorageError('future_version', c, id);
  while (version < CURRENT_VERSION[c]) {
    const step = MIGRATIONS[c][version];
    if (!step) throw new StorageError('missing_migration', c, id);
    value = step(value);
    version++;
  }
  return value;
}

/** Upgrades a stored or restored record to the current schema and validates it. */
export function decodeEntity<C extends Collection>(c: C, value: Record<string, unknown>, schemaVersion: number, id: string): EntityOf<C> {
  const parsed = SCHEMAS[c].safeParse(migrate(c, value, schemaVersion, id));
  if (!parsed.success) throw new StorageError('invalid_record', c, id);
  return parsed.data as EntityOf<C>;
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
    return decodeEntity(c, JSON.parse(raw.json) as Record<string, unknown>, raw.schemaVersion, raw.id);
  }
}
