// Clackworks' adapter to the daily shell: the scripts to load after Core, and the handshake with the game's own
// page script (public/game/ui.js). The game draws its own result screen: bars of the real marks of the day's players
// at the level just played, one caption under them, and the key beside Levels. The adapter hands it what Reddit gives
// (login state, stats, comments, the caption's words) and passes each finish's stats back, per level (the variant).
// With no stats (the server could not be reached) the game draws no numbers and the key stays Copy.
import type { Stats } from '../../shared/api';
import type { CommentOutcome, CoreApi, Finish, Shell } from '../shell/types';

/** Loaded in this order after /core/core.js. */
export const GAME_SCRIPTS = ['/game/sounds.js', '/game/logic.js', '/game/art.js', '/game/ui.js'];

/** What ui.js reads from window.ClackHost, and what it offers back as window.ClackUI. */
export type ClackHost = {
  loggedIn: boolean;
  /** True once the player has shared today as a comment (one comment a day, whichever level). */
  commented: boolean;
  fetchStats(variant: string): Promise<Stats | null>;
  share(text: string): Promise<CommentOutcome>;
  login(): void;
  caption(stats: Stats, narrow: boolean): string;
};
export type ClackUI = { stats(variant: string, stats: Stats | null): void };

declare global {
  interface Window {
    ClackHost?: ClackHost;
    ClackUI?: ClackUI;
  }
}

/** Fewer players than this and a head count would only show how few there are. */
export const FIRST_PLAYERS = 3;
const LOGIN_NOTE = 'Log in to keep your streak';

const count = (n: number) => n.toLocaleString('en-US');

/** The caption under the bars, in plain words, on two lines: the head count, then how the viewer did (or the
 *  nudge to log in, since a logged-out finish is not counted, so there is nothing to compare). */
export function statsLine(stats: Stats, loggedIn: boolean, narrow = false): string {
  if (stats.players < FIRST_PLAYERS) return "You're one of the first to play today";
  const head = `${count(stats.players)} played today`;
  if (!loggedIn) return `${head}\n${LOGIN_NOTE}`;
  const parts: string[] = [];
  // 0 means nobody was beaten: nothing to boast about.
  if (stats.beatPct > 0) parts.push(`${narrow ? '' : 'you did '}better than ${stats.beatPct}%`);
  parts.push(`streak ${count(stats.streak)}`);
  return `${head}\n${parts.join(' · ')}`;
}

export function mountGame(shell: Shell, _core: CoreApi): void {
  const loggedIn = shell.username !== null;
  window.ClackHost = {
    loggedIn,
    commented: shell.init?.commented ?? false,
    fetchStats: (variant) => shell.fetchStats(variant),
    share: (text) => shell.shareAsComment(text),
    login: () => shell.promptLogin(),
    caption: (stats, narrow) => statsLine(stats, loggedIn, narrow),
  };
  shell.onFinish((f: Finish) => window.ClackUI?.stats(f.variant, f.stats));
}
