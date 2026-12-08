// Everything about Clackworks' promo video: the words, the sounds, the music and the scripted play.
// capture.ts and tools/make-video.mjs are generic (copied from the stud-swap repo); this file is the game's own.
//
// The play is real: the day's own machine (day 1, today's post), the look-see drop that misses, the flips of the
// shortest way home, one marble at a time. Every sound lands on a change the game made: the sound of a marble
// tipping a flipper is placed at the moment that flipper really turned on screen, not at a guessed time.
import type { Helpers, VideoConfig } from './capture.ts';

const DAY = 1;
const MEDIUM = 4;
const HARD = 5;

type Act = { type: 'drop' } | { type: 'flip'; flipper: number };
type Plan = { acts: Act[]; par: number; greedy: number };
type Rec = [number, 'flip' | 'in', number | string, number?];

export const config: VideoConfig = {
  slug: 'clackworks',
  name: 'Clackworks',
  pitch: 'One marble at a time. Fewest flips wins.',
  sub: 'r/clackworks_daily_dev',
  user: 'u/Individual-Job-9355',
  postTitle: 'Clackworks #1: one marble at a time',
  postUrl: 'https://www.reddit.com/r/clackworks_daily_dev/comments/1yfqdgb',
  gameUrl: '/index.html#tut=0',
  // the title and closing cards show the game live, from a demo address that keeps and reports nothing
  cardUrl: '/index.html#tut=0&demo=play',
  ready: '.level',
  accent: '#C9452E',
  glow: '201, 69, 46',
  outroLine: 'New puzzle every day on Reddit',
  outroBy: 'Built on Devvit',
  // The first player of the day, as the server really answers: no one else has finished, so no invented numbers.
  api: { username: 'Individual-Job-9355', day: DAY, stats: { players: 1, markCounts: { 1: 0, 2: 0, 3: 1 }, beatPct: 0, streak: 1 } },
  soundsFile: 'public/game/sounds.js',
  // The game's own clips. Marble sounds are placed from what the game did (see beats), so they carry no delay.
  sfx: {
    tap: { files: ['tap1', 'tap2'], volume: 0.9 },
    press: { files: ['button'], volume: 0.9 },
    hit: { files: ['hit1', 'hit2', 'hit3'], volume: 0.75 },
    right: { files: ['right'], volume: 0.95 },
    wrong: { files: ['wrong'], volume: 0.8 },
    win: { files: ['win'], volume: 0.9, delay: 0.14 },
    comment: { files: ['button'], volume: 0.8 },
  },
  sfxCredit:
    'The game\'s own recorded wood sounds: rubberduck 80 CC0 RPG SFX, 75 CC0 breaking / falling / hit SFX and 100 CC0 SFX #2, Wuzzy wooden dice on wooden table, bart 68 Workshop Sounds (all CC0, from OpenGameArt).',
  music: { bpm: 100, root: 0, seed: 11, mood: 'clockwork' },
  youtube: {
    title: 'Clackworks: a daily wooden marble puzzle on Reddit (Devvit)',
    description:
      'Drop numbered marbles one at a time and tip the loose flippers between drops so every marble lands in its own cup. Fewest flips wins. A new board every day at three levels.\nPlay it in the post: https://www.reddit.com/r/clackworks_daily_dev/comments/1yfqdgb\nBuilt on Devvit for the Reddit Game of the Day hackathon.',
    tags: ['Clackworks', 'Devvit', 'Reddit', 'puzzle game', 'daily puzzle', 'marble puzzle', 'web game', 'hackathon'],
  },

  async beats(h: Helpers) {
    const planFor = (n: number) =>
      h.game.evaluate(
        ([d, m]) => {
          const L = (window as unknown as { Clack: { scriptedDay(d: number, n: number): Act[]; buildPuzzle(d: number, n: number): { par: number; greedy: number } } }).Clack;
          const p = L.buildPuzzle(d as number, m as number);
          return { acts: L.scriptedDay(d as number, m as number), par: p.par, greedy: p.greedy };
        },
        [DAY, n],
      ) as Promise<Plan>;
    const medium = await planFor(MEDIUM);
    const hard = await planFor(HARD);

    // What the game does, recorded in the game itself with the same clock the capture uses: every flipper that turns,
    // and every marble that reaches a cup (a tick when it is home, a cross when it is not).
    await h.game.evaluate(() => {
      const w = window as unknown as { __rec: unknown[] };
      w.__rec = [];
      // only a change of state counts: the game sets a badge again to the value it has, and that is not a marble landing
      const seen: Record<number, string> = {};
      new MutationObserver((ms) =>
        ms.forEach((mu) => {
          const el = mu.target as HTMLElement;
          if (el.classList.contains('flip')) w.__rec.push([Date.now() / 1000, 'flip', Number(el.getAttribute('data-p'))]);
          else if (mu.attributeName === 'data-in') {
            const marbles = Array.from(document.querySelectorAll('.marble:not(.ghost)')), k = marbles.indexOf(el), v = el.getAttribute('data-in') ?? '';
            if ((seen[k] ?? '') === v) return;
            seen[k] = v;
            w.__rec.push([Date.now() / 1000, 'in', v, k]);
          }
        }),
      ).observe(document.getElementById('frame')!, { subtree: true, attributes: true, attributeFilter: ['class', 'data-in'] });
    });
    const takeRec = () =>
      h.game.evaluate(() => {
        const w = window as unknown as { __rec: unknown[] };
        return w.__rec.splice(0);
      }) as Promise<Rec[]>;

    const flipper = (p: number) => h.inGame(`.flip[data-p="${p}"]`);
    const main = () => h.inGame('#main');
    const CLIMB = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // the game's own steps for a run of marbles home

    /** One drop with a real tap. Returns when the marble has landed and the game has settled (or, for the last marble, won). */
    const drop = async (last = false) => {
      await takeRec(); // whatever the taps before it changed is not part of the roll
      const pressed = Date.now() / 1000;
      await h.tap(main(), 'press');
      let landed: Rec | undefined;
      let rec: Rec[] = [];
      for (let i = 0; i < 200 && !landed; i++) {
        await h.wait(50);
        rec = rec.concat(await takeRec());
        landed = rec.find((r) => r[1] === 'in' && (r[2] === 'tick' || r[2] === 'cross'));
      }
      if (!landed) throw new Error('the marble never landed');
      // each flipper that turned on the way down is a hit; the flippers that go back after a miss are not
      for (const r of rec) if (r[1] === 'flip' && r[0] >= pressed && r[0] <= landed[0]) h.logAt('hit', r[0]);
      const ok = landed[2] === 'tick';
      h.logAt(ok ? 'right' : 'wrong', landed[0], { semi: ok ? (CLIMB[Math.min(Number(landed[3]), CLIMB.length - 1)] ?? 0) : 0 });
      if (last) {
        h.logAt('win', landed[0]);
        return;
      }
      await h.game.waitForFunction(() => !document.getElementById('mainlabel')!.textContent!.includes('skip'), null, { timeout: 9000 });
      await h.wait(250);
    };
    /** Plays the acts of a plan from `from` up to (not including) `to`, one tap each. */
    const play = async (plan: Plan, from: number, to: number, last = false) => {
      for (let i = from; i < to; i++) {
        const a = plan.acts[i]!;
        if (a.type === 'flip') {
          await h.tap(flipper(a.flipper));
          await h.wait(400);
        } else await drop(last && i === plan.acts.length - 1);
      }
    };

    // 1. the title card: the name, the pitch and a large live view of the game
    h.beat('title', 2);
    await h.wait(2600);
    await h.stage('intro', false);
    await h.wait(500);

    // 2. the post slides into the feed and is tapped open
    h.beat('feed', 2.8);
    await h.stage('slideIn');
    await h.wait(800);
    await h.caption('A new puzzle every day');
    await h.wait(1900);
    await h.tap(h.page.locator('#go'));
    await h.stage('openApp');
    await h.wait(800);

    // 3. how to play, with the real moves: the look-see drop misses and goes back, two flips, then the first marble home
    // the levels screen, held with Medium marked and the caption fully in, before the tap
    h.beat('pick', 1.3);
    await h.caption('Pick a level to start');
    await h.wait(2000);
    await h.tap(h.inGame(`.level[data-level="${MEDIUM}"]`));
    h.beat('how', 2);
    await h.wait(600);
    await h.caption('Drop one marble at a time');
    await h.wait(400);
    await play(medium, 0, 1); // the first marble, as dealt: it lands in the wrong cup and rolls back
    await h.wait(900);
    await h.caption('Flip a flipper between drops');
    await h.wait(500);
    await play(medium, 1, 3);
    await h.wait(300);
    await h.caption('Fewest flips wins');
    await h.wait(300);
    await play(medium, 3, 4);
    await h.wait(1000);

    // 4. the rest of the day, with the flip that greedy would miss: marble 2 needs no flip, but one now saves flips later
    h.beat('plan', 2.2);
    await h.caption('Plan ahead: this flip saves later ones');
    await h.wait(1500);
    await play(medium, 4, medium.acts.length - 1);
    h.beat('play', 1.5);
    await h.caption('Last marble. Almost home');
    await h.wait(1400);
    await play(medium, medium.acts.length - 1, medium.acts.length, true);

    // 5. the win, the result and the share, with the comment appearing under a card that stays whole
    h.beat('win', 1.6);
    await h.caption(`Home in ${medium.par} flips. Par ${medium.par}`);
    await h.inGame('#result').waitFor({ state: 'visible', timeout: 10000 });
    await h.wait(700);
    h.beat('result', 2.2);
    await h.wait(2100);
    h.beat('share', 4.4);
    await h.caption('Share it as a comment');
    await h.wait(700);
    await h.tap(h.inGame('#copy'), 'press');
    await h.wait(700);
    await h.stage('comments', false);
    h.beat('comment', 1.7);       // the panel has slid in and the player's own comment has faded in
    await h.wait(2600);
    await h.stage('comments', true);
    await h.wait(900);

    // 6. a quick Hard round: the first moves, then a jump cut to the last marble and the win
    h.beat('hard', 2.2);
    await h.caption('Want more? Try Hard');
    await h.wait(600);
    await h.tap(h.inGame('#main'), 'press');
    await h.wait(600);
    await h.tap(h.inGame(`.level[data-level="${HARD}"]`));
    await h.wait(700);
    await play(hard, 0, 2); // the look-see drop and the first flip
    await h.wait(500);
    const endCut = h.cut();
    await play(hard, 2, 5);
    await h.flash(false); // inside the cut: the lag of the screencast while the game is playing
    await play(hard, 5, hard.acts.length - 1);
    endCut();
    await h.caption('Five marbles. Same rules');
    await play(hard, hard.acts.length - 1, hard.acts.length, true);
    await h.inGame('#result').waitFor({ state: 'visible', timeout: 10000 });
    await h.wait(1800);

    // 7. the closing card
    h.beat('outro', 2.8);
    await h.caption(null);
    await h.stage('outro', true);
    await h.wait(4200);
  },
};
