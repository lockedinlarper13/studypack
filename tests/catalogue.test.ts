import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { buildCatalogue } from '../scripts/build-catalogue';

const course = (change: object = {}) => ({ id: 'ks3-maths', name: 'Key stage 3 maths', packs: ['equations', 'percentages'], ...change });
const file = (name: string, change: object = {}) => ({
  name, text: JSON.stringify({ place: 'England', name: 'National curriculum in England', language: 'en', source: 'https://www.gov.uk/national-curriculum', checked: '2026-12-30', courses: [course()], ...change }),
});
const published = ['equations', 'percentages', 'moon'].map((id) => ({ id }));
const build = (...files: { name: string; text: string }[]) => buildCatalogue(files, published);

describe('building the catalogue', () => {
  it('lists each curriculum with its courses, named by its file', () => {
    expect(build(file('england-national.json'))).toEqual([{
      id: 'england-national', place: 'England', name: 'National curriculum in England', language: 'en',
      courses: [{ id: 'ks3-maths', name: 'Key stage 3 maths', packs: ['equations', 'percentages'] }],
    }]);
  });
  it('keeps where the name was checked out of the app, and a notice the owner requires in', () => {
    const [made] = build(file('ap.json', { notice: 'AP is a trademark of its owner.' }));
    expect(made).toMatchObject({ notice: 'AP is a trademark of its owner.' });
    expect(JSON.stringify(made)).not.toMatch(/gov\.uk|2026-12-30/);
  });
  it('keeps the country code and the short name of the board, which the app says in the student’s language', () => {
    expect(build(file('cbse.json', { place: 'India', country: 'IN', board: 'CBSE' }))[0]).toMatchObject({ place: 'India', country: 'IN', board: 'CBSE' });
    expect(build(file('england.json', { country: 'GB-ENG' }))[0]).toMatchObject({ place: 'England', country: 'GB-ENG' });
  });
  it('has a country code in every file of ours, so no country is left in English', () => {
    const ours = readdirSync('content/curricula').map((f) => [f, JSON.parse(readFileSync(`content/curricula/${f}`, 'utf8')).country]);
    expect(ours.length).toBeGreaterThan(10); expect(ours.filter(([, country]) => !country)).toEqual([]);
  });
  it('lets one pack serve several courses and curricula, in the order written', () => {
    const made = build(
      file('b.json', { name: 'B', courses: [course({ packs: ['percentages', 'equations'] }), course({ id: 'science', name: 'Science', packs: ['moon', 'percentages'] })] }),
      file('a.json', { name: 'A', courses: [course({ packs: ['percentages'] })] }));
    expect(made.map((c) => c.courses.map((x) => x.packs))).toEqual([[['percentages']], [['percentages', 'equations'], ['moon', 'percentages']]]);
  });
  it('sorts by place and then name, whatever the files are called', () => {
    const made = build(file('1.json', { place: 'Spain', name: 'Z' }), file('2.json', { place: 'India', name: 'Y' }), file('3.json', { place: 'India', name: 'X' }));
    expect(made.map((c) => c.place + c.name)).toEqual(['IndiaX', 'IndiaY', 'SpainZ']);
  });
  it('keeps names in any writing system', () => {
    const names = { place: 'España', name: 'Educación Secundaria Obligatoria', language: 'es', courses: [course({ name: 'गणित कक्षा ९' })] };
    expect(build(file('eso.json', names))[0]).toMatchObject({ place: 'España', name: 'Educación Secundaria Obligatoria', language: 'es', courses: [{ name: 'गणित कक्षा ९' }] });
  });
  it('drops a held pack from its courses until it is approved, and a course or curriculum with nothing left', () => {
    const made = buildCatalogue([
      file('x.json', { courses: [course({ packs: ['held-pack', 'percentages'], full: ['held-pack', 'percentages'] }), course({ id: 'b', packs: ['held-pack'] })] }),
      file('y.json', { name: 'Another', courses: [course({ packs: ['held-pack'] })] }),
    ], published, ['held-pack']);
    expect(made.map((c) => [c.id, c.courses.map((x) => [x.id, x.packs, x.full])])).toEqual([['x', [['ks3-maths', ['percentages'], ['percentages']]]]]);
    expect(() => buildCatalogue([file('x.json', { courses: [course({ packs: ['hold-pack'] })] })], published, ['held-pack'])).toThrow('"hold-pack", which is not a pack in the release.');
  });
  it('keeps which packs cover their whole topic, and adds nothing to a course that does not say', () => {
    const [made] = build(file('x.json', { courses: [course({ full: ['percentages'] }), course({ id: 'b' })] }));
    expect(made!.courses.map((c) => c.full)).toEqual([['percentages'], undefined]);
    expect(JSON.stringify(made).match(/full/g)).toHaveLength(1);
  });
  it('is empty when there are no files', () => { expect(build()).toEqual([]); });
});

describe('the build stops and names the file', () => {
  const problem = (change: object, name = 'x.json') => { try { build(file(name, change)); return 'no problem'; } catch (e) { return (e as Error).message; } };
  it.each([
    ['a pack that is not in the release', { courses: [course({ packs: ['equations', 'held-pack'] })] }, 'x.json: the course "ks3-maths" lists "held-pack", which is not a pack in the release.'],
    ['a course with no packs', { courses: [course({ packs: [] })] }, 'x.json: the course "ks3-maths" has no packs. Leave it out until it has one.'],
    ['a pack twice in a course', { courses: [course({ packs: ['moon', 'moon'] })] }, 'x.json: the course "ks3-maths" lists "moon" twice.'],
    ['a full match with a pack the course does not have', { courses: [course({ full: ['moon'] })] }, 'x.json: the course "ks3-maths" has "moon" in "full", but not in its packs.'],
    ['a full match with a translation', { courses: [course({ full: ['equations-es'] })] }, 'x.json: the course "ks3-maths" has "equations-es" in "full", but not in its packs.'],
    ['a full match written twice', { courses: [course({ full: ['equations', 'equations'] })] }, 'x.json: the course "ks3-maths" has "equations" in "full" twice.'],
    ['two courses with one id', { courses: [course(), course({ name: 'Other' })] }, 'x.json: two courses have the id "ks3-maths".'],
    ['another country’s code', { place: 'India', country: 'ID' }, 'x.json: the code "ID" is for Indonesia, but the place is "India".'],
    ['a code for no country', { place: 'India', country: 'QX' }, 'x.json: the code "QX" is not for a country we know, but the place is "India".'],
    ['no courses', { courses: [] }, 'x.json: has no courses. Leave the file out until it has one.'],
  ])('%s', (_, change, message) => { expect(problem(change)).toBe(message); });

  it.each([
    ['no official page', { source: undefined }, /^x\.json: source: /], ['a page that is not https', { source: 'http://gov.uk' }, /^x\.json: source: /],
    ['no date', { checked: undefined }, /^x\.json: checked: /], ['a date that does not exist', { checked: '2026-02-31' }, /^x\.json: checked: /],
    ['a misspelled field', { curses: [] }, /^x\.json: .*curses/], ['a misspelled field in a course', { courses: [{ ...course(), pack: [] }] }, /^x\.json: courses\.0: .*pack/],
    ['a language that is not a code', { language: 'Spanish' }, /^x\.json: language: /], ['an empty name', { name: '' }, /^x\.json: name: /],
    ['a full match that is not a list', { courses: [course({ full: true })] }, /^x\.json: courses\.0\.full: /], ['a full match with the wrong name', { courses: [course({ fully: ['equations'] })] }, /^x\.json: courses\.0: .*fully/],
    ['a country code in small letters', { country: 'in' }, /^x\.json: country: /], ['a board with a long name', { board: 'x'.repeat(41) }, /^x\.json: board: /],
    ['a notice that is too long', { notice: 'x'.repeat(401) }, /^x\.json: notice: /], ['a course id with spaces', { courses: [course({ id: 'KS3 maths' })] }, /^x\.json: courses\.0\.id: /],
  ])('%s', (_, change, message) => { expect(problem(change)).toMatch(message); });

  it('a file name that cannot be an id', () => { expect(problem({}, 'England National.json')).toMatch(/^England National\.json: the file name/); });
  it('text that is not JSON', () => { expect(() => build({ name: 'x.json', text: '{' })).toThrow(/^x\.json: not readable as JSON/); });
  it('two files for the same curriculum', () => { expect(() => build(file('a.json'), file('b.json'))).toThrow('b.json: "National curriculum in England" in England is already in a.json.'); });
});
