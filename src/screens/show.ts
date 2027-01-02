import { useEffect, useRef } from 'react';

// Small helpers for showing things on the screens.

// The test pack's own title. Packs keep the language they were written in, so this is not one of the app's words.
export const TEST_PACK_TITLE = 'Adding by making ten';

// For our own tests with real phones: a row to copy into docs/transfer-tests.csv. Only the 10 KB transfer pack shows it.
// A person fills in the words in capitals. This phone cannot know them, not even the speed, which is chosen on the other one.
export const phoneTestRow = (bytes: number, seconds: number, reader: string) => `${new Date().toISOString().slice(0, 10)},SENDER,RECEIVER,SPEED,${bytes},${seconds},yes,${reader},LIGHTING`;

// The direction of a pack's words comes from its language. "auto" looks only at the first letter,
// so an Arabic lesson called "DNA …" would be laid out the wrong way round.
const RIGHT_TO_LEFT = /^(ar|fa|he|ur)\b/i;
export const direction = (language: string) => (RIGHT_TO_LEFT.test(language) ? 'rtl' : 'auto');

// Which way an arrow key moves something in a list: 1 is later, -1 is earlier, 0 is another key.
export function arrowStep(key: string): number {
  const later = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  return !key.startsWith('Arrow') ? 0 : key === 'ArrowDown' || key === later ? 1 : -1;
}

// The second tap of a double tap can land on something else, when the first one opened a screen or moved a card.
// It would answer a question nobody has read. So a quick second tap in the same place presses only the same button again.
export function noDoubleTaps(): () => void {
  let last: { button: Element | null; x: number; y: number; at: number } | undefined, finger = false;
  const press = (e: PointerEvent) => { finger = e.pointerType !== 'mouse'; };
  const check = (e: MouseEvent) => {
    if (!e.detail || !finger) return; // from the keyboard or a mouse
    const button = (e.target as Element).closest('button');
    const again = last && e.timeStamp - last.at < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 25;
    if (again && button && button !== last!.button) { e.preventDefault(); e.stopPropagation(); return; }
    last = { button, x: e.clientX, y: e.clientY, at: e.timeStamp };
  };
  addEventListener('pointerdown', press, true);
  addEventListener('click', check, true);
  return () => { removeEventListener('pointerdown', press, true); removeEventListener('click', check, true); };
}

// False once the student has left the screen, so slow work that ends later does not move them.
export function useHere() {
  const here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return here;
}
