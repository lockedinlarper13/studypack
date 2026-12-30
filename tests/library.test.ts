import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import sample from '../content/sample-sums.json';
import { buildPacks } from '../scripts/build-packs';
import { decodePack } from '../src/packs/pack';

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
      questions: 2, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    }]);
  });
  it('writes packs the app can open, in the same order as the list', () => {
    const { packs, index } = buildPacks([file('b.json', checked), file('a.json', checked)], dev);
    expect(packs.map((p) => decodePack(p.bytes).id)).toEqual(['b', 'a']);
    expect(index.map((e) => e.id)).toEqual(['b', 'a']);
  });
  it('keeps unchecked questions in development only', () => {
    const prompts = (o: { release: boolean }) => decodePack(buildPacks([file('cells.json', checked)], o).packs[0]!.bytes).questions.map((q) => q.prompt);
    expect(prompts(dev)).toEqual(['Checked', 'Not checked']);
    expect(prompts(release)).toEqual(['Checked']);
    expect(buildPacks([file('cells.json', checked)], release).index[0]!.questions).toBe(1);
  });
  it('leaves a pack out of the release when no question is checked, and says which', () => {
    const { packs, index, skipped } = buildPacks([file('sums.json'), file('cells.json', checked)], release);
    expect([packs.length, index.length, skipped]).toEqual([1, 1, ['sums.json']]);
    expect(buildPacks([file('sums.json')], dev).skipped).toEqual([]);
  });
  it('stops at a pack over 50 KB and names the file', () => {
    expect(() => buildPacks([file('big.json', lessonOf(52_000))], dev)).toThrow(/^big\.json: .*50 KB/);
    expect(buildPacks([file('nearly.json', lessonOf(48_000))], dev).packs).toHaveLength(1);
  });
  it('stops at a repeated id and names both files', () => {
    expect(() => buildPacks([file('one.json'), file('two.json', { id: 'one' })], dev)).toThrow(/^two\.json: .*"one".*one\.json/);
  });
  it('stops at a repeated id even if the release would skip that pack', () => {
    expect(() => buildPacks([file('one.json'), file('two.json', { ...checked, id: 'one' })], release)).toThrow(/^two\.json/);
  });
  it('stops at a broken file, and says which part is wrong', () => {
    expect(() => buildPacks([{ name: 'typo.json', text: '{ "id": ' }], dev)).toThrow(/^typo\.json: /);
    expect(() => buildPacks([file('cells.json', { language: 'English' })], dev)).toThrow(/^cells\.json: language/);
  });
});
