import { describe, expect, it } from 'vitest';
import { afterAnswer, isDue } from '../src/quiz/schedule';

const DAY = 86_400_000; // milliseconds
const now = 1_800_000_000_000; // a fixed moment, so the tests never depend on today

describe('when a missed question comes back', () => {
  it('is 1 day after a miss', () => {
    expect(afterAnswer(null, false, now)).toEqual({ stage: 0, due: now + DAY });
  });
  it('moves to 3 days, then 7, then never, when it is right each time it is due', () => {
    expect(afterAnswer({ stage: 0, due: now }, true, now)).toEqual({ stage: 1, due: now + 3 * DAY });
    expect(afterAnswer({ stage: 1, due: now }, true, now)).toEqual({ stage: 2, due: now + 7 * DAY });
    expect(afterAnswer({ stage: 2, due: now }, true, now)).toBeNull();
  });
  it('counts from when it was answered, not from when it was due', () => {
    expect(afterAnswer({ stage: 0, due: now - 30 * DAY }, true, now)).toEqual({ stage: 1, due: now + 3 * DAY });
  });
  it('does not change when it is right before it is due', () => {
    const early = { stage: 1, due: now + 1 } as const;
    expect(afterAnswer(early, true, now)).toEqual({ stage: 1, due: now + 1 });
  });
  it('goes back to 1 day after a miss at any stage, due or not', () => {
    for (const stage of [0, 1, 2] as const) for (const due of [now - DAY, now + DAY]) {
      expect(afterAnswer({ stage, due }, false, now), `stage ${stage}`).toEqual({ stage: 0, due: now + DAY });
    }
  });
  it('is never, for a question that was right and has not been missed', () => {
    expect(afterAnswer(null, true, now)).toBeNull();
  });
});

describe('whether a question is due', () => {
  it('starts at the exact moment', () => {
    expect(isDue({ stage: 0, due: now + 1 }, now)).toBe(false);
    expect(isDue({ stage: 0, due: now }, now)).toBe(true);
  });
  it('waits the full 7 days', () => {
    expect(isDue({ stage: 2, due: now + 7 * DAY }, now)).toBe(false);
  });
  it('is yes when the time is impossibly far away, because the clock was wrong', () => {
    expect(isDue({ stage: 0, due: now + 7 * DAY + 1 }, now)).toBe(true);
    expect(afterAnswer({ stage: 0, due: now + 400 * DAY }, true, now)).toEqual({ stage: 1, due: now + 3 * DAY });
  });
});
