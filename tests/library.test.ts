import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import sample from '../content/sample-sums.json';
import { buildPacks, HELD, STARTER, writeLibrary } from '../scripts/build-packs';
import { decodePack } from '../src/packs/pack';
import { starterPack } from '../src/packs/starter';

const question = (prompt: string, reviewed: boolean) => ({ prompt, choices: ['a', 'b'], answer: 0, explanation: 'x', reviewed });
const file = (name: string, change: object = {}) => ({ name, text: JSON.stringify({ ...sample, id: name.replace('.json', ''), ...change }) });
const checked = { questions: [question('Checked', true), question('Not checked', false)] };
const dev = { release: false }, release = { release: true };

// Text that barely compresses, to make a pack of about `n` bytes.
function filler(n: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let seed = 7, s = '';
  while (s.length < n * 1.33) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; s += letters[seed >>> 26]; }
  return s;
}
const lessonOf = (n: number) => ({ lesson: filler(n).match(/.{1,20000}/g)!.map((body) => ({ heading: 'H', body })) });

describe('building the pack library', () => {
  it('lists what a student needs before downloading', () => {
    const { packs, index } = buildPacks([file('cells.json', { ...checked, title: 'Cells', language: 'es', subject: 'Biology', level: 'Ages 14 to 16', edition: 2 })], dev);
    const bytes = packs[0]!.bytes;
    expect(index).toEqual([{
      id: 'cells', title: 'Cells', language: 'es', subject: 'Biology', level: 'Ages 14 to 16', edition: 2,
      label: 'Written with AI. Not checked by a teacher yet.',
      questions: 2, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    }]);
  });
  it('lists the curriculum and class when a pack has them, and no label once every question is checked', () => {
    const [entry] = buildPacks([file('cells.json', { curriculum: 'National curriculum', class: 'Year 9', questions: [question('Checked', true)] })], release).index;
    expect(entry).toMatchObject({ curriculum: 'National curriculum', class: 'Year 9', label: null });
  });
  it('writes packs the app can open, in the same order as the list', () => {
    const { packs, index } = buildPacks([file('b.json', checked), file('a.json', checked)], dev);
    expect(packs.map((p) => decodePack(p.bytes).id)).toEqual(['b', 'a']);
    expect(index.map((e) => e.id)).toEqual(['b', 'a']);
  });
  it('publishes unchecked questions, still marked as unchecked, with the label', () => {
    const { packs, index } = buildPacks([file('cells.json', checked)], release);
    expect(decodePack(packs[0]!.bytes).questions.map((q) => [q.prompt, q.reviewed])).toEqual([['Checked', true], ['Not checked', false]]);
    expect(index[0]).toMatchObject({ questions: 2, label: 'Written with AI. Not checked by a teacher yet.' });
  });
  it('makes the same file for development and the release, so a saved pack matches the published one', () => {
    const [a, b] = [dev, release].map((o) => buildPacks([file('cells.json', checked)], o).index[0]!.sha256);
    expect(a).toBe(b);
  });
  it('leaves files that start with "sample-" out of the release, and says which', () => {
    const files = [file('sample-sums.json'), file('cells.json')];
    const { index, skipped } = buildPacks(files, release);
    expect([index.map((e) => e.id), skipped]).toEqual([['cells'], ['sample-sums.json']]);
    expect(buildPacks(files, dev)).toMatchObject({ index: [{ id: 'sample-sums' }, { id: 'cells' }], skipped: [] });
  });
  it('keeps a held pack out of the release, even after development wrote its file, and whatever the file is called', () => {
    expect(HELD).toContain('safe-drinking-water');
    const files = [file('cells.json'), file('water.json', { id: 'safe-drinking-water' })];
    const folder = mkdtempSync(join(tmpdir(), 'packs-'));
    try {
      writeLibrary(buildPacks(files, dev), folder);
      expect(readdirSync(folder).sort()).toEqual(['cells.studypack', 'curricula.json', 'index.json', 'safe-drinking-water.studypack']);
      const made = buildPacks(files, release);
      writeLibrary(made, folder);
      expect(made.held).toEqual(['water.json']);
      expect(readdirSync(folder).sort()).toEqual(['cells.studypack', 'curricula.json', 'index.json']);
      expect(readFileSync(join(folder, 'index.json'), 'utf8')).not.toContain('safe-drinking-water');
    } finally { rmSync(folder, { recursive: true, force: true }); }
  });
  it('stops the release if the pack that comes with the app is held back, because it would ship anyway', async () => {
    expect(decodePack(await starterPack('en')).id).toBe(STARTER);
    const files = [file('cells.json'), file('first.json', { id: STARTER }), file('es/first.json', { id: `${STARTER}-es`, language: 'es', translationOf: STARTER })];
    expect(() => buildPacks(files, release, [...HELD, STARTER])).toThrow(`"${STARTER}" comes with the app, so it cannot be held back.`);
    expect(buildPacks(files, release).held).toEqual([]);
  });
  it('stops at a field the app does not know, such as a spelling mistake', () => {
    expect(() => buildPacks([file('cells.json', { curiculum: 'CBSE' })], release)).toThrow(/^cells\.json: .*curiculum/);
  });
  it('stops when one of our own questions has no explanation, or a pack says a student made it', () => {
    expect(() => buildPacks([file('cells.json', { questions: [{ ...question('Why?', false), explanation: '' }] })], release)).toThrow(/^cells\.json: question 1 .*explanation/);
    expect(() => buildPacks([file('cells.json', { madeBy: 'student' })], release)).toThrow(/^cells\.json: .*student/);
  });
  it('stops at a pack over 50 KB and names the file', () => {
    expect(() => buildPacks([file('big.json', lessonOf(52_000))], dev)).toThrow(/^big\.json: .*50 KB/);
    expect(buildPacks([file('nearly.json', lessonOf(48_000))], dev).packs).toHaveLength(1);
  });
  it('stops at a repeated id and names both files', () => {
    expect(() => buildPacks([file('one.json'), file('two.json', { id: 'one' })], dev)).toThrow(/^two\.json: .*"one".*one\.json/);
  });
  it('stops at a repeated id even if the release would skip that pack', () => {
    expect(() => buildPacks([file('sample-one.json'), file('two.json', { id: 'sample-one' })], release)).toThrow(/^two\.json/);
  });
  it('stops at a broken file, and says which part is wrong', () => {
    expect(() => buildPacks([{ name: 'typo.json', text: '{ "id": ' }], dev)).toThrow(/^typo\.json: /);
    expect(() => buildPacks([file('cells.json', { language: 'English' })], dev)).toThrow(/^cells\.json: language/);
  });
});
