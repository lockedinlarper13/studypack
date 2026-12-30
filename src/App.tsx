import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { addSamplePack, deletePack, listPacks, storageIsSafe, TEST_PACK, type PackSummary } from './engine';
import { Receive } from './screens/Receive';
import { Send } from './screens/Send';
import { Lesson } from './screens/Lesson';
import { Library, MeterPreview } from './screens/Previews';

import { SavedPacks } from './screens/SavedPacks';
import { Mascot } from './screens/Mascot';

function Icon({ name }: { name: 'library' | 'meter' | 'receive' | 'book' }) {
  const paths = {
    library: 'M3 4h4v16H3z M3 8h4 M10 4h4v16h-4z M10 16h4 M17 4h4v16h-4z M17 8h4',
    meter: 'M6 19v-6M12 19V5M18 19V9',
    receive: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  };
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} strokeWidth={name === 'meter' ? 3.5 : 1.9} />
  </svg>;
}

type Screen = 'home' | 'receive' | 'library' | 'meter' | { view: 'lesson' | 'send'; pack: PackSummary };

const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = /iPhone|iPad/.test(navigator.userAgent);

// Puts the test pack on the list once. If someone deletes it, it stays deleted, and a button brings it back.
async function addTestPackOnce() {
  try {
    if (localStorage.getItem('test-pack')) return;
    await addSamplePack();
    localStorage.setItem('test-pack', 'added');
  } catch { /* no storage: the list below says so */ }
}

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [offlineReady, setOfflineReady] = useState(false);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [error, setError] = useState('');

  const [safe, setSafe] = useState(true);
  const [storageNoticeHidden, setStorageNoticeHidden] = useState(false);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const fail = (e: Error) => setError(e.message);
  const load = useCallback(async () => {
    setError('');
    try { await addTestPackOnce(); setPacks(await listPacks()); setSafe(await storageIsSafe()); }
    catch (e) { fail(e as Error); }
    finally { setLoading(false); }
  }, []);
  const showSample = !loading && !packs.some(p => p.id === TEST_PACK);
  const sampleCard = showSample && <div className="starter">
    <Icon name="book" />
    <div>
      <strong>Adding by making ten</strong>
      <p>Sample pack · Maths · 5 practice questions</p>
    </div>
    <button className="main" disabled={adding} onClick={async () => {
      setAdding(true);
      try {
        await addSamplePack();
        await load();
      } catch (e) {
        fail(e as Error);
      } finally {
        setAdding(false);
      }
    }}>{adding ? 'Saving…' : 'Add the test pack'}</button>
  </div>;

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
      <span className={offlineReady ? 'state ready' : 'state'} role="status">{offlineReady ? 'Works offline' : 'Saving for offline…'}</span>
    </header>
    <main tabIndex={-1}>
      {update && <div className="ok"><p>A new version is ready.</p><button onClick={update}>Update now</button></div>}
      {screen === 'home' && <section className="home">
        <div className="hero">
          <Mascot reaction="welcome" />
          <div className="hero-copy">
            <h1>My packs</h1>
            <p>Study offline. Share with friends.</p>
          </div>
          <button className="main" onClick={() => setScreen('receive')}><Icon name="receive" />Receive a pack</button>
        </div>
        <nav aria-label="Explore">
          <button onClick={() => setScreen('library')}><Icon name="library" />Pack library</button>
          <button onClick={() => setScreen('meter')}><Icon name="meter" />Data meter</button>
        </nav>
        {iPhone && !standalone && <p className="warn"><strong>On iPhone, install first.</strong> Tap Share, then Add to Home Screen, and open it once from there. Packs saved in Safari don’t carry over.</p>}
        {!safe && !storageNoticeHidden && !(iPhone && !standalone) &&
          <div className="warn storage-notice">
            <span>This browser may clear packs when space runs low. {standalone ? 'Keep a file copy.' : 'Try adding Study Pack to your Home Screen.'}</span>
            <button aria-label="Dismiss storage warning" onClick={() => setStorageNoticeHidden(true)}>×</button>
          </div>}
        <h2>On this device</h2>
        {loading ? <p role="status">Checking saved packs…</p> : !packs.length && !error && !showSample && <div className="empty"><Icon name="book" /><strong>No packs yet</strong><p>Scan a QR code or open a file with “Receive a pack”.</p></div>}
        {!packs.length && sampleCard}
        <SavedPacks packs={packs}
          onRead={pack => setScreen({view:'lesson', pack})}
          onSend={pack => setScreen({view:'send', pack})}
          onDelete={async id => {
            await deletePack(id);
            await load();
          }} onError={fail} />
        {packs.length > 0 && sampleCard}
        {error && <p role="alert" className="bad">{error}</p>}
      </section>}
      {screen === 'receive' && <Receive onHome={() => setScreen('home')} />}
      {typeof screen === 'object' && (screen.view === 'send' ? <Send pack={screen.pack} /> : <Lesson id={screen.pack.id} />)}
      {screen === 'library' && <Library />}
      {screen === 'meter' && <MeterPreview />} 
    </main>
  </>;
}
