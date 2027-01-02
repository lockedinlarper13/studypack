// Opens active recall and the game on their own, by putting a very small app in place of App.tsx. Its words are in
// Georgian letters, so that nobody mistakes them for the words of a screen.
const APP = `
import { useEffect, useState } from 'react';
import { listPacks, openPack, savePack } from './engine';
import { Game } from './screens/Game';
import { Recall } from './screens/Recall';
export function App() {
  const [packs, setPacks] = useState([]);
  const [at, setAt] = useState();
  useEffect(() => { void listPacks().then(setPacks); }, [at]);
  const open = (view, id) => void openPack(id).then((pack) => setAt({ view, id, pack }));
  const back = () => setAt(undefined), look = () => {};
  return <main tabIndex={-1}>
    {!at ? <div lang="ka"><h1>სია</h1>{packs.map((p) => <p key={p.id}>
        <button data-go="recall" onClick={() => open('recall', p.id)}>ა</button><button data-go="game" onClick={() => open('game', p.id)}>გ</button>
      </p>)}<input type="file" hidden onChange={(e) => void e.target.files[0].arrayBuffer().then((b) => savePack(new Uint8Array(b))).then(() => location.reload(), () => {})} /></div>
      : at.view === 'game' ? <Game id={at.id} pack={at.pack} look={look} back={back} /> : <Recall id={at.id} pack={at.pack} look={look} back={back} />}
  </main>;
}`;
export const playApp = { name: 'play-app', enforce: 'pre', load(id) { if (/\/src\/App\.tsx$/.test(id)) return APP; } };
