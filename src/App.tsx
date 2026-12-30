import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { addSamplePack, deletePack, listPacks, storageIsSafe, type PackSummary } from './engine';
import { Receive } from './screens/Receive';
import { Send } from './screens/Send';
import { Lesson } from './screens/Lesson';
import { Library, MeterPreview } from './screens/Previews';

type Screen = 'home' | 'receive' | 'library' | 'meter' | { view: 'lesson' | 'send'; pack: PackSummary };

const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = /iPhone|iPad/.test(navigator.userAgent);

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [offlineReady, setOfflineReady] = useState(false);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [error, setError] = useState('');

  const [safe, setSafe] = useState(true);
  const [loading, setLoading] = useState(true);
  const fail = (e: Error) => setError(e.message);
  const load = useCallback(async () => {
    setError('');
    try { setPacks(await listPacks()); setSafe(await storageIsSafe()); }
    catch (e) { fail(e as Error); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    if (screen === 'home') void load();
    document.querySelector('main')?.focus();
    window.scrollTo(0, 0);
  }, [screen, load]);
  useEffect(() => {
    const go = registerSW({ immediate: true, onNeedRefresh: () => setUpdate(() => () => void go(true)) });
    // Resolves only once every file the app needs has been saved.
    void navigator.serviceWorker?.ready.then(() => setOfflineReady(true));
  }, []);


  return <>
    <header>
      {screen === 'home' ? <span className="name">Study Pack</span> : <button className="back" onClick={() => setScreen('home')}>← Packs</button>}
      <span className={offlineReady ? 'state ready' : 'state'} role="status">{offlineReady ? 'Works offline' : 'Saving for offline…'}</span>
    </header>
    <main tabIndex={-1}>
      {update && <div className="ok"><p>A new version is ready.</p><button onClick={update}>Update now</button></div>}
      {screen === 'home' && <section>
        <div className="hero">
          <span className="tag">Offline study</span>
          <h1>My packs</h1>
          <button className="main" onClick={() => setScreen('receive')}>Receive a pack</button>
        </div>
        <nav aria-label="Explore">
          <button onClick={() => setScreen('library')}>Pack library</button>
          <button onClick={() => setScreen('meter')}>Data meter</button>
        </nav>
        {iPhone && !standalone && <p className="warn"><strong>On iPhone, install first.</strong> Tap Share, then Add to Home Screen, and open it once from there. Packs saved in Safari don’t carry over.</p>}
        {!safe && !(iPhone && !standalone) && <p className="warn">This browser may clear packs when space runs low. {standalone ? 'Keep a file copy.' : 'Try adding Study Pack to your Home Screen.'}</p>}
        <h2>On this device</h2>
        {loading ? <p role="status">Checking saved packs…</p> : !packs.length && !error && <p className="empty">No packs yet. Scan a friend’s code or open a pack file with “Receive a pack”.</p>}
        <ul>{packs.map(p => <li key={p.id}>
          <button className="open" onClick={() => setScreen({view:'lesson', pack:p})}>
            <strong lang={p.language} dir="auto">{p.title}</strong>
            <small>{p.subject} · {p.level} · {p.questions} questions · {(p.size/1024).toFixed(1)} KB</small>
            {p.sameIdAsAnother && <small>Edition {p.edition} · Saved {new Date(p.savedAt).toLocaleString()}</small>}
            <b>Read lesson →</b>
          </button>
          <button onClick={() => setScreen({view:'send', pack:p})}>Pass on</button>
          <button className="delete" aria-label={`Delete ${p.title}`} onClick={() => {
            if (confirm(`Delete “${p.title}” and its list of missed questions from this device?`))
              void deletePack(p.id).then(load, fail);
          }}>Delete</button>
        </li>)}</ul>
        {import.meta.env.DEV && !packs.some(p => p.id === 'sample-sums') &&
          <button onClick={() => void addSamplePack().then(load, fail)}>Add the sample pack</button>}
        {error && <p role="alert" className="bad">{error}</p>}
      </section>}
      {screen === 'receive' && <Receive onHome={() => setScreen('home')} />}
      {typeof screen === 'object' && (screen.view === 'send' ? <Send pack={screen.pack} /> : <Lesson id={screen.pack.id} />)}
      {screen === 'library' && <Library />}
      {screen === 'meter' && <MeterPreview />} 
    </main>
  </>;
}
