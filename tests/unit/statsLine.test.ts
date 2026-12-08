import { describe, expect, it } from 'vitest';
import { crowdOf, statsLine } from '../../src/client/game/game';
import type { Stats } from '../../src/shared/api';

const s = (players: number, beatPct: number, streak: number): Stats => ({
  players,
  markCounts: { 1: 0, 2: 0, 3: players },
  beatPct,
  streak,
});

describe('the result screen caption', () => {
  it('reads players, the share beaten and the streak', () => {
    expect(statsLine(s(1234, 87, 4), true)).toBe('1,234 played today\nyou did better than 87% · streak 4');
  });
  it('is shorter at 320 wide', () => {
    expect(statsLine(s(1234, 87, 4), true, true)).toBe('1,234 played today\nbetter than 87% · streak 4');
  });
  it('asks a logged-out viewer to log in, with nothing to compare', () => {
    expect(statsLine(s(12, 50, 0), false)).toBe('12 played today\nLog in to keep your streak');
  });
  it('says so when fewer than three players have finished, with no head count', () => {
    expect(statsLine(s(1, 0, 1), true)).toBe("You're one of the first to play today");
    expect(statsLine(s(2, 100, 1), false)).toBe("You're one of the first to play today");
  });
  it('drops the comparison when nobody was beaten', () => {
    expect(statsLine(s(5, 0, 2), true)).toBe('5 played today\nstreak 2');
  });
  it('hands the real mark counts to the bars', () => {
    expect(crowdOf(s(7, 10, 1), true).counts).toEqual({ 1: 0, 2: 0, 3: 7 });
  });
});
