// The one game-specific file the server reads. Porting another prototype swaps this file
// (and src/client/game/*, public/game/*, src/client/index.html). See docs/DAILY-SHELL.md.

export type GameConfig = {
  /** Short id, used in Redis keys and the localStorage-free record. */
  slug: string;
  /** The name players see. */
  name: string;
  /** True when a smaller score is the better day (Clackworks' score is the drop it got home on, 7 when out of drops). */
  lowerScoreIsBetter: boolean;
  /** The largest score a day can report. Scores outside 0..maxScore are refused. */
  maxScore: number;
  /** The daily post's title. */
  postTitle(day: number): string;
  /** The text Reddit shows where the app cannot run. */
  textFallback(day: number): string;
};

export const GAME: GameConfig = {
  slug: 'clackworks',
  name: 'Clackworks',
  lowerScoreIsBetter: true,
  maxScore: 7,
  postTitle: (day) => `Clackworks #${day}: send every marble home`,
  textFallback: (day) =>
    `Clackworks #${day}. Tip the loose flippers so every numbered marble lands in its own cup in six drops or fewer. Open this post in the Reddit app or on reddit.com to play.`,
};
