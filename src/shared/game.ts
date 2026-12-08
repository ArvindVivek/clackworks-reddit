// The one game-specific file the server reads. Porting another prototype swaps this file
// (and src/client/game/*, public/game/*, src/client/index.html). See docs/DAILY-SHELL.md.

export type GameConfig = {
  /** Short id, used in Redis keys and the localStorage-free record. */
  slug: string;
  /** The name players see. */
  name: string;
  /** True when a smaller score is the better day (Clackworks' score is the flips it took, at most 40). */
  lowerScoreIsBetter: boolean;
  /** The largest score a day can report. Scores outside 0..maxScore are refused. */
  maxScore: number;
  /** The daily post's title: the name, the day, and a 3-6 word hook saying what to do. */
  postTitle(day: number): string;
  /** The text Reddit shows where the app cannot run. */
  textFallback(day: number): string;
  /** The moderator menu item. devvit.json is static JSON, so it repeats these two strings; a unit
   *  test (tests/unit/config.test.ts) fails if they drift apart. */
  menuLabel: string;
  menuDescription: string;
};

export const GAME: GameConfig = {
  slug: 'clackworks',
  name: 'Clackworks',
  lowerScoreIsBetter: true,
  maxScore: 40,
  postTitle: (day) => `Clackworks #${day}: one marble at a time`,
  textFallback: (day) =>
    `Clackworks #${day}. Drop numbered marbles one at a time, tipping the loose flippers so every marble lands in its own cup, in as few flips as you can. Open this post in the Reddit app or on reddit.com to play.`,
  menuLabel: "Post today's Clackworks",
  menuDescription: "Clackworks: post today's puzzle (only once per day)",
};
