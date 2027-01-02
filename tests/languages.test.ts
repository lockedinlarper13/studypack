import { describe, expect, it } from 'vitest';
import sample from '../content/sample-sums.json';
import { buildCatalogue } from '../scripts/build-catalogue';
import { buildPacks } from '../scripts/build-packs';
import { inLanguage, type LibraryEntry } from '../src/packs/library';
import { decodePack, packLabel, PackSchema } from '../src/packs/pack';

const q = (answer = 0, choices = ['a', 'b', 'c'], reviewed = false) => ({ prompt: 'P', choices, answer, explanation: 'x', reviewed });
const s = (heading: string) => ({ heading, body: 'B' });
const english = { ...sample, id: 'cells', title: 'Cells', language: 'en', edition: 2, lesson: [s('1'), s('2')], questions: [q(0), q(2)] };
const file = (name: string, pack: object) => ({ name, text: JSON.stringify(pack) });
const cells = file('cells.json', english);
const spanish = (change: object = {}) => file('es/cells.json', { ...english, id: 'cells-es', translationOf: 'cells', language: 'es', title: 'Las células', ...change });
const release = { release: true };

describe('building translated packs', () => {
  it('publishes both versions under their own ids, and says which is a translation of which', () => {
    const { packs, index } = buildPacks([cells, spanish()], release);
    expect(packs.map((p) => p.id)).toEqual(['cells', 'cells-es']);
    expect(index.map((e) => [e.id, e.language, e.title, e.translationOf])).toEqual([['cells', 'en', 'Cells', undefined], ['cells-es', 'es', 'Las células', 'cells']]);
    expect(decodePack(packs[1]!.bytes)).toMatchObject({ id: 'cells-es', translationOf: 'cells' });
  });
  it('works whichever file comes first', () => {
    expect(buildPacks([spanish(), cells], release).index.map((e) => e.id)).toEqual(['cells', 'cells-es']);
  });
  it('writes the code in small letters in the id, for languages such as pt-BR', () => {
    const pack = { ...english, id: 'cells-pt-br', translationOf: 'cells', language: 'pt-BR' };
    expect(buildPacks([cells, file('pt-BR/cells.json', pack)], release).index[1]).toMatchObject({ id: 'cells-pt-br', language: 'pt-BR' });
  });

  const problem = (...files: { name: string; text: string }[]) => { try { buildPacks(files, release); return 'no problem'; } catch (e) { return (e as Error).message; } };
  it.each([
    ['fewer sections', { lesson: [s('1')] }, 'es/cells.json: has 1 sections, and "cells" has 2.'],
    ['more questions', { questions: [q(0), q(2), q(0)] }, 'es/cells.json: has 3 questions, and "cells" has 2.'],
    ['fewer choices', { questions: [q(0), q(1, ['a', 'b'])] }, 'es/cells.json: question 2 has 2 choices, and in "cells" it has 3.'],
    ['another right answer', { questions: [q(0), q(1)] }, 'es/cells.json: question 2 has a different right answer from "cells". Keep the choices in the same order.'],
    ['an id that does not match', { id: 'celulas' }, 'es/cells.json: the id must be "cells-es".'],
    ['the same id as the English pack', { id: 'cells' }, 'es/cells.json: the id must be "cells-es".'],
    ['another language than its folder', { language: 'it' }, 'es/cells.json: is in the folder "es", but its language is "it".'],
    ['no pack it is a translation of', { translationOf: undefined }, 'es/cells.json: needs "translationOf", with the id of the pack it was translated from.'],
    ['a pack that does not exist', { translationOf: 'sells', id: 'sells-es' }, 'es/cells.json: is a translation of "sells", and there is no such pack.'],
  ])('stops at %s', (_, change, message) => { expect(problem(cells, spanish(change))).toBe(message); });
  it('stops at a translation of a translation', () => {
    const french = file('fr/cells.json', { ...english, id: 'cells-es-fr', translationOf: 'cells-es', language: 'fr' });
    expect(problem(cells, spanish(), french)).toBe('fr/cells.json: is a translation of "cells-es", and there is no such pack.');
  });
  it('stops at a translation that is not in a language folder', () => {
    expect(problem(cells, file('cells-es.json', JSON.parse(spanish().text)))).toBe('cells-es.json: is a translation, so it belongs in the folder "es".');
  });

  it('holds back or leaves out a translation when its English pack is held back or left out', () => {
    const water = { ...english, id: 'safe-drinking-water' }, sums = { ...english, id: 'sample-sums' };
    const agua = file('es/agua.json', { ...english, id: 'safe-drinking-water-es', translationOf: 'safe-drinking-water', language: 'es' });
    const sumas = file('es/sumas.json', { ...english, id: 'sample-sums-es', translationOf: 'sample-sums', language: 'es' });
    const files = [cells, agua, sumas, file('water.json', water), file('sample-sums.json', sums)], made = buildPacks(files, release);
    expect([made.index.map((e) => e.id), made.held, made.skipped]).toEqual([['cells'], ['water.json', 'es/agua.json'], ['sample-sums.json', 'es/sumas.json']]);
    expect(buildPacks(files, { release: false }).index).toHaveLength(5);
  });
  it('lists translations of an older edition as out of date, and still publishes them', () => {
    const made = buildPacks([cells, spanish({ edition: 1 })], release);
    expect([made.outOfDate, made.index.length]).toEqual([['es/cells.json'], 2]);
    expect(buildPacks([cells, spanish()], release).outOfDate).toEqual([]);
  });
});

describe('the label on a translation', () => {
  const label = (change: object) => packLabel(PackSchema.parse({ ...english, ...change }));
  it('says that nobody has checked the translation, until a person has checked every question', () => {
    expect(label({ translationOf: 'cells' })).toBe('Written and translated with AI. Not checked by a teacher or a native speaker yet.');
    expect(label({ translationOf: 'cells', questions: [q(0, ['a', 'b'], true)] })).toBeNull();
    expect(label({})).toBe('Written with AI. Not checked by a teacher yet.');
  });
  it('still says a student made it, whatever else the pack claims', () => {
    expect(label({ madeBy: 'student', translationOf: 'cells' })).toBe('Made by a student');
  });
});

describe('choosing the version for a language', () => {
  const entry = (id: string, language: string, translationOf?: string) => ({ id, language, translationOf }) as LibraryEntry;
  const list = [entry('cells', 'en'), entry('moon', 'en'), entry('cells-es', 'es', 'cells'), entry('cells-pt-br', 'pt-BR', 'cells'), entry('cells-pt', 'pt', 'cells'), entry('made-1', 'es')];
  it('puts the lessons in the student’s own language first, and otherwise keeps the order', () => {
    const many = [entry('a', 'en'), entry('b', 'en'), entry('c', 'en'), entry('d', 'en'), entry('b-hi', 'hi', 'b'), entry('d-hi', 'hi', 'd')];
    const ids = (language: string) => inLanguage(many, language).map((p) => p.id);
    expect(ids('hi-IN')).toEqual(['b-hi', 'd-hi', 'a', 'c']); // and never the English version of b or d
    expect(ids('en')).toEqual(['a', 'b', 'c', 'd']);
    expect(ids('sw')).toEqual(['a', 'b', 'c', 'd']); // nothing in Swahili yet
  });
  const shown = (language: string) => inLanguage(list, language).map((p) => (p.notTranslated ? `${p.id} (${p.language} only)` : p.id));
  it('lists each pack once, in the language if it can, and says when it cannot', () => {
    expect(shown('es')).toEqual(['cells-es', 'made-1', 'moon (en only)']);
    expect(shown('en')).toEqual(['cells', 'moon', 'made-1 (es only)']);
    expect(shown('sw')).toEqual(['cells (en only)', 'moon (en only)', 'made-1 (es only)']);
  });
  it('takes the exact variety first, then any other variety of the same language', () => {
    expect(shown('pt')[0]).toBe('cells-pt');
    expect(shown('pt-BR')[0]).toBe('cells-pt-br');
    expect(shown('pt-PT')[0]).toBe('cells-pt');
    expect(shown('es-MX')).toEqual(['cells-es', 'made-1', 'moon (en only)']);
    expect(shown('EN-gb')).toEqual(['cells', 'moon', 'made-1 (es only)']);
  });
  it('does not confuse languages whose codes start alike', () => {
    expect(inLanguage([entry('a', 'en'), entry('a-fil', 'fil', 'a')], 'fi').map((p) => p.id)).toEqual(['a']);
  });
  it('knows that a subject is the same one in every language, from the packs that were translated', () => {
    const on = (id: string, language: string, subject: string, translationOf?: string) => ({ ...entry(id, language, translationOf), subject });
    const many = [on('light', 'en', 'Physics'), on('atoms', 'en', 'Chemistry'), on('waves', 'en', 'Physics'), on('light-hi', 'hi', 'भौतिकी', 'light'), on('light-es', 'es', 'Física', 'light'),
      on('calor', 'es', 'Física'), on('calor-en', 'en', 'Physics', 'calor'), on('own', 'hi', 'भौतिकी'), on('lost', 'hi', 'कला', 'not-here')]; // two were first written in another language, and one lost its original
    for (const language of ['hi', 'es', 'en', 'sw']) {
      const groups: Record<string, string[]> = {};
      for (const p of inLanguage(many, language)) (groups[p.subjectId!] ??= []).push(p.translationOf ?? p.id);
      expect(Object.values(groups).map((g) => g.sort()).sort()).toEqual([['atoms'], ['calor', 'light', 'own', 'waves']]);
    }
    // The first of each group gives it its name, so that must be one in the student's language.
    expect(inLanguage(many, 'hi')[0]!.subject).toBe('भौतिकी'); expect(inLanguage(many, 'es')[0]!.subject).toBe('Física');
  });
  it('leaves the list it was given alone', () => {
    const before = JSON.stringify(list); inLanguage(list, 'sw'); expect(JSON.stringify(list)).toBe(before);
  });
});

describe('the catalogue', () => {
  const course = (packs: string[]) => file('spain.json', { place: 'Spain', name: 'ESO', language: 'es', source: 'https://example.org/', checked: '2026-12-30', courses: [{ id: 'one', name: 'Uno', packs }] });
  const { index } = buildPacks([cells, spanish()], release);
  it('lists a pack once, by its English id', () => {
    expect(buildCatalogue([course(['cells'])], index)[0]!.courses[0]!.packs).toEqual(['cells']);
  });
  it('stops at a translation, and says what to write', () => {
    expect(() => buildCatalogue([course(['cells-es'])], index)).toThrow('spain.json: the course "one" lists "cells-es", which is a translation. List "cells", and the app picks the language.');
  });
});
