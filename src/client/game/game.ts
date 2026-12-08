// Clackworks' adapter to the daily shell: the scripts to load after Core, and the small Reddit
// touches drawn into the game's own end screen. Swap this file (and game.css) to port another game.
//
// The result screen has no free pixel (the bars fill it), so the Reddit touches go on the next
// screen, the shared one: a paper label with the sample players' sentence at the top and the
// thread question at the foot. Once today's finish arrives with community stats, two pieces are
// laid over those two slots, in the same paper and ink:
//   #rd-stats  over the sample sentence: "{players} played today · you did better than {beatPct}% · streak {n}"
//   #rd-share  over the thread question: a coral plank, "Share as a comment" (posts the game's own
//              line). Logged out it reads "Log in to keep your streak" and opens Reddit's login.
// With no stats (the server could not be reached) nothing is laid over and the prototype's screen stands.
import type { Stats } from '../../shared/api';
import type { CommentOutcome, CoreApi, Finish, Shell } from '../shell/types';
import './game.css';

/** Loaded in this order after /core/core.js. */
export const GAME_SCRIPTS = ['/game/sounds.js', '/game/logic.js', '/game/art.js', '/game/ui.js'];

const SHARE_LABEL = 'Share as a comment';
const LOGIN_LABEL = 'Log in to keep your streak';
const OUTCOME_LABEL: Record<CommentOutcome, string> = {
  ok: 'Shared as a comment',
  already: 'Already shared today',
  login: SHARE_LABEL,
  error: 'Could not share. Tap to retry',
};

const count = (n: number) => n.toLocaleString('en-US');

/** The one line under the board: players, how the viewer ranked, and the viewer's streak when logged in. */
export function statsLine(stats: Stats, loggedIn: boolean): string {
  const parts: string[] = [];
  if (stats.players <= 1) parts.push('You are the first to finish today');
  else {
    parts.push(`${count(stats.players)} played today`);
    if (stats.beatPct !== null) parts.push(`you did better than ${stats.beatPct}%`);
  }
  if (loggedIn) parts.push(`streak ${count(stats.streak)}`);
  return parts.join(' · ');
}

export function mountGame(shell: Shell, _core: CoreApi): void {
  const shared = document.getElementById('shared');
  if (!shared) return;
  const loggedIn = shell.username !== null;

  const panel = document.createElement('p');
  panel.id = 'rd-stats';
  panel.hidden = true;

  const share = document.createElement('button');
  share.type = 'button';
  share.id = 'rd-share';
  share.hidden = true;
  share.textContent = loggedIn ? SHARE_LABEL : LOGIN_LABEL;

  shared.append(panel, share);

  let text: string | null = null;
  const settle = (outcome: CommentOutcome) => {
    share.textContent = OUTCOME_LABEL[outcome];
    share.disabled = outcome === 'ok' || outcome === 'already';
  };
  if (loggedIn && shell.init?.commented) settle('already');

  share.addEventListener('click', () => {
    if (share.disabled) return;
    if (!loggedIn) {
      shell.promptLogin();
      return;
    }
    if (!text) return;
    share.disabled = true;
    share.textContent = 'Sharing...';
    void shell.shareAsComment(text).then((outcome) => {
      if (outcome === 'login') shell.promptLogin();
      settle(outcome);
    });
  });

  shell.onFinish((f: Finish) => {
    if (!f.stats) return;
    panel.textContent = statsLine(f.stats, loggedIn);
    panel.hidden = false;
    if (f.share) text = f.share;
    share.hidden = loggedIn && !text;
  });
}
