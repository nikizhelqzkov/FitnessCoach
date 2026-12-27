import type { Collection, RawRecord, StorageAdapter } from './types';

export class MemoryStorage implements StorageAdapter {
  private readonly data = new Map<Collection, Map<string, RawRecord>>();

  private table(c: Collection): Map<string, RawRecord> {
    let t = this.data.get(c);
    if (!t) {
      t = new Map();
      this.data.set(c, t);
    }
    return t;
  }

  async get(c: Collection, id: string) {
    return this.table(c).get(id);
  }

  async put(c: Collection, record: RawRecord) {
    this.table(c).set(record.id, { ...record });
  }

  async list(c: Collection, profileId: string) {
    return [...this.table(c).values()].filter((r) => r.profileId === profileId);
  }

  async listAll(c: Collection) {
    return [...this.table(c).values()];
  }

  async remove(c: Collection, id: string) {
    this.table(c).delete(id);
  }

  async wipeAll() {
    this.data.clear();
  }
}
