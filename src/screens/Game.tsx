// The game: pick an answer, then say how sure you are. Only then is the answer shown. Nobody can lose, and there is no
// timer. Every question comes back until it is right and sure. By then they have often seen the answer, so the end says
// "You got all of them right in the end", never that they know them.
import { useEffect, useRef, useState } from 'react';
import { packLabel, playGame, startGame, type Game as State, type GameResult, type Pack } from '../engine';
import { messageFor, useText } from '../text';
import { keepTogether } from '../text/together';
import { Mascot } from './Mascot';
import { reveal, useCalm } from './play';
import { direction } from './show';

export function Game({ id, pack, look, back }: { id: string; pack: Pack; look: () => void; back: () => void }) {
  const t = useText();
  const [game, setGame] = useState<State | null>(); // undefined: opening. null: no questions
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState<number>();
  const [result, setResult] = useState<GameResult>();
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false), onward = useRef<HTMLButtonElement>(null), sure = useRef<HTMLFieldSetElement>(null), told = useRef<HTMLDivElement>(null), alarm = useRef<HTMLParagraphElement>(null);
  const words = { lang: pack.language, dir: direction(pack.language) }, label = packLabel(pack);

  const calm = useCalm([game, playing, picked, result, over, error]);

  // One thing at a time, so two taps cannot answer twice.
  const once = <T,>(work: Promise<T>, then: (value: T) => void) => {
    busy.current = true; setError('');
    void work.then(then, (e: unknown) => setError(messageFor(e))).finally(() => { busy.current = false; });
  };
  const top = () => { document.querySelector('main')?.focus(); scrollTo(0, 0); };
  const clear = () => { setPicked(undefined); setResult(undefined); setOver(false); };
  const open = () => { setGame(undefined); clear(); once(startGame(id), setGame); };
  useEffect(open, [id]);
  useEffect(() => { if (picked !== undefined) sure.current?.scrollIntoView({ block: 'nearest' }); }, [picked]); // on a small phone it would be out of sight
  useEffect(() => { if (result) { onward.current?.focus({ preventScroll: true }); reveal(told.current, onward.current); } }, [result]);
  useEffect(() => { if (error) alarm.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  const say = (isSure: boolean) => { if (game && picked !== undefined && !result && !busy.current) once(playGame(game, picked, isSure), setResult); };
  const next = () => { if (result!.next) { setGame(result!.next); clear(); } else setOver(true); top(); };

  const alert = error && <p ref={alarm} role="alert" className="bad">{error}</p>;
  const about = <p className="fine"><bdi {...words}>{keepTogether(pack.title)}</bdi>{label && <><br />{label}</>}</p>;
  if (!game) return <section {...calm}>
    {alert}
    {game === null ? <h1 role="status">{t('play.noQuestions')}</h1> : !error && <p role="status">{t('play.opening')}</p>}
    <button className="back-to-lesson" onClick={back}>{t('play.back')}</button>
  </section>;

  const done = game.done + (result && !result.comesBack ? 1 : 0), points = (result ?? game).points;
  const good = 3 * points >= 2 * game.most; // about 2 points a question: more than guessing gives
  const best = result?.newBest ? points : game.best, full = best === game.most && <p>{t('game.most')}</p>, practice = <p>{t('game.practice')}</p>; // nobody can beat full marks
  return <section {...calm}>
    {alert}
    {!playing ? <div className="result start">
        <Mascot reaction="welcome" />
        <h1>{t('game.howSure')}</h1>
        <p>{t('game.rule', { sureRight: 3, right: 2, sureWrong: 0, wrong: 1 })}</p>
        {game.best > 0 && <p><strong>{t('game.bestSoFar', { got: game.best, total: game.most })}</strong></p>}
        {full || (game.counts ? <p>{t('game.first')}</p> : practice)}
        <button className="main" onClick={() => { setPlaying(true); top(); }}>{t('game.start')}</button>
        {about}
      </div>
      : over ? <div className="result">
        <Mascot reaction={good ? 'complete' : 'study'} />
        <h1 role="status">{t(points === game.most ? 'game.perfect' : 'game.over', { n: game.total })}</h1>
        <p className="total">{t('game.score', { got: points, total: game.most })}</p>
        {result!.newBest ? <p><strong className="new-best">{t('game.newBest')}</strong></p> : game.best > 0 && <p>{t('game.bestSoFar', { got: game.best, total: game.most })}</p>}
        {result!.notSaved ? <p>{result!.notSaved}</p> : full || practice}
        <button className="main" onClick={() => { look(); open(); top(); }}>{t('game.play')}</button>
      </div>
      : <div className="play">
        <div className="score">
          <p><small>{t('game.points')}</small> <strong key={points} className={result?.earned ? 'grew' : ''}>{t('play.number', { got: points })}</strong></p>
          {game.best > 0 && <p><small>{t('game.best')}</small> <strong>{t('play.number', { got: game.best })}</strong></p>}
          <p className="done"><strong>{t('play.done', { got: done, total: game.total })}</strong>
            <span className="track" aria-hidden="true"><span style={{ inlineSize: `${(100 * done) / game.total}%` }} /></span></p>
        </div>
        {game.again && <p className="note">{t('game.again')}</p>}
        <h1 id="question" {...words}>{keepTogether(game.question.prompt)}</h1>
        <div role="group" aria-labelledby="question">
          {game.question.choices.map((text, i) => <button key={i} className="choice" {...words} aria-pressed={picked === i} aria-disabled={!!result}
            onClick={() => { if (!result && !busy.current) setPicked(i); }}>{keepTogether(text)}{result && i === result.rightChoice ? <span aria-hidden="true"> ✓</span> : result && i === picked && <span aria-hidden="true"> ✗</span>}</button>)}
        </div>
        {!result && <fieldset ref={sure} className="sure" disabled={picked === undefined}><legend>{t('game.howSure')}</legend>
          <button onClick={() => say(true)}><strong>{t('game.sure')}</strong>{!game.again && <small>{t('game.pays', { right: 3, wrong: 0 })}</small>}</button>
          <button onClick={() => say(false)}><strong>{t('game.notSure')}</strong>{!game.again && <small>{t('game.pays', { right: 2, wrong: 1 })}</small>}</button>
        </fieldset>}
        {result && <>
          <div ref={told} id="told" className={result.correct ? 'ok feedback' : 'bad feedback'}>
            <Mascot reaction={result.correct ? 'correct' : 'retry'} />
            <strong>{t(result.correct ? 'play.correct' : 'game.notRight')}</strong>
            {!game.again && (result.earned > 0 ? <p className="earned">{t('game.earned', { n: result.earned })}</p> : <p>{t('game.noPoints', { got: 0 })}</p>)}
            {!result.correct && <p><strong>{t('play.answer')} <bdi {...words}>{keepTogether(game.question.choices[result.rightChoice] ?? '')}</bdi></strong></p>}
            {result.explanation && <p {...words}>{keepTogether(result.explanation)}</p>}
            {result.comesBack && <p>{t('game.comesBack')}</p>}
            {result.notSaved && <p>{result.notSaved}</p>}
          </div>
          <button ref={onward} className="main" aria-describedby="told" onClick={next}>{t(result.next ? 'play.next' : 'play.end')}</button>
        </>}
      </div>}
    <button className="back-to-lesson" onClick={back}>{t('play.back')}</button>
    {playing && !over && about}
  </section>;
}
