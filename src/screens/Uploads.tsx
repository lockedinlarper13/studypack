// The screens for the public library: send a pack, and report one. Both are only in the app when uploads are open.
import { useEffect, useRef, useState } from 'react';
import { canOffer, getLibrary, offerPack, packLabel, REASONS, reportPack, sendPack, type LibraryEntry, type Pack, type PackSummary, type Reason } from '../engine';
import { formatLanguage, formatSize, messageFor, useText } from '../text';
import { direction } from './show';
import styles from './uploads.css?inline'; // as text, because an ordinary style file stays in the app even when these screens are left out

// The answer takes the place of the form, and gets the focus that the button had.
function Done({ children }: { children: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return <div ref={box} className="ok" role="status" tabIndex={-1}><p>{children}</p></div>;
}

// Below "Share this pack", for a pack the student made.
export function OfferButton({ pack, onOffer }: { pack: PackSummary; onOffer: () => void }) {
  const t = useText();
  const [can, setCan] = useState(false);
  useEffect(() => { let live = true; canOffer(pack.id).then((yes) => live && setCan(yes), () => {}); return () => { live = false; }; }, [pack.id]);
  return can && <section className="offer"><style>{styles}</style><p>{t('upload.about')}</p><button onClick={onOffer}>{t('upload.title')}</button></section>;
}

export function Offer({ pack: { id, level } }: { pack: PackSummary }) {
  const t = useText(), tick = useRef<HTMLInputElement>(null);
  const [all, setAll] = useState<{ pack: Pack; bytes: Uint8Array }>();
  const [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false), [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { offerPack(id).then(setAll, (e) => setError(messageFor(e))); }, [id]);
  const send = () => {
    if (busy || !all) return; // not `disabled`, which would lose the keyboard's place
    if (!agreed) { setError(t('upload.tick')); tick.current?.focus(); return; }
    setBusy(true); setError('');
    sendPack(all.bytes).then(() => setSent(true), (e) => setError(messageFor(e))).finally(() => setBusy(false));
  };
  return <section>
    <style>{styles}</style>
    <h1>{t('upload.title')}</h1>
    {sent ? <Done>{t('upload.sent')}</Done> : <>
      <ul className="facts">{(['upload.person', 'upload.free', 'upload.stays', 'upload.noName'] as const).map((k) => <li key={k}>{t(k)}</li>)}</ul>
      {all && <>
        <h2>{t('upload.all')}</h2>
        <Everything pack={all.pack} level={level} />
        <fieldset><label><input ref={tick} type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setError(''); }} /> {t('upload.agree')}</label></fieldset>
      </>}
      {error && <p role="alert" className="bad">{error}</p>}
      {all && <button className="main" aria-disabled={busy} onClick={send}>{busy ? t('upload.sending') : t('upload.send', { size: formatSize(all.bytes.length) })}</button>}
    </>}
  </section>;
}

// Each part of the pack, as plain text. What the app added comes last. A new field in packs belongs here too: the test compares
// this with what is really sent.
function Everything({ pack, level }: { pack: Pack; level: string }) { // level: in the student's language
  const t = useText(), words = { lang: pack.language, dir: direction(pack.language) };
  const about = ([['make.packTitle', pack.title], ['make.subject', pack.subject], ['make.curriculum', pack.curriculum], ['make.class', pack.class]] as const).filter(([, text]) => text);
  return <article className="everything">
    {about.map(([k, text]) => <p key={k}><small>{t(k)}</small><span {...words}>{text}</span></p>)}
    <p><small>{t('make.language')}</small>{formatLanguage(pack.language)}</p>
    {pack.lesson.map((s, i) => <section key={i}><h3 {...words}>{s.heading}</h3><p {...words}>{s.body}</p></section>)}
    {pack.questions.map((q, i) => <section key={i}>
      <h3>{t('make.question', { n: i + 1 })}</h3><p {...words}>{q.prompt}</p>
      <ol>{q.choices.map((c, n) => <li key={n}><span {...words}>{c}</span>{n === q.answer && <strong> ({t('make.right')})</strong>}</li>)}</ol>
      {q.explanation && <p {...words}>{q.explanation}</p>}
    </section>)}
    <section><p><small>{t('upload.byApp')}</small>{packLabel(pack)} · <bdi {...(level === pack.class && words)}>{level}</bdi> · <bdi>{pack.id}</bdi></p>
      <p>{t('upload.numbers', { n: pack.edition, format: pack.formatVersion })}</p></section>
  </article>;
}

export function Report() {
  const t = useText();
  const [list, setList] = useState<LibraryEntry[]>();
  const [id, setId] = useState(''), [reason, setReason] = useState<Reason>();
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState('');
  useEffect(() => { getLibrary().then(setList, (e) => setError(messageFor(e))); }, [t]);
  const pack = list?.find((p) => p.id === id);
  const send = () => {
    if (busy) return;
    if (!pack || !reason) { setError(t('report.pick')); return; }
    setBusy(true); setError('');
    reportPack(pack.id, reason).then(() => setSent(true), (e) => setError(messageFor(e))).finally(() => setBusy(false));
  };
  return <section>
    <style>{styles}</style>
    <h1>{t('report.title')}</h1>
    {sent ? <Done>{t('report.sent')}</Done> : <>
      <p>{t('report.about')}</p>
      {list && <>
        <label>{t('report.which')} <select value={id} onChange={(e) => { setId(e.target.value); setError(''); }}>
          <option value="">{t('report.choose')}</option>
          {list.map((p) => <option key={p.id} value={p.id} lang={p.language}>{p.title}</option>)}
        </select></label>
        {/* A small phone cuts a long title off in the box above, and two packs can have the same one. */}
        {pack && <p className="chosen"><bdi lang={pack.language}>{pack.title}</bdi><small><bdi>{pack.subject}</bdi> · <bdi>{pack.level}</bdi> · {t('saved.questions', { n: pack.questions })}</small>{pack.label && <small>{pack.label}</small>}</p>}
        <fieldset className="reasons"><legend>{t('report.why')}</legend>
          {REASONS.map((r) => <label key={r}><input type="radio" name="reason" checked={r === reason} onChange={() => { setReason(r); setError(''); }} /> {t(`report.${r}`)}</label>)}
        </fieldset>
        <p className="fine">{t('report.only')}</p>
      </>}
      {error && <p role="alert" className="bad">{error}</p>}
      {list && <button className="main" aria-disabled={busy} onClick={send}>{busy ? t('upload.sending') : t('report.send')}</button>}
    </>}
  </section>;
}
