// What active recall, the game and the quiz share.
import { useLayoutEffect, useRef, type KeyboardEvent, type SyntheticEvent } from 'react';

// New buttons often appear just where a finger has tapped. So until they have been on the screen for a moment, taps do
// nothing. Without this, the second half of a double tap could answer for the student, or skip what they should read.
// A slow phone draws late, and taps wait in line while it is busy. So the moment starts once the buttons are really
// drawn, and what counts is when a tap was made, not when the phone got to it.
// `changes` is everything that makes new buttons appear. Put the result on the element around all of them.
const MOMENT = 400, LONGEST = 3000; // milliseconds
export function useCalm(changes: unknown[]) {
  const drawn = useRef(Infinity); // when the newest buttons were on the screen. Infinity: not yet
  useLayoutEffect(() => {
    drawn.current = Infinity;
    // The first frame draws them, and the second one starts after that.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { drawn.current = performance.now(); }); });
    return () => cancelAnimationFrame(frame);
  }, changes);
  // LONGEST: if a phone's clock for taps is ever wrong, the buttons still work after 3 seconds.
  const early = (e: SyntheticEvent) => e.timeStamp < drawn.current + MOMENT && performance.now() < drawn.current + LONGEST;
  return {
    onClickCapture: (e: SyntheticEvent) => { if (early(e)) { e.preventDefault(); e.stopPropagation(); } },
    onKeyDownCapture: (e: KeyboardEvent) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); }, // Enter held down
  };
}

// Moves the page as little as possible to show both. If they do not fit, the first one wins, because it is read first.
export function reveal(first: Element | null | undefined, last: Element | null | undefined) {
  last?.scrollIntoView({ block: 'nearest' });
  if (first && first.getBoundingClientRect().top < parseFloat(getComputedStyle(first).scrollMarginTop)) first.scrollIntoView({ block: 'start' });
}
