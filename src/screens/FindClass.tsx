import { useEffect, useState } from 'react';
import { downloadPack, getCurricula, getMyClass, listPacks, rememberMyClass, type Curriculum, type LibraryEntry, type PackSummary } from '../engine';
import { formatCountry, formatLanguage, formatSize, messageFor, useText } from '../text';
import { direction, useHere } from './show';
import './class-and-make.css';

// Finding packs for your own class. `onLibrary` goes to the list of every pack, because not every pack is in a class.
export function FindClass({ onSaved, onFailed, onOpen, onLibrary }: { onSaved: (here: boolean, id: string) => void; onFailed: (e: Error) => void; onOpen: (id: string) => void; onLibrary: () => void }) {
  const t = useText(), here = useHere();
  const [all, setAll] = useState<Curriculum[]>();
  const [mine, setMine] = useState<PackSummary[]>([]);
  const [{ curriculum: chosen, course }, setChoice] = useState(getMyClass); // starts with their last choice
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(''); // the lists could not be opened
  const [failed, setFailed] = useState<{ card: string; why: string }>(); // a download that did not work, and where it was tapped
  const choose = (curriculum: string, course = '') => { setChoice({ curriculum, course }); rememberMyClass(curriculum, course); };
  const fail = (e: unknown) => setError(messageFor(e));
  useEffect(() => { getCurricula().then(setAll, fail); listPacks().then(setMine, fail); }, [t]); // again when the words change
  const get = (p: LibraryEntry, card: string) => {
    if (busy) return;
    setBusy(p.id); setFailed(undefined);
    // If they have left this screen, the first screen says why it failed.
    downloadPack(p).then((saved) => onSaved(here.current, saved.id), (e: Error) => { setBusy(''); if (here.current) setFailed({ card, why: messageFor(e) }); else onFailed(e); });
  };
  // Compares fingerprints, because anyone can make a pack with our id, edition and size.
  const saved = (p: LibraryEntry) => mine.find((m) => m.sha256 === p.sha256);

  // By country, in the order of the student's own alphabet. Two from one country keep their order.
  const list = all?.map((c) => ({ ...c, place: formatCountry(c.country, c.place) })).sort((a, b) => a.place.localeCompare(b.place));
  const curriculum = list?.find((c) => c.id === chosen);
  const only = curriculum?.courses.some((c) => c.id === course) ? course : ''; // one class, or all of them
  const courses = curriculum?.courses.filter((c) => !only || c.id === only) ?? [];
  return <section>
    <h1>{t('class.title')}</h1>
    {error && <p role="alert" className="bad">{error}</p>}
    {!all && !error && <p role="status">{t('class.opening')}</p>}
    {list?.length === 0 && <p>{t('class.none')}</p>}
    {list && list.length > 0 && <label>{t('class.follow')} <select value={chosen} onChange={(e) => { choose(e.target.value); setFailed(undefined); }}>
      <option value="">{t('class.choose')}</option>
      {list.map((c) => <option key={c.id} value={c.id} lang={c.language}>{c.place}: {c.name}</option>)}
    </select></label>}
    {/* A small phone cuts a long name off in the box above. */}
    {curriculum && <p className="chosen">{curriculum.place}: <bdi lang={curriculum.language}>{curriculum.name}</bdi></p>}
    {curriculum && curriculum.courses.length > 1 && <label>{t('class.class')} <select value={only} onChange={(e) => choose(chosen, e.target.value)}>
      <option value="">{t('class.all')}</option>
      {curriculum.courses.map((c) => <option key={c.id} value={c.id} lang={curriculum.language}>{c.name}</option>)}
    </select></label>}
    {courses.map((course) => <section key={course.id}>
      <h2 lang={curriculum!.language} dir={direction(curriculum!.language)}>{course.name}</h2>
      <ul>{course.packs.map((p) => {
        const have = saved(p), size = formatSize(p.size), card = `${course.id}/${p.id}`; // a pack can be in two classes
        return <li key={p.id}>
          <span>
            <strong lang={p.language} dir={direction(p.language)}>{p.title}</strong>
            {/* About one topic, never the whole course: no pack covers a course. */}
            <small>{t(course.full.includes(p.id) ? 'class.full' : 'class.part')}</small>
            <small>{t('saved.questions', { n: p.questions })}</small>
            {p.notTranslated && <small>{t('library.otherLanguage', { language: formatLanguage(p.language) })}</small>}
            {p.label && <small>{p.label}</small>}
            {have && <small><strong className="here">{t('library.here')}</strong></small>}
            {failed?.card === card && <small role="alert" className="bad">{failed.why}</small>}
          </span>
          {have ? <button aria-label={t('library.openOf', { title: p.title })} onClick={() => onOpen(have.id)}>{t('library.open')}</button>
            // A disabled button loses the keyboard's place, so this one only says that it is busy.
            : <button aria-disabled={!!busy} aria-label={busy === p.id ? undefined : t('library.downloadOf', { size, title: p.title })} onClick={() => get(p, card)}>
              {busy === p.id ? t('library.downloading') : t('library.download', { size })}</button>}
        </li>;
      })}</ul>
    </section>)}
    {curriculum && <p className="fine">{t('class.notApproved')} {curriculum.board && t('class.notConnected', { board: curriculum.board })} {curriculum.notice && <span lang="en">{curriculum.notice}</span>}</p>}
    {(all || error) && <p><button onClick={onLibrary}>{t('class.library')}</button></p>}
  </section>;
}
