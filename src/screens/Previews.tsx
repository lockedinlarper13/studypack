import { useEffect, useState, type ReactNode } from 'react';
import { downloadPack, getLibrary, getMeter, listPacks, type LibraryEntry, type Meter, type PackSummary } from '../engine';
import { direction, useHere } from './show';
import { formatLanguage, formatSize, messageFor, useText } from '../text';

export function Library({ onSaved, onFailed, onOpen, children }: { onSaved: (here: boolean, id: string) => void; onFailed: (e: Error) => void; onOpen: (id: string) => void; children?: ReactNode }) {
  const t = useText(), here = useHere();
  const [entries, setEntries] = useState<LibraryEntry[]>();
  const [mine, setMine] = useState<PackSummary[]>([]);
  const [subject, setSubject] = useState('') // '' is every subject;
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fail = (e: Error) => { setError(messageFor(e)); setBusy(''); };
  useEffect(() => { getLibrary().then(setEntries, fail); listPacks().then(setMine, fail); }, [t]); // again when the words change
  const [failed, setFailed] = useState<{ id: string; why: string }>(); // shown beside the button, because the top of the page can be out of sight
  const get = (p: LibraryEntry) => {
    if (busy) return; // not `disabled`, which would lose the keyboard's place
    setBusy(p.id); setFailed(undefined);
    downloadPack(p).then((saved) => onSaved(here.current, saved.id), (e: Error) => { setBusy(''); if (here.current) setFailed({ id: p.id, why: messageFor(e) }); else onFailed(e); });
  };
  // Compares fingerprints, because anyone can make a pack with our id, edition and size.
  const saved = (p: LibraryEntry) => mine.find((m) => m.sha256 === p.sha256);
  return <section>
    <h1>{t('home.library')}</h1>
    {children}
    {error && <p role="alert" className="bad">{error}</p>}
    {!entries ? !error && <p role="status">{t('library.opening')}</p> : !entries.length ? <p>{t('library.empty')}</p> : <>
      <p>{t('library.once')}</p>
      <label>{t('library.subject')} <select value={subject} onChange={e => setSubject(e.target.value)}>
        <option value="">{t('library.all')}</option>
        {/* Each subject once. The first pack of each names it, because those in the student's language come first. */}
        {entries.filter((p, i) => entries.findIndex(q => q.subjectId === p.subjectId) === i).map(p => <option key={p.subjectId} value={p.subjectId} lang={p.language}>{p.subject}</option>)}
      </select></label>
      <ul className={busy && 'busy'}>{entries.filter(p => !subject || p.subjectId === subject).map(p => {
        const have = saved(p);
        return <li key={p.id}><span><strong lang={p.language} dir={direction(p.language)}>{p.title}</strong><small><bdi>{p.subject}</bdi> · <bdi>{p.level}</bdi> · {t('saved.questions', { n: p.questions })}</small>
          {p.notTranslated && <small>{t('library.otherLanguage', { language: formatLanguage(p.language) })}</small>}
          {p.label && <small>{p.label}</small>}
          {have && <small><strong className="here">{t('library.here')}</strong></small>}</span>
          {have ? <button aria-label={t('library.openOf', { title: p.title })} onClick={() => onOpen(have.id)}>{t('library.open')}</button>
            : <button aria-disabled={!!busy} aria-label={busy === p.id ? undefined : t('library.downloadOf', { size: formatSize(p.size), title: p.title })} onClick={() => get(p)}>{busy === p.id ? t('library.downloading') : t('library.download', { size: formatSize(p.size) })}</button>}
          {failed?.id === p.id && <p role="alert" className="bad">{failed.why}</p>}</li>;
      })}</ul></>}
  </section>;
}

export function DataMeter() {
  const t = useText();
  const [meter, setMeter] = useState<Meter>();
  const [error, setError] = useState('');
  useEffect(() => { getMeter().then(setMeter, (e: Error) => setError(messageFor(e))); }, []);
  if (error) return <p role="alert" className="bad">{error}</p>;
  if (!meter) return <p role="status">{t('meter.adding')}</p>;
  const { downloaded, byCamera, asFile } = meter;
  return <section>
    <h1>{t('home.meter')}</h1>
    <div className="hero"><span className="tag">{t('meter.avoided')}</span>
      <h2>{formatSize(byCamera + asFile)}</h2></div>
    <p>{t('meter.about')}</p>
    <dl>
      <div><dt>{t('meter.downloaded')}</dt><dd>{formatSize(downloaded)}</dd></div>
      <div><dt>{t('meter.byCamera')}</dt><dd>{formatSize(byCamera)}</dd></div>
      <div><dt>{t('meter.asFile')}</dt><dd>{formatSize(asFile)}</dd></div>
    </dl>
  </section>;
}
