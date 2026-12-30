import { useEffect, useState } from 'react';
import { openPack, TEST_PACK, type Pack } from '../engine';
import { Mascot } from './Mascot';
import { Quiz } from './Quiz';

export function Lesson({ id }: { id: string }) {
  const [pack, setPack] = useState<Pack>();
  const [error, setError] = useState('');
  const [quiz, setQuiz] = useState(false);
  useEffect(() => {
    let live = true;
    openPack(id).then(p => live && setPack(p), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [id]);
  useEffect(() => {
    document.querySelector('main')?.focus();
    window.scrollTo(0, 0);
  }, [quiz]);
  if (error) return <p role="alert">{error}</p>;
  if (!pack) return <p role="status">Opening lesson…</p>;
  const canQuiz = import.meta.env.DEV || pack.id === TEST_PACK;
  if (canQuiz && quiz) return <Quiz pack={pack} back={() => setQuiz(false)} />;
  return <>
    <article lang={pack.language} dir="auto">
      <Mascot reaction="study" />
      <span className="tag">{pack.subject} · {pack.level}</span>
      <h1>{pack.title}</h1>
      {pack.lesson.map((s, i) => <section key={i}>
        <h2>{s.heading}</h2><p>{s.body}</p>
      </section>)}
    </article>
    {canQuiz && pack.questions.length > 0 &&
      <button className="main" onClick={() => setQuiz(true)}>Try quiz preview</button>}
  </>;
}
