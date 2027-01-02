import { describe, expect, it } from 'vitest';
import { afterAnswer, isDue } from '../src/quiz/schedule';

const DAY = 86_400_000, HOUR = 3_600_000; // milliseconds
const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).getTime(); // in this computer's own time zone
const now = at(4, 20), next = (day: number) => at(day, 4); // a Monday evening. A new day starts at 4 in the morning

describe('when a missed question comes back', () => {
  it('is the next day after a miss, whatever the hour', () => {
    for (const hour of [7, 12, 16, 20, 21]) expect([hour, afterAnswer(null, false, at(4, hour))]).toEqual([hour, { stage: 0, due: next(5) }]);
  });
  it('late at night still belongs to the day before, and the wait is never under 6 hours', () => {
    expect(afterAnswer(null, false, at(4, 23, 50))!.due).toBe(at(5, 5, 50));
    expect(afterAnswer(null, false, at(5, 1))!.due).toBe(at(5, 7));
    expect(afterAnswer(null, false, at(5, 3, 59))!.due).toBe(at(5, 9, 59));
    expect(afterAnswer(null, false, at(5, 4))!.due).toBe(next(6));
  });
  it('moves to 3 days, then 7, then never, when it is right each time it is due', () => {
    expect(afterAnswer({ stage: 0, due: now }, true, now)).toEqual({ stage: 1, due: next(7) });
    expect(afterAnswer({ stage: 1, due: now }, true, now)).toEqual({ stage: 2, due: next(11) });
    expect(afterAnswer({ stage: 2, due: now }, true, now)).toBeNull();
  });
  it('counts from when it was answered, not from when it was due', () => {
    expect(afterAnswer({ stage: 0, due: now - 30 * DAY }, true, now)).toEqual({ stage: 1, due: next(7) });
  });
  it('does not change when it is right before it is due', () => {
    const early = { stage: 1, due: now + 1 } as const;
    expect(afterAnswer(early, true, now)).toEqual({ stage: 1, due: now + 1 });
  });
  it('goes back to the next day after a miss at any stage, due or not', () => {
    for (const stage of [0, 1, 2] as const) for (const due of [now - DAY, now + DAY]) {
      expect(afterAnswer({ stage, due }, false, now), `stage ${stage}`).toEqual({ stage: 0, due: next(5) });
    }
  });
  it('is never, for a question that was right and has not been missed', () => {
    expect(afterAnswer(null, true, now)).toBeNull();
  });
  it('is a real calendar day when the clocks change', () => {
    for (let month = 0; month < 12; month++) for (let day = 1; day < 29; day++) {
      const due = new Date(afterAnswer(null, false, new Date(2027, month, day, 12).getTime())!.due);
      expect([due.getDate(), due.getHours()]).toEqual([new Date(2027, month, day + 1).getDate(), 4]);
    }
  });
});

describe('whether a question is due', () => {
  it('starts at the exact moment', () => {
    expect(isDue({ stage: 0, due: now + 1 }, now)).toBe(false);
    expect(isDue({ stage: 0, due: now }, now)).toBe(true);
  });
  it('is no for a full wait, even if the clock was set back by some hours', () => {
    const due = afterAnswer({ stage: 1, due: now }, true, now)!;
    for (const back of [0, 1, 5, 12, 23]) expect([back, isDue(due, now - back * HOUR)]).toEqual([back, false]);
  });
  it('is yes when the time is impossibly far away, because the clock was wrong', () => {
    expect(isDue({ stage: 0, due: now + 9 * DAY }, now)).toBe(true);
  });
  it('a wrong clock never finishes a question, or moves it on', () => {
    for (const stage of [0, 1, 2] as const) expect(afterAnswer({ stage, due: now + 400 * DAY }, true, now)).toEqual({ stage, due: next([5, 7, 11][stage]!) });
    expect(afterAnswer({ stage: 2, due: now + 400 * DAY }, false, now)).toEqual({ stage: 0, due: next(5) });
  });
});
