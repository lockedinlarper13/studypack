import { useEffect, useRef, useState, type ReactNode } from 'react';
import { deleteDraft, getLanguage, listDrafts, makePack, newDraftId, openDraft, saveDraft, type DraftSummary, type PackDraft } from '../engine';
import { formatDate, languageName, messageFor, useText } from '../text';
import { direction } from './show';
import './class-and-make.css';

type Section = PackDraft['lesson'][number];
type Question = PackDraft['questions'][number];
const NEW_SECTION: Section = { heading: '', body: '' }, NEW_QUESTION: Question = { prompt: '', choices: ['', '', '', ''] };
const NEW: PackDraft = { title: '', subject: '', lesson: [NEW_SECTION], questions: [NEW_QUESTION] };
// The languages offered for a pack. The app itself is in fewer.
const LANGUAGES = ['af', 'am', 'ar', 'bn', 'de', 'en', 'es', 'fa', 'fil', 'fr', 'ha', 'hi', 'id', 'ig', 'it', 'ja', 'ko', 'mr', 'ms', 'ne', 'pa', 'pt', 'ru', 'rw', 'sw', 'ta', 'te', 'tr', 'ur', 'vi', 'xh', 'yo', 'zh', 'zu']
  .map((code) => ({ code, name: languageName(code) })).sort((a, b) => a.name.localeCompare(b.name));

// The one they most likely write in. They see it on the form and can change it.
const likely = () => { const code = (getLanguage() ?? navigator.language).split('-')[0]; return LANGUAGES.find((l) => l.code === code)?.code ?? 'en'; };

// Making a pack: first the unfinished ones, then the form.
export function MakePack({ onMade }: { onMade: (packId: string) => void }) {
  const [open, setOpen] = useState<{ id: string; start: PackDraft }>();
  useEffect(() => { document.querySelector('main')?.focus(); window.scrollTo(0, 0); }, [open]);
  if (!open) return <Drafts onOpen={(id, start) => setOpen({ id, start })} />;
  // Without the key, opening a second draft would keep showing the first, and save it over the second.
  return <PackForm key={open.id} id={open.id} start={open.start} onMade={onMade} onBack={() => setOpen(undefined)} />;
}

function Drafts({ onOpen }: { onOpen: (id: string, start: PackDraft) => void }) {
  const t = useText();
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(messageFor(e));
  const load = () => listDrafts().then(setDrafts, fail);
  useEffect(() => { void load(); }, []);
  const remove = (id: string, title: string) => {
    if (confirm(t('make.deleteSure', { title }))) void deleteDraft(id).then(load, fail).then(() => document.querySelector('main')?.focus());
  };
  return <section>
    <h1>{t('make.title')}</h1>
    <p>{t('make.about')}</p>
    {error && <p role="alert" className="bad">{error}</p>}
    <button className="main" onClick={() => onOpen(newDraftId(), { ...NEW, language: likely() })}>{t('make.new')}</button>
    {drafts.length > 0 && <><h2>{t('make.drafts')}</h2>
      <ul>{drafts.map((d) => {
        const title = d.title || t('make.noTitle');
        return <li key={d.id}>
          <span>{d.title ? <strong lang={d.language} dir={direction(d.language ?? '')}>{title}</strong> : <strong>{title}</strong>}<small>{formatDate(d.savedAt)}</small></span>
          <button aria-label={t('make.continueOf', { title })} onClick={() => void openDraft(d.id).then((start) => onOpen(d.id, start), fail)}>{t('make.continue')}</button>
          <button className="delete" aria-label={t('make.deleteOf', { title })} onClick={() => remove(d.id, title)}>{t('make.delete')}</button>
        </li>;
      })}</ul></>}
  </section>;
}

// Where on the form a problem is, so its message can go there. An empty string is the end of the form.
function placeOf(e: unknown): string {
  const { code = '', values } = e as { code?: string; values?: { n?: number } };
  if (code === 'error.noTitle') return 'title';
  if (code === 'error.noSubject') return 'subject';
  if (code === 'error.noLesson') return 'section-1';
  if (/^error\.no(Heading|Body)$/.test(code)) return `section-${values?.n}`;
  if (/^error\.(noPrompt|fewChoices|manyChoices|sameChoice|noAnswer|emptyAnswer)$/.test(code)) return `question-${values?.n}`;
  return '';
}

function PackForm({ id, start, onMade, onBack }: { id: string; start: PackDraft; onMade: (packId: string) => void; onBack: () => void }) {
  const t = useText();
  const [draft, setDraft] = useState(start);
  const [problem, setProblem] = useState<{ at: string; why: string }>();
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLElement>(null), goTo = useRef(''); // the part to move to, once it is on the screen
  const fail = (e: unknown) => { goTo.current = placeOf(e); setProblem({ at: goTo.current, why: messageFor(e) }); setBusy(false); };
  useEffect(() => {
    const part = goTo.current && form.current?.querySelector<HTMLElement>(`[data-part="${goTo.current}"]`);
    goTo.current = '';
    if (!part) return;
    part.focus({ preventScroll: true });
    const alert = part.querySelector('[role=alert]');
    (alert ?? part).scrollIntoView({ block: alert ? 'center' : 'start' });
  });
  // Every change is saved at once, so closing the app loses nothing.
  const change = (part: Partial<PackDraft>) => {
    const next = { ...draft, ...part };
    setDraft(next);
    void saveDraft(id, next).then(() => setProblem(undefined), fail);
  };
  const section = (at: number, part: Partial<Section>) => change({ lesson: draft.lesson.map((s, i) => (i === at ? { ...s, ...part } : s)) });
  const question = (at: number, part: Partial<Question>) => change({ questions: draft.questions.map((q, i) => (i === at ? { ...q, ...part } : q)) });
  // Asks first if words would be lost. Then moves to the part before it, so a keyboard keeps its place.
  const remove = (kind: 'section' | 'question', at: number, words: (string | undefined)[], part: Partial<PackDraft>) => {
    if (words.some((w) => w?.trim()) && !confirm(t('make.removeSure'))) return;
    goTo.current = at > 0 ? `${kind}-${at}` : kind === 'question' ? `section-${draft.lesson.length}` : 'section-1';
    change(part);
  };
  const make = () => { setBusy(true); makePack(draft, id).then((p) => onMade(p.id), fail); };

  const written = { lang: draft.language, dir: direction(draft.language ?? '') }; // the words in the boxes are in the pack's language
  const said = (at: string) => problem?.at === at && <p role="alert" className="bad">{problem.why}</p>;
  const box = (label: string, value: string | undefined, set: (text: string) => void) =>
    <label>{label} <input {...written} autoComplete="off" value={value ?? ''} onChange={(e) => set(e.target.value)} /></label>;
  const area = (label: string, value: string | undefined, rows: number, set: (text: string) => void) =>
    <label>{label} <textarea {...written} rows={rows} value={value ?? ''} onChange={(e) => set(e.target.value)} /></label>;
  const part = (name: string, inside: ReactNode) => <div data-part={name} tabIndex={-1}>{said(name)}{inside}</div>;

  return <section className="form" ref={form}>
    <button onClick={onBack}>{t('make.back')}</button>
    <h1>{t('make.title')}</h1>
    <p className="warn">{t('make.names')}</p>
    <p>{t('make.kept')}</p>
    {part('title', box(t('make.packTitle'), draft.title, (title) => change({ title })))}
    {part('subject', box(t('make.subject'), draft.subject, (subject) => change({ subject })))}
    <label>{t('make.language')} <select value={draft.language} onChange={(e) => change({ language: e.target.value })}>
      {LANGUAGES.map(({ code, name }) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select></label>
    <details>
      <summary>{t('make.who')}</summary>
      {box(t('make.curriculum'), draft.curriculum, (curriculum) => change({ curriculum }))}
      {box(t('make.class'), draft.class, (forClass) => change({ class: forClass }))}
    </details>

    <h2>{t('make.lesson')}</h2>
    {draft.lesson.map((s, i) => <fieldset key={i} data-part={`section-${i + 1}`} tabIndex={-1}>
      <legend>{t('make.section', { n: i + 1 })}</legend>
      {said(`section-${i + 1}`)}
      {box(t('make.heading'), s.heading, (heading) => section(i, { heading }))}
      {area(t('make.text'), s.body, 6, (body) => section(i, { body }))}
      {draft.lesson.length > 1 && <button className="delete" onClick={() => remove('section', i, [s.heading, s.body], { lesson: draft.lesson.filter((_, k) => k !== i) })}>{t('make.removeSection', { n: i + 1 })}</button>}
    </fieldset>)}
    <button onClick={() => { goTo.current = `section-${draft.lesson.length + 1}`; change({ lesson: [...draft.lesson, NEW_SECTION] }); }}>{t('make.addSection')}</button>

    <h2>{t('make.questions')}</h2>
    {draft.questions.map((q, i) => <fieldset key={i} data-part={`question-${i + 1}`} tabIndex={-1}>
      <legend>{t('make.question', { n: i + 1 })}</legend>
      {said(`question-${i + 1}`)}
      {area(t('make.prompt'), q.prompt, 2, (prompt) => question(i, { prompt }))}
      <p>{t('make.choices')}</p>
      {q.choices.map((text, c) => <div key={c} className={q.answer === c ? 'pick right' : 'pick'}>
        <label><input type="radio" name={`right-${i}`} aria-label={t('make.isRight', { n: c + 1 })} checked={q.answer === c} onChange={() => question(i, { answer: c })} /></label>
        <input {...written} autoComplete="off" aria-label={t('make.choice', { n: c + 1 })} placeholder={t('make.choice', { n: c + 1 })} value={text}
          onChange={(e) => question(i, { choices: q.choices.map((old, k) => (k === c ? e.target.value : old)) })} />
        {q.answer === c && <b>{t('make.right')}</b>}
      </div>)}
      {area(t('make.why'), q.explanation, 2, (explanation) => question(i, { explanation }))}
      <button className="delete" onClick={() => remove('question', i, [q.prompt, q.explanation, ...q.choices], { questions: draft.questions.filter((_, k) => k !== i) })}>{t('make.removeQuestion', { n: i + 1 })}</button>
    </fieldset>)}
    <button onClick={() => { goTo.current = `question-${draft.questions.length + 1}`; change({ questions: [...draft.questions, NEW_QUESTION] }); }}>{t('make.addQuestion')}</button>

    <div className="finish">{said('')}<button className="main" disabled={busy} onClick={make}>{t('make.make')}</button></div>
  </section>;
}
