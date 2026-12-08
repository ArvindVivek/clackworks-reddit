/* Clackworks: rules and daily machines.
 * Pure functions only: no page, no clock, no unseeded dice.
 *
 * The machine is a triangle of flippers. Row r holds r + 1 flippers. A marble enters at the top flipper and meets
 * one flipper in every row. A flipper sends the marble the way it leans (0 = left, 1 = right) and then tips over
 * for the next marble. Under the last row sit rows + 1 cups. Each marble has a cup of its own.
 *
 * The marbles drop one at a time, in order. Before each drop the player may tip any loose flipper (a pinned one
 * has a bolt and cannot be tipped). A marble that reaches its own cup stays there, and the flippers it passed stay
 * as it tipped them. A marble that lands in any other cup goes back to the rail, and the flippers go back to the
 * setting it was dropped from. Every marble must get home. The score is the number of flips the player made:
 * fewer is better. A day has three levels, by the number of marbles: 3, 4 or 5.
 *
 * Every daily machine is checked by listing every way the day can go: each one can be finished, no way of getting
 * the marbles home can run into a dead end, and the fewest flips (the par) is exact.
 */
var Clack = (function () {
  'use strict';

  var DAYS = 30;
  var CAP = 40;                          // the largest score that is reported: more flips than that count as 40
  var NEAR = 3;                          // up to this many flips over par is two pips
  // The levels, by marbles. loose is how many flippers the player may tip. minPar and maxPar bound the fewest flips a
  // machine of the level may need, so that no level is trivial or a chore. look: the machine must need look-ahead, that is,
  // playing each marble the cheapest way for that marble alone must cost more flips than par (Easy teaches the rule and does not).
  var LEVELS = [
    { marbles: 3, name: 'Easy', rows: 3, loose: 4, minPar: 2, maxPar: 4, look: false },
    { marbles: 4, name: 'Medium', rows: 4, loose: 7, minPar: 4, maxPar: 8, look: true },
    { marbles: 5, name: 'Hard', rows: 4, loose: 8, minPar: 5, maxPar: 10, look: true }
  ];
  var DEFAULT_MARBLES = 4;
  var HEADLINES = ['Clean run', 'Close one', 'Home safe', 'Got there'];

  // ---------------------------------------------------------------- seeded numbers
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedFor(a, b) {
    var h = Math.imul((a | 0) + 0x9E3779B9, 0x85EBCA6B);
    h ^= h >>> 15;
    h = Math.imul(h ^ ((b | 0) + 0x27D4EB2F), 0x2C1B3C6D);
    h ^= h >>> 13;
    h = Math.imul(h, 0x297A2D39);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function shuffled(list, rnd) {
    var a = list.slice();
    for (var n = a.length - 1; n > 0; n--) {
      var k = Math.floor(rnd() * (n + 1)), t = a[n];
      a[n] = a[k]; a[k] = t;
    }
    return a;
  }
  function range(n) { var a = []; for (var k = 0; k < n; k++) a.push(k); return a; }
  function byNumber(a, b) { return a - b; }
  function bitsSet(m) { var n = 0; while (m) { n += m & 1; m >>= 1; } return n; }

  function freezeDeep(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) { freezeDeep(o[k]); });
    }
    return o;
  }

  // ---------------------------------------------------------------- days and levels
  function clampDay(x) {
    var n = Number(x);
    if (n !== n) return 1;                 // not a number
    if (n === Infinity) return DAYS;
    if (n === -Infinity) return 1;
    n = Math.floor(n);
    return n < 1 ? 1 : n > DAYS ? DAYS : n;
  }
  // A level is told by its number of marbles. Anything else is the middle level.
  function levelOf(marbles) {
    for (var k = 0; k < LEVELS.length; k++) if (LEVELS[k].marbles === Number(marbles)) return LEVELS[k];
    return levelOf(DEFAULT_MARBLES);
  }

  // ---------------------------------------------------------------- the machine
  function flipperIndex(r, i) { return r * (r + 1) / 2 + i; }
  function flipperCount(rows) { return rows * (rows + 1) / 2; }

  // One marble through the machine. leans[p] is the lean of flipper p as the marble finds it.
  //   cup    where it lands          road[r]  the way it went at row r (0 left, 1 right)
  //   stops  the flipper it met in each row          end  the leans after it has passed
  function dropOne(rows, leans) {
    var st = leans.slice(), road = [], stops = [], i = 0, r, p, d;
    for (r = 0; r < rows; r++) {
      p = flipperIndex(r, i); d = st[p] ? 1 : 0;
      stops.push(p); road.push(d);
      st[p] = d ? 0 : 1;                   // the flipper tips over
      i += d;
    }
    return { cup: i, road: road, stops: stops, end: st };
  }
  function leansKey(leans) { return leans.join(''); }

  // The same march on bit masks, for the exhaustive searches: bit p of a mask is the lean of flipper p.
  function dropMask(rows, mask) {
    var i = 0, r, p;
    for (r = 0; r < rows; r++) {
      p = r * (r + 1) / 2 + i;
      if ((mask >> p) & 1) i++;
      mask ^= 1 << p;
    }
    return { cup: i, mask: mask };
  }
  function maskOf(leans) { var m = 0; leans.forEach(function (v, p) { if (v) m |= 1 << p; }); return m; }
  function leansOf(mask, count) { var a = []; for (var p = 0; p < count; p++) a.push((mask >> p) & 1); return a; }

  // Every way to play the day, from the machine as dealt: before each marble, tip any loose flippers; the marble must
  // reach its own cup. Returns
  //   par    the fewest flips that bring every marble home, or -1 when none can
  //   dead   how many reachable setups (with the marbles before them home) leave the next marble no way home
  //   plan   one way home in that many flips: { type: 'flip', flipper } and { type: 'drop' } in order
  function search(rows, marbles, loose, start, targets) {
    var P = flipperCount(rows), looseMask = 0, assigns = [], layers = [], cur, k, a, dead = 0;
    loose.forEach(function (p) { looseMask |= 1 << p; });
    var pinned = ((1 << P) - 1) & ~looseMask;
    for (a = 0; a < (1 << loose.length); a++) {
      var v = 0;
      loose.forEach(function (p, j) { if ((a >> j) & 1) v |= 1 << p; });
      assigns.push(v);
    }
    cur = {}; cur[start] = { cost: 0, from: -1, set: 0 };
    for (k = 0; k < marbles; k++) {
      var next = {};
      layers.push(cur);
      Object.keys(cur).forEach(function (key) {
        var mask = +key, cost = cur[key].cost, any = false;
        assigns.forEach(function (set) {
          var m2 = (mask & pinned) | set, run = dropMask(rows, m2);
          if (run.cup !== targets[k]) return;
          any = true;
          var c2 = cost + bitsSet(mask ^ m2);
          if (!next[run.mask] || next[run.mask].cost > c2) next[run.mask] = { cost: c2, from: mask, set: m2 };
        });
        if (!any) dead++;
      });
      cur = next;
    }
    var best = -1, bestKey = null;
    Object.keys(cur).forEach(function (key) { if (best < 0 || cur[key].cost < best) { best = cur[key].cost; bestKey = key; } });
    if (best < 0) return { par: -1, dead: dead, plan: [] };
    // walk back from the best end to the start, then list the flips of each marble's turn
    var turns = [], key2 = bestKey, layer;
    for (k = marbles - 1; k >= 0; k--) {
      layer = k + 1 < marbles ? layers[k + 1] : cur;
      var node = layer[key2];
      turns.unshift({ before: node.from, set: node.set });
      key2 = String(node.from);
    }
    var plan = [];
    turns.forEach(function (t) {
      for (var p = 0; p < P; p++) if (((t.before ^ t.set) >> p) & 1) plan.push({ type: 'flip', flipper: p });
      plan.push({ type: 'drop' });
    });
    return { par: best, dead: dead, plan: plan };
  }

  // The cheapest-per-marble line: before each marble, take the way home that costs the fewest flips from where the machine
  // stands, whatever it does to the marbles after it. When several ways tie, the best of them is taken, so this is the least
  // that a player who never looks ahead can hope to pay. Returns that total, or -1 when the line gets stuck.
  function greedy(rows, marbles, loose, start, targets) {
    var P = flipperCount(rows), looseMask = 0, assigns = [], cur = {}, k, a;
    loose.forEach(function (p) { looseMask |= 1 << p; });
    var pinned = ((1 << P) - 1) & ~looseMask;
    for (a = 0; a < (1 << loose.length); a++) {
      var v = 0;
      loose.forEach(function (p, j) { if ((a >> j) & 1) v |= 1 << p; });
      assigns.push(v);
    }
    cur[start] = 0;
    for (k = 0; k < marbles; k++) {
      var next = {};
      Object.keys(cur).forEach(function (key) {
        var mask = +key, cost = cur[key], least = 99, ends = [];
        assigns.forEach(function (set) {
          var m2 = (mask & pinned) | set, run = dropMask(rows, m2), c = bitsSet(mask ^ m2);
          if (run.cup !== targets[k]) return;
          if (c < least) { least = c; ends = [run.mask]; } else if (c === least) ends.push(run.mask);
        });
        ends.forEach(function (end) { if (next[end] === undefined || next[end] > cost + least) next[end] = cost + least; });
      });
      cur = next;
    }
    var best = -1;
    Object.keys(cur).forEach(function (key) { if (best < 0 || cur[key] < best) best = cur[key]; });
    return best;
  }

  // ---------------------------------------------------------------- daily machines
  function looseShapeOk(loose, flippers) {
    var rowsUsed = {};
    loose.forEach(function (p) { rowsUsed[flippers[p].r] = true; });
    return Object.keys(rowsUsed).length >= 2;      // never all in one row
  }

  var puzzleCache = {};
  // The machine of a day at a level. Tried in order, seed after seed, until one is kept: its first marble does not
  // arrive home as dealt, every way of getting the marbles home can be finished (no dead end), and its par is
  // within the level's range.
  function buildPuzzle(day, marbles) {
    var d = clampDay(day), lv = levelOf(marbles), key = d + ':' + lv.marbles;
    if (puzzleCache[key]) return puzzleCache[key];
    var rows = lv.rows, m = lv.marbles, P = flipperCount(rows), cups = rows + 1, attempt, p, c;
    var flippers = [];
    for (var r = 0; r < rows; r++) for (var i = 0; i <= r; i++) flippers.push({ r: r, i: i, loose: false });
    for (attempt = 0; attempt < 8000; attempt++) {
      var rnd = mulberry32(seedFor(d * 16 + m, attempt));
      var targets = shuffled(range(cups), rnd).slice(0, m);
      var loose = shuffled(range(P), rnd).slice(0, lv.loose).sort(byNumber);
      if (!looseShapeOk(loose, flippers)) continue;
      var start = 0;
      for (p = 0; p < P; p++) if (rnd() < 0.5) start |= 1 << p;
      if (dropMask(rows, start).cup === targets[0]) continue;       // the first marble must need a flip
      var found = search(rows, m, loose, start, targets);
      if (found.par < lv.minPar || found.par > lv.maxPar || found.dead > 0) continue;
      var line = greedy(rows, m, loose, start, targets);
      if (lv.look ? line <= found.par : line < found.par) continue;      // look-ahead levels: the cheapest-per-marble line must miss par
      var wants = [];
      for (c = 0; c < cups; c++) wants.push(targets.indexOf(c));
      puzzleCache[key] = freezeDeep({
        day: d, practice: false, level: m, levelName: lv.name,
        rows: rows, marbles: m, cupCount: cups,
        flippers: flippers.map(function (q, k) { return { r: q.r, i: q.i, loose: loose.indexOf(k) >= 0 }; }),
        loose: loose,
        targets: targets,                // targets[b] = the cup marble b belongs in
        wants: wants,                    // wants[c] = the marble cup c is waiting for, or -1 for a spare cup
        start: leansOf(start, P),        // how the machine arrives
        par: found.par,                  // the fewest flips that bring every marble home
        greedy: line,                    // what playing each marble its cheapest way, with no look-ahead, costs at best
        plan: found.plan                 // one way to do it
      });
      return puzzleCache[key];
    }
    throw new Error('no machine found for day ' + d + ' at ' + m + ' marbles');
  }

  // The practice machine of the tutorial: two rows, two marbles, three cups, one loose flipper. Marble 1 is home as
  // dealt, and it tips the top flipper. Marble 2 then takes the other road at the top and the loose flipper sends it
  // to the spare cup, until the player tips it.
  var practiceCache = null;
  function practicePuzzle() {
    if (practiceCache) return practiceCache;
    practiceCache = freezeDeep({
      day: 0, practice: true, level: 2, levelName: 'Practice',
      rows: 2, marbles: 2, cupCount: 3,
      flippers: [{ r: 0, i: 0, loose: false }, { r: 1, i: 0, loose: false }, { r: 1, i: 1, loose: true }],
      loose: [2], targets: [0, 1], wants: [0, 1, -1],
      start: [0, 0, 1], par: 1, plan: [{ type: 'drop' }, { type: 'flip', flipper: 2 }, { type: 'drop' }]
    });
    return practiceCache;
  }

  // ---------------------------------------------------------------- the game
  function stateOf(puzzle) {
    return freezeDeep({
      day: puzzle.day,
      puzzle: puzzle,
      practice: puzzle.practice,
      leans: puzzle.start.slice(),   // the machine as it stands: what the next marble will find
      k: 0,                          // the marble on the gate: 0-based
      homes: [],                     // the cup each marble at home is in
      flips: 0,                      // flips made so far: the score
      since: 0,                      // flips made since the last drop
      tried: [],                     // settings this marble has already missed from
      history: [],                   // one run per drop: { b, ok, cup, road, stops }
      outcome: null,                 // null | 'solved'
      score: null,                   // the flips, once every marble is home (at most CAP)
      screen: 'play'                 // 'play' | 'result'
    });
  }
  function createGame(day, marbles) { return stateOf(buildPuzzle(day, marbles)); }
  function createPractice() { return stateOf(practicePuzzle()); }

  function copyWith(state, changes) {
    var next = {};
    Object.keys(state).forEach(function (k) { next[k] = state[k]; });
    Object.keys(changes).forEach(function (k) { next[k] = changes[k]; });
    return freezeDeep(next);
  }
  function triedBefore(state) { return state.tried.indexOf(leansKey(state.leans)) >= 0; }
  function onBoard(state, flipper) {
    return Number.isInteger(flipper) && flipper >= 0 && flipper < state.puzzle.flippers.length;
  }
  function canFlip(state, flipper) {
    return state.screen === 'play' && state.outcome === null && onBoard(state, flipper) && state.puzzle.flippers[flipper].loose;
  }
  function canDrop(state) { return state.screen === 'play' && state.outcome === null && !triedBefore(state); }

  // The words the game says. A refusal is two or three words: why not, or what to do instead.
  var WORDS = {
    pinned: 'Bolted down', tried: 'Already tried', tip: 'Tip a flipper', stray: 'Wrong cup', busy: 'Marble rolling',
    rail: 'Tap Drop', skip: 'Tap to skip', copy: 'Copy', copied: 'Copied', failed: 'Failed', home: 'All home',
    goal: 'Send each marble to its own cup.', cup: 'Home', flips: 'Flips', par: 'Par',
    pick: 'One marble at a time. Fewest flips wins.', pickCap: 'Pick a level', practice: 'Practice', today: 'Today', levels: 'Levels',
    tomorrow: 'Tomorrow'
  };
  // The tutorial's words: one sentence a step, eight words or fewer, then the last card.
  var TUTORIAL = {
    steps: ['Marbles roll the way a flipper leans.', 'Each marble tips the flippers it hits.', 'Tip the loose flipper, then drop.'],
    done: 'Fewest flips wins.', go: 'Play today'
  };
  // Why a move is turned away, or '' when it is allowed or is no move at all. A refused move costs nothing.
  function refusal(state, action) {
    if (!state || !action || state.screen !== 'play' || state.outcome !== null) return '';
    if (action.type === 'flip') return onBoard(state, action.flipper) && !state.puzzle.flippers[action.flipper].loose ? WORDS.pinned : '';
    if (action.type === 'drop') return triedBefore(state) ? (state.since === 0 ? WORDS.tip : WORDS.tried) : '';
    return '';
  }
  // What the main button says: which marble goes next, and it goes dull over a setting that has already missed.
  function mainWords(state) {
    if (state.outcome !== null) return { text: state.practice ? WORDS.home : 'Day done', dull: true };
    if (triedBefore(state)) return { text: state.since === 0 ? WORDS.tip : WORDS.tried, dull: true };
    return { text: 'Drop marble ' + (state.k + 1), dull: false };
  }

  function act(state, action) {
    if (!state || !action || typeof action.type !== 'string') return state;
    switch (action.type) {
      case 'flip':
        if (!canFlip(state, action.flipper)) return state;
        var leans = state.leans.slice();
        leans[action.flipper] = leans[action.flipper] ? 0 : 1;
        return copyWith(state, { leans: leans, flips: state.flips + 1, since: state.since + 1 });
      case 'drop':
        if (!canDrop(state)) return state;
        var run = dropOne(state.puzzle.rows, state.leans), b = state.k, ok = run.cup === state.puzzle.targets[b];
        var entry = { b: b, ok: ok, cup: run.cup, road: run.road, stops: run.stops };
        if (!ok) {
          // The marble goes back to the rail and the flippers stay as the player set them for it.
          return copyWith(state, { since: 0, tried: state.tried.concat([leansKey(state.leans)]), history: state.history.concat([entry]) });
        }
        var done = b + 1 >= state.puzzle.marbles;
        return copyWith(state, {
          leans: run.end, k: b + 1, homes: state.homes.concat([run.cup]), since: 0, tried: [],
          history: state.history.concat([entry]),
          outcome: done ? 'solved' : null,
          score: done ? Math.min(state.flips, CAP) : null,
          screen: done && !state.practice ? 'result' : 'play'
        });
      default:
        return state;
    }
  }

  function lastRun(state) { return state.history.length ? state.history[state.history.length - 1] : null; }
  // Drops that went to the wrong cup.
  function misses(state) { return state.history.filter(function (h) { return !h.ok; }).length; }

  // A whole day the way a player might take it: a look-see drop of the first marble as dealt (it misses), then the
  // fewest flips from there, marble by marble.
  function scriptedDay(day, marbles) { return [{ type: 'drop' }].concat(buildPuzzle(day, marbles).plan); }

  // ---------------------------------------------------------------- the result
  // At par is three pips. Up to NEAR flips over is two. More is one.
  function markFor(flips, par) { return flips <= par ? 3 : flips - par <= NEAR ? 2 : 1; }
  function headline(flips, par) {
    var over = flips - par;
    return over <= 0 ? HEADLINES[0] : over === 1 ? HEADLINES[1] : over <= NEAR ? HEADLINES[2] : HEADLINES[3];
  }
  function summary(state) {
    if (!state || state.score === null) return null;
    var par = state.puzzle.par, flips = state.flips;
    return { score: state.score, flips: flips, par: par, mark: markFor(flips, par), headline: headline(flips, par),
      lead: WORDS.flips, of: WORDS.par + ' ' + par };
  }
  // One line to share that gives nothing away: the level, the flips and the par.
  function copyLine(day, marbles, flips, par) {
    return 'Clackworks #' + clampDay(day) + ' ' + levelOf(marbles).name + ': ' + flips + (flips === 1 ? ' flip' : ' flips') + ', par ' + par;
  }

  return {
    DAYS: DAYS, CAP: CAP, NEAR: NEAR, LEVELS: LEVELS, DEFAULT_MARBLES: DEFAULT_MARBLES, HEADLINES: HEADLINES, WORDS: WORDS, TUTORIAL: TUTORIAL,
    mulberry32: mulberry32, seedFor: seedFor,
    clampDay: clampDay, levelOf: levelOf,
    flipperIndex: flipperIndex, flipperCount: flipperCount, dropOne: dropOne, search: search, greedy: greedy,
    buildPuzzle: buildPuzzle, practicePuzzle: practicePuzzle, createGame: createGame, createPractice: createPractice, act: act,
    canFlip: canFlip, canDrop: canDrop, triedBefore: triedBefore, lastRun: lastRun, misses: misses, refusal: refusal, mainWords: mainWords,
    scriptedDay: scriptedDay, markFor: markFor, headline: headline, summary: summary, copyLine: copyLine,
    maskOf: maskOf, leansOf: leansOf, dropMask: dropMask
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Clack;
