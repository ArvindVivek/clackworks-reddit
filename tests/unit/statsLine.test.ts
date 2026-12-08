import { describe, expect, it } from 'vitest';
import { statsLine } from '../../src/client/game/game';
import type { Stats } from '../../src/shared/api';

const s = (players: number, beatPct: number | null, streak: number): Stats => ({
  players,
  markCounts: { 1: 0, 2: 0, 3: players },
  beatPct,
  streak,
});

describe('the end-screen stats line', () => {
  it('reads players, the share beaten and the streak', () => {
    const l = statsLine(s(1234, 87, 4), true);
    expect(l).toBe('1,234 played today · you did better than 87% · streak 4');
  });
  it('leaves the streak out when logged out (the login button stands in for it)', () => {
    expect(statsLine(s(12, 50, 0), false)).toBe('12 played today · you did better than 50%');
  });
  it('says so when the player is the first to finish', () => {
    expect(statsLine(s(1, 100, 1), true)).toBe('You are the first to finish today · streak 1');
  });
  it('drops the comparison when there is none', () => {
    expect(statsLine(s(5, null, 2), true)).toBe('5 played today · streak 2');
  });
});
