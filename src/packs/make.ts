// Turns what a student typed into a pack. It needs no internet, and asks for no names.
import { strToU8 } from 'fflate';
import { sha256 } from '../share/transfer.ts';
import { isVisible, oneLine, withoutHidden } from './hidden.ts';
import { en } from '../text/en.ts';
import { Problem, t, type Key, type Values } from '../text/words.ts';
import { encodePack, LIMITS, MAX_PACK_BYTES, MAX_UNPACKED_BYTES, PackSchema, type Pack } from './pack.ts';

export interface PackDraft {
  title: string; subject: string;
  curriculum?: string; class?: string;
  language?: string; // such as "en" or "ar". The app's language if left out
  lesson: { heading: string; body: string }[];
  questions: { prompt: string; choices: string[]; answer?: number; explanation?: string }[]; // answer: 0 is the first choice
}

const stop = <K extends Key>(code: K, ...values: Values<K>): never => { throw new Problem(code, ...values); };
// pack.ts refuses the hidden characters these take out. NFC types every accent the same way, so one text makes one pack.
// A box with nothing to see in it counts as empty.
function clean(s: string): string {
  for (let before = ''; before !== s;) { before = s; s = withoutHidden(s.normalize('NFC')); } // each one can make work for the other
  return isVisible(s) ? s : '';
}
const tidy = (s = '') => clean(s).replace(/\n([^\S\n]*\n){2,}/g, '\n\n').trim(), tidyLine = (s = '') => oneLine(clean(s));
function fits(s: string, max: number, what: string): string {
  if (s.length > max) stop('error.tooLong', { what, max, size: s.length });
  return s;
}

// Numbers in the messages count rows as the student sees them, so empty rows are skipped, not removed first.
function readLesson(rows: PackDraft['lesson']): Pack['lesson'] {
  const lesson = rows.flatMap((row, i) => {
    const heading = tidyLine(row.heading), body = tidy(row.body), n = i + 1;
    if (!heading && !body) return [];
    if (!heading) stop('error.noHeading', { n });
    if (!body) stop('error.noBody', { n });
    return [{ heading: fits(heading, LIMITS.heading, t('error.part.heading', { n })), body: fits(body, LIMITS.body, t('error.part.body', { n })) }];
  });
  if (!lesson.length) stop('error.noLesson');
  if (lesson.length > LIMITS.sections) stop('error.manySections', { max: LIMITS.sections, n: lesson.length });
  return lesson;
}

function readQuestions(rows: PackDraft['questions']): Pack['questions'] {
  const questions = rows.flatMap((row, i) => {
    const prompt = tidy(row.prompt), explanation = tidy(row.explanation), n = i + 1;
    const choices = row.choices.map((c, at) => ({ at, text: tidy(c) })).filter((c) => c.text);
    if (!prompt && !explanation && !choices.length) return [];
    if (!prompt) stop('error.noPrompt', { n });
    if (choices.length < 2) stop('error.fewChoices', { n });
    if (choices.length > LIMITS.choices) stop('error.manyChoices', { n, count: choices.length, max: LIMITS.choices });
    if (new Set(choices.map((c) => c.text)).size < choices.length) stop('error.sameChoice', { n });
    const answer = choices.findIndex((c) => c.at === row.answer); // its place may move when empty choices go
    if (answer < 0) stop(row.choices[row.answer ?? -1] === undefined ? 'error.noAnswer' : 'error.emptyAnswer', { n });
    return [{
      prompt: fits(prompt, LIMITS.prompt, t('error.part.prompt', { n })), choices: choices.map((c) => fits(c.text, LIMITS.choice, t('error.part.choice', { choice: c.at + 1, n }))),
      answer, explanation: fits(explanation, LIMITS.explanation, t('error.part.explanation', { n })), reviewed: false,
    }];
  });
  if (questions.length > LIMITS.questions) stop('error.manyQuestions', { max: LIMITS.questions, n: questions.length });
  return questions;
}

function readLanguage(chosen: string | undefined, phone: string): string {
  const known = (code: string) => PackSchema.shape.language.safeParse(code).success;
  if (chosen !== undefined && !known(chosen)) stop('error.packLanguage');
  return chosen ?? [phone, phone.split('-')[0]!].find(known) ?? 'en';
}

// The id comes from everything in the pack, so tapping Save twice makes one pack, not two.
// It never uses words from the title, because a student may have put their name there.
export async function idFor(pack: Omit<Pack, 'id'>): Promise<string> {
  const print = (await sha256(strToU8(JSON.stringify(pack)))).slice(0, 8);
  return `made-${[...print].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

// How far a person has to scroll to read all of it. A long line without breaks counts as one line for each 80 characters.
function linesToRead({ title, lesson, questions }: Pack): number {
  const parts = [title, ...lesson.flatMap((s) => [s.heading, s.body]), ...questions.flatMap((q) => [q.prompt, ...q.choices, q.explanation])];
  return parts.flatMap((part) => part.split('\n')).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 80)), 0);
}

// If something is missing or wrong, the error says what to fix, in words for the student.
export async function packFromDraft(draft: PackDraft, phoneLanguage: string): Promise<Uint8Array> {
  const title = fits(tidyLine(draft.title) || stop('error.noTitle'), LIMITS.title, t('error.part.title'));
  const subject = fits(tidyLine(draft.subject) || stop('error.noSubject'), LIMITS.subject, t('error.part.subject'));
  const curriculum = fits(tidyLine(draft.curriculum), LIMITS.curriculum, t('error.part.curriculum')), forClass = fits(tidyLine(draft.class), LIMITS.class, t('error.part.class'));
  const pack: Omit<Pack, 'id'> = {
    formatVersion: 2, title, language: readLanguage(draft.language, phoneLanguage), subject,
    level: forClass || en['label.anyLevel'], // always in English, so a draft gives the same pack whatever language the app is in
    ...(curriculum && { curriculum }), ...(forClass && { class: forClass }),
    madeBy: 'student', edition: 1, lesson: readLesson(draft.lesson), questions: readQuestions(draft.questions), sources: [],
  };
  const whole: Pack = { ...pack, id: await idFor(pack) }, bytes = encodePack(whole);
  if (bytes.length > MAX_PACK_BYTES || strToU8(JSON.stringify(whole)).length > MAX_UNPACKED_BYTES || linesToRead(whole) > LIMITS.lines) stop('error.tooBig');
  return bytes;
}
