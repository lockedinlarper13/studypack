import { afterEach, expect, test, vi } from 'vitest';
import { getMyClass, rememberMyClass } from '../src/my-class';

const storage = (saved: Record<string, string> = {}) => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => { saved[k] = v; }, removeItem: (k: string) => { delete saved[k]; } });
  return saved;
};
afterEach(() => vi.unstubAllGlobals());
const NONE = { curriculum: '', course: '' };

test('nothing is remembered on a new phone', () => {
  storage();
  expect(getMyClass()).toEqual(NONE);
});

test('the last course and class are there again', () => {
  storage();
  rememberMyClass('india-cbse', 'class-10-science');
  expect(getMyClass()).toEqual({ curriculum: 'india-cbse', course: 'class-10-science' });
  rememberMyClass('india-cbse', '');
  expect(getMyClass()).toEqual({ curriculum: 'india-cbse', course: '' });
});

test('choosing nothing leaves nothing on the phone', () => {
  const saved = storage();
  rememberMyClass('india-cbse', 'class-10-science');
  rememberMyClass('', '');
  expect([getMyClass(), saved]).toEqual([NONE, {}]);
});

test('only an id can be kept, so it can never hold a name or a sentence', () => {
  const saved = storage();
  rememberMyClass('Someone at My School', '');
  rememberMyClass('india-cbse', 'Class of Someone');
  expect(saved).toEqual({});
});

test('a saved value that is broken counts as nothing', () => {
  for (const value of ['', '/', '/maths', 'a/b/c', 'A B', '{"curriculum":"x"}', 'x'.repeat(65)]) {
    storage({ class: value });
    expect(getMyClass(), value).toEqual(NONE);
  }
});

test('when the browser blocks storage, nothing is remembered and nothing breaks', () => {
  const blocked = () => { throw new Error('blocked'); };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  expect(() => { rememberMyClass('india-cbse', ''); rememberMyClass('', ''); }).not.toThrow();
  expect(getMyClass()).toEqual(NONE);
});
