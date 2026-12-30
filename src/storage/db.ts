import Dexie, { type Table } from 'dexie';
import { decodePack, forRelease, TEST_PACK, type Pack } from '../packs/pack';
import { afterAnswer, isDue, type Missed } from '../quiz/schedule';
import { sha256 } from '../share/transfer';

export interface StoredPack {
  id: string; title: string; subject: string; language: string; level: string; edition: number;
  questions: number; bytes: Uint8Array; savedAt: number;
}
// One missed question. Its position in the pack is enough, because a saved pack never changes.
export interface Progress extends Missed { packId: string; position: number }

// How a pack reached this phone. One row for each pack and way, so nothing is counted twice.
export type Way = 'download' | 'camera' | 'file';
interface Arrival { way: Way; hash: string; size: number }

class DB extends Dexie {
  packs!: Table<StoredPack, string>;
  progress!: Table<Progress, [string, number]>;
  meter!: Table<Arrival, [Way, string]>;
  constructor() {
    super('studypack');
    this.version(1).stores({ packs: 'id, savedAt' });
    // Version 1 held only test files in pack format 1, which no longer opens.
    // From here on, an upgrade must keep every saved pack.
    this.version(2).stores({ packs: 'id, savedAt' }).upgrade((t) => t.table('packs').clear());
    // Only adds tables. Saved packs are not touched.
    this.version(3).stores({ progress: '[packId+position], packId', meter: '[way+hash]' });
  }
}
export const db = new DB();

const BLOCKED = 'This browser is blocking storage. Turn off private browsing, then try again.';
const isBlocked = (e: unknown) => ['OpenFailedError', 'MissingAPIError', 'DatabaseClosedError', 'SecurityError'].includes((e as Error).name);
export const reading = <T>(work: PromiseLike<T>) => Promise.resolve(work).catch(() => { throw new Error(BLOCKED); });
export class NotSaved extends Error {}
const saving = <T>(work: PromiseLike<T>) => Promise.resolve(work).catch((e: unknown) => {
  throw new NotSaved(isBlocked(e) ? BLOCKED : 'Could not save. The phone may be out of space.');
});

export const GONE = 'That pack is no longer on this phone.';
export async function findPack(id: string): Promise<StoredPack> {
  const row = await reading(db.packs.get(id));
  if (!row) throw new Error(GONE);
  return row;
}

// A pack as a student sees it: only the development version shows unchecked questions, except in the test pack.
export function readPack(bytes: Uint8Array): Pack {
  const p = decodePack(bytes);
  return import.meta.env.DEV || p.id === TEST_PACK ? p : forRelease(p);
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

// The one way in: a pack is always checked before it is stored.
// Anyone can give a pack any id, so an id alone must never replace a saved pack.
// The first pack keeps its plain id. A different pack with that id is stored
// beside it, as id~fingerprint. Packs cannot fake that: "~" is not allowed in an id.
// `way` is for the data meter. Without it, the pack is saved but not counted.
export async function savePack(bytes: Uint8Array, way?: Way): Promise<StoredPack> {
  const p = readPack(bytes);
  const hash = [...await sha256(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const beside = `${p.id}~${hash}`;
  // One transaction, so two packs arriving together cannot take the same id.
  const row = await saving(db.transaction('rw', db.packs, db.progress, db.meter, async () => {
    const [plain, copy] = await db.packs.bulkGet([p.id, beside]);
    const id = copy || (plain && !sameBytes(plain.bytes, bytes)) ? beside : p.id;
    const r: StoredPack = {
      id, title: p.title, subject: p.subject, language: p.language, level: p.level, edition: p.edition,
      questions: p.questions.length, bytes, savedAt: Date.now(),
    };
    // A pack that is new here starts fresh, even if an old pack with its id left something behind.
    if (!(id === beside ? copy : plain)) await db.progress.where('packId').equals(id).delete();
    await db.packs.put(r);
    if (way) await db.meter.put({ way, hash, size: bytes.length });
    return r;
  }));
  void navigator.storage?.persist?.().catch(() => {});
  return row;
}

// Missed questions go with the pack. The meter stays, because that data was still used or saved.
export async function deletePack(id: string): Promise<void> {
  await db.transaction('rw', db.packs, db.progress, async () => {
    await db.packs.delete(id);
    await db.progress.where('packId').equals(id).delete();
  });
}

// Saves what an answer means for later days.
export async function saveAnswer(packId: string, a: { position: number; correct: boolean; firstTry: boolean }, now: number): Promise<void> {
  const found = await saving(db.transaction('rw', db.packs, db.progress, async () => {
    // Without this check, a row could be left behind for the next pack that takes this id.
    if (!await db.packs.where('id').equals(packId).count()) return false;
    if (a.correct && !a.firstTry) return true; // they had just seen the answer
    const key: [string, number] = [packId, a.position];
    const next = afterAnswer(await db.progress.get(key) ?? null, a.correct, now);
    if (next) await db.progress.put({ packId, position: a.position, stage: next.stage, due: next.due });
    else await db.progress.delete(key);
    return true;
  }));
  if (!found) throw new Error(GONE);
}

// Which questions of a pack are ready to try again, in pack order.
export async function duePositions(packId: string, now: number): Promise<number[]> {
  const rows = await db.progress.where('packId').equals(packId).sortBy('position');
  return rows.filter((m) => isDue(m, now)).map((m) => m.position);
}

// How many are ready in each pack. A pack with none is not in the list.
export async function dueCounts(now: number): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const m of await db.progress.toArray()) if (isDue(m, now)) counts.set(m.packId, (counts.get(m.packId) ?? 0) + 1);
  return counts;
}

// Bytes that arrived each way.
export async function meterTotals(): Promise<Record<Way, number>> {
  const totals = { download: 0, camera: 0, file: 0 };
  for (const m of await db.meter.toArray()) totals[m.way] += m.size;
  return totals;
}
