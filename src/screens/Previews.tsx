import { useState } from 'react';
import type { LibraryEntry, Meter } from '../engine';

const entries: Pick<LibraryEntry, 'title' | 'subject' | 'questions' | 'size'>[] = [
  { title: 'Making ten', subject: 'Maths', questions: 6, size: 1536 },
  { title: 'The water cycle', subject: 'Science', questions: 8, size: 2048 },
  { title: 'Equivalent fractions', subject: 'Maths', questions: 10, size: 3072 },
];
const kb = (bytes: number) => (bytes / 1024).toFixed(1) + ' KB';

export function Library() {
  const [subject, setSubject] = useState('All');
  return <section>
    <h1>Pack library</h1>
    <p className="warn">Preview only. These example packs aren’t available to download yet.</p>
    <label>Subject <select value={subject} onChange={e => setSubject(e.target.value)}>
      {['All', ...new Set(entries.map(p => p.subject))].map(s => <option key={s}>{s}</option>)}
    </select></label>
    <ul>{entries.filter(p => subject === 'All' || p.subject === subject).map(p =>
      <li key={p.title}><span><strong>{p.title}</strong><small>{p.subject} · {p.questions} questions</small></span>
        <b>{kb(p.size)}</b></li>)}</ul>
  </section>;
}

const example: Meter = { downloaded: 3072, byCamera: 6144, asFile: 1536 };
export function MeterPreview() {
  const { downloaded, byCamera, asFile } = example;
  return <section>
    <h1>Data meter</h1>
    <p className="warn">Preview with example numbers. Tracking isn’t available yet.</p>
    <div className="hero"><span className="tag">Downloads avoided by sharing</span>
      <h2>{kb(byCamera + asFile)}</h2></div>
    <dl>
      <div><dt>Downloaded</dt><dd>{kb(downloaded)}</dd></div>
      <div><dt>Received by QR</dt><dd>{kb(byCamera)}</dd></div>
      <div><dt>Received as files</dt><dd>{kb(asFile)}</dd></div>
    </dl>
  </section>;
}
