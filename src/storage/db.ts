import Dexie, { type Table } from 'dexie';
import { decodePack } from '../packs/pack';

export interface StoredPack { id: string; title: string; subject: string; bytes: Uint8Array; savedAt: number }

class DB extends Dexie {
  packs!: Table<StoredPack, string>;
  constructor() { super('studypack'); this.version(1).stores({ packs: 'id, savedAt' }); }
}
export const db = new DB();

// The one way in: a pack is always checked before it is stored.
export async function savePack(bytes: Uint8Array): Promise<StoredPack> {
  const p = decodePack(bytes);
  const row = { id: p.id, title: p.title, subject: p.subject, bytes, savedAt: Date.now() };
  try { await db.packs.put(row); } catch { throw new Error('Could not save. The phone may be out of space.'); }
  void navigator.storage?.persist?.().catch(() => {});
  return row;
}
