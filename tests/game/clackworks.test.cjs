/*
 * Clackworks game tests. Run with:  npm run test:game
 * Plain assertions, no framework. The last line printed starts PASS or FAIL.
 *
 * The ref* functions are a second, separate writing of the rules: flippers are
 * keyed by "row:slot" strings and lean 'L' or 'R'. logic.js uses index arrays
 * and 0 / 1, so the two check each other.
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
const REF = {
  names: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  rows: [3, 3, 3, 4, 4, 4, 4],
  marbles: [3, 3, 4, 4, 4, 4, 4],
  loose: [3, 3, 4, 4, 4, 5, 5],
  wrongLo: [1, 1, 2, 2, 2, 2, 3],
  wrongHi: [2, 2, 3, 3, 3, 4, 4],
  maxDrops: 6,
  failScore: 7
};

function refKeys(rows) {
  const out = [];
  for (let row = 0; row < rows; row++) for (let slot = 0; slot <= row; slot++) out.push(row + ':' + slot);
  return out;
}
// One drop: every marble in turn, top to bottom. A flipper sends the marble the
// way it leans and then leans the other way.
function refDrop(rows, marbleCount, startLean) {
  const lean = Object.assign({}, startLean), landed = [], trails = [];
  for (let b = 0; b < marbleCount; b++) {
    let slot = 0;
    const trail = [];
    for (let row = 0; row < rows; row++) {
      const key = row + ':' + slot, way = lean[key];
      trail.push({ key, way });
      lean[key] = way === 'L' ? 'R' : 'L';
      if (way === 'R') slot += 1;
    }
    landed.push(slot);
    trails.push(trail);
  }
  return { landed, trails };
}
function refLean(puzzle, leans) {
  const m = {};
  puzzle.flippers.forEach((p, k) => { m[p.r + ':' + p.i] = leans[k] ? 'R' : 'L'; });
  return m;
}
function refHome(landed, targets) { return landed.every((cup, b) => cup === targets[b]); }
// The first marble in a wrong cup, and the flipper where it left the road it
// takes in the one working setup.
function refFeedback(puzzle, leans) {
  const got = refDrop(puzzle.rows, puzzle.marbles, refLean(puzzle, leans));
  const right = refDrop(puzzle.rows, puzzle.marbles, refLean(puzzle, puzzle.solution));
  const stray = got.landed.findIndex((cup, b) => cup !== puzzle.targets[b]);
  const out = { landed: got.landed, solved: stray < 0, stray, ran: stray < 0 ? puzzle.marbles : stray + 1, ringKey: null, want: null };
  if (stray >= 0) {
    for (let row = 0; row < puzzle.rows; row++) {
      if (got.trails[stray][row].way !== right.trails[stray][row].way) {
        out.ringKey = got.trails[stray][row].key;
        out.want = right.trails[stray][row].way;
        break;
      }
    }
  }
  return out;
}
function keyOf(puzzle, index) { return index < 0 ? null : puzzle.flippers[index].r + ':' + puzzle.flippers[index].i; }
function bits(mask, n) { const a = []; for (let k = 0; k < n; k++) a.push((mask >> k) & 1); return a; }
function refLooseLeans(puzzle, mask) {
  const a = puzzle.start.slice();
  puzzle.loose.forEach((p, k) => { a[p] = (mask >> k) & 1; });
  return a;
}

// A second writing of the game around the rules: what counts, what is refused.
function refGame(puzzle) {
  return {
    leans: puzzle.start.slice(), drops: 0, tried: [], outcome: null, score: null, screen: 'play', last: null,
    flip(k) {
      if (this.screen !== 'play' || this.outcome) return false;
      if (!Number.isInteger(k) || k < 0 || k >= puzzle.flippers.length || !puzzle.flippers[k].loose) return false;
      this.leans[k] = 1 - this.leans[k];
      return true;
    },
    drop() {
      if (this.screen !== 'play' || this.outcome || this.drops >= REF.maxDrops) return false;
      const sig = this.leans.join('');
      if (this.tried.includes(sig)) return false;
      this.tried.push(sig);
      this.drops += 1;
      this.last = refFeedback(puzzle, this.leans);
      if (this.last.solved) { this.outcome = 'solved'; this.score = this.drops; this.screen = 'result'; }
      else if (this.drops === REF.maxDrops) { this.outcome = 'failed'; this.score = REF.failScore; this.screen = 'result'; }
      return true;
    }
  };
}

// small seeded generator for the tests' own random play
function lcg(seed) {
  let s = seed >>> 0;
  return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ------------------------------------------------------------------ 1. generator guarantees
section('daily machines, days 1 to 30, recomputed from scratch');
const signatures = [];
const targetsBySize = {};
const table = [];
for (let d = 1; d <= 30; d++) {
  const p = L.buildPuzzle(d), wd = (d - 1) % 7, tag = 'day ' + d + ': ';
  eq(p.day, d, tag + 'day number');
  eq(p.weekday, wd, tag + 'weekday index (day 1 is a Monday)');
  eq(p.weekdayName, REF.names[wd], tag + 'weekday name');
  eq(p.rows, REF.rows[wd], tag + 'rows for the weekday');
  eq(p.marbles, REF.marbles[wd], tag + 'marbles for the weekday');
  eq(p.cupCount, p.rows + 1, tag + 'one more cup than rows');
  eq(p.flippers.map((q) => q.r + ':' + q.i), refKeys(p.rows), tag + 'flippers fill the triangle in order');
  const looseIdx = p.flippers.map((q, k) => (q.loose ? k : -1)).filter((k) => k >= 0);
  eq(looseIdx.length, REF.loose[wd], tag + 'number of loose flippers for the weekday');
  eq(p.loose, looseIdx, tag + 'loose list matches the flags');
  check(new Set(looseIdx.map((k) => p.flippers[k].r)).size >= 2, tag + 'loose flippers span at least two rows');

  // every marble has a cup of its own, and at least one cup is spare
  eq(p.targets.length, p.marbles, tag + 'one target per marble');
  check(p.targets.every((c) => Number.isInteger(c) && c >= 0 && c <= p.rows), tag + 'targets are real cups');
  eq(new Set(p.targets).size, p.marbles, tag + 'no two marbles share a cup');
  eq(p.wants, Array.from({ length: p.rows + 1 }, (_, c) => p.targets.indexOf(c)), tag + 'cup labels match the targets');
  eq(p.wants.filter((b) => b < 0).length, p.rows + 1 - p.marbles, tag + 'the cups left over are spare');

  // exact solver: every setup of the whole board
  const P = p.flippers.length;
  let hits = 0, hitMask = -1;
  for (let m = 0; m < (1 << P); m++) {
    if (refHome(refDrop(p.rows, p.marbles, refLean(p, bits(m, P))).landed, p.targets)) { hits++; hitMask = m; }
  }
  eq(hits, 1, tag + 'exactly one setup of the whole board works');
  eq(bits(hitMask, P), p.solution, tag + 'and it is the stored solution');
  eq(L.countSolutions(p), 1, tag + 'the built-in exact count agrees');

  // exact solver: every setting of the loose flippers
  let looseHits = 0;
  for (let m = 0; m < (1 << p.loose.length); m++) {
    if (refHome(refDrop(p.rows, p.marbles, refLean(p, refLooseLeans(p, m))).landed, p.targets)) looseHits++;
  }
  eq(looseHits, 1, tag + 'the day can be solved with the loose flippers, in exactly one way');
  eq(L.countLooseSolutions(p), 1, tag + 'the built-in loose count agrees');

  // the machine arrives unsolved, and only loose flippers are off
  const off = p.start.map((v, k) => (v !== p.solution[k] ? k : -1)).filter((k) => k >= 0);
  check(off.every((k) => p.flippers[k].loose), tag + 'every pinned flipper starts on its working lean');
  eq(off.length, p.wrong, tag + 'stored count of wrong loose flippers');
  check(off.length >= REF.wrongLo[wd] && off.length <= REF.wrongHi[wd], tag + 'wrong count within the weekday range');
  check(!refHome(refDrop(p.rows, p.marbles, refLean(p, p.start)).landed, p.targets), tag + 'the day is not solved as dealt');

  // no deal that a blind tap beats: never every loose flipper wrong, never a lone wrong one at either end of the list
  check(off.length < p.loose.length, tag + 'not every loose flipper starts wrong');
  check(!(off.length === 1 && (off[0] === p.loose[0] || off[0] === p.loose[p.loose.length - 1])), tag + 'a lone wrong flipper is not the first or the last loose one');
  let offMask = 0;
  off.forEach((k) => { offMask |= 1 << p.loose.indexOf(k); });
  check(!L.blindDeal(offMask, p.loose.length), tag + 'the generator would not turn this deal down');

  // the working run uses every flipper
  const right = refDrop(p.rows, p.marbles, refLean(p, p.solution));
  const used = new Set();
  right.trails.forEach((t) => t.forEach((s) => used.add(s.key)));
  eq(used.size, P, tag + 'every flipper is used in the working run');
  eq(p.roads, right.trails.map((t) => t.map((s) => (s.way === 'R' ? 1 : 0))), tag + 'stored roads match the working run');

  // the first stray leaves its road at a loose flipper, and mending that one each time gets home
  const first = refFeedback(p, p.start);
  check(p.loose.map((k) => keyOf(p, k)).includes(first.ringKey), tag + 'the first stray leaves its road at a loose flipper');
  let cur = p.start.slice(), patient = 0;
  for (let n = 1; n <= REF.maxDrops; n++) {
    const fb = refFeedback(p, cur);
    if (fb.solved) { patient = n; break; }
    const k = p.flippers.findIndex((q) => q.r + ':' + q.i === fb.ringKey);
    if (!p.flippers[k].loose) break;
    cur[k] = 1 - cur[k];
  }
  eq(patient, off.length + 1, tag + 'mending the stray each time gets home in wrong + 1 drops');
  check(patient >= 2 && patient <= REF.maxDrops, tag + 'the patient way fits inside six drops');
  eq(p.par, patient, tag + 'stored par');
  eq(L.patientDrops(p), patient, tag + 'built-in patient count agrees');

  check(Object.isFrozen(p) && Object.isFrozen(p.flippers) && Object.isFrozen(p.start) && Object.isFrozen(p.flippers[0]), tag + 'puzzle is frozen');

  signatures.push([p.rows, p.marbles, p.targets.join(''), p.solution.join(''), p.loose.join(','), p.start.join('')].join('|'));
  const size = p.rows + 'x' + p.marbles;
  (targetsBySize[size] = targetsBySize[size] || []).push(p.targets.join(''));
  table.push({ d, wd, rows: p.rows, marbles: p.marbles, loose: p.loose.length, wrong: p.wrong, par: p.par, targets: p.targets.join(''), start: p.start.join('') });
}
eq(new Set(signatures).size, 30, 'all 30 machines differ');
Object.keys(targetsBySize).forEach((size) => {
  eq(new Set(targetsBySize[size]).size, targetsBySize[size].length, 'no target repeats among ' + size + ' days');
});
for (let d = 1; d <= 30; d++) {
  const a = table[d - 1], b = table[d % 30];
  check(a.targets !== b.targets, 'day ' + b.d + ' asks for other cups than day ' + a.d);
  check(signatures[d - 1] !== signatures[d % 30], 'day ' + b.d + ' differs from the day before');
}

section('four days held as dealt');
[[1, '1,2,5', '000110', '001111', '1,3,2'], [2, '1,2,5', '001000', '011001', '1,3,0'],
  [7, '2,3,5,7,8', '0000110001', '0010110111', '0,4,3,2'], [30, '0,1,2', '110011', '011011', '2,3,0']].forEach(([d, loose, start, sol, targets]) => {
  const p = L.buildPuzzle(d);
  eq([p.loose.join(','), p.start.join(''), p.solution.join(''), p.targets.join(',')], [loose, start, sol, targets], 'day ' + d + ' is the machine it was');
});

section('the week climbs');
for (let w = 0; w < 4; w++) {
  const week = table.slice(w * 7, w * 7 + 7);
  for (let k = 1; k < 7; k++) {
    check(week[k].rows >= week[k - 1].rows, 'week ' + (w + 1) + ': rows never shrink (' + REF.names[k] + ')');
    check(week[k].loose >= week[k - 1].loose, 'week ' + (w + 1) + ': loose flippers never drop (' + REF.names[k] + ')');
    check(week[k].marbles >= week[k - 1].marbles, 'week ' + (w + 1) + ': marbles never drop (' + REF.names[k] + ')');
  }
  check(week[6].loose > week[0].loose && week[6].rows > week[0].rows, 'week ' + (w + 1) + ': Sunday is bigger than Monday');
  check(week[6].par > week[0].par, 'week ' + (w + 1) + ': Sunday takes the patient way longer than Monday');
}
{
  const mean = (wds) => { const rows = table.filter((t) => wds.includes(t.wd)); return rows.reduce((s, t) => s + t.par, 0) / rows.length; };
  check(mean([0, 1]) < mean([3, 4]) && mean([3, 4]) < mean([5, 6]), 'patient drops rise from early week to midweek to weekend');
}

section('one-answer targets per board size');
{
  const sizes = [[3, 3], [3, 4], [4, 4]];
  sizes.forEach(([rows, marbleCount]) => {
    const P = rows * (rows + 1) / 2, seen = new Map();
    for (let m = 0; m < (1 << P); m++) {
      const lean = {};
      refKeys(rows).forEach((key, k) => { lean[key] = (m >> k) & 1 ? 'R' : 'L'; });
      const landed = refDrop(rows, marbleCount, lean).landed;
      if (new Set(landed).size !== marbleCount) continue;
      const key = landed.join(',');
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    const want = [...seen.entries()].filter((e) => e[1] === 1).map((e) => e[0]).sort();
    const got = L.oneAnswerTargets(rows, marbleCount).map((t) => t.cups.join(',')).sort();
    eq(got, want, rows + ' rows, ' + marbleCount + ' marbles: the same list of one-answer targets');
    check(want.length >= 12, rows + ' rows, ' + marbleCount + ' marbles: at least 12 such targets (' + want.length + ')');
  });
}

// ------------------------------------------------------------------ 2. determinism
section('determinism across fresh loads');
{
  const src = fs.readFileSync(path.join(GAME, 'logic.js'), 'utf8');
  const load = () => { const box = {}; vm.createContext(box); vm.runInContext(src, box); return box; };
  const a = load(), b = load();
  eq(Object.keys(a), ['Clack'], 'logic.js leaves exactly one global when loaded as a plain script');
  const dump = (api, days) => days.map((d) => JSON.stringify([api.buildPuzzle(d), api.crowd(d), api.createGame(d), api.scriptedDay(d), api.bars(d, 2), api.shared(d, null)]));
  const up = Array.from({ length: 30 }, (_, k) => k + 1), down = up.slice().reverse();
  const fromA = dump(a.Clack, up), fromB = dump(b.Clack, down).reverse(), here = dump(L, up);
  let same = true;
  for (let k = 0; k < 30; k++) if (fromA[k] !== fromB[k] || fromA[k] !== here[k]) same = false;
  check(same, 'puzzles, sample players, games and scripts are identical across loads and call orders');
  check(!/Math\.random|\bDate\b|\bdocument\b|\bwindow\b|setTimeout|setInterval|performance|require\(|console\./.test(src),
    'logic.js touches no page, clock, console or unseeded dice');
  eq(JSON.stringify(L.createGame(5)), JSON.stringify(L.createGame(5)), 'createGame twice gives equal states');
  check(!/streak/i.test(src), 'the rules keep no streak');
}

// ------------------------------------------------------------------ 3. odd day values
section('day values are coerced and clamped');
[[0, 1], [-4, 1], [1, 1], [30, 30], [31, 30], [999, 30], [3.7, 3], ['12', 12], ['12.9', 12], ['abc', 1], [null, 1],
  [undefined, 1], [NaN, 1], [Infinity, 30], [-Infinity, 1], [true, 1], [{}, 1], [[7], 7], ['', 1]].forEach(([input, want]) => {
  eq(L.createGame(input).day, want, 'createGame(' + String(JSON.stringify(input)) + ') lands on day ' + want);
});
eq(L.createGame().day, 1, 'createGame() with nothing is day 1');
eq([L.nextDayOf(1), L.nextDayOf(29), L.nextDayOf(30)], [2, 30, 1], 'the day after, and day 30 wraps to day 1');
eq([1, 2, 7, 8, 30].map((d) => L.oneByOne(d)), [true, false, false, false, false], 'only day one drops a single marble per tap');

// ------------------------------------------------------------------ 4. play against the reference
section('random play on every day, checked step by step against the reference');
{
  let solvedGames = 0, failedGames = 0, refused = 0, steps = 0;
  for (let d = 1; d <= 30; d++) {
    const p = L.buildPuzzle(d);
    for (let g = 0; g < 40; g++) {
      const rnd = lcg(d * 7919 + g * 104729 + 1);
      let s = L.createGame(d);
      const r = refGame(p);
      const keen = g % 4 === 0;           // some games tip towards the answer so both endings turn up
      for (let n = 0; n < 80 && s.outcome === null; n++) {
        const roll = rnd();
        let action, did;
        if (roll < 0.55) {
          let k = Math.floor(rnd() * (p.flippers.length + 2)) - 1;       // sometimes off the board
          if (keen && rnd() < 0.7) { const wrongNow = p.loose.filter((q) => s.leans[q] !== p.solution[q]); if (wrongNow.length) k = wrongNow[0]; }
          action = { type: 'flip', flipper: k };
          did = r.flip(k);
        } else if (roll < 0.92) {
          action = { type: 'drop' };
          did = r.drop();
        } else {
          action = { type: ['community', 'back', 'next', 'shake'][Math.floor(rnd() * 4)] };
          did = false;
        }
        const before = s;
        s = L.act(s, action);
        steps++;
        if (!did) { refused++; if (s !== before) { check(false, 'day ' + d + ' game ' + g + ': refused action ' + JSON.stringify(action) + ' changed the state'); break; } continue; }
        const ok = JSON.stringify(s.leans) === JSON.stringify(r.leans) && s.drops === r.drops && s.outcome === r.outcome &&
          s.score === r.score && s.screen === r.screen && s.history.length === r.tried.length;
        let fbOk = true;
        if (action.type === 'drop') {
          const run = L.lastRun(s);
          fbOk = JSON.stringify(run.cups) === JSON.stringify(r.last.landed) && run.solved === r.last.solved &&
            run.stray === r.last.stray && run.ran === r.last.ran && keyOf(p, run.ring) === r.last.ringKey &&
            (run.want < 0 ? null : run.want ? 'R' : 'L') === r.last.want &&
            JSON.stringify(run.ok) === JSON.stringify(r.last.landed.map((c, b) => c === p.targets[b]));
        }
        if (!ok || !fbOk) { check(false, 'day ' + d + ' game ' + g + ' step ' + n + ': state differs from the reference after ' + JSON.stringify(action)); break; }
      }
      if (s.outcome === 'solved') { solvedGames++; check(s.score === s.drops && s.score >= 1 && s.score <= 6, 'day ' + d + ' game ' + g + ': getting home scores the drops used'); }
      else if (s.outcome === 'failed') { failedGames++; check(s.score === 7 && s.drops === 6, 'day ' + d + ' game ' + g + ': running out scores 7 after six drops'); }
    }
  }
  check(solvedGames > 100 && failedGames > 100, 'random play reached both endings often (' + solvedGames + ' home, ' + failedGames + ' ran out)');
  check(refused > 500, 'random play included many refused actions (' + refused + ' of ' + steps + ')');
}

section('the patient way and the direct way, through act');
for (let d = 1; d <= 30; d++) {
  const p = L.buildPuzzle(d);
  let s = L.createGame(d);
  while (s.outcome === null) {
    s = L.act(s, { type: 'drop' });
    if (s.outcome === null) s = L.act(s, { type: 'flip', flipper: L.lastRun(s).ring });
  }
  check(s.outcome === 'solved' && s.score === p.par, 'day ' + d + ': the patient way scores par (' + p.par + ')');
  let t = L.createGame(d);
  L.solutionSteps(t).forEach((a) => { t = L.act(t, a); });
  check(t.outcome === 'solved' && t.score === 1 && t.screen === 'result', 'day ' + d + ': the listed solution gets home on drop 1');
  eq(L.solutionSteps(L.createGame(d)).filter((a) => a.type === 'flip').length, p.wrong, 'day ' + d + ': the solution tips exactly the wrong flippers');
}

// ------------------------------------------------------------------ 5. what a miss and a second try cost
section('a miss gives the setting back, and a setting already tried is refused at no cost');
for (let d = 1; d <= 30; d++) {
  const p = L.buildPuzzle(d), tag = 'day ' + d + ': ';
  let s = L.createGame(d);
  const a = p.loose[0], b = p.loose[1];
  s = L.act(s, { type: 'flip', flipper: a });
  const setting = s.leans.slice();
  let m = L.act(s, { type: 'drop' });
  if (m.outcome === null) {
    eq(m.leans, setting, tag + 'after a miss the flippers stand as the player set them');
    eq(m.history[0].leans, setting, tag + 'the drop is remembered by its setting');
    check(JSON.stringify(m.history[0].end) !== JSON.stringify(setting), tag + 'the run itself tipped flippers over');
    eq([m.drops, m.since, m.flips], [1, 0, 1], tag + 'the miss cost one drop');
    eq(L.mainWords(m), { text: 'Tip a flipper', dull: true }, tag + 'the button goes dull and says what to do');
    eq(L.refusal(m, { type: 'drop' }), 'Tip a flipper', tag + 'a second drop of the same setting says what to do');
    check(L.act(m, { type: 'drop' }) === m, tag + 'and costs nothing');
    // away and back again: still the setting already tried
    let t = L.act(L.act(m, { type: 'flip', flipper: b }), { type: 'flip', flipper: b });
    eq(t.leans, setting, tag + 'two tips of one flipper come back to the setting');
    eq([L.triedBefore(t), L.canDrop(t)], [1, false], tag + 'which is known as drop 1');
    eq(L.mainWords(t), { text: 'Already tried', dull: true }, tag + 'the button says why it will not drop');
    eq(L.refusal(t, { type: 'drop' }), 'Already tried', tag + 'and so does the refusal');
    const kept = L.act(t, { type: 'drop' });
    check(kept === t && kept.drops === 1 && kept.history.length === 1, tag + 'the refused drop cost nothing');
    // one tip away it is a new setting and the button lights again
    t = L.act(t, { type: 'flip', flipper: b });
    eq(L.mainWords(t), { text: 'Drop, 5 left', dull: false }, tag + 'a new setting lights the button with the drops left');
    eq(L.refusal(t, { type: 'drop' }), '', tag + 'and nothing refuses it');
  }
  // the drop stops at the first stray marble
  const j = L.judge(p, p.start);
  eq([j.solved, j.ran], [false, j.stray + 1], tag + 'as dealt, the drop stops at the first stray marble');
  check(j.ok.slice(0, j.stray).every(Boolean) && !j.ok[j.stray], tag + 'every marble before the stray is home');
  eq(L.mainWords(L.createGame(d)), { text: 'Drop, 6 left', dull: false }, tag + 'a fresh day offers six drops');
  const pinned = p.flippers.findIndex((q) => !q.loose);
  eq(L.refusal(L.createGame(d), { type: 'flip', flipper: pinned }), 'Bolted down', tag + 'a pinned flipper says why it will not tip');
  eq(L.refusal(L.createGame(d), { type: 'flip', flipper: a }), '', tag + 'a loose flipper has nothing to say');
}

// ------------------------------------------------------------------ 6. a full scripted day
section('a full scripted playthrough');
{
  let s = L.createGame(1);
  const p = s.puzzle;
  eq([s.day, s.screen, s.drops, s.outcome, s.score, s.flips, s.since, s.practice], [1, 'play', 0, null, null, 0, 0, false], 'a fresh game');
  eq(s.leans, p.start, 'the game opens on the starting setup');
  check(L.canDrop(s), 'drop is open at the start');
  eq(L.summary(s), null, 'no result before the day is over');

  s = L.act(s, { type: 'drop' });
  eq([s.drops, s.outcome, s.screen, s.history.length], [1, null, 'play', 1], 'first drop misses and play goes on');
  const fb = refFeedback(p, p.start);
  eq([s.history[0].stray, keyOf(p, s.history[0].ring)], [fb.stray, fb.ringKey], 'the first drop names the stray marble and where it left its road');

  const steps = L.solutionSteps(s);
  eq(steps[steps.length - 1], { type: 'drop' }, 'the solution ends with a drop');
  steps.slice(0, -1).forEach((a) => { s = L.act(s, a); });
  eq(s.leans, p.solution, 'after the tips the setup is the working one');
  eq([s.flips, s.since], [p.wrong, p.wrong], 'tips are counted, in all and since the last drop');
  s = L.act(s, { type: 'drop' });
  eq([s.drops, s.outcome, s.score, s.screen, s.since], [2, 'solved', 2, 'result', 0], 'second drop gets home: score 2, result screen');
  check(s.history[1].solved && s.history[1].ok.every(Boolean) && s.history[1].ring === -1 && s.history[1].ran === p.marbles, 'the winning run has no stray');
  eq(L.mainWords(s), { text: 'Day done', dull: true }, 'the button has nothing left to do');
  eq(L.summary(s), { score: 2, mark: 3, home: true, headline: 'Clean run', lead: 'Home on drop', drop: 2, of: 'of 6' }, 'the result of that day');

  s = L.act(s, { type: 'community' });
  eq(s.screen, 'community', 'the result leads to the shared screen');
  check(L.act(s, { type: 'back' }) === s, 'there is no way back from it');
  const done = s;
  s = L.act(s, { type: 'next' });
  eq([s.day, s.screen, s.drops, s.outcome, s.history.length], [2, 'play', 0, null, 0], 'next day: day 2, fresh');
  check(done.day === 1 && done.screen === 'community', 'the old state is untouched');

  for (let d = 1; d <= 30; d++) {
    let g = L.createGame(d);
    const script = L.scriptedDay(d);
    script.forEach((a) => { g = L.act(g, a); });
    eq([g.day, g.screen, g.drops], [d % 30 + 1, 'play', 0], 'day ' + d + ': the scripted day runs through to the next day');
    eq(script.filter((a) => a.type === 'drop').length, 2, 'day ' + d + ': the script is one miss and one drop home');
  }
}

section('running out of drops');
for (let d = 1; d <= 30; d++) {
  const p = L.buildPuzzle(d);
  let s = L.createGame(d), used = 0;
  for (let m = 0; m < (1 << p.loose.length) && used < 6; m++) {
    const want = refLooseLeans(p, m);
    if (refFeedback(p, want).solved) continue;
    p.loose.forEach((k) => { if (s.leans[k] !== want[k]) s = L.act(s, { type: 'flip', flipper: k }); });
    s = L.act(s, { type: 'drop' });
    used++;
    if (used < 6) eq([s.drops, s.outcome, s.screen, L.mainWords(s).text], [used, null, 'play', 'Tip a flipper'], 'day ' + d + ': miss ' + used + ' keeps the day open');
  }
  eq([s.drops, s.outcome, s.score, s.screen], [6, 'failed', 7, 'result'], 'day ' + d + ': six misses end the day with score 7');
  check(L.act(s, { type: 'drop' }) === s && L.act(s, { type: 'flip', flipper: p.loose[0] }) === s, 'day ' + d + ': nothing more can be played');
  eq(L.solutionSteps(s), [], 'day ' + d + ': no solution steps once the day is over');
  eq(L.summary(s), { score: 7, mark: 1, home: false, headline: 'The works won', lead: 'Out after drop', drop: 6, of: 'of 6' }, 'day ' + d + ': the result of a lost day');
  eq(L.act(L.act(s, { type: 'community' }), { type: 'next' }).day, d % 30 + 1, 'day ' + d + ': a lost day still moves on');
}

// ------------------------------------------------------------------ 7. moves that are not allowed
section('moves that are not allowed');
{
  const s = L.createGame(4), p = s.puzzle, pinned = p.flippers.findIndex((q) => !q.loose);
  check(L.act(s, { type: 'flip', flipper: pinned }) === s, 'a pinned flipper does not tip');
  [-1, 99, 1.5, '2', null, undefined].forEach((v) => check(L.act(s, { type: 'flip', flipper: v }) === s, 'a tip of flipper ' + String(v) + ' is ignored'));
  check(L.act(s, null) === s && L.act(s, {}) === s && L.act(s, { type: 'jump' }) === s && L.act(s, { type: 'back' }) === s, 'actions that do not exist are ignored');
  check(L.act(null, { type: 'drop' }) === null, 'no state, no move');
  check(L.act(s, { type: 'community' }) === s && L.act(s, { type: 'next' }) === s, 'the day cannot be left before it is over');
  check(Object.isFrozen(s) && Object.isFrozen(s.leans) && Object.isFrozen(s.history), 'a state is frozen');
  const t = L.act(s, { type: 'flip', flipper: p.loose[0] });
  check(t !== s && s.flips === 0 && s.leans[p.loose[0]] === p.start[p.loose[0]], 'a move leaves the old state alone');
  eq(L.refusal(s, { type: 'drop' }), '', 'a first drop is never refused');
  eq(L.refusal(s, { type: 'jump' }), '', 'a move that does not exist has no reason');
}

// ------------------------------------------------------------------ 8. sample players
section('sample players');
let looseCulprits = 0;
for (let d = 1; d <= 30; d++) {
  const c = L.crowd(d), p = L.buildPuzzle(d), tag = 'day ' + d + ': ', home = L.looseMask(p, p.solution);
  check(c.size >= 160 && c.size <= 240 && c.players.length === c.size, tag + 'between 160 and 240 sample players');
  eq(c.hist.reduce((a, b) => a + b, 0), c.size, tag + 'the bars add up to the players');
  eq(c.hist.slice(0, 6).reduce((a, b) => a + b, 0), c.solved, tag + 'those who got home are the first six bars');
  eq(c.fooled.reduce((a, b) => a + b, 0), c.missedFirst, tag + 'every first miss is counted at one flipper');
  check(c.culprit >= 0 && c.fooled[c.culprit] === c.culpritCount && c.culpritCount === Math.max.apply(null, c.fooled) && c.culpritCount > 0, tag + 'the culprit is the flipper most first drops strayed at');
  if (p.flippers[c.culprit].loose) looseCulprits++;
  check(c.solvedPct >= 60 && c.solvedPct <= 100, tag + 'most sample players get home (' + c.solvedPct + ' per cent)');
  check(c === L.crowd(d) && Object.isFrozen(c) && Object.isFrozen(c.players), tag + 'the crowd is made once and frozen');
  let ok = true, rings = true;
  c.players.forEach((pl) => {
    const n = pl.tries.length;
    if (pl.score < 1 || pl.score > 7 || n !== Math.min(pl.score, 6) || new Set(pl.tries).size !== n) ok = false;
    if ((pl.score <= 6) !== (pl.tries[n - 1] === home)) ok = false;
    if (pl.tries.slice(0, n - 1).indexOf(home) >= 0) ok = false;
    const first = refFeedback(p, L.looseLeans(p, pl.tries[0]));
    if (first.solved ? pl.firstRing !== -1 : keyOf(p, pl.firstRing) !== first.ringKey) rings = false;
  });
  check(ok, tag + 'every sample player dropped settings that differ, and got home only on the working one');
  check(rings, tag + 'where each first drop strayed agrees with the second writing of the rules');
}
check(looseCulprits === 30, 'the culprit is a loose flipper on every day (' + looseCulprits + ' of 30)');

section('the bars and the shared screen');
for (let d = 1; d <= 30; d++) {
  const c = L.crowd(d), tag = 'day ' + d + ': ';
  for (let score = 1; score <= 7; score++) {
    const b = L.bars(d, score);
    eq(b.bins.map((x) => x.label), ['1', '2', '3', '4', '5', '6', 'Out'], tag + 'seven bars, by drop');
    eq(b.bins.map((x) => x.count), c.hist, tag + 'the bars carry the counts');
    eq(b.bins.map((x) => x.you).indexOf(true), score - 1, tag + 'the player is on the bar for score ' + score);
    eq(b.bins.filter((x) => x.you).length, 1, tag + 'and on no other');
    eq([b.max, b.size], [Math.max.apply(null, c.hist), c.size], tag + 'the tallest bar and the size');
  }
  const cap = L.bars(d, 1).caption;
  eq(cap, c.size + ' sample players, by drop', tag + 'the caption says the players are samples');
  eq(L.shared(d, L.createGame(d)).yours, -1, tag + 'no flipper is marked as the player\'s before a drop');
  const g = L.act(L.createGame(d), { type: 'drop' }), sh = L.shared(d, g);
  eq([sh.yours, sh.culprit, sh.count, sh.size], [g.history[0].ring, c.culprit, c.culpritCount, c.size], tag + 'the shared screen names the two flippers');
  eq(sh.line, c.culpritCount + ' of ' + c.size + ' sample players slipped here first.', tag + 'the sentence');
  check(words(sh.line) <= 9 && /sample players/.test(sh.line), tag + 'the sentence is short and says sample players');
  eq(sh.thread, 'Which flipper fooled you first?', tag + 'the question for the thread');
}

// ------------------------------------------------------------------ 9. marks, headlines, the line to copy
section('marks, headlines and the line to copy');
eq([1, 2, 3, 4, 5, 6, 7].map(L.markFor), [3, 3, 2, 2, 2, 2, 1], 'home in two drops is three pips, home at all is two, out is one');
eq(L.HEADLINES.length, 7, 'a headline for each score');
eq(new Set(L.HEADLINES).size, 7, 'no headline is used twice');
check(L.HEADLINES.every((h) => words(h) <= 3), 'a headline is three words or fewer');
eq([1, 7, 0, 99].map(L.headline), ['First drop!', 'The works won', 'First drop!', 'The works won'], 'headlines at the ends');
eq(L.copyLine(2, 1), 'Clackworks #2 O Home on drop 1 of 6', 'the line for a first drop');
eq(L.copyLine(2, 2), 'Clackworks #2 xO Home on drop 2 of 6', 'the line for a second drop');
eq(L.copyLine(30, 6), 'Clackworks #30 xxxxxO Home on drop 6 of 6', 'the line for a last drop');
eq(L.copyLine(30, 7), 'Clackworks #30 xxxxxx Out of drops', 'the line for a day that ran out');
for (let score = 1; score <= 7; score++) {
  const line = L.copyLine(12, score);
  check(line.length <= 48 && /^[\x20-\x7e]+$/.test(line) && !/[01]{3}/.test(line), 'the line for score ' + score + ' is short, plain and gives no setting away');
}

// ------------------------------------------------------------------ 10. words
section('words');
{
  const W = L.WORDS, T = L.TUTORIAL;
  check(words(W.goal) <= 8 && /^[^.!?]+\.$/.test(W.goal), 'the goal line is one sentence of eight words or fewer');
  ['pinned', 'tried', 'tip', 'stray', 'busy', 'rail', 'answer'].forEach((k) => check(words(W[k]) >= 1 && words(W[k]) <= 5, 'the word for "' + k + '" is five words or fewer'));
  const mains = ['Drop, 6 left', W.tried, W.tip, W.skip, W.next, W.done, W.home];
  check(1 + 1 + words(W.goal) + Math.max.apply(null, mains.map(words)) <= 16, 'the play screen is 16 words or fewer');
  const result = 1 + 1 + Math.max.apply(null, L.HEADLINES.map(words)) + words('Out after drop') + 1 + words('of 6') + words('239 sample players, by drop') + words(W.copy) + words(W.see);
  check(result <= 24, 'the result is 24 words or fewer (' + result + ')');
  const everyone = 1 + 1 + words(L.shared(2, L.createGame(2)).line) + words(W.thread) + words(W.nextDay);
  check(everyone <= 24, 'the shared screen is 24 words or fewer (' + everyone + ')');
  eq(T.steps.length, 3, 'three tutorial steps');
  check(T.steps.every((s) => words(s) <= 8 && /^[^.!?]+\.$/.test(s)), 'each step is one sentence of eight words or fewer');
  check(T.steps.reduce((a, s) => a + words(s), 0) <= 24, 'the steps are 24 words or fewer in all');
  check(words(T.done) <= 8 && words(T.go) <= 2, 'the last card is short');
  const all = Object.keys(W).map((k) => W[k]).concat(T.steps, [T.done, T.go], L.HEADLINES);
  check(all.every((s) => /^[\x20-\x7e]+$/.test(s)), 'every word on screen is plain text');
}

// ------------------------------------------------------------------ 11. the practice machine
section('the practice machine');
{
  const p = L.practicePuzzle();
  eq([p.rows, p.marbles, p.cupCount, p.flippers.length, p.loose], [2, 2, 3, 3, [2]], 'two rows, two marbles, three cups, one loose flipper');
  eq([L.countSolutions(p), L.countLooseSolutions(p)], [1, 1], 'one setting works, and one tip finds it');
  for (let d = 1; d <= 30; d++) { const z = L.buildPuzzle(d); check(z.rows > p.rows && z.marbles > p.marbles && z.loose.length > p.loose.length, 'day ' + d + ' is larger than the practice machine'); }
  const j = L.judge(p, p.start);
  eq([j.ok, j.stray, j.cups, j.ran], [[true, false], 1, [0, 2], 2], 'as dealt marble 1 is home and marble 2 lands in the spare cup');
  check(j.roads[0][0] !== j.roads[1][0] && p.wants[2] === -1, 'marble 2 takes the other road at the top, since marble 1 tipped it');
  check(p.flippers[j.stops[1][1]].loose, 'and the loose flipper is on its road');
  let s = L.createPractice();
  eq(L.mainWords(s), { text: 'Drop, 6 left', dull: false }, 'practice offers a drop in the same words as a day');
  eq(L.refusal(s, { type: 'flip', flipper: 0 }), 'Bolted down', 'a pinned practice flipper says why');
  s = L.act(s, { type: 'drop' });
  eq([s.drops, s.outcome, s.screen], [1, null, 'play'], 'the practice miss costs nothing that ends it');
  check(L.act(s, { type: 'drop' }) === s, 'the setting already tried is refused in practice too');
  let t = s;
  for (let n = 0; n < 8; n++) { t = L.act(L.act(t, { type: 'flip', flipper: 2 }), { type: 'flip', flipper: 2 }); t = L.act(t, { type: 'drop' }); }
  eq([t.drops, t.outcome], [1, null], 'fiddling and dropping the tried setting never fails the practice');
  s = L.act(L.act(s, { type: 'flip', flipper: 2 }), { type: 'drop' });
  eq([s.drops, s.outcome, s.screen, s.practice], [2, 'solved', 'play', true], 'one tip and a drop finish it, and it stays on its own screen');
  eq(L.mainWords(s), { text: 'All home', dull: true }, 'the button says the practice is done');
  check(L.act(s, { type: 'community' }) === s && L.act(s, { type: 'next' }) === s, 'the practice leads nowhere');
}

// ------------------------------------------------------------------ 12. habits that need no thought
section('no habit earns the top mark on half the days');
{
  const flip = (g, p) => L.act(g, { type: 'flip', flipper: p }), drop = (g) => L.act(g, { type: 'drop' });
  const fresh = (g) => { for (const p of g.puzzle.loose) { const t = flip(g, p); if (!L.triedBefore(t)) return t; } return g; };
  const onRoad = (g) => { const run = L.lastRun(g); return run.stops[run.stray].filter((p) => g.puzzle.flippers[p].loose); };
  const rev = (g) => g.puzzle.loose.slice().reverse();
  const all = (g) => { let s = g; g.puzzle.loose.forEach((p) => { s = flip(s, p); }); return s; };
  // each habit: its rule, then the days it earns three pips, two pips and one, as measured
  const habits = [
    ['drop as dealt, then tip the loose ones in turn', [0, 3, 27], (g) => { if (g.drops === 0) return drop(g); const k = g.drops - 1, lo = g.puzzle.loose; return k < lo.length ? drop(flip(g, lo[k])) : g; }],
    ['the same from the last one', [0, 11, 19], (g) => { if (g.drops === 0) return drop(g); const k = g.drops - 1, lo = rev(g); return k < lo.length ? drop(flip(g, lo[k])) : g; }],
    ['tip the loose ones in turn, no look first', [2, 1, 27], (g) => { const k = g.drops, lo = g.puzzle.loose; return k < lo.length ? drop(flip(g, lo[k])) : g; }],
    ['the same from the last one, no look first', [6, 5, 19], (g) => { const k = g.drops, lo = rev(g); return k < lo.length ? drop(flip(g, lo[k])) : g; }],
    ['one at a time, each put back', [2, 0, 28], (g) => { const k = g.drops, lo = g.puzzle.loose; let s = g; if (k > 0 && k - 1 < lo.length) s = flip(s, lo[k - 1]); return k < lo.length ? drop(flip(s, lo[k])) : g; }],
    ['drop as dealt, then one at a time, each put back', [0, 2, 28], (g) => { if (g.drops === 0) return drop(g); const k = g.drops - 1, lo = g.puzzle.loose; let s = g; if (k > 0 && k - 1 < lo.length) s = flip(s, lo[k - 1]); return k < lo.length ? drop(flip(s, lo[k])) : g; }],
    ['every setting in turn, one tip apart', [2, 12, 16], (g) => { const k = g.drops + 1, lo = g.puzzle.loose, bit = Math.log2(k & -k); return bit < lo.length ? drop(flip(g, lo[bit])) : g; }],
    ['tip every loose one, then one back at a time', [9, 2, 19], (g) => { const lo = g.puzzle.loose; if (g.drops === 0) return drop(all(g)); const k = g.drops - 1; return k < lo.length ? drop(flip(g, lo[k])) : g; }],
    ['tip every loose one, then each back singly', [9, 8, 13], (g) => { const lo = g.puzzle.loose; if (g.drops === 0) return drop(all(g)); const k = g.drops - 1; let s = g; if (k > 0 && k - 1 < lo.length) s = flip(s, lo[k - 1]); return k < lo.length ? drop(flip(s, lo[k])) : g; }],
    ['after a miss, tip the first loose flipper on the stray road', [1, 8, 21], (g) => { if (g.drops === 0) return drop(g); const on = onRoad(g); let s = on.length ? flip(g, on[0]) : g; if (L.triedBefore(s)) s = fresh(g); return drop(s); }],
    ['after a miss, tip the last loose flipper on the stray road', [2, 19, 9], (g) => { if (g.drops === 0) return drop(g); const on = onRoad(g); let s = on.length ? flip(g, on[on.length - 1]) : g; if (L.triedBefore(s)) s = fresh(g); return drop(s); }],
    ['after a miss, tip every loose flipper on the stray road', [1, 19, 10], (g) => { if (g.drops === 0) return drop(g); let s = g; onRoad(g).forEach((p) => { s = flip(s, p); }); if (L.triedBefore(s)) s = fresh(g); return drop(s); }]
  ];
  let best = 0;
  habits.forEach(([name, measured, habit]) => {
    const got = [0, 0, 0];
    for (let d = 1; d <= 30; d++) {
      let g = L.createGame(d), n = 0;
      while (g.outcome === null && n++ < 40) { const before = g; g = habit(g); if (g === before) break; }
      got[3 - L.markFor(g.outcome === 'solved' ? g.score : 7)]++;
    }
    best = Math.max(best, got[0]);
    check(got[0] < 15, name + ': three pips on ' + got[0] + ' of 30 days');
    eq(got, measured, name + ': the days at three pips, two and one');
  });
  eq(best, 9, 'the best of these habits earns three pips on nine days of thirty');
  let bare = 0;
  for (let d = 1; d <= 30; d++) if (!onRoad(drop(L.createGame(d))).length) bare++;
  eq(bare, 0, 'the first stray road always has a loose flipper on it');
}

// ------------------------------------------------------------------ 13. the words fit where they are drawn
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
    for (let d = 0; d <= 30; d++) {
      const lay = A.layout(w, d ? L.buildPuzzle(d) : L.practicePuzzle());
      [W.pinned, W.tried, W.tip, W.stray, W.busy, W.rail, W.answer].forEach((s) => check(sn.width(s, w === 320 ? 18 : 20) <= lay.plate.w - 8, '"' + s + '" fits the plate on day ' + d + at));
    }
    ['Drop, 6 left', W.tried, W.tip, W.skip, W.next, W.done, W.home, W.nextDay].forEach((s) => check(cm.width(up(s), 22) <= plank - 2 * (10 + 12 + 4), '"' + s + '" fits the plank between its pegs' + at));
    check(cm.width(up(W.see), w === 320 ? 20 : 22) <= plank - 98 - 2 * ((w === 320 ? 6 : 10) + 12 + 4), '"' + W.see + '" fits beside Copy' + at);
    [W.copy, W.copied, W.failed].forEach((s) => check(cm.width(up(s), 20) <= 88 - 8, '"' + s + '" fits the small plank' + at));
    check(cm.width('Clackworks', w === 320 ? 22 : 24) + 8 + cm.width('#30', 20) <= w - 116, 'the name and the day fit between the knobs' + at);
    if (w === 390) check(sn.width(W.goal, 24) <= label - 12, 'the goal line fits one line at 24 px' + at);
    else check(linesOf(sn, W.goal, 22, label - 12) === 2 && sn.width('Send each marble', 22) <= label - 12 && sn.width('to its own cup.', 22) <= label - 12, 'the goal line takes two lines at 22 px' + at);
    L.HEADLINES.forEach((h, k) => check(cm.width(up(h), 28) + (k < 2 ? 2 * (24 + 8) : 0) <= label - 12, 'the headline "' + h + '" fits its band' + at));
    check(['Home on', 'Out after', 'drop', 'of 6'].every((s) => sn.width(s, 22) <= 92) && 92 * 2 + 88 + 16 <= label && cm.width('6', 56) <= 60, 'the score row fits' + at);
    const col = (label - 16) / 7;
    check(cm.width('Out', 18) <= col - 4 && sn.width('You', 18) + 8 <= col, 'the bar labels fit their columns' + at);
    for (let d = 1; d <= 30; d++) {
      const b = L.bars(d, 1), sh = L.shared(d, L.createGame(d));
      check(sn.width(b.caption, 20) <= label - 16 && b.bins.every((x) => sn.width(String(x.count), 20) <= col), 'the bars of day ' + d + ' fit' + at);
      check(linesOf(sn, sh.line, 20, label - 16) <= 2, 'the shared sentence of day ' + d + ' fits two lines' + at);
    }
    check(sn.width(W.thread, 20) <= label - 8, 'the question for the thread fits one line' + at);
    T.steps.concat([T.done]).forEach((s) => check(linesOf(sn, s, 20, label - 24) <= 2, '"' + s + '" fits two lines' + at));
    check(cm.width(up(T.go), 24) <= 220 - 24 && cm.width('SKIP', 20) <= 84 - 24 && cm.width('NEXT', 20) <= 84 - 24, 'the tutorial buttons fit' + at);
  });
}

// ------------------------------------------------------------------ 14. where things sit
section('the machine sits inside its box, with targets a thumb can hit');
[320, 390].forEach((w) => {
  const small = w === 320;
  for (let d = 0; d <= 30; d++) {
    const z = d ? L.buildPuzzle(d) : L.practicePuzzle(), lay = A.layout(w, z), tag = (d ? 'day ' + d : 'practice') + ' at ' + w + ': ', R = lay.R;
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
    // a whole drop of the working setting: every marble stays in the box and ends in its own cup, in under four seconds
    const run = L.judge(z, z.solution), tl = A.timeline(lay, run, 0, z.marbles, { pace: A.pace(z, d > 0 && L.oneByOne(d)) });
    check(tl.ms >= 600 && tl.ms <= 3600, tag + 'a whole drop takes ' + Math.round(tl.ms) + ' ms');
    eq([tl.events.filter((e) => e.type === 'tip').length, tl.events.filter((e) => e.type === 'cup').length], [z.rows * z.marbles, z.marbles], tag + 'a tip for every flipper met and a cup for every marble');
    check(tl.events.every((e, k) => !k || e.t >= tl.events[k - 1].t), tag + 'the events are in order of time');
    let inside = true, last = run.leans.slice();
    for (let t = 0; t <= tl.ms; t += 20) tl.marbles.forEach((m) => { const p = A.marbleAt(m, t); if (p.x < R - 1 || p.x > lay.bw - R + 1 || p.y < lay.top + R - 1 || p.y > lay.bh - R) inside = false; });
    check(inside, tag + 'no marble leaves the box');
    tl.events.forEach((e) => { if (e.type === 'tip') last[e.p] = e.lean; });
    eq(last, run.end, tag + 'the tips shown leave the flippers as the rules do');
    check(tl.marbles.every((m) => { const p = A.marbleAt(m, tl.ms + 1), c = lay.cups[run.cups[m.b]]; return p.x === c.x && p.y === c.y && m.ok; }), tag + 'every marble ends in its cup');
    const slow = !d || L.oneByOne(d), step = A.pace(z, slow), one = A.timeline(lay, run, 0, 1, { pace: step });
    const tipMs = 1000 * parseFloat((/\.flip \.arm \{[^}]*transition: rotate ([\d.]+)s/.exec(fs.readFileSync(path.join(GAME, 'style.css'), 'utf8')) || [0, 9])[1]);
    // each flip can be followed: a flipper has finished tipping before the marble meets the next, and a marble sent alone is not hurried
    check(210 * step >= tipMs, tag + 'a flipper has tipped before the marble meets the next');
    if (slow) check(one.ms >= 750, tag + 'a marble sent alone takes its time');
    check(one.marbles.length === 1 && one.ms < 1200, tag + 'one marble alone takes about a second');
    if (d) {
      const mini = A.layout(w, z, { h: 268, rail: 6 });
      check(mini.bh === 268 && mini.flippers.every((f) => f.box.y >= 0 && f.x - mini.len / 2 >= 0 && f.x + mini.len / 2 <= mini.bw) && mini.cups.every((c) => c.tag.y + c.tag.h <= 268), tag + 'the small machine of the shared screen fits');
      // the player's tag there, whichever flipper it belongs to: inside the picture, and at most brushing the end of a plank
      const most = L.shared(d, null).culprit, ring = Math.round(mini.S * 0.47), tw = Math.ceil(sn.width('You', 18)) + 8;
      z.flippers.forEach((q, y) => {
        const at = y === most ? A.spot(mini, z.start, mini.flippers[y], ring, ring, tw, 22, []) : A.spot(mini, z.start, mini.flippers[y], 30, 28, tw, 22, []);
        check(at.x >= 0 && at.x + at.w <= mini.bw && at.y >= 0 && at.y + at.h <= mini.bh, tag + 'the tag for flipper ' + y + ' is inside the small machine');
        check(at.cost <= 4, tag + 'the tag for flipper ' + y + ' rests on no plank, cup or number (' + at.cost + ')');
        if (y !== most) {
          // away from the ring a line ties the tag to its flipper: it is short, and it passes over no other flipper's knob
          const a = mini.flippers[y], bx = at.x + at.w / 2, by = at.y + at.h / 2, len2 = (bx - a.x) ** 2 + (by - a.y) ** 2;
          const clear = mini.flippers.every((o, i) => {
            if (i === y) return true;
            const t = Math.max(0, Math.min(1, ((o.x - a.x) * (bx - a.x) + (o.y - a.y) * (by - a.y)) / len2));
            return Math.hypot(o.x - a.x - t * (bx - a.x), o.y - a.y - t * (by - a.y)) >= 14;
          });
          check(len2 >= 15 * 15 && len2 <= 46 * 46 && clear, tag + 'the line from the tag to flipper ' + y + ' is short and crosses no other knob (' + Math.round(Math.sqrt(len2)) + ')');
        }
      });
    }
  }
});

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
