import { useEffect, useState } from 'react';
import { openPack, packLabel, type Pack } from '../engine';
import { Game } from './later';
import { Mascot } from './Mascot';
import { Quiz } from './Quiz';
import { Recall } from './later';
import { direction } from './show';
import { messageFor, useText } from '../text';
import { keepTogether } from '../text/together';

export function Lesson({ id, start }: { id: string; start?: 'all' | 'due' }) {
  const t = useText();
  const [pack, setPack] = useState<Pack>();
  const [error, setError] = useState('');
  const [doing, setDoing] = useState<'all' | 'due' | 'recall' | 'game' | undefined>(start); // the quiz with all or the missed questions, another way to practice, or just reading
  // In another window, a different pack can take this id. So look again whenever something starts, or the questions would
  // stand under the old title. If it cannot be opened then, what is on the screen stays, and the quiz says what is wrong.
  const look = () => openPack(id).then(setPack, (e: Error) => { if (!pack) setError(messageFor(e)); });
  useEffect(() => { void look(); }, [id, doing]);
  useEffect(() => {
    document.querySelector('main')?.focus();
    window.scrollTo(0, 0);
  }, [doing]);
  const back = () => setDoing(undefined);
  const app = { lang: document.documentElement.lang, dir: document.documentElement.dir }; // for the app's own words inside a pack
  if (error) return <p role="alert" className="bad">{error}</p>;
  if (!pack) return <p role="status">{t('lesson.opening')}</p>;
  if (doing === 'recall') return <Recall id={id} pack={pack} look={look} back={back} />;
  if (doing === 'game') return <Game id={id} pack={pack} look={look} back={back} />;
  if (doing) return <Quiz id={id} pack={pack} which={doing} look={look} back={back} />;
  const others = <>
    <button onClick={() => setDoing('recall')}>{t('lesson.recall')}</button>
    <button onClick={() => setDoing('game')}>{t('lesson.game')}</button>
  </>;
  return <>
    <article lang={pack.language} dir={direction(pack.language)}>
      <Mascot reaction="study" />
      <span className="tag" dir="auto"><bdi>{pack.subject}</bdi> · <bdi>{pack.level}</bdi></span>
      <h1>{keepTogether(pack.title)}</h1>
      {packLabel(pack) && <p className="fine" {...app}>{packLabel(pack)}</p>}
      {pack.questions.length > 0 && <div className="ways" {...app}>{others}</div>} {/* here too: the end of a lesson can be ten screens away */}
      {pack.lesson.map((s, i) => <section key={i}>
        <h2>{keepTogether(s.heading)}</h2><p>{keepTogether(s.body)}</p>
      </section>)}
      {pack.sources.length > 0 && <details>
        <summary {...app}>{t('lesson.sources')}</summary>
        <ul>{pack.sources.map((s, i) => <li key={i}>{s}</li>)}</ul>
        <p {...app}>{t('lesson.sourcesNote')}</p>
      </details>}
    </article>
    {pack.questions.length > 0 && <>
      <button className="main" onClick={() => setDoing('all')}>{t('lesson.quiz')}</button>
      <div className="pair">{others}</div>
    </>}
  </>;
}
