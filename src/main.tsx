import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { getRest } from './screens/later';
import { startWords } from './text';
import './style.css';

// Wait for the student's language, so nobody sees English first.
void startWords().then(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
  // The other screens, once the first one has been drawn. If they do not come now, opening one asks again.
  requestAnimationFrame(() => setTimeout(() => getRest().catch(() => {})));
});
