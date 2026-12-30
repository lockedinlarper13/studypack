// Turns the readable packs in content/ into the small files students download, plus a list of them.
// "npm run dev" keeps questions no person has checked yet. "npm run build" (--release) leaves them out.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LibraryEntry } from '../src/packs/library.ts';
import { encodePack, forRelease, PackSchema } from '../src/packs/pack.ts';

const MAX_BYTES = 50 * 1024;

export interface Library {
  packs: { id: string; bytes: Uint8Array }[];
  index: LibraryEntry[];
  skipped: string[]; // files left out of the release: no question in them has been checked
}

export function buildPacks(files: { name: string; text: string }[], { release }: { release: boolean }): Library {
  const made: Library = { packs: [], index: [], skipped: [] };
  const usedBy = new Map<string, string>();
  for (const { name, text } of files) {
    const stop = (why: string): never => { throw new Error(`${name}: ${why}`); };
    let json: unknown;
    try { json = JSON.parse(text); } catch (e) { stop(`not readable as JSON. ${(e as Error).message}`); }
    const read = PackSchema.safeParse(json);
    if (!read.success) return stop(read.error.issues.map((i) => `${i.path.join('.') || 'pack'}: ${i.message}`).join('; '));

    const { id } = read.data;
    if (usedBy.has(id)) stop(`the id "${id}" is already used by ${usedBy.get(id)}. Every pack needs its own.`);
    usedBy.set(id, name);

    const pack = release ? forRelease(read.data) : read.data;
    if (release && !pack.questions.length) { made.skipped.push(name); continue; }
    const bytes = encodePack(pack);
    if (bytes.length > MAX_BYTES) stop(`${(bytes.length / 1024).toFixed(1)} KB compressed. The limit is 50 KB.`);
    made.packs.push({ id, bytes });
    made.index.push({
      id, title: pack.title, language: pack.language, subject: pack.subject, level: pack.level, edition: pack.edition,
      questions: pack.questions.length, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  return made;
}

// Empties the folder first, so a pack that was removed or left out cannot stay behind.
export function writeLibrary({ packs, index }: Library, folder: string): void {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const { id, bytes } of packs) writeFileSync(join(folder, `${id}.studypack`), bytes);
  writeFileSync(join(folder, 'index.json'), JSON.stringify(index));
}

// Runs only when started as a script, not when a test imports it.
if (process.argv[1]?.endsWith('build-packs.ts')) {
  const root = join(import.meta.dirname, '..'), content = join(root, 'content');
  const names = readdirSync(content).filter((n) => n.endsWith('.json')).sort();
  try {
    const made = buildPacks(names.map((name) => ({ name, text: readFileSync(join(content, name), 'utf8') })), { release: process.argv.includes('--release') });
    writeLibrary(made, join(root, 'public/packs'));
    const kb = made.index.reduce((sum, e) => sum + e.size, 0) / 1024;
    console.log(`Pack library: ${made.index.length} ready (${kb.toFixed(1)} KB)`);
    if (made.skipped.length) console.log(`Left out, because no question has been checked by a person: ${made.skipped.join(', ')}`);
  } catch (e) { console.error(`Pack library stopped. ${(e as Error).message}`); process.exit(1); }
}
