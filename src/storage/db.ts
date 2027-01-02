import Dexie, { type Table } from 'dexie';
import { strToU8 } from 'fflate';
import { getLanguage, languageNow } from '../language';
import { decodePack, packLabel, type Pack } from '../packs/pack';
import { starterPack } from '../packs/starter';
import type { Place } from '../quiz/round';
import { afterAnswer, isDue, type Missed } from '../quiz/schedule';
import { sha256 } from '../share/transfer';
import type { SavedDraft } from './drafts';
import { Problem } from '../text/words';

export interface StoredPack {
  id: string; title: string; subject: string; language: string; level: string; edition: number;
  curriculum?: string; class?: string;
  label: string | null; // who wrote it. Null once a person has checked every question
  questions: number; bytes: Uint8Array; savedAt: number;
  starter?: true; // came with the app, and the student has not opened it yet. Only then may a new language swap it
}
// One missed question. Its position in the pack is enough, because a saved pack never changes.
export interface Progress extends Missed { packId: string; position: number }

// How a pack reached this phone.
export type Way = 'download' | 'camera' | 'file';
// The data meter's rule: every download is data used, and a pack from another phone is data saved, but only once, and
// only if it was not on this phone already.
interface Arrival { way: Way; hash: string; size: number } // hash: of the pack's words. size: all its bytes that count

class DB extends Dexie {
  packs!: Table<StoredPack, string>;
  progress!: Table<Progress, [string, number]>;
  meter!: Table<Arrival, [Way, string]>;
  drafts!: Table<SavedDraft, string>;
  best!: Table<{ packId: string; points: number; played?: string }, string>; // the best game score for each pack. played: the last day
  places!: Table<Place, [string, Place['which']]>; // where the student is in a quiz they have not finished
  constructor() {
    super('studypack');
    this.version(1).stores({ packs: 'id, savedAt' });
    // Version 1 held only test files in pack format 1, which no longer opens.
    // From here on, an upgrade must keep every saved pack.
    this.version(2).stores({ packs: 'id, savedAt' }).upgrade((t) => t.table('packs').clear());
    // These only add tables. Saved packs are not touched.
    this.version(3).stores({ progress: '[packId+position], packId', meter: '[way+hash]' });
    this.version(4).stores({ drafts: 'id, savedAt' });
    this.version(5).stores({ best: 'packId' });
    this.version(6).stores({ places: '[packId+which], packId' });
  }
}
export const db = new DB();

// What a list shows about a pack, so it does not have to open each one.
export const aboutPack = (p: Pack) => ({
  title: p.title, subject: p.subject, language: p.language, level: p.level, edition: p.edition,
  curriculum: p.curriculum, class: p.class, label: packLabel(p), questions: p.questions.length,
});

// Added once, just after this phone's storage is first made. So a deleted starter pack stays deleted.
// It is a separate save on purpose. A full phone refuses only at the end of a save, so adding the pack while
// the storage is being made would undo the storage too, and nothing could be saved after that.
let isNew = false;
db.on('populate', () => { isNew = true; });
db.on('ready', async (open) => { // lists wait for this
  if (!isNew) return;
  isNew = false;
  const row = await starterRow(languageNow());
  await open.table('packs').add(row).catch(() => {}); // too full: carry on without it
}, true);

async function starterRow(language: string): Promise<StoredPack> {
  const bytes = await starterPack(language), p = decodePack(bytes);
  return { id: p.id, ...aboutPack(p), bytes, savedAt: Date.now(), starter: true };
}

// After the student chooses a language, swaps the starter pack for the one in that language.
// It stays as it is if they deleted it, have opened it, or already have the other one. So no progress can be lost.
export async function matchStarter(): Promise<void> {
  const language = getLanguage(), row = await starterRow(languageNow());
  await db.transaction('rw', db.packs, async () => {
    if (getLanguage() !== language) return; // they chose again meanwhile, so that call does it
    const old = await db.packs.filter((p) => p.starter === true).first();
    if (!old || old.id === row.id) return;
    await db.packs.delete(old.id);
    await db.packs.add({ ...row, savedAt: old.savedAt }); // fails if a pack with that id is here, and then nothing changes
  });
}

// Why the storage failed. Dexie puts the browser's own error inside another one, sometimes twice.
function why(e: unknown): 'blocked' | 'full' | 'other' {
  // After a failed opening, Dexie refuses everything until the app is closed. This lets the next try open it again.
  if (['OpenFailedError', 'DatabaseClosedError'].includes((e as Error).name)) db.close({ disableAutoOpen: false });
  for (let x = e as (Error & { inner?: Error }) | undefined; x; x = x.inner) {
    if (x.name === 'QuotaExceededError') return 'full';
    if (['MissingAPIError', 'SecurityError', 'InvalidStateError'].includes(x.name)) return 'blocked';
  }
  return 'other';
}
// These turn a failure into words for the student. Private browsing is blamed only when the browser refuses storage.
// A phone with no space at all cannot even open what is saved.
const orSay = (code: 'error.notOpened' | 'error.notDeleted') => <T>(work: PromiseLike<T>) =>
  Promise.resolve(work).catch((e: unknown) => { throw new Problem(({ blocked: 'error.blocked', full: 'error.noRoom', other: code } as const)[why(e)]); });
export const reading = orSay('error.notOpened');
export const removing = orSay('error.notDeleted');
export class NotSaved extends Problem<'error.blocked' | 'error.full'> {}
export const saving = <T>(work: PromiseLike<T>) => Promise.resolve(work).catch((e: unknown) => {
  throw new NotSaved(why(e) === 'blocked' ? 'error.blocked' : 'error.full');
});

// Asks the browser not to clear this app's storage when the phone runs low on space. It may say no.
// Called when there is something of the student's to keep. Some browsers show a question, so once each time the app is opened.
let asked = false;
export function keepStorage(): void {
  if (!asked) void navigator.storage?.persist?.().catch(() => {});
  asked = true;
}

export async function findPack(id: string): Promise<StoredPack> {
  const row = await reading(db.packs.get(id));
  if (!row) throw new Problem('error.packGone');
  // Opened, studied or passed on, so it is theirs from now on. If this cannot be saved, the swap could not be either.
  if (row.starter) { await db.packs.update(id, { starter: undefined }).catch(() => {}); keepStorage(); }
  return row;
}

// The same for the same bytes, and different for any others.
export const fingerprint = async (bytes: Uint8Array) => [...await sha256(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

// The same for the same pack, however it was zipped. A round keeps this, so that it is never marked with another pack.
export const printOf = (p: Pack) => fingerprint(strToU8(JSON.stringify(p)));

// True if a saved pack says exactly this. Bytes cannot tell: another version of the zip library packs the same words
// another way. decodePack puts the parts of a pack in one fixed order, so the same words are always the same text.
function says(row: StoredPack, words: string): boolean {
  try { return JSON.stringify(decodePack(row.bytes)) === words; } catch { return false; } // saved long ago, and refused today
}

// The one way in: a pack is always checked before it is stored.
// Anyone can give a pack any id, so an id alone must never replace a saved pack.
// The first pack keeps its plain id. A different pack with that id is stored
// beside it, as id~fingerprint. Packs cannot fake that: "~" is not allowed in an id.
// The same pack again keeps its place, its missed questions and its best score.
// `way` is for the data meter. Without it, the pack is saved but not counted.
export async function savePack(bytes: Uint8Array, way?: Way): Promise<StoredPack> {
  const p = decodePack(bytes), words = JSON.stringify(p), hash = await printOf(p);
  // One transaction, so two packs arriving together cannot take the same id.
  const row = await saving(db.transaction('rw', db.packs, db.progress, db.meter, db.best, db.places, async () => {
    const plain = await db.packs.get(p.id), besides = await db.packs.where('id').startsWith(`${p.id}~`).toArray();
    const here = [...(plain ? [plain] : []), ...besides].find((row) => says(row, words));
    const id = here?.id ?? (plain ? `${p.id}~${hash}` : p.id);
    // A download is exactly the file our library lists, so it takes over. A file from another phone could be padded, and
    // then this phone would pass on the slow one.
    const r: StoredPack = { id, ...aboutPack(p), bytes: here && way !== 'download' ? here.bytes : bytes, savedAt: Date.now() };
    // A pack that is new here starts fresh, even if an old pack with its id left something behind.
    if (!here) await forget(id);
    await db.packs.put(r);
    if (way) await count(way, hash, bytes.length, !here);
    return r;
  }));
  keepStorage();
  return row;
}

async function count(way: Way, hash: string, size: number, newHere: boolean): Promise<void> {
  if (way === 'download') await db.meter.put({ way, hash, size: size + ((await db.meter.get([way, hash]))?.size ?? 0) });
  else if (newHere && !await db.meter.where('[way+hash]').anyOf([['camera', hash], ['file', hash]]).count()) await db.meter.add({ way, hash, size });
}

async function forget(packId: string): Promise<void> {
  await db.progress.where('packId').equals(packId).delete();
  await db.best.delete(packId);
  await db.places.where('packId').equals(packId).delete();
}

// Missed questions, the best score and the place in a quiz go with the pack. The meter stays, because that data was still used or saved.
export async function deletePack(id: string): Promise<void> {
  await removing(db.transaction('rw', db.packs, db.progress, db.best, db.places, async () => {
    await db.packs.delete(id);
    await forget(id);
  }));
}

// The score to beat, and if a game that starts now can beat it. Only the first game of the day can, by the phone's own
// date. The day is saved with every answer, not at the end, so leaving halfway or playing past midnight changes nothing.
// Any other day counts, even an earlier one, so a phone whose date was wrong is not stuck until that date comes.
const dayOf = (time: number) => new Date(time).toDateString();
export async function bestScore(packId: string, now: number): Promise<{ points: number; counts: boolean }> {
  const row = await db.best.get(packId);
  return { points: row?.points ?? 0, counts: row?.played !== dayOf(now) };
}

export const placeIn = (packId: string, which: Place['which']): Promise<Place | undefined> => db.places.get([packId, which]);

// What a game or a quiz saves with an answer: the points so far, or where the student is now. next: null at the end.
export interface Extra { game?: { points: number; counts: boolean }; place?: { which: Place['which']; next: Place | null } }

// Saves what an answer means for later days, and in a game the points so far, if they are the best yet. The place in a
// quiz is saved in the same step. So the phone never has one without the other, and no answer can count twice.
// read: they saw the answer a moment ago. missed: the questions missed in this round. Gives back how many of those come
// back tomorrow, so that the end of a round says the same as the list of packs.
export async function saveAnswer(packId: string, a: { position: number; correct: boolean; firstTry: boolean; read?: boolean; missed?: number[] } & Extra, now: number): Promise<number> {
  const tomorrow = await saving(db.transaction('rw', db.packs, db.progress, db.best, db.places, async () => {
    // Without this check, a row could be left behind for the next pack that takes this id.
    if (!await db.packs.where('id').equals(packId).count()) return null;
    if (a.game) {
      const { points } = await bestScore(packId, now);
      await db.best.put({ packId, points: a.game.counts ? Math.max(points, a.game.points) : points, played: dayOf(now) });
    }
    if (a.place?.next) await db.places.put(a.place.next); else if (a.place) await db.places.delete([packId, a.place.which]);
    const key: [string, number] = [packId, a.position], before = await db.progress.get(key) ?? null;
    // Right on a later try usually means they had just seen the answer. But a question that is ready again was missed on
    // another day, in a round that was left open or carried on. So this is today's try, and it counts.
    if (!a.correct || a.firstTry || (before && isDue(before, now) && !a.read)) {
      const next = afterAnswer(before, a.correct, now);
      if (next) await db.progress.put({ packId, position: a.position, stage: next.stage, due: next.due });
      else await db.progress.delete(key);
    }
    return db.progress.where('packId').equals(packId).filter((m) => m.stage === 0 && !isDue(m, now) && !!a.missed?.includes(m.position)).count();
  }));
  if (tomorrow === null) throw new Problem('error.packGone');
  keepStorage();
  return tomorrow;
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
