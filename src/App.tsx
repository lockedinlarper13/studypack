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

function Books() {
  return <svg className="books" aria-hidden="true" viewBox="0 0 340 220" fill="none">
    <ellipse cx="174" cy="187" rx="121" ry="15" fill="#210c58" opacity=".32" />
    <g transform="rotate(-9 170 114)" strokeLinejoin="round" strokeWidth="2">
      {['#a898ff', '#ffbf63', '#79e3ca'].map((color, i) =>
        <g key={color} transform={`translate(${[65, 86, 61][i]} ${139 - i * 43})`}>
          <path d="M15 0H185V43H15C-5 43-5 0 15 0Z" fill={color} stroke="#261657" />
          <path d="M15 6H185Q179 21 185 37H15C2 37 2 6 15 6Z" fill="#fff9ed" stroke="#35235f" />
          <path d="M22 15H178M13 26H161" stroke="#e3dacd" />
          <path d="M15 0H45V43H15C-5 43-5 0 15 0Z" fill={color} stroke="#261657" />
          <path d="M16 1V42M24 1V42" stroke="#fff" opacity=".6" />
        </g>)}
      <path d="M76 53L117 23H302L246 53Z" fill="#b9f8ea" stroke="#261657"/>
      <path d="M246 53L302 23V66L246 96Z" fill="#47ad9d" stroke="#261657"/>
      <path d="M195 60H219V115L207 104L195 115Z" fill="#ff806a" stroke="#32194d"/>
    </g>
    <path d="M44 26Q44 46 62 46Q44 46 44 66Q44 46 26 46Q44 46 44 26M288 114Q288 140 311 140Q288 140 288 166Q288 140 265 140Q288 140 288 114" fill="#ffe199"/>
    <circle cx="24" cy="124" r="5" fill="#b6f9e5"/>
    <circle cx="315" cy="85" r="4" fill="white"/>
  </svg>;
}

function Icon({ name }: { name: 'library' | 'meter' | 'receive' | 'book' }) {
  const paths = {
    library: 'M4 4v16M9 4v16M14 5l5 15M20 4v16',
    meter: 'M4 20v-6M12 20V4M20 20V9',
    receive: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  };
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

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
      {screen === 'home' ? <span className="name"><Icon name="book" />Study Pack</span> : <button className="back" onClick={() => setScreen('home')}>← Packs</button>}
      <span className={offlineReady ? 'state ready' : 'state'} role="status">{offlineReady ? 'Works offline' : import.meta.env.DEV ? 'Local preview' : 'Saving for offline…'}</span>
    </header>
    <main tabIndex={-1}>
      {update && <div className="ok"><p>A new version is ready.</p><button onClick={update}>Update now</button></div>}
      {screen === 'home' && <section className="home">
        <div className="hero">
          <Books />
          <h1>My packs</h1>
          <p>Study offline. Share by QR code or file.</p>
          <button className="main" onClick={() => setScreen('receive')}><Icon name="receive" />Receive a pack</button>
        </div>
        <nav aria-label="Explore">
          <button onClick={() => setScreen('library')}><Icon name="library" />Pack library</button>
          <button onClick={() => setScreen('meter')}><Icon name="meter" />Data meter</button>
        </nav>
        {iPhone && !standalone && <p className="warn"><strong>On iPhone, install first.</strong> Tap Share, then Add to Home Screen, and open it once from there. Packs saved in Safari don’t carry over.</p>}
        {!safe && !(iPhone && !standalone) && <p className="warn">This browser may clear packs when space runs low. {standalone ? 'Keep a file copy.' : 'Try adding Study Pack to your Home Screen.'}</p>}
        <h2>On this device {!loading && !error && <span className="count">{packs.length}</span>}</h2>
        {loading ? <p role="status">Checking saved packs…</p> : !packs.length && !error && <div className="empty">
          <Icon name="book" />
          <strong>No packs yet</strong>
          <p>Scan a friend’s QR code or open a study pack file to get started.</p>
        </div>}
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
          <button className="sample" onClick={() => void addSamplePack().then(load, fail)}>Add the sample pack</button>}
        {error && <p role="alert" className="bad">{error}</p>}
      </section>}
      {screen === 'receive' && <Receive onHome={() => setScreen('home')} />}
      {typeof screen === 'object' && (screen.view === 'send' ? <Send pack={screen.pack} /> : <Lesson id={screen.pack.id} />)}
      {screen === 'library' && <Library />}
      {screen === 'meter' && <MeterPreview />}
    </main>
  </>;
}
