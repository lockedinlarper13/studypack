// Decides if a file a stranger sent may wait for a person to read it. Nothing about the file is trusted.
import { packFromDraft } from '../../src/packs/make.ts';
import { decodePack, MAX_PACK_BYTES, type Pack } from '../../src/packs/pack.ts';

// `code` lets the app say it in the student's language.
export class Refused extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
export const TOO_BIG = `This pack is too big. The most is ${MAX_PACK_BYTES / 1024} KB.`;
const NOT_OURS = 'This app did not make that pack in this form, so it cannot go in the public library. If you made it here, update the app and make it again.';

const nameOf = new Intl.DisplayNames(['en'], { type: 'language' });

// Every piece of text in a pack, with where it is.
export function* textsIn(p: Pack): Generator<[where: string, text: string]> {
  yield ['Title', p.title]; yield ['Subject', p.subject]; yield ['Level', p.level]; yield ['Language', `${nameOf.of(p.language)} (${p.language})`];
  if (p.curriculum) yield ['Curriculum', p.curriculum];
  if (p.class) yield ['Class', p.class];
  for (const [i, s] of p.lesson.entries()) { yield [`Section ${i + 1}, heading`, s.heading]; yield [`Section ${i + 1}`, s.body]; }
  for (const [i, q] of p.questions.entries()) {
    yield [`Question ${i + 1}`, q.prompt];
    for (const [c, text] of q.choices.entries()) yield [`Question ${i + 1}, choice ${c + 1}${c === q.answer ? ' (marked right)' : ''}`, text];
    if (q.explanation) yield [`Question ${i + 1}, explanation`, q.explanation];
  }
  for (const [i, text] of p.sources.entries()) yield [`Source ${i + 1}`, text];
}

export async function checkUpload(sent: Uint8Array): Promise<{ pack: Pack; bytes: Uint8Array; fingerprint: string }> {
  if (sent.length > MAX_PACK_BYTES) throw new Refused('too-big', TOO_BIG);
  let pack: Pack;
  try { pack = decodePack(sent); } catch (e) { throw new Refused('not-a-pack', (e as Error).message); } // this also stops a file that unpacks to more than 1 MB, and hidden characters

  // Make the pack again from its own words, as the app would. Only an honest pack comes out the same. A false label,
  // a "reviewed" mark, a copied id, an edition or a source that a student cannot set would all make a difference.
  const { title, subject, curriculum, class: forClass, language, lesson, questions } = pack;
  const bytes = await packFromDraft({ title, subject, curriculum, class: forClass, language, lesson, questions }, language).catch(() => null);
  if (!bytes || JSON.stringify(decodePack(bytes)) !== JSON.stringify(pack)) throw new Refused('not-ours', NOT_OURS);

  // What is kept is our own copy, not the file that was sent, which could carry a name in a part nobody reads.
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return { pack, bytes, fingerprint: [...hash].map((b) => b.toString(16).padStart(2, '0')).join('') };
}
