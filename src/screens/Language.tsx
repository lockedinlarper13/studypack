import { useRef, useState } from 'react';
import { setLanguage } from '../engine';
import { formatLanguage, LANGUAGES, shownLanguage, useText } from '../text';
import { useHere } from './show';

// One button for each language, in its own words, so a student can find theirs whatever the app is in now.
// onChosen(false) means they have already gone on, to another screen or with the keyboard to another button.
export function Languages({ onChosen }: { onChosen: (here: boolean) => void }) {
  const t = useText(), here = useHere(), taps = useRef(0), buttons = useRef<HTMLDivElement>(null);
  // Words can take seconds to come. The keyboard is nowhere (body) in browsers where a tap does not move it to the button.
  const stayed = () => here.current && (document.activeElement === document.body || !!buttons.current?.contains(document.activeElement));
  const [wanted, setWanted] = useState(''); // shown as picked at once, because a slow connection takes a moment
  const [failed, setFailed] = useState(false);
  const choose = async (code: string) => {
    const tap = ++taps.current;
    setWanted(code); setFailed(false);
    await setLanguage(code);
    if (tap !== taps.current) return; // they have chosen again since
    if (shownLanguage() === code) onChosen(stayed()); else setFailed(true); // it could not be opened, so the words are as they were
    setWanted('');
  };
  return <>
    <div className="languages" ref={buttons}>{LANGUAGES.map(({ code, name }) =>
      <button key={code} lang={code} aria-pressed={code === (wanted || shownLanguage())} onClick={() => void choose(code)}>{name}</button>)}</div>
    {failed && <p role="alert" className="bad">{t('language.failed')}</p>}
  </>;
}

export function LanguageScreen() {
  const t = useText();
  const [changed, setChanged] = useState(false);
  return <section>
    <h1>{t('language.title')}</h1>
    <Languages onChosen={() => setChanged(true)} />
    <p role="status">{changed && t('language.now', { language: formatLanguage(shownLanguage()) })}</p>
    <p className="fine">{t('language.kept')}</p>
  </section>;
}
