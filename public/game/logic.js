/* Clackworks: rules and daily machines.
 * Pure functions only: no page, no clock, no unseeded dice.
 *
 * The machine is a triangle of flippers. Row r holds r + 1 flippers. A marble
 * enters at the top flipper and meets one flipper in every row. A flipper sends
 * the marble the way it leans (0 = left, 1 = right) and then tips over for the
 * next marble. Under the last row sit rows + 1 cups. Each marble has a cup of
 * its own, and one cup is spare.
 *
 * Pinned flippers (the ones with a bolt) start at a lean the player cannot
 * change. Loose flippers are the player's to set. Exactly one setting of the
 * loose flippers sends every marble home, and in fact exactly one setting of
 * ALL the flippers does.
 */
var Clack = (function () {
  'use strict';

  var DAYS = 30;
  var MAX_DROPS = 6;
  var FAIL_SCORE = 7;
  var WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  // Day 1 is a Monday. The week climbs: bigger board, more loose flippers.
  // wrongMin and wrongMax say how many loose flippers start on the wrong lean.
  // It is never all of them: see dealDay.
  var WEEK = [
    { rows: 3, marbles: 3, loose: 3, wrongMin: 1, wrongMax: 2 },
    { rows: 3, marbles: 3, loose: 3, wrongMin: 1, wrongMax: 2 },
    { rows: 3, marbles: 4, loose: 4, wrongMin: 2, wrongMax: 3 },
    { rows: 4, marbles: 4, loose: 4, wrongMin: 2, wrongMax: 3 },
    { rows: 4, marbles: 4, loose: 4, wrongMin: 2, wrongMax: 3 },
    { rows: 4, marbles: 4, loose: 5, wrongMin: 2, wrongMax: 4 },
    { rows: 4, marbles: 4, loose: 5, wrongMin: 3, wrongMax: 4 }
  ];

  var HEADLINES = ['First drop!', 'Clean run', 'Home safe', 'Got there', 'Close call', 'Last drop!', 'The works won'];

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

  // ---------------------------------------------------------------- days
  function clampDay(x) {
    var n = Number(x);
    if (n !== n) return 1;                 // not a number
    if (n === Infinity) return DAYS;
    if (n === -Infinity) return 1;
    n = Math.floor(n);
    return n < 1 ? 1 : n > DAYS ? DAYS : n;
  }
  function weekdayOf(day) { return (clampDay(day) - 1) % 7; }
  function specFor(day) {
    var wd = weekdayOf(day), s = WEEK[wd];
    return { weekday: wd, weekdayName: WEEKDAYS[wd], rows: s.rows, marbles: s.marbles, loose: s.loose,
      wrongMin: s.wrongMin, wrongMax: s.wrongMax };
  }
  function nextDayOf(day) { return clampDay(day) % DAYS + 1; }

  // ---------------------------------------------------------------- the machine
  function flipperIndex(r, i) { return r * (r + 1) / 2 + i; }
  function flipperCount(rows) { return rows * (rows + 1) / 2; }

  // Run every marble through the machine. leans[p] is the STARTING lean of flipper p.
  function simulate(rows, marbles, leans) {
    var st = leans.slice(), cups = [], roads = [], stops = [];
    for (var b = 0; b < marbles; b++) {
      var i = 0, road = [], stop = [];
      for (var r = 0; r < rows; r++) {
        var p = flipperIndex(r, i), d = st[p] ? 1 : 0;
        stop.push(p); road.push(d);
        st[p] = d ? 0 : 1;                 // the flipper tips over
        i += d;
      }
      cups.push(i); roads.push(road); stops.push(stop);
    }
    return { cups: cups, roads: roads, stops: stops, end: st };
  }

  function maskToLeans(mask, count) {
    var a = [];
    for (var k = 0; k < count; k++) a.push((mask >> k) & 1);
    return a;
  }
  function ownCups(cups) {
    for (var a = 0; a < cups.length; a++) for (var b = a + 1; b < cups.length; b++) if (cups[a] === cups[b]) return false;
    return true;
  }

  // Every setup of the board is listed. A target (one cup per marble, no cup
  // shared) is kept only when exactly one setup produces it.
  var targetCache = {};
  function oneAnswerTargets(rows, marbles) {
    var key = rows + 'x' + marbles;
    if (targetCache[key]) return targetCache[key];
    var P = flipperCount(rows), seen = {}, order = [];
    for (var m = 0; m < (1 << P); m++) {
      var leans = maskToLeans(m, P), run = simulate(rows, marbles, leans);
      if (!ownCups(run.cups)) continue;
      var k = run.cups.join(',');
      if (!seen[k]) { seen[k] = { cups: run.cups, solution: leans, count: 0 }; order.push(k); }
      seen[k].count++;
    }
    var out = [];
    order.forEach(function (k2) { if (seen[k2].count === 1) out.push({ cups: seen[k2].cups, solution: seen[k2].solution }); });
    targetCache[key] = freezeDeep(out);
    return targetCache[key];
  }

  // What one drop does, judged against the day's targets.
  //   ok[b]   marble b reached its own cup
  //   stray   the first marble in the wrong cup (-1 when none). The drop stops there: later marbles stay on the rail
  //   ran     how many marbles left the rail
  //   ring    the flipper where the stray left its right road. Shown in the practice and on the shared screen only
  //   want    the way it should have gone there (0 left, 1 right)
  function judge(puzzle, leans) {
    var run = simulate(puzzle.rows, puzzle.marbles, leans), ok = [], stray = -1, ring = -1, want = -1;
    for (var b = 0; b < puzzle.marbles; b++) {
      ok.push(run.cups[b] === puzzle.targets[b]);
      if (!ok[b] && stray < 0) stray = b;
    }
    if (stray >= 0) {
      for (var r = 0; r < puzzle.rows; r++) {
        if (run.roads[stray][r] !== puzzle.roads[stray][r]) { ring = run.stops[stray][r]; want = puzzle.roads[stray][r]; break; }
      }
    }
    return { leans: leans.slice(), cups: run.cups, roads: run.roads, stops: run.stops, end: run.end,
      ok: ok, solved: stray < 0, stray: stray, ran: stray < 0 ? puzzle.marbles : stray + 1, ring: ring, want: want };
  }

  // Exact counts, used by the generator and open to the tests.
  function countSolutions(puzzle) {
    var P = puzzle.flippers.length, n = 0;
    for (var m = 0; m < (1 << P); m++) {
      var run = simulate(puzzle.rows, puzzle.marbles, maskToLeans(m, P)), hit = true;
      for (var b = 0; b < puzzle.marbles; b++) if (run.cups[b] !== puzzle.targets[b]) { hit = false; break; }
      if (hit) n++;
    }
    return n;
  }
  function looseLeans(puzzle, mask) {
    var a = puzzle.start.slice();
    puzzle.loose.forEach(function (p, k) { a[p] = (mask >> k) & 1; });
    return a;
  }
  function looseMask(puzzle, leans) {
    var m = 0;
    puzzle.loose.forEach(function (p, k) { if (leans[p]) m |= 1 << k; });
    return m;
  }
  function countLooseSolutions(puzzle) {
    var n = 0;
    for (var m = 0; m < (1 << puzzle.loose.length); m++) if (judge(puzzle, looseLeans(puzzle, m)).solved) n++;
    return n;
  }

  // The patient way: drop, tip the flipper where the stray left its road, drop again.
  // Returns the drops it takes from the starting setup, or 0 when it gets stuck.
  function patientDrops(puzzle) {
    var cur = puzzle.start.slice();
    for (var n = 1; n <= MAX_DROPS; n++) {
      var j = judge(puzzle, cur);
      if (j.solved) return n;
      if (!puzzle.flippers[j.ring].loose) return 0;
      cur[j.ring] = cur[j.ring] ? 0 : 1;
    }
    return 0;
  }

  // ---------------------------------------------------------------- daily machines
  function looseShapeOk(loose, weekday, flippers) {
    var rowsUsed = {}, high = 0;
    loose.forEach(function (p) { rowsUsed[flippers[p].r] = true; if (flippers[p].r <= 1) high++; });
    if (Object.keys(rowsUsed).length < 2) return false;      // never all in one row
    if (weekday === 0 && loose.indexOf(0) >= 0) return false; // Monday keeps the top flipper pinned
    if (weekday >= 2 && high < 1) return false;               // from Wednesday one sits high, so changes cascade
    return true;
  }

  // A deal a player could beat without a look at the board is turned down. off is the set of loose
  // flippers that start wrong, as a mask over the loose list. Turned down: all of them wrong (tip
  // every loose flipper and drop), and a lone wrong one at either end of the list (tip the first, or
  // the last, and drop).
  function blindDeal(off, count) {
    var all = (1 << count) - 1;
    return off === all || off === 1 || off === (1 << (count - 1));
  }

  var puzzleCache = {};
  function buildPuzzle(day) {
    var d = clampDay(day);
    if (puzzleCache[d]) return puzzleCache[d];
    var spec = specFor(d), rows = spec.rows, marbles = spec.marbles, P = flipperCount(rows);
    var pool = oneAnswerTargets(rows, marbles);

    // No target repeats among days that share a board size.
    var nth = 0;
    for (var e = 1; e < d; e++) { var s = specFor(e); if (s.rows === rows && s.marbles === marbles) nth++; }
    var order = shuffled(range(pool.length), mulberry32(seedFor(rows * 16 + marbles, 0x51)));
    var pick = pool[order[nth % pool.length]];
    var solved = simulate(rows, marbles, pick.solution);

    var flippers = [];
    for (var r = 0; r < rows; r++) for (var i = 0; i <= r; i++) flippers.push({ r: r, i: i, loose: false });

    for (var attempt = 0; attempt < 500; attempt++) {
      var rnd = mulberry32(seedFor(d, attempt));
      var loose = shuffled(range(P), rnd).slice(0, spec.loose).sort(byNumber);
      if (!looseShapeOk(loose, spec.weekday, flippers)) continue;
      var wrong = spec.wrongMin + Math.floor(rnd() * (spec.wrongMax - spec.wrongMin + 1));
      var flipped = shuffled(loose, rnd).slice(0, wrong);
      var start = pick.solution.slice(), off = 0;
      flipped.forEach(function (p) { start[p] = start[p] ? 0 : 1; off |= 1 << loose.indexOf(p); });
      if (blindDeal(off, loose.length)) continue;
      var wants = [];
      for (var c = 0; c <= rows; c++) wants.push(pick.cups.indexOf(c));
      var puzzle = {
        day: d, practice: false, weekday: spec.weekday, weekdayName: spec.weekdayName,
        rows: rows, marbles: marbles, cupCount: rows + 1,
        flippers: flippers.map(function (q, k) { return { r: q.r, i: q.i, loose: loose.indexOf(k) >= 0 }; }),
        loose: loose,
        targets: pick.cups.slice(),      // targets[b] = the cup marble b belongs in
        wants: wants,                    // wants[c] = the marble cup c is waiting for, or -1 for the spare cup
        solution: pick.solution.slice(), // the one setup that works
        roads: solved.roads,             // the road each marble takes when it works
        start: start,                    // how the machine arrives
        wrong: wrong,                    // loose flippers that start on the wrong lean
        par: wrong + 1                   // drops the patient way takes
      };
      if (patientDrops(puzzle) !== puzzle.par) continue;
      puzzleCache[d] = freezeDeep(puzzle);
      return puzzleCache[d];
    }
    throw new Error('no machine found for day ' + d);
  }

  // The practice machine of the tutorial: two rows, two marbles, three cups, one loose flipper.
  // Marble 1 is home as dealt. Marble 2 takes the other road at the top, since marble 1 tipped it,
  // and the loose flipper sends it to the spare cup until the player tips it.
  var practiceCache = null;
  function practicePuzzle() {
    if (practiceCache) return practiceCache;
    var solution = [0, 0, 0];
    practiceCache = freezeDeep({
      day: 0, practice: true, weekday: -1, weekdayName: 'Practice',
      rows: 2, marbles: 2, cupCount: 3,
      flippers: [{ r: 0, i: 0, loose: false }, { r: 1, i: 0, loose: false }, { r: 1, i: 1, loose: true }],
      loose: [2], targets: [0, 1], wants: [0, 1, -1],
      solution: solution, roads: simulate(2, 2, solution).roads,
      start: [0, 0, 1], wrong: 1, par: 2
    });
    return practiceCache;
  }

  // ---------------------------------------------------------------- the game
  function stateOf(puzzle) {
    return freezeDeep({
      day: puzzle.day,
      puzzle: puzzle,
      practice: puzzle.practice,
      leans: puzzle.start.slice(),   // the player's setup: starting lean of every flipper
      drops: 0,
      flips: 0,
      since: 0,                      // flips made since the last drop
      history: [],                   // one judged run per drop
      outcome: null,                 // null | 'solved' | 'failed'
      score: null,                   // drops used, or FAIL_SCORE
      screen: 'play'                 // 'play' | 'result' | 'community'
    });
  }
  function createGame(day) { return stateOf(buildPuzzle(day)); }
  function createPractice() { return stateOf(practicePuzzle()); }

  function copyWith(state, changes) {
    var next = {};
    Object.keys(state).forEach(function (k) { next[k] = state[k]; });
    Object.keys(changes).forEach(function (k) { next[k] = changes[k]; });
    return freezeDeep(next);
  }

  function sameLeans(a, b) {
    for (var k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
    return true;
  }
  // 1-based number of the earlier drop that used this exact setup, else 0.
  function triedBefore(state) {
    for (var n = 0; n < state.history.length; n++) if (sameLeans(state.history[n].leans, state.leans)) return n + 1;
    return 0;
  }
  function onBoard(state, flipper) {
    return Number.isInteger(flipper) && flipper >= 0 && flipper < state.puzzle.flippers.length;
  }
  function canFlip(state, flipper) {
    return state.screen === 'play' && state.outcome === null && onBoard(state, flipper) && state.puzzle.flippers[flipper].loose;
  }
  function canDrop(state) {
    return state.screen === 'play' && state.outcome === null && state.drops < MAX_DROPS && triedBefore(state) === 0;
  }

  // The words the game says. A refusal is two or three words: why not, or what to do instead.
  var WORDS = {
    pinned: 'Bolted down', tried: 'Already tried', tip: 'Tip a flipper', stray: 'Wrong cup', busy: 'Marbles first',
    rail: 'Tap Drop', next: 'Next marble', skip: 'Tap to skip', see: 'See everyone', nextDay: 'Next day',
    copy: 'Copy', copied: 'Copied', failed: 'Failed', done: 'Day done', home: 'All home',
    goal: 'Send each marble to its own cup.', thread: 'Which flipper fooled you first?',
    cup: 'Home', answer: 'The answer'
  };
  // Why a move is turned away, or '' when it is allowed or is no move at all. A refused move costs nothing.
  // The tutorial's words: one sentence a step, eight words or fewer, then the last card.
  var TUTORIAL = {
    steps: ['Marbles roll the way a flipper leans.', 'Each marble flips the flipper it hits.', 'Tip loose flippers to send each marble home.'],
    done: 'Get every marble home in six drops.', go: 'Play today'
  };
  function refusal(state, action) {
    if (!state || !action || state.screen !== 'play' || state.outcome !== null) return '';
    if (action.type === 'flip') return onBoard(state, action.flipper) && !state.puzzle.flippers[action.flipper].loose ? WORDS.pinned : '';
    if (action.type === 'drop') return triedBefore(state) ? (state.since === 0 ? WORDS.tip : WORDS.tried) : '';
    return '';
  }
  // What the main button says: the drops left ride on it, and it goes dull over a setting already tried.
  function mainWords(state) {
    if (state.outcome !== null) return { text: state.practice ? WORDS.home : WORDS.done, dull: true };
    if (triedBefore(state)) return { text: state.since === 0 ? WORDS.tip : WORDS.tried, dull: true };
    return { text: 'Drop, ' + (MAX_DROPS - state.drops) + ' left', dull: false };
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
        // The run is judged from the player's setting, which is left as it was: a miss gives it back.
        var run = judge(state.puzzle, state.leans), drops = state.drops + 1;
        var done = run.solved ? 'solved' : (!state.practice && drops >= MAX_DROPS) ? 'failed' : null;
        return copyWith(state, {
          drops: drops, since: 0,
          history: state.history.concat([run]),
          outcome: done,
          score: done === 'solved' ? drops : done === 'failed' ? FAIL_SCORE : null,
          screen: done && !state.practice ? 'result' : 'play'
        });
      case 'community':
        return state.screen === 'result' ? copyWith(state, { screen: 'community' }) : state;
      case 'next':
        return state.screen === 'community' ? createGame(nextDayOf(state.day)) : state;
      default:
        return state;
    }
  }

  function lastRun(state) { return state.history.length ? state.history[state.history.length - 1] : null; }

  // Taps that finish the day from here: tip what is wrong, then drop.
  function solutionSteps(state) {
    var steps = [];
    if (state.screen !== 'play' || state.outcome !== null) return steps;
    state.puzzle.loose.forEach(function (p) {
      if (state.leans[p] !== state.puzzle.solution[p]) steps.push({ type: 'flip', flipper: p });
    });
    steps.push({ type: 'drop' });
    return steps;
  }
  // A whole day the way a player might take it: one look-see drop, the fix, the winning drop, the crowd, and on to tomorrow.
  function scriptedDay(day) {
    var g = createGame(day), steps = [{ type: 'drop' }];
    g = act(g, steps[0]);
    return steps.concat(solutionSteps(g), [{ type: 'community' }, { type: 'next' }]);
  }

  // On day one a single marble drops per tap, so each flip is seen.
  function oneByOne(day) { return clampDay(day) === 1; }

  // ---------------------------------------------------------------- the result
  // Home on the first or second drop is three pips, on the third to sixth is two, out of drops is one.
  function markFor(score) { return score <= 2 ? 3 : score <= MAX_DROPS ? 2 : 1; }
  function headline(score) { return HEADLINES[Math.max(1, Math.min(FAIL_SCORE, score)) - 1]; }
  function summary(state) {
    if (!state || state.score === null) return null;
    var home = state.outcome === 'solved';
    return { score: state.score, mark: markFor(state.score), home: home, headline: headline(state.score),
      lead: home ? 'Home on drop' : 'Out after drop', drop: state.drops, of: 'of ' + MAX_DROPS };
  }
  // One line to share that gives nothing away: a cross for each drop that missed, a ring for the one that got home.
  function copyLine(day, score) {
    var home = score <= MAX_DROPS, marks = '';
    for (var n = 1; n < (home ? score : FAIL_SCORE); n++) marks += 'x';
    return 'Clackworks #' + clampDay(day) + ' ' + marks + (home ? 'O' : '') + ' ' +
      (home ? 'Home on drop ' + score + ' of ' + MAX_DROPS : 'Out of drops');
  }

  // ---------------------------------------------------------------- sample players
  // Seeded stand-ins who each play the day through createGame and act. A stand-in reads ahead a
  // little (by skill), then after each miss mostly tips the flipper where the stray left its road,
  // and sometimes fiddles with another one too.
  function playStandIn(day, rnd) {
    var g = createGame(day), puzzle = g.puzzle, loose = puzzle.loose;
    var skill = rnd(), care = 0.45 + 0.5 * rnd();
    var tries = [], guard;
    function flip(p) { g = act(g, { type: 'flip', flipper: p }); }
    function anyLoose() { return loose[Math.floor(rnd() * loose.length)]; }
    function setLoose(mask) {
      loose.forEach(function (p, k) { if (g.leans[p] !== ((mask >> k) & 1)) flip(p); });
    }

    loose.forEach(function (p) {
      if (rnd() < skill * skill * 0.9) { if (g.leans[p] !== puzzle.solution[p]) flip(p); }
    });
    if (rnd() < 0.3) flip(anyLoose());

    while (g.outcome === null) {
      guard = 0;
      while (triedBefore(g) && guard++ < 12) flip(anyLoose());
      if (triedBefore(g)) {
        // still a setup already tried: walk to the first one that is new
        for (var m = 0; m < (1 << loose.length); m++) {
          if (tries.indexOf(m) < 0) { setLoose(m); break; }
        }
      }
      tries.push(looseMask(puzzle, g.leans));
      g = act(g, { type: 'drop' });
      if (g.outcome !== null) break;
      var run = lastRun(g);
      if (puzzle.flippers[run.ring].loose && rnd() < care) {
        flip(run.ring);
      } else {
        var onRoad = run.stops[run.stray].filter(function (p) { return puzzle.flippers[p].loose; });
        flip(onRoad.length ? onRoad[Math.floor(rnd() * onRoad.length)] : anyLoose());
      }
      if (rnd() < 0.3 * (1 - skill)) flip(anyLoose());
    }
    return { score: g.score, firstRing: g.history[0].solved ? -1 : g.history[0].ring, tries: tries };
  }

  var crowdCache = {};
  function crowd(day) {
    var d = clampDay(day);
    if (crowdCache[d]) return crowdCache[d];
    var puzzle = buildPuzzle(d), base = mulberry32(seedFor(d, 0x7C));
    var size = 160 + Math.floor(base() * 81);
    var players = [], hist = [0, 0, 0, 0, 0, 0, 0], fooled = [], missedFirst = 0, solved = 0, p;
    for (p = 0; p < puzzle.flippers.length; p++) fooled.push(0);
    for (var n = 0; n < size; n++) {
      var res = playStandIn(d, mulberry32(seedFor(d * 1000 + n, 0x3D)));
      players.push(res);
      hist[res.score - 1]++;
      if (res.score < FAIL_SCORE) solved++;
      if (res.firstRing >= 0) { missedFirst++; fooled[res.firstRing]++; }
    }
    var culprit = -1, most = 0;
    for (p = 0; p < fooled.length; p++) if (fooled[p] > most) { most = fooled[p]; culprit = p; }
    crowdCache[d] = freezeDeep({
      day: d, size: size, players: players,
      hist: hist,                                  // hist[0..5] = home on drop 1..6, hist[6] = ran out
      solved: solved, solvedPct: Math.round(100 * solved / size),
      missedFirst: missedFirst,                    // sample players whose first drop missed
      fooled: fooled,                              // fooled[p] = how many first drops strayed at flipper p
      culprit: culprit,                            // the flipper most first drops strayed at
      culpritCount: most
    });
    return crowdCache[d];
  }

  // The bars on the result: how many sample players got home on each drop, and which column is the player's own.
  function bars(day, score) {
    var c = crowd(day), max = 0, bins = [];
    c.hist.forEach(function (n, k) {
      if (n > max) max = n;
      bins.push({ label: k < MAX_DROPS ? String(k + 1) : 'Out', count: n, you: score === k + 1 });
    });
    return { size: c.size, max: max, bins: bins, caption: c.size + ' sample players, by drop' };
  }
  // The shared screen: the flipper that fooled most sample players, and the one where the player's own first drop strayed.
  function shared(day, state) {
    var c = crowd(day), first = state && state.history.length ? state.history[0] : null;
    return { size: c.size, culprit: c.culprit, count: c.culpritCount, yours: first && !first.solved ? first.ring : -1,
      line: c.culpritCount + ' of ' + c.size + ' sample players slipped here first.', thread: WORDS.thread };
  }

  return {
    DAYS: DAYS, MAX_DROPS: MAX_DROPS, FAIL_SCORE: FAIL_SCORE, WEEKDAYS: WEEKDAYS, WORDS: WORDS, TUTORIAL: TUTORIAL, HEADLINES: HEADLINES,
    mulberry32: mulberry32, seedFor: seedFor,
    clampDay: clampDay, weekdayOf: weekdayOf, specFor: specFor, nextDayOf: nextDayOf,
    flipperIndex: flipperIndex, flipperCount: flipperCount, simulate: simulate, judge: judge,
    oneAnswerTargets: oneAnswerTargets, countSolutions: countSolutions, countLooseSolutions: countLooseSolutions,
    looseLeans: looseLeans, looseMask: looseMask, patientDrops: patientDrops, blindDeal: blindDeal,
    buildPuzzle: buildPuzzle, practicePuzzle: practicePuzzle, createGame: createGame, createPractice: createPractice, act: act,
    canFlip: canFlip, canDrop: canDrop, triedBefore: triedBefore, lastRun: lastRun, refusal: refusal, mainWords: mainWords,
    solutionSteps: solutionSteps, scriptedDay: scriptedDay, oneByOne: oneByOne,
    markFor: markFor, headline: headline, summary: summary, copyLine: copyLine,
    crowd: crowd, bars: bars, shared: shared
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Clack;
