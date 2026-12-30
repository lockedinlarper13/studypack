import { useState } from 'react';
import { Mascot } from './Mascot';
import type { Pack } from '../engine';

// Development preview only. Replace local scoring with startRound and answer.
export function Quiz({ pack, back }: { pack: Pack; back: () => void }) {
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [choice, setChoice] = useState<number>();
  const q = pack.questions[index];
  const total = pack.questions.length;
  return <section>
    <span className="tag">Quiz preview · Progress isn’t saved</span>
    {q ? <div key={index}>
      <p role="status">Question {index + 1} of {total}</p>
      <progress aria-label="Questions answered" value={index + Number(choice !== undefined)} max={total} />
      <h1 lang={pack.language} dir="auto">{q.prompt}</h1>
      {q.choices.map((label, i) => <button key={i} className="choice" lang={pack.language} dir="auto"
        aria-pressed={choice === i} aria-disabled={choice !== undefined}
        onClick={() => {
          if (choice !== undefined) return;
          setChoice(i);
          if (i === q.answer) setScore(score + 1);
        }}>{label}</button>)}
      {choice !== undefined && <>
        <div className={choice === q.answer ? 'ok feedback' : 'bad feedback'} role="status">
          <Mascot reaction={choice === q.answer ? "correct" : "retry"} />
          <strong>{choice === q.answer ? 'Correct!' : <>Correct answer · <bdi>{q.choices[q.answer]}</bdi></>}</strong>
          <p lang={pack.language} dir="auto">{q.explanation}</p>
        </div>
        <button className="main" onClick={() => {
          setChoice(undefined); setIndex(index + 1); document.querySelector('main')?.focus();
        }}>{index + 1 === total ? 'See score' : 'Next question'}</button>
      </>}
    </div> : <div className="result"><Mascot reaction={score ? "complete" : "retry"} /><h1 role="status">{score} of {total} correct</h1></div>}
    <button onClick={back}>Back to lesson</button>
  </section>;
}
