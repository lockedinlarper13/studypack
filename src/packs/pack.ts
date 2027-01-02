import { Gunzip, gzipSync, strFromU8, strToU8 } from 'fflate';
import * as z from 'zod/mini'; // the same checks as 'zod', in a smaller file. Every phone downloads this
import { LANGUAGE } from '../language.ts';
import { isClean, isVisible, oneLine } from './hidden.ts';
import { en } from '../text/en.ts';
import { Problem } from '../text/words.ts';

// The most characters in each part, and the most of each thing. The pack maker explains these to students.
export const LIMITS = {
  title: 120, subject: 60, curriculum: 80, class: 40, heading: 120, body: 20_000, prompt: 1000, choice: 400, explanation: 2000,
  sections: 40, questions: 100, choices: 6, lines: 2000, // lines: only make.ts checks this one, for the pack maker and for uploads
};
const clean = (max: number) => z.string().check(z.maxLength(max), z.refine(isClean, 'has hidden characters'));
const text = (max: number) => clean(max).check(z.refine(isVisible, 'has nothing to read'));
const line = (max: number) => text(max).check(z.refine((s) => oneLine(s) === s, 'must be one line, with no extra spaces'));
const id = z.string().check(z.regex(/^[a-z0-9-]{1,64}$/));

// "Strict" refuses a field that is not here. No screen would show it, so it could carry someone's name unseen.
export const PackSchema = z.strictObject({
  formatVersion: z.literal(2),
  id,
  translationOf: z.optional(id), // the pack it was translated from
  title: line(LIMITS.title),
  language: z.string().check(z.maxLength(35), z.regex(LANGUAGE)), // such as en, pt-BR, ar
  subject: line(LIMITS.subject),
  level: line(40), // such as "Ages 14 to 16"
  curriculum: z.optional(line(LIMITS.curriculum)), // the course it follows
  class: z.optional(line(LIMITS.class)), // such as "Year 9"
  madeBy: z.optional(z.literal('student')), // set by the pack maker in the app
  edition: z.int().check(z.gte(1), z.lte(999)), // only shown, never trusted
  lesson: z.array(z.strictObject({ heading: line(LIMITS.heading), body: text(LIMITS.body) })).check(z.minLength(1), z.maxLength(LIMITS.sections)),
  questions: z.array(z.strictObject({
    prompt: text(LIMITS.prompt),
    choices: z.array(text(LIMITS.choice)).check(z.minLength(2), z.maxLength(LIMITS.choices)),
    answer: z.int().check(z.gte(0)),
    explanation: clean(LIMITS.explanation), // may be empty in a pack a student made
    reviewed: z.boolean(), // true only when a person has checked it
  }).check(z.refine((q) => q.answer < q.choices.length))).check(z.maxLength(LIMITS.questions)),
  sources: z.array(line(500)).check(z.maxLength(30)),
});
export type Pack = z.infer<typeof PackSchema>;

// Simple sums for our own testing. For now it is on every phone, beside the starter pack.
export const TEST_PACK = 'sample-sums';

// Who wrote a pack, in English. Null once a person has checked every question.
// It is saved like this in lists and on phones, and src/engine.ts translates it for the screens.
// This is only what the pack says about itself. One from another phone could claim anything.
export function packLabel(p: Pack): string | null {
  if (p.madeBy === 'student') return en['label.student'];
  const checked = p.questions.length > 0 && p.questions.every((q) => q.reviewed);
  if (checked) return null;
  return p.translationOf ? en['label.aiTranslated'] : en['label.ai'];
}

export const MAX_PACK_BYTES = 50 * 1024; // compressed, for packs we publish or students make
export const MAX_UNPACKED_BYTES = 1_000_000;

// Level 9 is the smallest, but some text makes it ten times slower. On our packs, 7 gives the same total size.
export function encodePack(p: Pack): Uint8Array {
  return gzipSync(strToU8(JSON.stringify(PackSchema.parse(p))), { level: 7, mtime: 0 });
}

// The gzip format's own check number (CRC-32), to notice damage. The unzipper below does not compare it.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const checkNumber = (bytes: Uint8Array) => ~bytes.reduce((c, b) => TABLE[(c ^ b) & 255]! ^ (c >>> 8), -1) >>> 0;

// Packs come from other people's phones, so nothing here is trusted. Unzipping
// happens in small steps and stops at the cap, so a tiny file cannot fill memory.
export function decodePack(bytes: Uint8Array): Pack {
  try {
    if (bytes.length > MAX_UNPACKED_BYTES) throw new Error('too big'); // it could be large and still unpack to nothing
    if (bytes[3] !== 0) throw new Error('has a file name or a comment');
    const parts: Uint8Array[] = [];
    let size = 0, ended = false;
    const gz = new Gunzip((part, final) => {
      size += part.length;
      if (size > MAX_UNPACKED_BYTES) throw new Error('too big');
      parts.push(part);
      if (final) ended = true;
    });
    for (let i = 0; i < bytes.length; i += 256) gz.push(bytes.subarray(i, i + 256), i + 256 >= bytes.length);
    if (!ended) throw new Error('cut short');
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const end = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 8, 8); // the check number, then the size
    if (end.getUint32(0, true) !== checkNumber(all) || end.getUint32(4, true) !== size) throw new Error('damaged');
    // Written back, it must be the same text. So a field cannot be there twice, with only the second one shown.
    const text = strFromU8(all), read: unknown = JSON.parse(text), pack = PackSchema.parse(read);
    if (JSON.stringify(read) !== text) throw new Error('not written by this app');
    return pack;
  } catch {
    throw new Problem('error.notAPack');
  }
}
