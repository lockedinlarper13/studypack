import Dexie, { type Table } from 'dexie';
import { decodePack, forRelease, type Pack } from '../packs/pack';
import { sha256 } from '../share/transfer';

export interface StoredPack {
  id: string; title: string; subject: string; language: string; level: string; edition: number;
  questions: number; bytes: Uint8Array; savedAt: number;
}

class DB extends Dexie {
  packs!: Table<StoredPack, string>;
  constructor() {
    super('studypack');
    this.version(1).stores({ packs: 'id, savedAt' });
    // Version 1 held only test files in pack format 1, which no longer opens.
    // From here on, an upgrade must keep every saved pack.
    this.version(2).stores({ packs: 'id, savedAt' }).upgrade((t) => t.table('packs').clear());
  }
}
export const db = new DB();

export const BLOCKED = 'This browser is blocking storage. Turn off private browsing, then try again.';
const isBlocked = (e: unknown) => ['OpenFailedError', 'MissingAPIError', 'DatabaseClosedError', 'SecurityError'].includes((e as Error).name);

// A pack as a student sees it: only the development version shows unchecked questions.
export function readPack(bytes: Uint8Array): Pack {
  const p = decodePack(bytes);
  return import.meta.env.DEV ? p : forRelease(p);
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

// The one way in: a pack is always checked before it is stored.
// Anyone can give a pack any id, so an id alone must never replace a saved pack.
// The first pack keeps its plain id. A different pack with that id is stored
// beside it, as id~fingerprint. Packs cannot fake that: "~" is not allowed in an id.
export async function savePack(bytes: Uint8Array): Promise<StoredPack> {
  const p = readPack(bytes);
  const hash = [...await sha256(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const beside = `${p.id}~${hash}`;
  let row: StoredPack;
  try {
    // One transaction, so two packs arriving together cannot take the same id.
    row = await db.transaction('rw', db.packs, async () => {
      const [plain, copy] = await db.packs.bulkGet([p.id, beside]);
      const id = copy || (plain && !sameBytes(plain.bytes, bytes)) ? beside : p.id;
      const r: StoredPack = {
        id, title: p.title, subject: p.subject, language: p.language, level: p.level, edition: p.edition,
        questions: p.questions.length, bytes, savedAt: Date.now(),
      };
      await db.packs.put(r);
      return r;
    });
  } catch (e) { throw new Error(isBlocked(e) ? BLOCKED : 'Could not save. The phone may be out of space.'); }
  void navigator.storage?.persist?.().catch(() => {});
  return row;
}
