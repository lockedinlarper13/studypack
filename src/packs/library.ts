import { bestLanguage } from '../language';
import { sha256 } from '../share/transfer';
import { Problem } from '../text/words';

// One pack in the library list. scripts/build-packs.ts writes the list and the pack files.
export interface LibraryEntry {
  id: string; title: string; language: string; subject: string; level: string; edition: number;
  curriculum?: string; class?: string; // for finding packs for your own class
  translationOf?: string; // the id of the pack it was translated from
  subjectId?: string;     // the same for “Physics” and “भौतिकी”. inLanguage adds it
  notTranslated?: true;   // there is no version in the student's language, so this is another one. Say so
  label: string | null; // who wrote it. Show this on the pack
  questions: number;
  size: number;   // bytes to download
  sha256: string; // the file's fingerprint, checked after downloading
}

// Where to look for a class. scripts/build-catalogue.ts makes these from content/curricula/.
export interface Course {
  id: string; name: string;
  packs: LibraryEntry[]; // in the order to study them
  full: string[];        // ids of the packs above that cover their whole topic. Every other pack covers part of one
}
export interface Curriculum {
  id: string; place: string; name: string;
  language: string; // of the names, for the lang attribute
  country?: string; // its code, for formatCountry. `place` is the English name
  board?: string;   // say that we are not connected with it, wherever its name is shown
  notice?: string;  // words its owner asks for, such as a trademark line. Show them there too
  courses: Course[];
}
// The same thing as it is saved: packs by id only, so nothing is written twice.
export type SavedCurriculum = Omit<Curriculum, 'courses'> & { courses: { id: string; name: string; packs: string[]; full?: string[] }[] };

const FOLDER = `${import.meta.env.BASE_URL}packs/`;

// Both lists are saved with the app on the first visit, so they work offline.
async function readList<T>(file: string): Promise<T> {
  try { return await (await fetch(FOLDER + file)).json(); }
  catch { throw new Problem('error.noList'); }
}
export const fetchList = () => readList<LibraryEntry[]>('index.json');

// Two names mean one subject when a pack and its translation use them. This gives both names the same id.
function subjectIds(list: LibraryEntry[]): (subject: string) => string {
  const same = new Map<string, string>();
  const find = (s: string): string => { const other = same.get(s); return other === undefined ? s : find(other); };
  for (const p of list) {
    const first = p.translationOf && list.find((q) => q.id === p.translationOf);
    if (first && find(p.subject) !== find(first.subject)) same.set(find(p.subject), find(first.subject));
  }
  return find;
}

// Each pack once: in the student's language if there is a version, or else as it was first written.
// The ones in their language come first. Within both groups the order stays the same.
export function inLanguage(list: LibraryEntry[], language: string): LibraryEntry[] {
  const subjectId = subjectIds(list);
  return list.filter((p) => !p.translationOf).map((first) => {
    const versions = [first, ...list.filter((p) => p.translationOf === first.id)];
    const code = bestLanguage(versions.map((p) => p.language), language);
    const mine = versions.find((p) => p.language === code);
    return { ...(mine ?? { ...first, notTranslated: true as const }), subjectId: subjectId(first.subject) };
  }).sort((a, b) => Number(a.notTranslated ?? false) - Number(b.notTranslated ?? false));
}

export async function fetchCurricula(language: string): Promise<Curriculum[]> {
  const [saved, list] = await Promise.all([readList<SavedCurriculum[]>('curricula.json'), fetchList()]);
  const byId = new Map(inLanguage(list, language).map((p) => [p.translationOf ?? p.id, p])); // courses use the first version's id
  const find = (ids: string[] = []) => ids.flatMap((id) => byId.get(id) ?? []);
  return saved.map((c) => ({ ...c, courses: c.courses.map((x) => ({ ...x, packs: find(x.packs), full: find(x.full).map((p) => p.id) })) }));
}

// Asks the server for a newer version of the app. If there is one, the app offers it on the screen by itself.
async function hasNewVersion(): Promise<boolean> {
  const app = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  await app?.update().catch(() => {});
  return Boolean(app?.installing || app?.waiting);
}

// The packs themselves are not saved with the app, because each one uses data.
export async function fetchPack(entry: LibraryEntry): Promise<Uint8Array> {
  const bytes = new Uint8Array(entry.size);
  let reply: Response, got = 0;
  try {
    // "no-cache" makes the browser check for a newer file before using a copy it kept.
    reply = await fetch(`${FOLDER}${entry.id}.studypack`, { cache: 'no-cache' });
    if (reply.ok) {
      const reader = reply.body!.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        got += part.value.length;
        if (got > entry.size) { void reader.cancel(); break; } // too big to be the right file, so stop using data
        bytes.set(part.value, got - part.value.length);
      }
    }
  } catch { throw new Problem('error.offline'); }
  if (!reply.ok && reply.status !== 404) throw new Problem('error.download');

  const fingerprint = async () => [...await sha256(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (got !== entry.size || await fingerprint() !== entry.sha256) {
    // Usually a new edition, which needs the new list. Only say "update" when there is something to update to.
    throw new Problem(await hasNewVersion() ? 'error.changed' : 'error.download');
  }
  return bytes;
}
