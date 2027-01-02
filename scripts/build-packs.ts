// Turns the readable packs in content/ into the small files students download, plus a list of them.
// The release (--release) leaves out files that start with "sample-", which are only for testing the app,
// and packs on the HELD list. A translation goes in a folder named by its language, such as content/es/.
// Packs that students sent and one of us approved are in content/students/. npm run review puts them there.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGE } from '../src/language.ts';
import type { LibraryEntry, SavedCurriculum } from '../src/packs/library.ts';
import { encodePack, MAX_PACK_BYTES, packLabel, PackSchema, type Pack } from '../src/packs/pack.ts';
import { buildCatalogue } from './build-catalogue.ts';

// Packs that are not ready for students, by id. Development still shows them. Take one off to publish it.
export const HELD = [
  'safe-drinking-water', // health advice: waiting for the team to decide how it should be checked
];

// The pack that comes with the app: src/packs/starter.ts
export const STARTER = 'percentages';
const STUDENTS = 'students';

export interface Library {
  packs: { id: string; bytes: Uint8Array }[];
  index: LibraryEntry[];
  skipped: string[]; // files left out of the release because they are only for testing
  held: string[];    // and because they are on the HELD list
  outOfDate: string[]; // translations of an older edition. They are still published
}

// A translation has to be the same quiz as the pack it came from. This says what is wrong, or nothing.
function differs(pack: Pack, from: Pack): string | undefined {
  const it = `"${from.id}"`;
  for (const [part, name] of [['lesson', 'sections'], ['questions', 'questions']] as const) {
    if (pack[part].length !== from[part].length) return `has ${pack[part].length} ${name}, and ${it} has ${from[part].length}.`;
  }
  for (const [i, q] of pack.questions.entries()) {
    const want = from.questions[i]!, n = `question ${i + 1}`;
    if (q.choices.length !== want.choices.length) return `${n} has ${q.choices.length} choices, and in ${it} it has ${want.choices.length}.`;
    if (q.answer !== want.answer) return `${n} has a different right answer from ${it}. Keep the choices in the same order.`;
  }
}

// The id a student's pack should have. It is worked out like idFor in src/packs/make.ts, which only gives a promise, and
// this build does not wait. The fields are in the right order, because PackSchema puts them there.
function madeId({ id: _, ...pack }: Pack): string {
  return `made-${createHash('sha256').update(JSON.stringify(pack)).digest('hex').slice(0, 16)}`;
}

export function buildPacks(files: { name: string; text: string }[], { release }: { release: boolean }, heldIds = HELD): Library {
  if (release && heldIds.includes(STARTER)) throw new Error(`"${STARTER}" comes with the app, so it cannot be held back. Choose another first pack in src/packs/starter.ts.`);
  const made: Library = { packs: [], index: [], skipped: [], held: [], outOfDate: [] };
  const usedBy = new Map<string, string>(), firsts = new Map<string, { name: string; pack: Pack }>();
  const folderOf = (name: string) => (name.includes('/') ? name.split('/')[0]! : '');
  // Translations come last, because each is checked against the pack it was translated from.
  const inOrder = [...files.filter((f) => !folderOf(f.name)), ...files.filter((f) => folderOf(f.name))];
  for (const { name, text } of inOrder) {
    const stop = (why: string): never => { throw new Error(`${name}: ${why}`); };
    let json: unknown;
    try { json = JSON.parse(text); } catch (e) { stop(`not readable as JSON. ${(e as Error).message}`); }
    const read = PackSchema.safeParse(json);
    if (!read.success) return stop(read.error.issues.map((i) => `${i.path.join('.') || 'pack'}: ${i.message}`).join('; '));

    const pack = read.data, { id, language } = pack, folder = folderOf(name);
    let first = { name, pack }; // what decides if it is published: the pack itself, or the one it was translated from
    if (folder === STUDENTS) {
      if (pack.madeBy !== 'student') stop('packs in this folder must say that a student made them.');
      if (!/^made-[0-9a-f]{16}$/.test(id) || name !== `${STUDENTS}/${id}.json`) stop('the id must be the one the pack maker gave, and the same as the file name.');
      if (pack.translationOf) stop('a student’s pack stays in the language it was written in.');
      if (pack.questions.some((q) => q.reviewed)) stop('only a teacher or one of us can mark a question as reviewed, and not in this folder.');
      // Later editions are corrections by us, and keep the first id.
      if (pack.edition === 1 && id !== madeId(pack)) stop('the id does not fit what is in the pack. Either the pack was changed after it was approved, or the id was made up. If one of us corrected it on purpose, set its "edition" to 2.');
    } else if (!folder) {
      if (pack.translationOf) stop(`is a translation, so it belongs in the folder "${language}".`);
      firsts.set(id, first);
    } else {
      if (language !== folder) stop(`is in the folder "${folder}", but its language is "${language}".`);
      if (!pack.translationOf) return stop('needs "translationOf", with the id of the pack it was translated from.');
      first = firsts.get(pack.translationOf) ?? stop(`is a translation of "${pack.translationOf}", and there is no such pack.`);
      const right = `${first.pack.id}-${language.toLowerCase()}`, problem = differs(pack, first.pack);
      if (id !== right) stop(`the id must be "${right}".`);
      if (problem) stop(problem);
      if (pack.edition < first.pack.edition) made.outOfDate.push(name);
    }
    if (usedBy.has(id)) stop(`the id "${id}" is already used by ${usedBy.get(id)}. Every pack needs its own.`);
    usedBy.set(id, name);

    if (folder !== STUDENTS && pack.madeBy) stop('packs in this folder are ours, so they cannot say a student made them.');
    const bare = pack.questions.findIndex((q) => !q.explanation.trim());
    if (folder !== STUDENTS && bare >= 0) stop(`question ${bare + 1} needs an explanation.`);

    if (release && first.name.startsWith('sample-')) { made.skipped.push(name); continue; }
    if (release && heldIds.includes(first.pack.id)) { made.held.push(name); continue; }
    const bytes = encodePack(pack);
    if (bytes.length > MAX_PACK_BYTES) stop(`${(bytes.length / 1024).toFixed(1)} KB compressed. The limit is 50 KB.`);
    made.packs.push({ id, bytes });
    made.index.push({
      id, translationOf: pack.translationOf, title: pack.title, language, subject: pack.subject, level: pack.level, edition: pack.edition,
      curriculum: pack.curriculum, class: pack.class, label: packLabel(pack),
      questions: pack.questions.length, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  return made;
}

// Empties the folder first, so a pack that was removed or left out cannot stay behind.
export function writeLibrary({ packs, index }: Library, folder: string, curricula: SavedCurriculum[] = []): void {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const { id, bytes } of packs) writeFileSync(join(folder, `${id}.studypack`), bytes);
  writeFileSync(join(folder, 'index.json'), JSON.stringify(index));
  writeFileSync(join(folder, 'curricula.json'), JSON.stringify(curricula));
}

// Runs only when started as a script, not when a test imports it.
if (process.argv[1]?.endsWith('build-packs.ts')) {
  const root = join(import.meta.dirname, '..');
  const read = (folder: string) => readdirSync(join(root, folder)).filter((n) => n.endsWith('.json')).sort()
    .map((name) => ({ name, text: readFileSync(join(root, folder, name), 'utf8') }));
  try {
    const folders = readdirSync(join(root, 'content'), { withFileTypes: true }).filter((d) => d.isDirectory() && (LANGUAGE.test(d.name) || d.name === STUDENTS)).map((d) => d.name).sort();
    const files = [...read('content'), ...folders.flatMap((l) => read(`content/${l}`).map((f) => ({ ...f, name: `${l}/${f.name}` })))], made = buildPacks(files, { release: process.argv.includes('--release') });
    // Checked against the release even in development, so a mistake shows before publishing.
    const curricula = buildCatalogue(read('content/curricula'), buildPacks(files, { release: true }).index, HELD);
    writeLibrary(made, join(root, 'public/packs'), curricula);
    const kb = made.index.reduce((sum, e) => sum + e.size, 0) / 1024;
    console.log(`Pack library: ${made.index.length} ready (${kb.toFixed(1)} KB)`);
    console.log(`Catalogue: curricula ${curricula.length}, courses ${curricula.reduce((sum, c) => sum + c.courses.length, 0)}`);
    if (made.outOfDate.length) console.log(`Translated from an older edition, so please update: ${made.outOfDate.join(', ')}`);
    if (made.skipped.length) console.log(`Left out, because they are only for testing: ${made.skipped.join(', ')}`);
    if (made.held.length) console.log(`Held back, because they are not ready for students: ${made.held.join(', ')}`);
  } catch (e) { console.error(`Pack library stopped. ${(e as Error).message}`); process.exit(1); }
}
