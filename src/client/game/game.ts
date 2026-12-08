// Clackworks' adapter to the daily shell: the scripts to load after Core, and the day's real numbers
// handed to the game's own result screen (public/game/ui.js, window.ClackUI). The result shows one
// bar of marbles per mark with the number of players who ended on it, one line under them, and the
// key beside Next day: "Share as a comment" (or "Log in to keep your streak" when logged out).
// With no numbers (the server could not be reached) the key stays Copy and no bars are drawn.
import type { Stats } from '../../shared/api';
import type { CommentOutcome, CoreApi, Finish, Shell } from '../shell/types';

/** Loaded in this order after /core/core.js. */
export const GAME_SCRIPTS = ['/game/sounds.js', '/game/logic.js', '/game/art.js', '/game/ui.js'];

/** What the result screen draws: the head count per mark and one caption. */
export type Crowd = { players: number; counts: Record<1 | 2 | 3, number>; line: string };
type Key = { label: string; disabled: boolean; tap(): void };
type GameUi = {
  setStats(crowd: Crowd): void;
  setShare(key: Key | null): void;
  restored(): { share: string } | null;
  ready: Promise<unknown>;
};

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

export function crowdOf(stats: Stats, loggedIn: boolean, narrow = false): Crowd {
  return { players: stats.players, counts: stats.markCounts, line: statsLine(stats, loggedIn, narrow) };
}

const SHARE_LABEL = 'Share as a comment';
const LOGIN_LABEL = 'Log in';

export function mountGame(shell: Shell, _core: CoreApi): void {
  const frame = document.getElementById('frame');
  const ui = (window as unknown as { ClackUI?: GameUi }).ClackUI;
  if (!frame || !ui) return;
  const loggedIn = shell.username !== null;
  const narrow = () => frame.dataset.w === '320';

  let hasStats = false;
  let share: string | null = null;
  let shared = !!shell.init?.commented;
  let busy = false;
  let retry = false;

  const key = (): Key => {
    if (!loggedIn) return { label: LOGIN_LABEL, disabled: false, tap: () => shell.promptLogin() };
    const label = busy ? 'Sharing' : shared ? 'Shared' : retry ? 'Try again' : SHARE_LABEL;
    return { label, disabled: busy || shared, tap: () => void send() };
  };
  const render = () => ui.setShare(hasStats && (share || !loggedIn) ? key() : null);

  async function send(): Promise<void> {
    if (!share || shared || busy) return;
    busy = true;
    render();
    const outcome: CommentOutcome = await shell.shareAsComment(share);
    busy = false;
    retry = false;
    if (outcome === 'ok' || outcome === 'already') shared = true;
    else if (outcome === 'login') shell.promptLogin();
    else if (outcome === 'error') retry = true;
    render();
  }

  const setStats = (s: Stats) => {
    hasStats = true;
    ui.setStats(crowdOf(s, loggedIn, narrow()));
    render();
  };

  // A finished day reopens on its result; the server's numbers for it come with /api/init.
  void ui.ready.then(() => {
    const back = ui.restored();
    if (back) {
      share = back.share;
      if (shell.init?.stats) setStats(shell.init.stats);
    }
  });

  shell.onFinish((f: Finish) => {
    if (f.share) share = f.share;
    if (f.stats) setStats(f.stats);
  });
}
