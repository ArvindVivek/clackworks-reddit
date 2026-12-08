/* Clackworks: checks on the rules, the words and the layout. Run with: npm run test:game
 * Plain assertions, no framework. The last line printed starts PASS or FAIL.
 * The rules are played against a second, separate writing of them (REF), over every machine: 30 days at three levels.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const GAME = path.join(ROOT, 'public', 'game');
// The repo is "type": "module", so require() would miss each file's module.exports line. Run the file as the page does, as a plain script.
function load(name) { const file = path.join(GAME, name), m = { exports: {} }; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: m, Math, console }, { filename: file }); return m.exports; }
const L = load('logic.js');

let passed = 0;
const failures = [];
function check(cond, msg) {
  if (cond) { passed++; return true; }
  failures.push(msg);
  if (failures.length <= 30) console.log('  FAIL: ' + msg);
  return false;
}
function eq(got, want, msg) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  return check(a === b, msg + ' (got ' + String(a).slice(0, 140) + ', want ' + String(b).slice(0, 140) + ')');
}
function section(name) { console.log('-- ' + name); }
function words(s) { return String(s).split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length; }

// ------------------------------------------------------------------ reference rules
// A second, separate writing of the rules: flippers are keyed "row:slot" and lean 'L' or 'R', the search is a plain
// recursion over every set of flips with a memo, and nothing is shared with logic.js but the puzzle it is given.
const REF = {
  march(rows, lean) {
    const next = Object.assign({}, lean);
    let col = 0;
    for (let r = 0; r < rows; r++) {
      const k = r + ':' + col, side = next[k];
      next[k] = side === 'L' ? 'R' : 'L';
      if (side === 'R') col++;
    }
    return { cup: col, lean: next };
  },
  start(p) {
    const lean = {};
    p.flippers.forEach((f, n) => { lean[f.r + ':' + f.i] = p.start[n] ? 'R' : 'L'; });
    return lean;
  },
  id(k, lean) { return k + ':' + Object.keys(lean).sort().map((x) => lean[x]).join(''); },
  // the fewest flips that bring every marble home, and how many reachable setups have no way on
  solve(p) {
    const keys = p.flippers.filter((f) => f.loose).map((f) => f.r + ':' + f.i), memo = new Map();
    let dead = 0;
    const go = (k, lean) => {
      if (k === p.marbles) return 0;
      const id = REF.id(k, lean);
      if (memo.has(id)) return memo.get(id);
      let best = Infinity;
      for (let sub = 0; sub < (1 << keys.length); sub++) {
        const setup = Object.assign({}, lean);
        let flips = 0;
        keys.forEach((key, j) => { if ((sub >> j) & 1) { setup[key] = setup[key] === 'L' ? 'R' : 'L'; flips++; } });
        const r = REF.march(p.rows, setup);
        if (r.cup === p.targets[k]) best = Math.min(best, flips + go(k + 1, r.lean));
      }
      if (best === Infinity) dead++;
      memo.set(id, best);
      return best;
    };
    return { par: go(0, REF.start(p)), dead };
  },
  // what a player who never looks ahead pays at best: before each marble, the cheapest way home from where the machine stands
  // (every tie followed), whatever that does to the marbles after it
  greedy(p) {
    const keys = p.flippers.filter((f) => f.loose).map((f) => f.r + ':' + f.i), memo = new Map();
    const go = (k, lean) => {
      if (k === p.marbles) return 0;
      const id = REF.id(k, lean);
      if (memo.has(id)) return memo.get(id);
      let least = Infinity, ends = [];
      for (let sub = 0; sub < (1 << keys.length); sub++) {
        const setup = Object.assign({}, lean);
        let flips = 0;
        keys.forEach((key, j) => { if ((sub >> j) & 1) { setup[key] = setup[key] === 'L' ? 'R' : 'L'; flips++; } });
        const r = REF.march(p.rows, setup);
        if (r.cup !== p.targets[k]) continue;
        if (flips < least) { least = flips; ends = [r.lean]; } else if (flips === least) ends.push(r.lean);
      }
      const best = least === Infinity ? Infinity : least + Math.min(...ends.map((e) => go(k + 1, e)));
      memo.set(id, best);
      return best;
    };
    return go(0, REF.start(p));
  },
  // the game as a plain object, to play against L.act step by step
  game(p) { return { p, lean: REF.start(p), k: 0, homes: [], flips: 0, since: 0, tried: [], outcome: null, misses: 0 }; },
  act(g, a) {
    if (g.outcome) return;
    if (a.type === 'flip') {
      const f = Number.isInteger(a.flipper) ? g.p.flippers[a.flipper] : null;
      if (!f || !f.loose) return;
      const key = f.r + ':' + f.i;
      g.lean[key] = g.lean[key] === 'L' ? 'R' : 'L';
      g.flips++; g.since++;
    } else if (a.type === 'drop') {
      const id = REF.id(0, g.lean);
      if (g.tried.indexOf(id) >= 0) return;
      const r = REF.march(g.p.rows, g.lean);
      if (r.cup === g.p.targets[g.k]) {
        g.lean = r.lean; g.homes.push(r.cup); g.k++; g.since = 0; g.tried = [];
        if (g.k === g.p.marbles) g.outcome = 'solved';
      } else { g.tried.push(id); g.since = 0; g.misses++; }
    }
  }
};
const leansOfRef = (p, lean) => p.flippers.map((f) => (lean[f.r + ':' + f.i] === 'R' ? 1 : 0));

// ------------------------------------------------------------------ 1. the daily machines
section('daily machines, 30 days at each of three levels, recomputed from scratch');
const PUZZLES = [];
L.LEVELS.forEach((lv) => {
  const seen = new Set();
  for (let d = 1; d <= 30; d++) {
    const p = L.buildPuzzle(d, lv.marbles), tag = lv.name + ' day ' + d + ': ';
    PUZZLES.push({ lv, d, p });
    seen.add(JSON.stringify([p.targets, p.loose, p.start]));
    eq([p.day, p.level, p.rows, p.marbles, p.cupCount, p.flippers.length], [d, lv.marbles, lv.rows, lv.marbles, lv.rows + 1, lv.rows * (lv.rows + 1) / 2], tag + 'the size of the machine');
    check(Object.isFrozen(p) && Object.isFrozen(p.flippers) && Object.isFrozen(p.plan), tag + 'the machine is frozen');
    check(p.targets.length === p.marbles && p.targets.every((c) => Number.isInteger(c) && c >= 0 && c <= p.rows) && new Set(p.targets).size === p.marbles, tag + 'each marble has a cup of its own');
    eq(p.wants, Array.from({ length: p.cupCount }, (_, c) => p.targets.indexOf(c)), tag + 'the cup tags are the targets turned round');
    eq(p.cupCount - p.marbles, p.wants.filter((w) => w < 0).length, tag + 'the spare cups are the ones nobody wants');
    eq(p.loose.length, lv.loose, tag + 'loose flippers');
    check(p.flippers.filter((f) => f.loose).length === lv.loose && p.loose.every((q) => p.flippers[q].loose), tag + 'the flags and the list of loose flippers agree');
    check(new Set(p.loose.map((q) => p.flippers[q].r)).size >= 2, tag + 'the loose flippers are never all in one row');
    check(p.start.length === p.flippers.length && p.start.every((v) => v === 0 || v === 1), tag + 'the machine arrives with every flipper leaning');
    const ref = REF.solve(p);
    eq(ref.par, p.par, tag + 'par is the fewest flips, found a second way');
    eq(ref.dead, 0, tag + 'no way of getting marbles home runs into a dead end');
    check(p.par >= lv.minPar && p.par <= lv.maxPar, tag + 'par ' + p.par + ' is within ' + lv.minPar + ' to ' + lv.maxPar);
    // look-ahead: at Medium and Hard, the cheapest line for each marble alone cannot reach par (found a second way)
    const greedy = REF.greedy(p);
    eq(greedy, p.greedy, tag + 'the cheapest-per-marble line, found a second way');
    if (lv.look) check(greedy > p.par, tag + 'needs look-ahead: the cheapest-per-marble line costs ' + greedy + ', par is ' + p.par);
    else check(greedy >= p.par, tag + 'the cheapest-per-marble line is never under par');
    check(REF.march(p.rows, REF.start(p)).cup !== p.targets[0], tag + 'the first marble is not home as dealt');
    // the way home in the puzzle is a way home, in exactly par flips
    let g = L.createGame(d, lv.marbles);
    L.scriptedDay(d, lv.marbles).forEach((a) => { g = L.act(g, a); });
    check(g.outcome === 'solved' && g.flips === p.par && g.score === p.par && g.screen === 'result', tag + 'the scripted day ends home in par flips');
    eq(L.misses(g), 1, tag + 'the scripted day has the one look-see miss');
  }
  check(seen.size >= 20, lv.name + ': at least 20 of the 30 days differ (' + seen.size + ')');
});
{
  const pars = {};
  L.LEVELS.forEach((lv) => { pars[lv.name] = PUZZLES.filter((x) => x.lv === lv).map((x) => x.p.par); });
  L.LEVELS.forEach((lv) => check(new Set(pars[lv.name]).size >= 3, lv.name + ': pars take at least three values (' + Array.from(new Set(pars[lv.name])).sort().join(',') + ')'));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  check(mean(pars.Easy) < mean(pars.Medium) && mean(pars.Medium) < mean(pars.Hard), 'the levels climb: mean pars ' + L.LEVELS.map((lv) => mean(pars[lv.name]).toFixed(1)).join(' < '));
}

// ------------------------------------------------------------------ 2. determinism
section('determinism across fresh loads');
{
  const src = fs.readFileSync(path.join(GAME, 'logic.js'), 'utf8');
  const load2 = () => { const box = {}; vm.createContext(box); vm.runInContext(src, box); return box; };
  const a = load2(), b = load2();
  const dump = (api, days) => days.map((d) => L.LEVELS.map((lv) => JSON.stringify([api.Clack.buildPuzzle(d, lv.marbles), api.Clack.createGame(d, lv.marbles), api.Clack.scriptedDay(d, lv.marbles)])));
  const fwd = dump(a, Array.from({ length: 30 }, (_, i) => i + 1)), back = dump(b, Array.from({ length: 30 }, (_, i) => 30 - i)).reverse();
  check(JSON.stringify(fwd) === JSON.stringify(back), 'puzzles, games and scripts are identical across loads and call orders');
  check(L.buildPuzzle(5, 4) === L.buildPuzzle(5, 4), 'a machine is made once');
}

// ------------------------------------------------------------------ 3. odd values
section('day and level values are coerced and clamped');
{
  eq([L.clampDay(0), L.clampDay(-4), L.clampDay(31), L.clampDay(2.9), L.clampDay('7'), L.clampDay(NaN), L.clampDay(undefined), L.clampDay(Infinity), L.clampDay(-Infinity)], [1, 1, 30, 2, 7, 1, 1, 30, 1], 'days are clamped to 1 to 30');
  eq([L.levelOf(3).name, L.levelOf('5').name, L.levelOf(4).name, L.levelOf(9).name, L.levelOf(undefined).name], ['Easy', 'Hard', 'Medium', 'Medium', 'Medium'], 'a level is told by its marbles, and anything else is Medium');
  check(L.buildPuzzle(999, 9) === L.buildPuzzle(30, 4), 'an odd day at an odd level is day 30 at Medium');
  eq(L.DEFAULT_MARBLES, 4, 'Medium is the default');
}

// ------------------------------------------------------------------ 4. play against the reference
section('random play on every machine, checked step by step against the reference');
{
  const rnd = L.mulberry32(20261208);
  const pick = (n) => Math.floor(rnd() * n);
  let steps = 0, finished = 0, refused = 0;
  PUZZLES.forEach(({ lv, d, p }) => {
    for (let run = 0; run < 6; run++) {
      let g = L.createGame(d, lv.marbles);
      const ref = REF.game(p), tag = lv.name + ' day ' + d + ' play ' + run + ': ';
      const plan = L.scriptedDay(d, lv.marbles);
      for (let n = 0; n < 120 && g.outcome === null; n++) {
        let a;
        const roll = rnd();
        if (roll < 0.55) a = { type: 'flip', flipper: roll < 0.5 ? p.loose[pick(p.loose.length)] : pick(p.flippers.length) };
        else if (roll < 0.9) a = { type: 'drop' };
        else if (roll < 0.95) a = { type: 'flip', flipper: [-1, 99, 1.5, '3', null][pick(5)] };
        else a = { type: ['shake', 'next', 'community'][pick(3)] };
        // from time to time the player follows the way home, so that the days are finished as well as stalled
        if (run % 2 && n % 7 === 6 && plan.length) a = plan.shift();
        const before = g, why = L.refusal(g, a);
        g = L.act(g, a);
        REF.act(ref, a);
        steps++;
        if (g === before) { refused++; if (!(a.type === 'flip' || a.type === 'drop')) check(why === '', tag + 'no word for a move that is none'); }
        eq([g.leans, g.k, g.flips, g.homes, g.since, g.outcome], [leansOfRef(p, ref.lean), ref.k, ref.flips, ref.homes, ref.since, ref.outcome], tag + 'step ' + n + ' ' + JSON.stringify(a) + ' agrees with the reference');
        eq(L.misses(g), ref.misses, tag + 'misses agree');
        check(g.k <= p.marbles && g.homes.length === g.k && g.history.length === g.k + L.misses(g), tag + 'the bookkeeping holds');
      }
      if (g.outcome) finished++;
    }
  });
  check(finished > 40 && refused > 200 && steps > 5000, 'the walk covers finished days and refused moves (' + finished + ' days finished, ' + refused + ' refused, ' + steps + ' steps)');
}

// ------------------------------------------------------------------ 5. what a flip, a miss and a second try do
section('a flip costs one, a miss gives the setting back, a setting already tried is refused at no cost');
{
  const p = L.buildPuzzle(3, 4), loose = p.loose, pinned = p.flippers.findIndex((f) => !f.loose);
  let g = L.createGame(3, 4);
  eq([g.leans, g.k, g.flips, g.homes, g.outcome, g.score, g.screen], [p.start, 0, 0, [], null, null, 'play'], 'a day opens as dealt');
  eq(L.mainWords(g), { text: 'Drop marble 1', dull: false }, 'the button names the marble to drop');
  // a bolted flipper cannot be tipped, and says so
  check(L.act(g, { type: 'flip', flipper: pinned }) === g && L.refusal(g, { type: 'flip', flipper: pinned }) === L.WORDS.pinned, 'a bolted flipper is refused with a word');
  check(L.act(g, { type: 'flip', flipper: -1 }) === g && L.act(g, { type: 'flip', flipper: p.flippers.length }) === g, 'a flipper that is not there is refused');
  // the look-see drop: it misses, the marble goes back, the flippers stay as the player had them, and it costs nothing
  const a1 = L.act(g, { type: 'drop' });
  check(a1 !== g && a1.k === 0 && a1.flips === 0 && JSON.stringify(a1.leans) === JSON.stringify(p.start) && a1.history.length === 1 && !a1.history[0].ok && L.misses(a1) === 1, 'a marble that misses goes back and the setting stays');
  eq([L.mainWords(a1), L.refusal(a1, { type: 'drop' })], [{ text: L.WORDS.tip, dull: true }, L.WORDS.tip], 'the same setting again is refused until a flipper is tipped');
  check(L.act(a1, { type: 'drop' }) === a1 && L.canDrop(a1) === false, 'a second drop of the same setting changes nothing');
  // tip one, and the setting is new
  const a2 = L.act(a1, { type: 'flip', flipper: loose[0] });
  check(a2.flips === 1 && a2.since === 1 && a2.leans[loose[0]] !== p.start[loose[0]], 'a flip is counted and shown');
  // tip it back: the old setting is still known to have missed
  const a3 = L.act(a2, { type: 'flip', flipper: loose[0] });
  eq([a3.flips, L.refusal(a3, { type: 'drop' }), L.mainWords(a3).text], [2, L.WORDS.tried, L.WORDS.tried], 'tipping back costs a flip and the old setting is still refused');
  // the way home from here: every marble in turn
  let h = L.createGame(3, 4);
  const marbleAt = [];
  L.scriptedDay(3, 4).forEach((a) => { const before = h.k; h = L.act(h, a); if (h.k > before) marbleAt.push(h.history[h.history.length - 1].cup); });
  eq(marbleAt, p.targets, 'each marble reached its own cup, in order');
  eq(h.homes, p.targets, 'the cups are recorded');
  check(h.outcome === 'solved' && h.screen === 'result' && h.flips === p.par && h.score === p.par, 'the last marble home ends the day with the flips as the score');
  check(L.act(h, { type: 'flip', flipper: loose[0] }) === h && L.act(h, { type: 'drop' }) === h, 'a finished day takes no more moves');
  // flippers a marble passed stay as it tipped them: the machine after marble 1 is not the machine before it
  let m1 = L.createGame(3, 4);
  L.scriptedDay(3, 4).some((a) => { m1 = L.act(m1, a); return m1.k === 1; });
  check(m1.k === 1 && JSON.stringify(m1.leans) !== JSON.stringify(p.start), 'the machine has moved on after a marble is home');
}

// ------------------------------------------------------------------ 6. a full scripted day at every level
section('a full scripted playthrough, with the result');
{
  L.LEVELS.forEach((lv) => {
    const d = 7, p = L.buildPuzzle(d, lv.marbles);
    let g = L.createGame(d, lv.marbles);
    const acts = L.scriptedDay(d, lv.marbles), flipsMade = acts.filter((a) => a.type === 'flip').length, dropsMade = acts.filter((a) => a.type === 'drop').length;
    eq([flipsMade, dropsMade], [p.par, lv.marbles + 1], lv.name + ': the script flips par times and drops each marble once, plus the look-see');
    acts.forEach((a) => { g = L.act(g, a); });
    const s = L.summary(g);
    eq([s.flips, s.par, s.mark, s.headline, s.lead, s.of, s.score], [p.par, p.par, 3, 'Clean run', 'Flips', 'Par ' + p.par, p.par], lv.name + ': the result at par');
    eq(L.copyLine(d, lv.marbles, s.flips, s.par), 'Clackworks #7 ' + lv.name + ': ' + p.par + ' flips, par ' + p.par, lv.name + ': the line to copy');
  });
  eq(L.summary(L.createGame(1, 3)), null, 'a day not yet over has no result');
  const marks = [[0, 3, 'Clean run'], [1, 2, 'Close one'], [2, 2, 'Home safe'], [3, 2, 'Home safe'], [4, 1, 'Got there'], [30, 1, 'Got there']];
  marks.forEach(([over, mark, head]) => { eq([L.markFor(5 + over, 5), L.headline(5 + over, 5)], [mark, head], over + ' flips over par is ' + mark + ' pips, "' + head + '"'); });
  eq([L.markFor(2, 5), L.headline(2, 5)], [3, 'Clean run'], 'under par (it cannot be done) is still three pips');
  eq([L.copyLine(3, 4, 1, 1), L.copyLine(40, 5, 12, 9), L.copyLine(0, 3, 4, 3)], ['Clackworks #3 Medium: 1 flip, par 1', 'Clackworks #30 Hard: 12 flips, par 9', 'Clackworks #1 Easy: 4 flips, par 3'], 'the line to copy: the day, the level, the flips and the par');
  check(!/[0-9]+ ?[0-9]+/.test(L.copyLine(3, 4, 6, 5).replace(/#\d+|\d+ flips?|par \d+/g, '')) && L.copyLine(3, 4, 6, 5).split(' ').length <= 8, 'the line to copy gives no cup, no road and no setting away');
  // a day that takes very many flips is reported at the cap, and shows the real number
  let long = L.createGame(3, 4);
  const acts = L.scriptedDay(3, 4);
  acts.forEach((a, i) => {
    if (i === acts.length - 1) for (let n = 0; n < 50; n++) long = L.act(long, { type: 'flip', flipper: long.puzzle.loose[0] });
    long = L.act(long, a);
  });
  eq([long.outcome, long.flips, long.score, L.CAP, L.summary(long).flips, L.summary(long).mark], ['solved', long.puzzle.par + 50, 40, 40, long.puzzle.par + 50, 1], 'fifty extra flips are 40 to the server and 1 pip');
}

// ------------------------------------------------------------------ 7. moves that are not allowed
section('moves that are not allowed');
{
  const g = L.createGame(4, 4);
  const stays = (a) => L.act(g, a) === g;
  check(stays(null) && stays(undefined) && stays({}) && stays({ type: 7 }) && stays({ type: 'fly' }) && stays({ type: 'community' }) && stays({ type: 'next' }), 'moves that do not exist change nothing');
  check(L.act(null, { type: 'drop' }) === null && L.refusal(null, { type: 'drop' }) === '' && L.refusal(g, null) === '' && L.refusal(g, { type: 'shake' }) === '', 'no state, no move, no word');
  const p = L.practicePuzzle();
  let q = L.createPractice();
  eq([q.practice, q.puzzle.day, q.puzzle.levelName], [true, 0, 'Practice'], 'the practice has a day of its own');
  check(L.refusal(q, { type: 'flip', flipper: 0 }) === L.WORDS.pinned && L.refusal(q, { type: 'flip', flipper: 2 }) === '', 'the practice: two flippers are bolted and one is loose');
}

// ------------------------------------------------------------------ 8. the words
section('words');
{
  const W = L.WORDS, T = L.TUTORIAL;
  const all = Object.keys(W).map((k) => W[k]).concat(T.steps, [T.done, T.go], L.HEADLINES);
  check(all.every((s) => !/[–—‘’“”…]/.test(s)), 'no long dash, curly quote or ellipsis in a word');
  check([W.pinned, W.tried, W.tip, W.stray, W.busy, W.rail].every((s) => words(s) <= 3), 'a refusal is three words or fewer');
  check(T.steps.every((s) => words(s) <= 8) && words(T.done) <= 8, 'a step of the tutorial is eight words or fewer');
  eq(words(T.steps.join(' ')) + words(T.done), 7 + 7 + 6 + 3, 'the tutorial is 23 words');
  eq(W.goal, 'Send each marble to its own cup.', 'the goal line');
  check(words(W.pick) <= 8, 'the line over the levels is eight words or fewer');
  eq([L.mainWords(L.createGame(2, 3)).text, L.mainWords(L.createGame(2, 5)).text], ['Drop marble 1', 'Drop marble 1'], 'the button names the first marble');
  // every flipper, tag and word on the first screen of a day
  const first = 1 + 1 + words(W.goal) + words('Drop marble 1') + words('Flips 0');
  check(first <= 16, 'the first screen of a level is 16 words or fewer (' + first + ')');
  const picker = 1 + 1 + words(W.pick) + words(W.pickCap) + 3 * (1 + 2) + words(W.practice);
  check(picker <= 30, 'the level picker is 30 words or fewer (' + picker + ')');
  const result = 1 + 1 + Math.max.apply(null, L.HEADLINES.map(words)) + words('Flips') + 1 + words('Par 14') + 3 + words('You\'re one of the first to play today') + 1 + words(W.levels);
  check(result <= 24, 'the result is 24 words or fewer (' + result + ')');
}

// ------------------------------------------------------------------ 9. the practice machine
section('the practice machine');
{
  let s = L.createPractice();
  const p = s.puzzle;
  eq([p.rows, p.marbles, p.cupCount, p.loose, p.targets, p.wants, p.par], [2, 2, 3, [2], [0, 1], [0, 1, -1], 1], 'two rows, two marbles, three cups, one loose flipper');
  // marble 1 is home as dealt and tips the top flipper
  s = L.act(s, { type: 'drop' });
  eq([s.k, s.homes, s.flips, s.leans, s.outcome], [1, [0], 0, [1, 1, 1], null], 'marble 1 rolls home and tips what it met');
  // marble 2 takes the other road and ends in the spare cup
  s = L.act(s, { type: 'drop' });
  eq([s.k, L.lastRun(s).cup, L.lastRun(s).ok, L.misses(s)], [1, 2, false, 1], 'marble 2 goes to the spare cup, and goes back');
  eq(L.act(s, { type: 'drop' }), s, 'the same setting is refused');
  s = L.act(L.act(s, { type: 'flip', flipper: 2 }), { type: 'drop' });
  eq([s.outcome, s.flips, s.homes, s.screen], ['solved', 1, [0, 1], 'play'], 'one flip sends both home, and the practice stays on its own screen');
}

// ------------------------------------------------------------------ 10. habits that need no thought
section('no habit earns the top mark');
{
  // tip every loose flipper before every drop; and never tip anything. Neither is par on any machine of any level.
  const everyLoose = (d, n) => {
    let g = L.createGame(d, n);
    for (let step = 0; step < 300 && !g.outcome; step++) {
      g.puzzle.loose.forEach((q) => { g = L.act(g, { type: 'flip', flipper: q }); });
      const was = g;
      g = L.act(g, { type: 'drop' });
      if (g === was) g = L.act(g, { type: 'flip', flipper: g.puzzle.loose[0] });
    }
    return g;
  };
  const noFlips = (d, n) => { let g = L.createGame(d, n); for (let i = 0; i < 12; i++) g = L.act(g, { type: 'drop' }); return g; };
  let top = 0, solved = 0, bare = 0;
  L.LEVELS.forEach((lv) => {
    for (let d = 1; d <= 30; d++) {
      const a = everyLoose(d, lv.marbles), b = noFlips(d, lv.marbles);
      if (a.outcome) { solved++; if (L.markFor(a.flips, a.puzzle.par) === 3) top++; }
      if (b.outcome) bare++;
    }
  });
  eq([top, bare], [0, 0], 'neither tipping everything nor tipping nothing ever earns three pips (' + solved + ' days finished the first way)');
}

// ------------------------------------------------------------------ 11. no replay of marbles close together
section('no marbles run close together');
{
  const ui = fs.readFileSync(path.join(GAME, 'ui.js'), 'utf8'), art = fs.readFileSync(path.join(GAME, 'art.js'), 'utf8');
  check(!/\blap\b/.test(ui + art), 'there is no lap: the end of a day does not run the marbles again, close together');
  check(!/function win[^]*?timeline\(/.test(ui), 'the win show does not run a timeline');
}

// ------------------------------------------------------------------ 12. the words fit where they are drawn
section('words fit their places at both widths');
// Reads advance widths and the x height from a TrueType file, as data.
function face(file) {
  const b = fs.readFileSync(file), n = b.readUInt16BE(4), t = {};
  for (let i = 0; i < n; i++) { const o = 12 + i * 16; t[b.toString('latin1', o, o + 4)] = { off: b.readUInt32BE(o + 8) }; }
  const upm = b.readUInt16BE(t.head.off + 18), nh = b.readUInt16BE(t.hhea.off + 34);
  const adv = (g) => b.readUInt16BE(t.hmtx.off + 4 * Math.min(g, nh - 1));
  const os2 = t['OS/2'].off, xh = b.readUInt16BE(os2) >= 2 ? b.readInt16BE(os2 + 86) : 0;
  const cm = t.cmap.off, nt = b.readUInt16BE(cm + 2); let sub = 0;
  for (let i = 0; i < nt; i++) { const o = cm + 4 + i * 8, p = b.readUInt16BE(o), e = b.readUInt16BE(o + 2), so = cm + b.readUInt32BE(o + 4); if (b.readUInt16BE(so) === 4 && (p === 3 || p === 0)) { sub = so; if (p === 3 && e === 1) break; } }
  const segX2 = b.readUInt16BE(sub + 6), ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
  function glyph(c) {
    for (let i = 0; i < segX2; i += 2) {
      if (c > b.readUInt16BE(ends + i)) continue;
      const start = b.readUInt16BE(starts + i);
      if (c < start) return 0;
      const ro = b.readUInt16BE(ranges + i), d = b.readInt16BE(deltas + i);
      if (!ro) return (c + d) & 0xFFFF;
      const g = b.readUInt16BE(ranges + i + ro + 2 * (c - start));
      return g ? (g + d) & 0xFFFF : 0;
    }
    return 0;
  }
  return { upm, xh, width(text, px) { let w = 0; for (const ch of text) w += adv(glyph(ch.codePointAt(0))); return w * px / upm; } };
}
// How many lines a sentence takes in a box, broken at spaces.
function linesOf(f, text, px, width) {
  let n = 1, line = '';
  text.split(' ').forEach((w) => { const next = line ? line + ' ' + w : w; if (f.width(next, px) <= width) line = next; else { n++; line = w; } });
  return n;
}
const A = load('art.js');
const FONTS = path.join(ROOT, 'public', 'assets', 'fonts');
const cm = face(path.join(FONTS, 'chelsea-market', 'chelseamarket-regular.ttf')), sn = face(path.join(FONTS, 'sniglet', 'sniglet-regular.ttf'));
{
  const W = L.WORDS, T = L.TUTORIAL, up = (s) => s.toUpperCase();
  check(sn.xh / sn.upm * 18 >= 8 && cm.xh / cm.upm * 18 >= 8, 'lower-case letters are 8 px tall at the smallest size used');
  [320, 390].forEach((w) => {
    const at = ' at ' + w, label = w - 24, plank = w - 28;       // a paper label and the plank row, less their margins
    const small = w === 320, keyW = small ? 138 : (plank - 10) / 2, mainW = small ? plank - 10 - 138 : (plank - 10) / 2;
    PUZZLES.forEach(({ lv, d, p }) => {
      const lay = A.layout(w, p);
      [W.pinned, W.tried, W.tip, W.stray, W.busy, W.rail].forEach((s) => check(sn.width(s, small ? 18 : 20) <= lay.plate.w - 8, '"' + s + '" fits the plate at ' + lv.name + ' day ' + d + at));
      check(sn.width('Flips 40', small ? 18 : 20) <= lay.plate.w - 8, 'the flip count fits its label at ' + lv.name + ' day ' + d + at);
    });
    {
      const lay = A.layout(w, L.practicePuzzle());
      [W.pinned, W.tried, W.tip, W.stray, W.busy, W.rail].forEach((s) => check(sn.width(s, small ? 18 : 20) <= lay.plate.w - 8, '"' + s + '" fits the plate of the practice' + at));
    }
    [W.home, 'Day done', W.practice, W.today].forEach((s) => check(cm.width(up(s), 22) <= plank - 2 * (10 + 12 + 4), '"' + s + '" fits the plank between its pegs' + at));
    // in play, Drop sits beside the small Levels plank (88 px wide, 10 px between), in 18 px at 320 wide
    ['Drop marble 5', W.tried, W.tip, W.skip].forEach((s) => check(cm.width(up(s), small ? 18 : 22) <= plank - 10 - 88 - 2 * ((small ? 6 : 10) + 12 + 4), '"' + s + '" fits beside Levels' + at));
    check(cm.width(up(W.levels), 20) <= 88 - 8, '"' + W.levels + '" fits the small plank' + at);
    // beside the key: Levels, and Practice or Today on the levels screen (which has no key)
    check(cm.width(up(W.levels), small ? 20 : 22) <= mainW - 2 * ((small ? 6 : 10) + 12 + 4), '"' + W.levels + '" fits beside the key' + at);
    [W.copy, W.copied, W.failed].forEach((s) => check(cm.width(up(s), 20) <= 88 - 8, '"' + s + '" fits the small plank' + at));
    ['Share as a comment', 'Sharing', 'Shared', 'Try again', 'Log in'].forEach((s) => check(linesOf(cm, up(s), 18, keyW - 20) <= 2 && cm.width(up('COMMENT'), 18) <= keyW - 20, '"' + s + '" fits the key in two lines' + at));
    check(cm.width('Clackworks', small ? 22 : 24) + 8 + cm.width('#30', 20) <= w - 116, 'the name and the day fit between the knobs' + at);
    check(cm.width('Clackworks', small ? 20 : 24) + 8 + cm.width('Practice', 18) <= w - 116, 'the name and the word Practice fit between the knobs' + at);
    if (w === 390) check(cm.width('Clackworks', 24) + 8 + cm.width('#9 · Practice', 18) <= w - 116, 'the name and "#9 · Practice" fit between the knobs' + at);
    if (w === 390) check(sn.width(W.goal, 24) <= label - 12, 'the goal line fits one line at 24 px' + at);
    else check(linesOf(sn, W.goal, 22, label - 12) === 2 && sn.width('Send each marble', 22) <= label - 12 && sn.width('to its own cup.', 22) <= label - 12, 'the goal line takes two lines at 22 px' + at);
    check(linesOf(sn, W.pick, 20, label - 20) <= 2, 'the line over the levels fits two lines' + at);
    check(cm.width(up(W.pickCap + ' to practice'), 20) <= label, 'the heading over the levels fits' + at);
    // a level card: marbles, the name and a line under it, the pips
    const dots = small ? 80 : 118, pipsW = small ? 54 : 66, card = label - 2 * 14 - dots - pipsW - 2 * 10;
    L.LEVELS.forEach((lv) => {
      check(cm.width(up(lv.name), small ? 22 : 26) <= card, 'the level name "' + lv.name + '" fits its card' + at);
      ['5 marbles', 'In play', '40 flips, par 9'].forEach((s) => check(sn.width(s, 18) <= card, '"' + s + '" fits under the level name' + at));
    });
    L.HEADLINES.forEach((h, k) => check(cm.width(up(h), 28) + (k < 2 ? 2 * (24 + 8) : 0) <= label - 12, 'the headline "' + h + '" fits its band' + at));
    check(['Flips', 'Par 40'].every((s) => sn.width(s, 22) <= 92) && 92 * 2 + 88 + 16 <= label && cm.width('40', 56) <= 84, 'the score row fits' + at);
    const col = (label - 16) / 3;
    check(cm.width('Near', 18) + 8 <= col && sn.width('You', 18) + 8 <= col && sn.width('9999', 20) <= col, 'the bar labels and counts fit their columns' + at);
    // the caption, two lines of 20 px under the bars: each line has to fit
    ['1,234 played today', small ? 'better than 87% · streak 400' : 'you did better than 87% · streak 400', 'Log in to keep your streak'].forEach((s) =>
      check(sn.width(s, 20) <= label - 28, 'the caption line "' + s + '" fits' + at));
    check(linesOf(sn, "You're one of the first to play today", 20, label - 28) <= 2, 'the welcome for the first players fits two lines' + at);
    T.steps.concat([T.done]).forEach((s) => check(linesOf(sn, s, 20, label - 24) <= 2, '"' + s + '" fits two lines' + at));
    check(cm.width(up(T.go), 24) <= 220 - 24 && cm.width('SKIP', 20) <= 84 - 24 && cm.width('NEXT', 20) <= 84 - 24, 'the tutorial buttons fit' + at);
  });
}

// ------------------------------------------------------------------ 13. where things sit
section('the machine sits inside its box, with targets a thumb can hit');
{
  const tipMs = 1000 * parseFloat((/\.flip \.arm \{[^}]*transition: rotate ([\d.]+)s/.exec(fs.readFileSync(path.join(GAME, 'style.css'), 'utf8')) || [0, 9])[1]);
  [320, 390].forEach((w) => {
    const small = w === 320;
    PUZZLES.map((x) => ({ p: x.p, tag: x.lv.name + ' day ' + x.d })).concat([{ p: L.practicePuzzle(), tag: 'practice' }]).forEach(({ p: z, tag: name }) => {
      const lay = A.layout(w, z), tag = name + ' at ' + w + ': ', R = lay.R;
      eq([lay.bw, lay.bh, lay.flippers.length, lay.cups.length, lay.slots.length], [w - 20, small ? 318 : 342, z.flippers.length, z.cupCount, z.marbles], tag + 'the box and its parts');
      check(lay.flippers.every((f) => f.box.w >= (small ? 40 : 48) && f.box.h >= (small ? 40 : 48)), tag + 'every flipper is a target of ' + (small ? 40 : 48) + ' px or more');
      check(lay.flippers.every((f) => f.box.x >= 0 && f.box.x + f.box.w <= lay.bw && f.box.y >= lay.top + lay.rail - 0.01 && f.box.y + f.box.h <= lay.cupTop + 0.01), tag + 'the flippers sit between the rail and the cups');
      check(lay.flippers.every((f, i) => lay.flippers.every((g, k) => k <= i || f.r !== g.r || Math.abs(f.x - g.x) >= f.box.w - 0.01)), tag + 'no two targets overlap');
      check(lay.flippers.every((f) => f.x - lay.len / 2 >= 0 && f.x + lay.len / 2 <= lay.bw), tag + 'every plank is inside');
      check(2 * R >= 32, tag + 'a marble holds a 24 px numeral');
      check(lay.cups.every((c) => c.x - c.r >= 0 && c.x + c.r <= lay.bw && c.tag.x >= 0 && c.tag.x + c.tag.w <= lay.bw && c.tag.y + c.tag.h <= lay.bh && c.tag.y >= c.y + c.r - 1 && c.tag.w >= 30 && c.tag.h >= 24), tag + 'the cups and their tags are inside');
      check(lay.S >= 2 * (R + 2) + 2 && lay.S >= 34, tag + 'cups and tags do not touch');
      check(lay.slots.every((s) => s.x - R >= 0 && s.y - R >= lay.top - 0.01 && s.y + R <= lay.top + lay.rail), tag + 'the waiting marbles are on the rail row');
      check(lay.plate.x >= lay.slots[0].x + R + 6 && lay.plate.x + lay.plate.w <= lay.bw && lay.plate.y >= lay.top && lay.plate.y + lay.plate.h <= lay.top + lay.rail + 1, tag + 'the plate rests on the free strip');
      // every drop of the way home, one marble each: it stays in the box, ends in its cup, tips what the rules tip, and is slow enough to follow
      let g = z.practice ? L.createPractice() : L.createGame(z.day, z.marbles);
      const step = A.pace(z), plan = z.practice ? z.plan : L.scriptedDay(z.day, z.marbles);
      plan.forEach((a) => {
        const before = g.leans.slice();
        g = L.act(g, a);
        if (a.type !== 'drop') return;
        const e = L.lastRun(g), j = { stops: [], roads: [], cups: [], ok: [] };
        j.stops[e.b] = e.stops; j.roads[e.b] = e.road; j.cups[e.b] = e.cup; j.ok[e.b] = e.ok;
        const tl = A.timeline(lay, j, e.b, e.b + 1, { pace: step });
        check(tl.ms >= 600 && tl.ms <= 2600, tag + 'one marble takes ' + Math.round(tl.ms) + ' ms');
        eq([tl.events.filter((x) => x.type === 'tip').length, tl.events.filter((x) => x.type === 'cup').length], [z.rows, 1], tag + 'a tip for every flipper met and one cup');
        check(tl.events.every((x, k) => !k || x.t >= tl.events[k - 1].t), tag + 'the events are in order of time');
        let inside = true;
        for (let t = 0; t <= tl.ms; t += 20) tl.marbles.forEach((m) => { const q = A.marbleAt(m, t); if (q.x < R - 1 || q.x > lay.bw - R + 1 || q.y < lay.top + R - 1 || q.y > lay.bh - R) inside = false; });
        check(inside, tag + 'no marble leaves the box');
        const after = before.slice();
        tl.events.forEach((x) => { if (x.type === 'tip') after[x.p] = x.lean; });
        const want = before.slice();
        e.stops.forEach((q) => { want[q] = want[q] ? 0 : 1; });
        eq(after, want, tag + 'the tips shown are the tips of the rules');
        const q = A.marbleAt(tl.marbles[0], tl.ms + 1), c = lay.cups[e.cup];
        check(q.x === c.x && q.y === c.y && tl.marbles[0].ok === e.ok, tag + 'the marble ends in its cup');
      });
    });
    // a flipper has finished tipping before the marble meets the next flipper, at either pace
    check(210 * A.pace(L.buildPuzzle(1, 3)) >= tipMs && 210 * A.pace(L.practicePuzzle()) >= tipMs, 'a flipper has tipped before the marble meets the next at ' + w);
  });
}

// ------------------------------------------------------------------ 15. colors
section('eight colors, and ink that can be read');
const read = (f) => fs.readFileSync(f === 'index.html' ? path.join(ROOT, 'src', 'client', 'index.html') : f === 'NOTES.md' ? path.join(ROOT, 'docs', 'CLACKWORKS-NOTES.md') : path.join(GAME, f), 'utf8');
{
  const C = A.C, own = ['style.css', 'art.js', 'ui.js', 'index.html'].map(read).join('\n');
  const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  eq(Object.keys(C).length, 8, 'the palette is eight colors');
  [['ink', 'birch'], ['ink', 'paper'], ['ink', 'shade'], ['ink', 'wall'], ['paper', 'coral'], ['paper', 'teal'], ['paper', 'walnut']].forEach(([a, b]) =>
    check(ratio(C[a], C[b]) >= 4.5, a + ' on ' + b + ' is ' + ratio(C[a], C[b]).toFixed(2) + ' to 1'));
  const hexes = Array.from(new Set((own.match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase())));
  const pal = Object.keys(C).map((k) => C[k].toUpperCase());
  check(hexes.length > 0 && hexes.every((h) => pal.indexOf(h) >= 0), 'no color outside the palette (' + hexes.filter((h) => pal.indexOf(h) < 0).join(' ') + ')');
  const tints = Array.from(new Set((own.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+/g) || []).map((s) => s.replace(/[^\d,]/g, ''))));
  check(tints.every((s) => s === '67,38,15' || s === '255,249,236'), 'every tint is the ink or the paper, thinned (' + tints.join(' ') + ')');
}

// ------------------------------------------------------------------ 16. the folder
section('the folder');
{
  const here = fs.readdirSync(GAME).sort();
  eq(here, ['art.js', 'logic.js', 'sounds.js', 'style.css', 'ui.js'], 'public/game holds these files and no others');
  const text = {};
  here.concat(['index.html', 'NOTES.md']).forEach((f) => { text[f] = read(f); });
  const page = text['index.html'], ui = text['ui.js'];
  check(/\/core\/core\.js/.test(fs.readFileSync(path.join(ROOT, 'src', 'client', 'shell', 'bridge.ts'), 'utf8')) && /\/core\/core\.css/.test(page), 'the page is on the shared script');
  check(!/kit\//.test(page + ui + text['style.css']), 'nothing of the old kit is linked');
  check(/chelsea-market\/chelseamarket-regular\.css/.test(page) && /sniglet\/sniglet-regular\.css/.test(page), 'both faces come from the assets');
  check(/data-goal/.test(page) && /data-main/.test(page) && (page.match(/data-board/g) || []).length === 2 && !/id="shared"/.test(page), 'the marks are on the page, and there is no screen of sample players');
  check(!/ on[a-z]+="/.test(page) && !/<a\b/.test(page), 'the page has no inline handler and no link');
  check(!/<script(?![^>]*\bsrc=)/.test(page), 'the page has no inline script');
  const web = new RegExp('h' + 'ttps?:|w' + 'ww\\.', 'i');
  Object.keys(text).forEach((f) => {
    if (f !== 'sounds.js') check(!web.test(text[f]), f + ' holds no web address');
    if (f !== 'sounds.js') check(!/[\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/.test(text[f]), f + ' has no long dash, curly quote or ellipsis character');
  });
  const carried = Object.keys(vm.runInNewContext(text['sounds.js'] + '; (typeof SOUNDS !== "undefined" ? SOUNDS : window.SOUNDS)', { window: {} }));
  eq(carried.slice().sort(), ['button', 'hit1', 'hit2', 'hit3', 'right', 'tap1', 'tap2', 'win', 'wrong'], 'nine sounds are carried');
  const named = Array.from(new Set((ui.match(/'(tap\d|hit\d|button|right|wrong|win|step|place|undo|lose|reveal)'/g) || []).map((s) => s.slice(1, -1))));
  check(named.every((n) => carried.indexOf(n) >= 0) && carried.every((n) => named.indexOf(n) >= 0), 'the page plays every sound carried and no other (' + named.join(' ') + ')');
  const listens = ui.match(/addEventListener\(\s*'[a-z]+'/g) || [];
  check(listens.length === 1 && /'click'$/.test(listens[0]), 'the page listens for taps and nothing else');
  check(!/localStorage|sessionStorage|fetch\(|XMLHttpRequest|setInterval/.test(ui + text['art.js'] + text['logic.js']), 'nothing is kept or fetched outside the shared script');
  const banned = new RegExp('str' + 'eak', 'i');
  ['index.html', 'ui.js', 'style.css', 'logic.js', 'art.js'].forEach((f) => check(!banned.test(text[f]), f + ' shows no run of days'));
  const notes = text['NOTES.md'];
  check(/[^\n]\n$/.test(notes), 'the notes end with one newline');
  ['Goal line', 'Tutorial script', 'Theme sheet', 'Sound table', 'Word counts', 'Smallest text', 'What the prototype fakes', 'Rules that changed'].forEach((h) => check(notes.indexOf('## ' + h) >= 0, 'the notes have the part on ' + h));
}

console.log((failures.length ? 'FAIL: ' + failures.length + ' checks failed, ' : 'PASS: ') + passed + ' checks passed');
process.exit(failures.length ? 1 : 0);
