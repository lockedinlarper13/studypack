import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { addSamplePack, deletePack, getLanguage, listPacks, storageIsSafe, TEST_PACK, uploadsOpen, type PackSummary } from './engine';
import { isRepairing, isSaved, replaceEmptyWorker } from './offline';
import { Receive } from './screens/later';
import { Send } from './screens/later';
import { Lesson } from './screens/Lesson';
import { FindClass } from './screens/later';
import { Languages, LanguageScreen } from './screens/Language';
import { MakePack } from './screens/later';
import { Offer, OfferButton, Report } from './screens/later';
import { DataMeter, Library } from './screens/Previews';
import { Mascot } from './screens/Mascot';
import { SavedPacks } from './screens/SavedPacks';
import { noDoubleTaps, TEST_PACK_TITLE } from './screens/show';
import { LANGUAGES, messageFor, useText } from './text';

function Icon({ name }: { name: 'library' | 'meter' | 'receive' | 'book' | 'language' | 'class' | 'make' }) {
  const paths = {
    library: 'M3 4h4v16H3z M3 8h4 M10 4h4v16h-4z M10 16h4 M17 4h4v16h-4z M17 8h4',
    meter: 'M6 19v-6M12 19V5M18 19V9',
    receive: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    language: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3q-8 9 0 18M12 3q8 9 0 18',
    class: 'M2 9l10-5 10 5-10 5zM6 11.5V16q6 4 12 0v-4.5M22 9v6',
    make: 'M12 5v14M5 12h14',
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  };
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} strokeWidth={name === 'meter' ? 3.5 : 1.9} />
  </svg>;
}

type Screen = 'home' | 'receive' | 'library' | 'meter' | 'language' | 'class' | 'make' | 'report'
  | { view: 'lesson'; id: string; quiz?: 'all' | 'due' } | { view: 'send'; pack: PackSummary } | { view: 'offer'; pack: PackSummary };

const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // an iPad says it is a Mac

// Puts the test pack on the list once. If someone deletes it, it stays deleted, and a button brings it back.
async function addTestPackOnce() {
  try {
    if (localStorage.getItem('test-pack')) return;
    await addSamplePack();
    localStorage.setItem('test-pack', 'added');
  } catch { /* no storage: the list below says so */ }
}

const toMain = () => document.querySelector('main')?.focus(); // after the button that had the focus is gone

export function App() {
  const t = useText();
  const [screen, setScreen] = useState<Screen>('home');
  const [asking, setAsking] = useState(() => getLanguage() === null); // until they have chosen a language
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [offline, setOffline] = useState<'saving' | 'ready' | 'failed'>('saving');
  const [tries, setTries] = useState(0);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [updated, setUpdated] = useState(false);
  const [told, setTold] = useState(false); // a screen reader says it once, not each time they come back to the list
  const [error, setError] = useState('');
  const [safe, setSafe] = useState(true);
  const [storageNoticeHidden, setStorageNoticeHidden] = useState(false);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fresh, setFresh] = useState(''), goTo = useRef(''); // the pack that just arrived, until they open something else
  const fail = (e: Error) => setError(messageFor(e));
  const load = useCallback(async () => {
    setError('');
    try { // both at once: the warning about storage would push the buttons down if it came later
      await addTestPackOnce(); const [all, isSafe] = await Promise.all([listPacks(), storageIsSafe()]);
      setPacks(all); setSafe(isSafe);
    }
    catch (e) { fail(e as Error); }
    finally { setLoading(false); }
  }, [t]); // the labels come in the language of the moment, and on a slow first visit that changes
  const showSample = !loading && !packs.some(p => p.id === TEST_PACK);
  const sampleCard = showSample && <div className="starter">
    <Icon name="book" />
    <div>
      <strong lang="en">{TEST_PACK_TITLE}</strong>
      <p>{t('home.sampleAbout')}</p>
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
        toMain();
      }
    }}>{adding ? t('home.adding') : t('home.addTest')}</button>
  </div>;

  // The Back button of the phone goes to the list. Without this it would close the app.
  const open = (next: Exclude<Screen, 'home'>) => { if (screen === 'home') { history.pushState(null, ''); setTold(!!update); } setFresh(''); goTo.current = ''; setScreen(next); };
  const home = () => { setScreen('home'); history.back(); }; // at once, so a double tap cannot go back twice
  const saved = (here: boolean, id: string) => { if (here) { setFresh(id); goTo.current = id; home(); } else void load(); };
  // A new pack goes straight to the Share screen. That screen waits for a tap before any code moves.
  const share = (id: string) => void listPacks().then((all) => { const pack = all.find(p => p.id === id); if (pack) open({ view: 'send', pack }); else home(); }, fail);
  useEffect(() => {
    const back = () => setScreen('home');
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  useEffect(noDoubleTaps, []);
  // A missed question can become ready while the app is open in the background.
  useEffect(() => {
    const back = () => { if (!document.hidden && screen === 'home') void load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [screen, load]);
  useEffect(() => { if (screen === 'home') void load(); }, [screen, load]);
  useEffect(() => { toMain(); window.scrollTo(0, 0); }, [screen]);
  // A pack that just arrived is below everything else, so go to it, once. The keyboard goes too, and a screen reader says it.
  useEffect(() => {
    const card = goTo.current && document.getElementById(`about-${goTo.current}`)?.closest('li');
    if (!card) return;
    goTo.current = '';
    card.scrollIntoView({ block: 'center' }); card.querySelector<HTMLElement>('.open')!.focus({ preventScroll: true });
  }, [packs]);
  useEffect(() => {
    const failed = () => setOffline((now) => (now === 'ready' ? now : 'failed'));
    if (!navigator.serviceWorker) { failed(); return; } // such as a private window
    const go = registerSW({
      immediate: true,
      onNeedRefresh: () => {
        if (isRepairing()) return;
        setUpdate(() => () => void go());
        // In every open window, once somebody taps the button in one of them. The helper below misses it on a first visit.
        navigator.serviceWorker.addEventListener('controllerchange', () => setUpdated(true));
      },
      onNeedReload: () => { if (!isRepairing()) setUpdated(true); },
      onRegisterError: failed,
      onRegisteredSW: (_, saving) => {
        const worker = saving?.active ?? saving?.waiting ?? saving?.installing;
        if (!worker) { failed(); return; }
        // Active means that saving is over. Whether the files are there is another question, so look.
        const look = () => {
          if (worker.state === 'activated') {
            worker.removeEventListener('statechange', look); // what comes after this is only its replacement
            void isSaved().then((saved) => setOffline(saved ? 'ready' : 'failed'));
          } else if (worker.state === 'redundant') failed();
        };
        worker.addEventListener('statechange', look); look();
      },
    });
  }, [tries]);
  // Only from the list, so nobody loses their place in a quiz or a transfer.
  useEffect(() => { if (updated && screen === 'home') location.reload(); }, [updated, screen]);

  const own = packs.filter(p => p.id !== TEST_PACK), list = [...own, ...packs.filter(p => p.id === TEST_PACK)]; // the test pack goes last
  const first = own.find(p => p.questions > 0); // the newest one. A new phone has only the starter pack and the test pack
  const news = screen === 'home' && update;
  const quizFirst = first || (loading && asking); // keeps the room for both buttons until the packs are known

  return <>
    <header>
      {screen === 'home' ? <span className="name"><Icon name="book" />Study Pack</span> : <button className="back" onClick={home}>{document.documentElement.dir === 'rtl' ? '→' : '←'} {t('app.packs')}</button>}
      <span className={`state ${offline}`} role="status">{t(offline === 'ready' ? 'app.offline' : offline === 'saving' ? 'app.saving' : 'offline.failed')}</span>
    </header>
    <main tabIndex={-1}>
      {screen === 'home' && <section className={loading ? 'home waiting' : 'home'}>
        {asking && <div className="ask" role="group" aria-labelledby="ask">
          <strong id="ask"><Icon name="language" />{t('language.choose')}</strong>
          <Languages onChosen={(here) => { setAsking(false); void load(); if (here) toMain(); }} />
        </div>}
        <div className="hero">
          <Mascot reaction="welcome" />
          <div className="hero-copy">
            <h1>{t('home.title')}</h1>
            <p>{t('home.tagline')}</p>
          </div>
          <div className="actions">
            {quizFirst && <button className="main" onClick={() => first && open({ view: 'lesson', id: first.id, quiz: 'all' })}><Icon name="book" />{t('home.firstQuiz')}</button>}
            <button className={quizFirst ? 'second' : 'main'} onClick={() => open('receive')}><Icon name="receive" />{t('home.receive')}</button>
          </div>
        </div>
        <nav aria-label={t('home.explore')}>
          <button onClick={() => open('library')}><Icon name="library" />{t('home.library')}</button>
          <button onClick={() => open('meter')}><Icon name="meter" />{t('home.meter')}</button>
          {!asking && <button className="to-language wide" onClick={() => open('language')}><Icon name="language" /><span>{t('language.title')}
            <small>{LANGUAGES.map(({ code, name }) => <span key={code} lang={code}>{name}</span>)}</small></span></button>}
        </nav>
        {offline === 'failed' && <div className="warn"><p><strong>{t('offline.title')}</strong> {t('offline.why')}</p>
          <button onClick={() => { setOffline('saving'); void replaceEmptyWorker().catch(() => {}).then(() => setTries(tries + 1)); toMain(); }}>{t('offline.again')}</button></div>}
        {iPhone && !standalone && <p className="warn"><strong>{t('home.installFirst')}</strong> {t('home.installHow')}</p>}
        {!safe && !storageNoticeHidden && own.length > 1 && !(iPhone && !standalone) &&
          <div className="warn storage-notice">
            <span>{t('home.lowSpace')} {t(standalone ? 'home.keepCopy' : 'home.install')}</span>
            <button aria-label={t('home.hideWarning')} onClick={() => { setStorageNoticeHidden(true); toMain(); }}>×</button>
          </div>}
        <div className="on-device">
          <h2>{t('home.onDevice')}</h2>
          <button onClick={() => open('make')}><Icon name="make" />{t('make.title')}</button>
        </div>
        {first && own.length <= 3 && <p className="fine">{t('home.about')}</p>} {/* with more, they know it, and it would only push the list down */}
        {loading ? <p role="status">{t('home.loading')}</p> : !packs.length && !error && <div className="empty"><Icon name="book" /><strong>{t('home.none')}</strong><p>{t('home.noPacks')}</p></div>}
        {error && <p role="alert" className="bad">{error}</p>}
        <SavedPacks packs={list} fresh={fresh}
          onRead={(pack, quiz) => open({ view: 'lesson', id: pack.id, quiz })}
          onSend={pack => open({ view: 'send', pack })}
          onDelete={async id => {
            await deletePack(id);
            await load();
            toMain();
          }} onError={fail} />
        {sampleCard}
      </section>}
      {screen === 'receive' && <Receive onSaved={saved} onOpen={(id) => open({ view: 'lesson', id })} />}
      {typeof screen === 'object' && (screen.view === 'send' ? <Send pack={screen.pack} /> : screen.view === 'offer' ? <Offer pack={screen.pack} /> : <Lesson key={screen.id} id={screen.id} start={screen.quiz} />)}
      {uploadsOpen && typeof screen === 'object' && screen.view === 'send' && <OfferButton pack={screen.pack} onOffer={() => open({ view: 'offer', pack: screen.pack })} />}
      {screen === 'library' && <Library onSaved={saved} onFailed={fail} onOpen={(id) => open({ view: 'lesson', id })}>
        <nav aria-label={t('home.explore')}>
          <button className="wide" onClick={() => open('class')}><Icon name="class" /><span>{t('class.title')}<small>{t('class.follow')}</small></span></button>
        </nav>
      </Library>}
      {uploadsOpen && screen === 'library' && <p><button onClick={() => open('report')}>{t('report.title')}</button></p>}
      {screen === 'report' && <Report />}
      {screen === 'class' && <FindClass onSaved={saved} onFailed={fail} onOpen={(id) => open({ view: 'lesson', id })} onLibrary={() => open('library')} />}
      {screen === 'make' && <MakePack onMade={share} />}
      {screen === 'meter' && <DataMeter />}
      {screen === 'language' && <LanguageScreen />}
    </main>
    {/* It comes while they use the app, so it is below everything, where it moves nothing. Only with the list, where an update loses nothing. */}
    <div className={news ? 'ok news' : undefined}>
      <div role={told ? undefined : 'status'}>{news && <p>{t('app.newVersion')}</p>}</div>
      {news && <button onClick={news}>{t('app.update')}</button>}
      {news && <button className="close" aria-label={t('home.hideWarning')} onClick={() => { setUpdate(null); toMain(); }}>×</button>}
    </div>
  </>;
}
