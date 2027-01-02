import { useEffect, useRef, useState } from 'react';
import { answer, packLabel, savedRound, startRound, type AnswerResult, type Pack, type Round } from '../engine';
import { Mascot } from './Mascot';
import { useCalm } from './play';
import { direction } from './show';
import { messageFor, useText } from '../text';
import { keepTogether } from '../text/together';

export function Quiz({ id, pack, which, look, back }: { id: string; pack: Pack; which: 'all' | 'due'; look: () => void; back: () => void }) {
  const t = useText();
  const [round, setRound] = useState<Round | null>(); // undefined: opening. null: nothing to ask
  const [left, setLeft] = useState<Round | null>(null); // a round they stopped in the middle of
  const [over, setOver] = useState(false);
  const [chosen, setChosen] = useState<number>();
  const [result, setResult] = useState<AnswerResult>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(true);
  const onward = useRef<HTMLButtonElement>(null), alarm = useRef<HTMLParagraphElement>(null);
  const words = { lang: pack.language, dir: direction(pack.language) }, label = packLabel(pack);
  const fail = (e: Error) => { setError(messageFor(e)); setChosen(undefined); };
  const start = () => startRound(id, which).then(setRound, fail);
  useEffect(() => { savedRound(id, which).then((r) => { if (r) setLeft(r); else void start(); }, fail); }, [id, which]);
  useEffect(() => { if (result) onward.current?.scrollIntoView({ block: 'nearest' }); }, [result]); // on a small phone it would be out of sight
  useEffect(() => { if (error) alarm.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  const top = () => { document.querySelector('main')?.focus(); window.scrollTo(0, 0); };
  const next = () => {
    if (result!.next) { setRound(result!.next); setResult(undefined); setChosen(undefined); } else setOver(true);
    top();
  };
  const mark = (r: AnswerResult) => { setResult(r); if (r.notSaved) setSaved(false); };
  const done = round ? round.done + Number(result?.correct ?? false) : 0; // counts a right answer at once
  const calm = useCalm([round, left, result, over, error]);
  return <section {...calm}>
    {error && <p ref={alarm} role="alert" className="bad">{error}</p>}
    {over ? <div className="result"><Mascot reaction={result!.rightFirstTry ? 'complete' : 'retry'} /><h1 role="status">{t('quiz.score', { n: result!.rightFirstTry, total: round!.total })}</h1>
        {saved && result!.tomorrow > 0 && <p>{t('quiz.tomorrow', { n: result!.tomorrow })}</p>}</div>
      : left ? <div className="result">
        <h1>{t('quiz.left')}</h1>
        <p>{t('quiz.done', { n: left.done, total: left.total })}</p>
        <button className="main" onClick={() => { setRound(left); setLeft(null); top(); }}>{t('quiz.carryOn')}</button>
        <button className="again" onClick={() => { setLeft(null); look(); void start(); top(); }}>{t('quiz.startAgain')}</button>
      </div>
      : round === null ? <h1 role="status">{t('quiz.nothing')}</h1>
      : !round ? !error && <p role="status">{t('quiz.opening')}</p> : <div>
        <p className="fine"><bdi {...words}>{keepTogether(pack.title)}</bdi>{label && <><br />{label}</>}</p>
        <p>{t('quiz.done', { n: done, total: round.total })}</p>
        <progress aria-label={t('quiz.progress')} value={done} max={round.total} />
        <h1 {...words}>{keepTogether(round.question.prompt)}</h1>
        {round.question.choices.map((choice, i) => <button key={i} className="choice" {...words}
          aria-pressed={chosen === i} aria-disabled={chosen !== undefined}
          onClick={() => { if (chosen !== undefined) return; setChosen(i); setError(''); answer(round, i).then(mark, fail); }}>{keepTogether(choice)}{result && i === result.rightChoice ? <span aria-hidden="true"> ✓</span> : result && i === chosen && <span aria-hidden="true"> ✗</span>}</button>)}
        {result && <>
          <div className={result.correct ? 'ok feedback' : 'bad feedback'} role="status">
            <Mascot reaction={result.correct ? 'correct' : 'retry'} />
            <strong>{result.correct ? t('quiz.right') : <>{t('quiz.answerWas')} · <bdi lang={pack.language}>{keepTogether(round.question.choices[result.rightChoice] ?? '')}</bdi></>}</strong>
            {result.explanation && <p {...words}>{keepTogether(result.explanation)}</p>}
            {result.notSaved && <p>{result.notSaved}</p>}
          </div>
          <button ref={onward} className="main" onClick={next}>{t(result.next ? 'quiz.next' : 'quiz.seeScore')}</button>
        </>}
      </div>}
    <button className="back-to-lesson" onClick={back}>{t('quiz.back')}</button>
  </section>;
}
