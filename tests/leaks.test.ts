// No English may leak into another language. Two halves: every word on a screen comes from src/text (here), and every
// word in src/text is in every language (text.test.ts). tests/e2e/leaks.mjs then looks at the real screens.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leaksIn } from './leaks';

const found = (code: string) => leaksIn(code).map((l) => l.text);

describe('the search for words that are not translated', () => {
  it.each([
    ['text', 'const x = <p>No packs yet</p>;', ['No packs yet']],
    ['one letter', 'const x = <b>x</b>;', ['x']],
    ['words around a value', 'const x = <p>{a} of {b} done</p>;', ['of', 'done']],
    ['a choice', "const x = <b>{on ? 'pause' : 'start'}</b>;", ['pause', 'start']],
    ['only sometimes', "const x = <b>{on && 'ready'}</b>;", ['ready']],
    ['a sentence with values', 'const x = <p>{`${n} questions`}</p>;', ['questions']],
    ['read by a screen reader', 'const x = <button aria-label="Delete" />;', ['Delete']],
    ['read by a screen reader, with a value', 'const x = <button aria-label={`Delete ${p.title}`} />;', ['Delete']],
    ['a picture, a hint, a tooltip', 'const x = <><img alt="tiger" /><input placeholder="type here" /><a title="more" /></>;', ['tiger', 'type here', 'more']],
    ['a question box', 'function f() { confirm(`Delete ${x}?`); alert("done"); }', ['Delete', 'done']],
    ['an error', "function f() { setError('could not draw'); throw new Error('Too big'); }", ['could not draw', 'Too big']],
    ['kept for later', "const SPEEDS = { fast: { label: 'Normal' }, slow: { label: 'Slow, for older phones' } };", ['Normal', 'Slow, for older phones']],
    ['given to another part', "const x = <Card heading=\"My packs\" note={'Works offline'} />;", ['My packs', 'Works offline']],
    ['inside a value for t', "const x = <p>{t('a.b', { what: 'the title' })}</p>;", ['the title']],
    ['dates and sizes', 'const x = <p>{new Date(p.savedAt).toLocaleString()} {(p.size / 1024).toFixed(1)} {new Intl.NumberFormat().format(3)}</p>;', ['toLocaleString', 'toFixed', 'Intl']],
    ['the browser’s own message', 'const x = f().catch((e) => setError(e.message));', ['message']],
    ['the browser’s own message, written another way', 'f().catch(({ message }) => setError(message)); f().catch((e) => setError(String(e))); f().catch((e) => setError(`${e}`));', ['message', 'e', 'e']],
    ['words the browser writes itself', 'const x = <><input type="file" /><input required /></>;', ['type="file"', 'required']],
    ['the words on an old kind of button', 'const x = <input type="submit" value="Check my answer" />;', ['Check my answer']],
    ['put together first, shown later', 'const text = `${got} of ${total}`; const x = <p>{text}</p>;', ['of']],
    ['chosen first, shown later', "const label = on ? 'stop' : 'start'; const x = <button>{label}</button>;", ['stop', 'start']],
    ['made by a small function', "const word = (n) => (n === 1 ? 'question' : 'questions'); function many() { return 'lots'; } const x = <p>{n} {word(n)} {many()}</p>;", ['question', 'questions', 'lots']],
    ['between the words of a list', "const x = <p>{names.join(' and ')}</p>;", ['and']],
    ['in brackets', "const x = <b>{(on ? 'pause' : 'start')}</b>;", ['pause', 'start']],
    ['for the test pack, because every student has it', 'const x = <>{p.id === TEST_PACK && <p>Any words</p>}</>;', ['Any words']],
    ['more than a name', "const x = 'Open Study Pack', y = 'Adding by making ten is easy';", ['Open Study Pack', 'Adding by making ten is easy']],
    ['in an enum', "enum Speed { Slow = 'Slow, for older phones' }", ['Slow, for older phones']],
    ['only in the release', 'const x = <>{!import.meta.env.DEV && <p>Any words</p>}{import.meta.env.DEV || <p>More words</p>}</>;', ['Any words', 'More words']],
  ])('finds %s', (_, code, want) => { expect(found(code)).toEqual(want); });

  it('leaves everything else alone', () => {
    expect(leaksIn(`
      import { x } from './screens/My Screen';
      type Screen = 'Home page' | 'Pack list';
      const paths = { book: 'M12 6Q7 3 2 5v14q5-2 10 1' };
      export function Page({ p }: { p: Pack }) {
        const t = useText();
        if (e.name === 'NotAllowedError' || kind === 'camera') return null;
        useEffect(() => { document.querySelector('main li')?.focus(); matchMedia('(display-mode: standalone)'); }, []);
        const SAMPLE_TITLE = 'Adding by making ten';
        const later = rtl ? 'ArrowLeft' : 'ArrowRight', step = key === later || key === 'PageDown';
        if (import.meta.env.DEV && confirm('Add the sample pack?')) return null;
        const kind = p.size > 9 ? 'big' : 'small', { language } = p, title = p.title, go = () => { open('home'); };
        return <main className={on ? 'state ready' : \`state \${kind} card\`} role="status" data-x="y" aria-describedby={on ? 'how empty' : 'how'}>
          {title} {language} {go()} {import.meta.env.DEV && <p>For testing only</p>} <input type="file" hidden />
          <b>Study Pack</b> <strong lang="en">Adding by making ten</strong>
          <h1 lang={p.language} dir="auto">{p.title}</h1> · {p.size} → 12
          <button aria-label={t('home.delete', { title: p.title })} type="button">{t('home.go')}</button>
          <small>{formatSize(p.size)} {formatDate(p.savedAt)}</small>
          <Icon name="library" /><Mascot reaction={done ? 'complete' : 'retry'} />
        </main>;
      }`)).toEqual([]);
  });
});

// Screens still in English. Take each one off when its words are in src/text. A new screen starts off the list.
const WAITING: string[] = [];
const files = ['src/App.tsx', ...readdirSync('src/screens', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/screens/${f}`)];
describe('every word on a screen comes from src/text', () => {
  it.each(files)('%s', (file) => {
    const leaks = leaksIn(readFileSync(file, 'utf8')).map((l) => `${file}:${l.line} "${l.text}" ${l.why}`);
    if (WAITING.includes(file.split('/').at(-1)!)) expect(leaks.length, `${file} has none left, so take it off the WAITING list`).toBeGreaterThan(0);
    else expect(leaks).toEqual([]);
  });
});
it('no words are written in the styles, where they could not be translated', () => {
  const words = (css: string) => css.match(/content:\s*("[^"\n]*\p{L}[^"\n]*"|'[^'\n]*\p{L}[^'\n]*')/gu) ?? [];
  expect(words(".new::after { content: ' New' } .line::before { content: '→' }")).toHaveLength(1);
  for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'))) expect(words(readFileSync(`src/${f}`, 'utf8')), f).toEqual([]);
});
