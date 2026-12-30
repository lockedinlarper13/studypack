import { gzipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import sample from '../content/sample-sums.json';
import { decodePack, encodePack, forRelease, PackSchema, type Pack } from '../src/packs/pack';

const good = PackSchema.safeParse(sample).data as Pack;
const accepts = (change: object) => PackSchema.safeParse({ ...sample, ...change }).success;
const section = { heading: 'H', body: 'B' };

describe('pack format 2', () => {
  it('reads format 2 and refuses format 1', () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ formatVersion: 1 })).toBe(false);
  });
  it('needs a lesson of 1 to 40 sections', () => {
    expect(accepts({ lesson: 'one long string' })).toBe(false);
    expect(accepts({ lesson: [] })).toBe(false);
    expect(accepts({ lesson: Array(40).fill(section) })).toBe(true);
    expect(accepts({ lesson: Array(41).fill(section) })).toBe(false);
  });
  it('limits the length of a section', () => {
    expect(accepts({ lesson: [{ heading: 'H', body: 'x'.repeat(20_000) }] })).toBe(true);
    expect(accepts({ lesson: [{ heading: 'H', body: 'x'.repeat(20_001) }] })).toBe(false);
    expect(accepts({ lesson: [{ heading: 'x'.repeat(121), body: 'B' }] })).toBe(false);
  });
  it('needs a standard language code', () => {
    for (const language of ['en', 'pt-BR', 'zh-Hans', 'ar']) expect(accepts({ language }), language).toBe(true);
    for (const language of ['English', '', 'en ', 'e']) expect(accepts({ language }), language).toBe(false);
  });
  it('needs a whole edition number from 1, and a level', () => {
    expect(accepts({ edition: 2 })).toBe(true);
    for (const edition of [0, 1.5, '1', undefined]) expect(accepts({ edition }), String(edition)).toBe(false);
    expect(accepts({ level: undefined })).toBe(false);
  });
  it('keeps every letter in Arabic, Chinese and Spanish', () => {
    const p = { ...good, title: '¿Qué es el año?', lesson: [{ heading: 'الجمع', body: 'ثمانية زائد خمسة' }, { heading: '加法', body: '八加五等于十三 🎒' }] };
    expect(decodePack(encodePack(p))).toEqual(p);
  });
  it('refuses a saved format 1 file', () => {
    const old = { formatVersion: 1, id: 'old', title: 'Old', language: 'en', subject: 'S', lesson: 'text', questions: [], sources: [] };
    expect(() => decodePack(gzipSync(strToU8(JSON.stringify(old))))).toThrow('not a valid study pack');
  });
});

describe('unreviewed questions', () => {
  it('are left out of the release, and nothing else changes', () => {
    const p = { ...good, questions: good.questions.map((q, i) => ({ ...q, reviewed: i % 2 === 0 })) };
    expect(forRelease(p)).toEqual({ ...p, questions: [p.questions[0], p.questions[2], p.questions[4]] });
  });
  it('are all of the sample questions', () => {
    expect(good.questions.length).toBe(5);
    expect(forRelease(good).questions).toEqual([]);
  });
});
