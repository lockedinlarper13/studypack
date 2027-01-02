// Active recall: the student writes an answer before seeing any choices, then compares it with the right one.
// The app never says that an answer in words is wrong. The student decides.
import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { answerRecall, markRecall, packLabel, recallChoices, startRecall, type Pack, type RecallAnswer, type RecallRound, type SelfMark } from '../engine';
import { formatList, messageFor, useText } from '../text';
import { keepTogether } from '../text/together';
import { Mascot } from './Mascot';
import { reveal, useCalm } from './play';
import { direction } from './show';

const MARKS = [['yes', 'recall.yes', 'recall.yesHelp'], ['partly', 'recall.partly', 'recall.partlyHelp'], ['no', 'recall.no', 'recall.noHelp']] as const;

export function Recall({ id, pack, look, back }: { id: string; pack: Pack; look: () => void; back: () => void }) {
  const t = useText();
  const [round, setRound] = useState<RecallRound | null>(); // undefined: opening. null: nothing to ask
  const [typed, setTyped] = useState('');
  const [empty, setEmpty] = useState(false); // they pressed Check with nothing written
  const [choices, setChoices] = useState<string[]>();
  const [result, setResult] = useState<RecallAnswer>();
  const [note, setNote] = useState<'recall.lastComesBack' | 'recall.sameAgain'>(); // what happened to the question before this one
  const [over, setOver] = useState(false);
  const [notSaved, setNotSaved] = useState(''); // why something could not be saved in this round
  const [error, setError] = useState('');
  const busy = useRef(false), moved = useRef(false), box = useRef<HTMLTextAreaElement>(null), list = useRef<HTMLDivElement>(null), after = useRef<HTMLElement>(null), told = useRef<HTMLDivElement>(null), alarm = useRef<HTMLParagraphElement>(null);
  const words = { lang: pack.language, dir: direction(pack.language) }, label = packLabel(pack);

  const calm = useCalm([round, choices, result, over, error]);

  // One thing at a time, so two taps cannot answer twice.
  const once = <T,>(work: Promise<T>, then: (value: T) => void) => {
    busy.current = true; setError('');
    void work.then(then, (e: unknown) => setError(messageFor(e))).finally(() => { busy.current = false; });
  };
  const open = () => { setRound(undefined); setOver(false); setNotSaved(''); setNote(undefined); clear(); once(startRecall(id, 'all'), setRound); };
  const clear = () => { setTyped(''); setEmpty(false); setChoices(undefined); setResult(undefined); };
  useEffect(open, [id]);
  // The button that was pressed has gone, so move on to what comes next.
  useEffect(() => { if (result) { after.current?.focus({ preventScroll: true }); reveal(told.current, after.current); } }, [result]);
  useEffect(() => { if (error) alarm.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  useEffect(() => { if (choices) list.current?.focus(); }, [choices]);
  useEffect(() => {
    if (!moved.current || round === undefined) return;
    moved.current = false;
    // On a phone, an open keyboard would cover the question.
    if (box.current && matchMedia('(pointer: fine)').matches) box.current.focus(); else document.querySelector('main')?.focus();
    scrollTo(0, 0);
  }, [round, over]);

  const move = (next: RecallRound | null, comesBack = false) => {
    moved.current = true;
    if (!next) { setOver(true); setNote(undefined); return; }
    setNote(!comesBack ? undefined : next.queue[0] === round!.queue[0] ? 'recall.sameAgain' : 'recall.lastComesBack');
    setRound(next); clear();
  };
  const show = (r: RecallAnswer) => { setResult(r); if (r.verdict !== 'unsure' && r.notSaved) setNotSaved(r.notSaved); };
  const send = (text: string) => {
    if (!round || busy.current || result) return;
    if (choices) setTyped(text); // "You chose:" shows what was marked, not what they wrote before or tapped too late
    once(answerRecall(round, text), show);
  };
  const check = (e: SyntheticEvent) => {
    e.preventDefault();
    if (typed.trim()) send(typed); else { setEmpty(true); box.current?.focus(); }
  };
  // Enter checks the answer, as in a box with one line. But not while Enter picks a word, as in Hindi and Chinese keyboards.
  const enter = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!e.repeat) e.currentTarget.form?.requestSubmit(); }
  };
  const mark = (said: SelfMark) => {
    if (!round || busy.current) return;
    once(markRecall(round, said), (r) => {
      if (r.notSaved) setNotSaved(r.notSaved);
      setResult(r.next ? undefined : r);
      move(r.next, r.verdict !== 'right');
    });
  };

  const marked = result?.verdict !== 'unsure' ? result : undefined, right = marked?.rightFirstTry ?? 0, tomorrow = marked?.tomorrow ?? 0;
  const nothing = !pack.questions.length ? 'play.noQuestions' : 'recall.none';
  return <section {...calm}>
    {error && <p ref={alarm} role="alert" className="bad">{error}</p>}
    {round === null ? <h1 role="status">{t(nothing)}</h1>
      : !round ? !error && <p role="status">{t('play.opening')}</p>
      : over ? <div className="result"><Mascot reaction={right ? 'complete' : 'retry'} />
          <h1 role="status">{t('play.firstTry', { got: right, total: round.total })}</h1>
          {notSaved ? <p>{notSaved}</p> : tomorrow > 0 && <p>{t('quiz.tomorrow', { n: tomorrow })}</p>}
          {round.leftOut > 0 && <p>{t('recall.onlyQuiz', { n: round.leftOut })}</p>}
          <button className="main" onClick={() => { moved.current = true; look(); open(); }}>{t('recall.again')}</button>
        </div>
      : <div>
        <p className="fine"><bdi {...words}>{keepTogether(pack.title)}</bdi>{label && <><br />{label}</>}</p>
        <p>{t('play.done', { got: round.done + (result?.verdict === 'right' ? 1 : 0), total: round.total })}</p>
        <progress aria-label={t('quiz.progress')} value={round.done + (result?.verdict === 'right' ? 1 : 0)} max={round.total} />
        <p role="status" className={note && 'note'}>{note && t(note)}</p>
        {notSaved && !result && <p className="warn">{notSaved}</p>}
        <h1 id="question" {...words}>{keepTogether(round.question.prompt)}</h1>

        {!result && !choices && <form className="write" onSubmit={check} noValidate>
          <label htmlFor="typed">{t('recall.yours')}</label>
          <textarea id="typed" ref={box} className="typed" {...words} rows={2} maxLength={2000} onKeyDown={enter} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="done"
            aria-describedby="question how" aria-invalid={empty} value={typed} onChange={(e) => { setTyped(e.target.value); setEmpty(false); }} />
          <p id="how" className="fine">{t('recall.how')}</p>
          {empty && <p role="alert" className="warn">{t('recall.empty')}</p>}
          <button className="main">{t('recall.check')}</button>
          <div className="pair">
            <button type="button" onClick={() => send('')}>{t('recall.dontKnow')}</button>
            <button type="button" onClick={() => { if (!busy.current) once(recallChoices(round), setChoices); }}>{t('recall.showChoices')}</button>
          </div>
        </form>}

        {!result && choices && <>
          <div ref={list} tabIndex={-1} role="group" aria-labelledby="question">
            {choices.map((text, i) => <button key={i} className="choice" {...words} onClick={() => send(text)}>{keepTogether(text)}</button>)}
          </div>
          <button onClick={() => send('')}>{t('recall.dontKnow')}</button>
        </>}

        {result && <>
          <div ref={told} id="told" className={result.verdict === 'right' ? 'ok feedback' : 'look feedback'}>
            {result.verdict === 'right' && <Mascot reaction="correct" />}
            {result.verdict === 'right' && <strong>{t('play.correct')}</strong>}
            {result.verdict === 'partly' && <strong>{t('recall.withChoices')}</strong>}
            <dl className="compare">
              {typed.trim() && result.verdict !== 'right' && <div><dt>{t(choices ? 'recall.youChose' : 'recall.youWrote')}</dt><dd {...words}>{keepTogether(typed)}</dd></div>}
              <div><dt>{t('play.answer')}</dt><dd {...words}>{keepTogether(result.rightAnswer)}</dd></div>
              {result.verdict === 'unsure' && result.missed.length > 0 && result.missed.join(' ') !== result.rightAnswer && <div><dt>{t('recall.missed')}</dt><dd {...words}>{keepTogether(formatList(result.missed, pack.language))}</dd></div>}
            </dl>
            {result.explanation && <p {...words}>{keepTogether(result.explanation)}</p>}
            {result.verdict === 'wrong' && <p>{t('recall.comesBack')}</p>}
            {result.verdict !== 'unsure' && result.notSaved && <p>{result.notSaved}</p>}
          </div>
          {result.verdict === 'unsure'
            ? <fieldset ref={(el) => { after.current = el; }} tabIndex={-1} className="marks" aria-describedby="told"><legend>{t('recall.hadIt')}</legend>
                <p className="fine">{t('recall.onlyYou')}</p>
                {MARKS.map(([said, name, help]) => <button key={said} onClick={() => mark(said)}><strong>{t(name)}</strong><small>{t(help)}</small></button>)}
              </fieldset>
            : <button ref={(el) => { after.current = el; }} className="main" aria-describedby="told" onClick={() => move(result.next)}>{t(result.next ? 'play.next' : 'play.end')}</button>}
        </>}
      </div>}
    <button className="back-to-lesson" onClick={back}>{t('play.back')}</button>
  </section>;
}
