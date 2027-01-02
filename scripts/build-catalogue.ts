// Checks the files in content/curricula/, one for each curriculum, and joins them into one small list for the app.
// A curriculum has courses, and a course lists packs by id. So one pack can serve many courses.
import { z } from 'zod';
import { LANGUAGE } from '../src/language.ts';
import type { SavedCurriculum } from '../src/packs/library.ts';

const id = z.string().regex(/^[a-z0-9-]{1,64}$/, 'use small letters a to z, numbers and hyphens');
const name = z.string().trim().min(1).max(120);

// Strict, so a misspelled field stops the build instead of being ignored.
const CurriculumFile = z.strictObject({
  place: name, // the country or region that uses it, or "International"
  country: z.string().regex(/^[A-Z]{2}(-[A-Z]{3})?$/).optional(), // its code, such as IN, so the app can say the place in the student's language. England is GB-ENG
  name,        // as its owner writes it
  language: z.string().max(35).regex(LANGUAGE, 'use a code such as en or es'),
  source: z.url({ protocol: /^https$/ }), // the official page where the name was checked
  checked: z.iso.date(),                  // and the day
  board: name.max(40).optional(),         // a short name, such as CBSE. The app says we are not connected with it, in the student's language
  notice: name.max(400).optional(),       // shown with the name, as it is: words its owner asks for, such as a trademark line
  courses: z.array(z.strictObject({
    id, name, packs: z.array(z.string()),
    full: z.array(z.string()).optional(), // the packs that teach everything the official page lists for their topic. The others cover part
  })),
});

// Catches a wrong code, such as ID for India. The browser knows no parts of a country, so England is written here.
const englishName = (code: string) => (code === 'GB-ENG' ? 'England' : /^..$/.test(code) ? new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code) : undefined);

// `published` is the packs in the release. A course cannot send a student to any other pack.
// `held` is the packs waiting for approval. Their courses may keep naming them, and the app shows them once they are approved.
export function buildCatalogue(files: { name: string; text: string }[], published: { id: string; translationOf?: string }[], held: string[] = []): SavedCurriculum[] {
  const made: SavedCurriculum[] = [], usedBy = new Map<string, string>();
  for (const { name: file, text } of files) {
    const stop = (why: string): never => { throw new Error(`${file}: ${why}`); };
    const fileId = file.replace(/\.json$/, '');
    if (!id.safeParse(fileId).success) stop('the file name is its id, so use only small letters a to z, numbers and hyphens.');
    let json: unknown;
    try { json = JSON.parse(text); } catch (e) { stop(`not readable as JSON. ${(e as Error).message}`); }
    const read = CurriculumFile.safeParse(json);
    if (!read.success) return stop(read.error.issues.map((i) => `${i.path.join('.') || 'curriculum'}: ${i.message}`).join('; '));

    const { country, place } = read.data, inEnglish = country && englishName(country);
    if (country && inEnglish !== place) stop(`the code "${country}" is ${inEnglish ? `for ${inEnglish}` : 'not for a country we know'}, but the place is "${place}".`);
    const { source: _, checked: __, ...curriculum } = read.data; // for us, not for the app
    const known = `"${curriculum.name}" in ${curriculum.place}`;
    if (usedBy.has(known)) stop(`${known} is already in ${usedBy.get(known)}.`);
    usedBy.set(known, file);

    if (!curriculum.courses.length) stop('has no courses. Leave the file out until it has one.');
    const courses = new Set<string>();
    for (const course of curriculum.courses) {
      if (courses.has(course.id)) stop(`two courses have the id "${course.id}".`);
      courses.add(course.id);
      const the = `the course "${course.id}"`;
      if (!course.packs.length) stop(`${the} has no packs. Leave it out until it has one.`);
      course.packs.forEach((pack, i) => {
        if (course.packs.indexOf(pack) !== i) stop(`${the} lists "${pack}" twice.`);
        if (held.includes(pack)) return;
        const found = published.find((p) => p.id === pack);
        if (!found) return stop(`${the} lists "${pack}", which is not a pack in the release.`);
        if (found.translationOf) stop(`${the} lists "${pack}", which is a translation. List "${found.translationOf}", and the app picks the language.`);
      });
      course.full?.forEach((pack, i) => {
        if (!course.packs.includes(pack)) stop(`${the} has "${pack}" in "full", but not in its packs.`);
        if (course.full!.indexOf(pack) !== i) stop(`${the} has "${pack}" in "full" twice.`);
      });
    }
    const ready = (ids: string[]) => ids.filter((pack) => !held.includes(pack));
    const left = curriculum.courses.map((c) => ({ ...c, packs: ready(c.packs), ...(c.full && { full: ready(c.full) }) })).filter((c) => c.packs.length);
    if (left.length) made.push({ id: fileId, ...curriculum, courses: left });
  }
  return made.sort((a, b) => a.place.localeCompare(b.place, 'en') || a.name.localeCompare(b.name, 'en'));
}
