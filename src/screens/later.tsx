// On a slow phone the first script was so big that nothing worked for six seconds. So these screens come in a second file,
// right after the home screen is drawn. It is saved for offline use like every other file, and "Works offline" waits for it.
import { useEffect, useState, type FunctionComponent } from 'react';
import { useText } from '../text';

type Rest = typeof import('./rest');
let rest: Rest | undefined, asked: Promise<Rest> | undefined;

// main.tsx calls this once the first screen is drawn, so that a tap normally finds the file here already.
export function getRest(): Promise<Rest> {
  return asked ??= import('./rest').then((file) => (rest = file), (e: unknown) => { asked = undefined; throw e; });
}

function later<Props extends object>(pick: (rest: Rest) => FunctionComponent<Props>) {
  return function Later(props: Props) {
    const t = useText();
    const [here, setHere] = useState(!!rest), [failed, setFailed] = useState(false);
    useEffect(() => {
      if (here) return;
      let live = true;
      getRest().then(() => live && setHere(true), () => live && setFailed(true));
      return () => { live = false; };
    }, [here]);
    if (here) { const Screen = pick(rest!); return <Screen {...props} />; }
    if (!failed) return <p role="status">{t('part.opening')}</p>;
    // A browser can remember that a file failed and not ask for it again. Opening the page again always asks.
    return <section><p role="alert" className="bad">{t('part.failed')}</p><button className="main" onClick={() => location.reload()}>{t('offline.again')}</button></section>;
  };
}

export const FindClass = later((r) => r.FindClass), Game = later((r) => r.Game), MakePack = later((r) => r.MakePack);
export const Recall = later((r) => r.Recall), Receive = later((r) => r.Receive), Send = later((r) => r.Send);
export const Offer = later((r) => r.Offer), OfferButton = later((r) => r.OfferButton), Report = later((r) => r.Report); // only when uploads are open
