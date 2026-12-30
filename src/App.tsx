import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { encodePack } from './packs/pack';
import { makeTestPack } from './packs/testPack';
import { Receive } from './screens/Receive';
import { Send } from './screens/Send';
import { db, savePack, type StoredPack } from './storage/db';

const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = /iPhone|iPad/.test(navigator.userAgent);

export function App() {
  const [screen, setScreen] = useState<'home' | 'receive' | StoredPack>('home');
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [offlineReady, setOfflineReady] = useState(false);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    db.packs.orderBy('savedAt').reverse().toArray().then(setPacks, () => setError('This browser is blocking storage. Turn off private browsing.'));
  }, []);
  useEffect(() => { if (screen === 'home') load(); }, [screen, load]);
  useEffect(() => {
    const go = registerSW({ immediate: true, onNeedRefresh: () => setUpdate(() => () => void go(true)) });
    // Resolves only once every file the app needs has been saved.
    void navigator.serviceWorker?.ready.then(() => setOfflineReady(true));
  }, []);

  const addTest = () => savePack(encodePack(makeTestPack())).then(load, (e: Error) => setError(e.message));

  return <>
    <header>
      {screen === 'home' ? <span className="name">Study Pack</span> : <button className="back" onClick={() => setScreen('home')}>← Packs</button>}
      <span className={offlineReady ? 'state ready' : 'state'} role="status">{offlineReady ? 'Works offline' : 'Saving for offline…'}</span>
    </header>
    <main>
      {update && <div className="ok"><p>A new version is ready.</p><button onClick={update}>Update now</button></div>}
      {screen === 'home' && <section>
        <h1>One download.<br />Everyone studies.</h1>
        {iPhone && !standalone && <p className="warn"><strong>On iPhone, install first.</strong> Tap Share, then Add to Home Screen, and open it once from there. Packs saved in Safari don’t carry over.</p>}
        <button className="main" onClick={() => setScreen('receive')}>Receive a pack</button>
        <h2>On this phone</h2>
        {packs.length === 0 && <p>No packs yet. Receive one from a friend, or add the test file.</p>}
        <ul>{packs.map((p) => <li key={p.id}><span><strong>{p.title}</strong><small>{p.subject}, {(p.bytes.length / 1024).toFixed(1)} KB</small></span>
          <button onClick={() => setScreen(p)}>Pass on</button>
          <button aria-label={`Delete ${p.title}`} onClick={() => { if (confirm(`Delete “${p.title}” from this phone?`)) void db.packs.delete(p.id).then(load); }}>Delete</button></li>)}</ul>
        {!packs.some((p) => p.id === 'transfer-test-10kb') && <button onClick={() => void addTest()}>Add the 10 KB test file</button>}
        {error && <p role="alert" className="bad">{error}</p>}
      </section>}
      {screen === 'receive' && <Receive onHome={() => setScreen('home')} />}
      {typeof screen === 'object' && <Send pack={screen} />}
    </main>
  </>;
}
