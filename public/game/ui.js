// Clackworks: the page. The rules are in logic.js and every picture is in art.js.
// The daily shell (src/client/game/game.ts) hands in window.ClackHost and is told about stats through window.ClackUI.
// With no host the game plays from local state.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var L = window.Clack, A = window.ClackArt, SLUG = 'clackworks', W = L.WORDS;
  var frame = Core.mount($('frame')), FW = frame.getAttribute('data-w') === '320' ? 320 : 390;
  var TAPS = ['tap1', 'tap2'], HITS = ['hit1', 'hit2', 'hit3'];
  var T = L.TUTORIAL;
  var MARKS = [{ k: 3, label: 'Par' }, { k: 2, label: 'Near' }, { k: 1, label: 'Over' }];

  // A seat is one machine being played: g is its state in the rules, run is the drop being shown, ghost is the road
  // of the last marble that went to the wrong cup, acts are its moves so far (kept, for today's seats only).
  // S.today holds today's seat for each level; S.cur is the one on the screen; S.practice is the tutorial's own.
  // anim: a marble is rolling, or a miss is being looked at. winning: the day is over and its last show is running.
  var S = { first: Core.day(L.DAYS), mode: 'today', pday: 0, view: 'pick', today: {}, cur: null, practice: null, tut: null, tutor: null,
    started: false, winning: false, lock: 0, anim: null, holdOff: null, copyOff: null, plateOff: null, idleOff: null, showOff: [],
    stats: {}, asked: {}, shared: false, sharing: false, retry: false, moved: false };
  // what is drawn: the layout, and the elements laid out by it
  var D = { lay: null, zone: null, flips: [], marbles: [], badges: [], ghost: null, road: null, plate: null, count: null };
  var UI = window.ClackUI = { stats: null };

  function host() { return window.ClackHost || {}; }
  function seat() { return S.practice || S.cur; }
  function now() { return window.performance.now(); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function linear(k) { return k; }
  function newSeat(g, today) { return { g: g, run: null, ghost: null, n: g.puzzle.marbles, day: g.day, today: !!today, acts: [] }; }
  function dayShown() { return S.mode === 'today' ? S.first : S.pday; }

  // ---- today's moves are kept in the player's record after every move (the daily shell's contract), one record per level ----
  // Reopening the post gives each level back as it was: a finished level opens on its result, a part-played one resumes.
  // Only today's day is kept; a practice day must never overwrite it. The rules are deterministic, so the moves are all it takes.
  // The moves are kept as one short string: a drop is d, a flip is the number of the flipper. Tens of bytes a level.
  var KEPT_MAX = 300, LAST = 'last:' + SLUG;
  function keyOf(n) { return 'today:' + SLUG + ':' + n; }
  function keepMove(st, action) {
    if (!st.today || Core.opts.demo) return;
    if (st.acts.length >= KEPT_MAX) return;
    st.acts.push(action);
    Core.store.set(keyOf(st.n), { day: S.first, a: st.acts.map(function (x) { return x.type === 'drop' ? 'd' : x.flipper; }).join(',') });
    Core.store.set(LAST, { day: S.first, n: st.n });
  }
  // The game the kept moves lead to, or null when there is none (or it does not replay cleanly).
  function decode(text) {
    var out = [];
    if (typeof text !== 'string' || !text) return null;
    text.split(',').forEach(function (x) { out.push(x === 'd' ? { type: 'drop' } : { type: 'flip', flipper: /^\d+$/.test(x) ? +x : -1 }); });
    return out;
  }
  function replay(day, n, acts) {
    var g = L.createGame(day, n), i, a;
    if (!acts || acts.length > KEPT_MAX) return null;
    for (i = 0; i < acts.length; i++) {
      a = acts[i];
      if (!a || g.outcome) return null;
      if (a.type === 'flip' ? !L.canFlip(g, a.flipper) : a.type === 'drop' ? !L.canDrop(g) : true) return null;
      g = L.act(g, a);
    }
    return g;
  }
  function loadToday() {
    L.LEVELS.forEach(function (lv) {
      var k = Core.opts.demo ? null : Core.store.get(keyOf(lv.marbles), null), acts = k && k.day === S.first ? decode(k.a) : null, g = acts ? replay(S.first, lv.marbles, acts) : null, last, st;
      st = newSeat(g || L.createGame(S.first, lv.marbles), true);
      if (g) {
        st.acts = acts;
        last = L.lastRun(g);
        if (last && !last.ok && !g.outcome) st.ghost = { entry: last };
      }
      S.today[lv.marbles] = st;
    });
  }

  Core.sound.load(window.SOUNDS);

  // ---- the parts that never change ----
  $('wood').innerHTML = A.board(FW);
  each(frame.querySelectorAll('.star'), function (el) { el.innerHTML = A.star; });
  function drawKeys() {
    var off = Core.sound.muted;
    $('sound').innerHTML = A.speaker(!off);
    $('sound').setAttribute('aria-label', off ? 'Sound is off' : 'Sound is on');
  }

  // ---- building a machine: the rail, the flippers, the cups and their tags, the marbles, the plate ----
  function flipHtml(lay, z, p, live) {
    var f = lay.flippers[p], loose = z.flippers[p].loose;
    return '<' + (live ? 'button type="button"' : 'i') + ' class="flip ' + (loose ? 'loose' : 'pinned') + '" data-p="' + p + '" style="left:' + f.box.x + 'px;top:' + f.box.y +
      'px;width:' + f.box.w + 'px;height:' + f.box.h + 'px">' +
      '<i class="arm" style="left:' + (f.box.w - lay.len) / 2 + 'px;top:' + (f.y - f.box.y - lay.th / 2) + 'px;transform-origin:50% ' + lay.th / 2 + 'px">' + A.plank(lay.len, lay.th) + '</i>' +
      '<i class="pin" style="left:' + (f.box.w / 2 - 11) + 'px;top:' + (f.y - f.box.y - 11) + 'px">' + A.pin(loose) + '</i></' + (live ? 'button' : 'i') + '>';
  }
  function tagsHtml(lay, z) {
    return lay.cups.map(function (c, k) {
      return z.wants[k] < 0 ? '' : '<span class="tag" style="left:' + c.tag.x + 'px;top:' + c.tag.y + 'px">' + (z.wants[k] + 1) + '</span>';
    }).join('');
  }
  function build() {
    var st = seat(), z = st.g.puzzle, lay = D.lay = A.layout(FW, z), R = lay.R, size = 'width:' + 2 * R + 'px;height:' + 2 * R + 'px', html, b, p;
    html = A.machine(lay, z) + A.svg(lay.bw, lay.bh, '', 'road') +
      '<div class="railzone" style="left:0;top:' + lay.top + 'px;width:' + (lay.cx + R + 8) + 'px;height:' + lay.rail + 'px"></div>' + tagsHtml(lay, z);
    for (p = 0; p < z.flippers.length; p++) html += flipHtml(lay, z, p, true);
    html += '<div class="marble ghost" hidden style="' + size + '">' + A.marble(2 * R) + '<b></b><i class="badge">' + A.cross(20) + '</i></div>';
    for (b = 0; b < z.marbles; b++) html += '<div class="marble" style="' + size + '">' + A.marble(2 * R) + '<b>' + (b + 1) + '</b><i class="badge"></i></div>';
    html += '<p class="count" style="left:' + lay.plate.x + 'px;top:' + lay.plate.y + 'px;width:' + lay.plate.w + 'px;height:' + lay.plate.h + 'px"></p>' +
      '<p class="plate" hidden style="left:' + lay.plate.x + 'px;top:' + lay.plate.y + 'px;width:' + lay.plate.w + 'px;height:' + lay.plate.h + 'px"></p>';
    // The zone is the part of the board the machine fills. The practice machine keeps to the lower part, under the sentence.
    $('machine').innerHTML = '<div class="zone" style="top:' + lay.top + 'px;height:' + (lay.bh - lay.top) + 'px"><div class="in" style="top:' + (-lay.top) + 'px">' + html + '</div></div>';
    D.zone = $('machine').firstChild;
    D.flips = Array.prototype.slice.call($('machine').querySelectorAll('.flip'));
    D.marbles = Array.prototype.slice.call($('machine').querySelectorAll('.marble:not(.ghost)'));
    D.badges = D.marbles.map(function (el) { return el.querySelector('.badge'); });
    D.ghost = $('machine').querySelector('.ghost');
    D.road = $('machine').querySelector('svg.road');
    D.plate = $('machine').querySelector('.plate');
    D.count = $('machine').querySelector('.count');
    frame.setAttribute('data-rows', String(z.rows));
  }
  function put(el, x, y) { el.style.transform = 'translate(' + (x - D.lay.R).toFixed(1) + 'px,' + (y - D.lay.R).toFixed(1) + 'px)'; }
  // A place on the rail, s marbles back from the gate. It need not be a whole number: the queue rolls up as the gate frees.
  function slot(s) { var g = D.lay.slots[0]; return { x: g.x - s * (2 * D.lay.R + 1), y: Math.max(D.lay.top + D.lay.R, g.y - 1.5 * s) }; }
  function setLean(p, v) {
    var el = D.flips[p], z = seat().g.puzzle;
    el.classList.toggle('r', !!v);
    el.setAttribute('aria-label', 'Flipper ' + (p + 1) + (z.flippers[p].loose ? ', loose' : ', bolted') + ', leans ' + (v ? 'right' : 'left'));
  }
  // A marble sits where its transform puts it, so the squash goes on what is inside it and the place is left alone.
  function swell(el, o) { Array.prototype.forEach.call(el.children, function (c) { Core.fx.pop(c, o); }); }
  function badge(b, kind) { D.badges[b].innerHTML = kind ? A[kind](20) : ''; D.marbles[b].setAttribute('data-in', kind || ''); }

  // ---- drawing a seat as it stands ----
  // A judged drop in the shape the pictures read: the arrays are indexed by the marble that went.
  function shape(entry) {
    var j = { stops: [], roads: [], cups: [], ok: [] };
    j.stops[entry.b] = entry.stops; j.roads[entry.b] = entry.road; j.cups[entry.b] = entry.cup; j.ok[entry.b] = entry.ok;
    return j;
  }
  // The marble on the gate or rolling: its number, 0-based.
  function gateOf(st) { return st.run ? st.run.entry.b : st.g.k; }
  // The flippers as they stand: the machine, or the setting the marble that is rolling was dropped from.
  function leansShown(st) { return st.run ? st.run.before : st.g.leans; }
  function mainWords() {
    var st = seat(), q;
    if (S.view === 'pick') return { text: S.mode === 'today' ? W.practice : W.today, dull: false };
    if (S.view === 'result') return { text: W.levels, dull: false };
    if (S.anim || S.winning) return { text: W.skip, dull: true };     // the button lies flat while anything runs
    q = L.mainWords(st.g);
    return q;
  }
  function drawMain() {
    var w = mainWords();
    $('main').classList.toggle('dull', !!w.dull);
    if ($('mainlabel').textContent !== w.text) $('mainlabel').textContent = w.text;
  }
  function drawFlips() {
    if (!D.count) return;
    D.count.textContent = W.flips + ' ' + seat().g.flips;
  }
  function drawGhost() {
    var st = seat(), g = st.g, gh = st.ghost, lay = D.lay, html = '', f, c;
    if (gh) html += A.road(lay, A.roadOf(lay, shape(gh.entry), gh.entry.b));
    // the practice machine only: a ring and an arrow on the flipper to tip, until it has been tipped
    if (st === S.practice && gh && g.outcome === null) {
      f = g.puzzle.loose[0];
      if (g.leans[f] === g.puzzle.start[f]) html += A.hint(lay, lay.flippers[f], 1 - g.leans[f]);
    }
    D.road.innerHTML = html;
    D.ghost.hidden = !gh;
    if (gh) { c = lay.cups[gh.entry.cup]; D.ghost.querySelector('b').textContent = String(gh.entry.b + 1); put(D.ghost, c.x, c.y); }
  }
  function paint() {
    var st = seat(), lean = leansShown(st), gate = gateOf(st);
    D.flips.forEach(function (el, p) { setLean(p, lean[p]); });
    D.marbles.forEach(function (el, b) {
      var c, s;
      if (b < gate) { c = D.lay.cups[st.g.homes[b]]; put(el, c.x, c.y); badge(b, 'tick'); }
      else { s = slot(b - gate); put(el, s.x, s.y); badge(b, ''); }
    });
    drawGhost();
    drawFlips();
    drawMain();
    drawHeader();
  }
  function drawHeader() {
    var practiceDay = S.mode === 'practice' && !S.practice;
    $('day').textContent = '#' + (S.practice ? S.first : dayShown()) + (practiceDay ? ' · Practice' : '');
    // between the two knobs there is room for the name and one more word at 320 wide: the number gives way
    if (practiceDay && (FW === 320 || S.pday >= 10)) $('day').textContent = 'Practice';
    frame.classList.toggle('past', practiceDay);
  }

  // ---- small answers ----
  function tapSound() { Core.sound.play(TAPS, { vol: 0.35 }); }
  function press() { Core.sound.play('button', { vol: 0.35 }); Core.fx.pop($('main'), { scale: 0.95, ms: 170 }); }
  function hush() { each(frame.querySelectorAll('.fx-float'), function (el) { el.remove(); }); }
  // The plate: a word on the free half of the rail row, at full strength for two seconds.
  function plate(text) {
    var el = D.plate;
    if (S.plateOff) S.plateOff();
    el.textContent = text;
    el.hidden = false;
    S.plateOff = Core.after(2000, function () { S.plateOff = null; el.hidden = true; });
  }
  function noPlate() {
    if (S.plateOff) { S.plateOff(); S.plateOff = null; }
    if (D.plate) D.plate.hidden = true;
  }
  // A move that is turned away: the thing touched shakes, and the plate says why in five words or fewer.
  function refuse(el, why) {
    Core.sound.play('wrong', { vol: 0.35 });
    Core.fx.shake(el, 6, 320);
    plate(why);
  }
  // Wood chips: what flies when a marble comes home.
  function chips(at, count) {
    Core.fx.burst(at, { count: count, colors: [A.C.walnut, A.C.shade, A.C.paper, A.C.walnut, A.C.teal], shapes: ['rect', 'tri'], size: [5, 10],
      speed: [120, 250], life: [360, 580], gravity: 720, angle: -90, spread: 170 });
  }

  // ---- the two moves ----
  function tapFlip(p, el) {
    var st, g, why;
    if (S.view !== 'play' || S.winning) return;
    settle();                                          // a drop still rolling ends first, where it would have ended
    st = seat(); g = st.g;
    if (S.winning || g.outcome) return;
    why = L.refusal(g, { type: 'flip', flipper: p });
    if (why) { refuse(el, why); return; }
    st.g = L.act(g, { type: 'flip', flipper: p });
    keepMove(st, { type: 'flip', flipper: p });
    S.moved = true;
    noPlate();
    tapSound();
    Core.fx.pop(el, { scale: 0.9, ms: 170 });
    paint();
  }
  function tapMain() {
    var st, g, why, after, entry, sum;
    if (S.view === 'pick') { if (S.first > 1) { press(); setMode(S.mode === 'today' ? 'practice' : 'today'); } return; }
    if (S.view === 'result') { press(); endPractice(); showPick(); return; }
    if (S.winning) return;
    if (S.anim) { settle(); return; }                  // the tap skips the roll, and is used up by it
    st = seat(); g = st.g;
    if (g.outcome) return;
    why = L.refusal(g, { type: 'drop' });
    if (why) { refuse($('main'), why); return; }
    after = L.act(g, { type: 'drop' });
    entry = L.lastRun(after);
    st.run = { entry: entry, before: g.leans };
    st.g = after; st.ghost = null;
    keepMove(st, { type: 'drop' });
    S.moved = true;
    // the hub is told the moment the day is decided, before any of it is shown
    if (after.outcome && st.today && S.mode === 'today') {
      sum = L.summary(after);
      Core.report('done', { score: sum.score, mark: sum.mark, variant: String(st.n), share: L.copyLine(S.first, st.n, sum.flips, sum.par) });
    }
    noPlate();
    press();
    paint();
    release(st);
  }
  // A tap on the marbles waiting on the rail: they go when Drop is pressed.
  function tapRail() {
    if (S.view !== 'play' || S.winning || S.anim || seat().g.outcome) return;
    plate(W.rail);
    Core.fx.pop($('main'), { scale: 1.05, ms: 220 });
  }

  // ---- a drop: one marble leaves the rail, and tips every flipper it rolls off ----
  // The state has moved on already. This is the showing of it, and a tap at any time ends it where it would have ended.
  // Where the marble of a timeline is at time t. The marbles behind it roll up the rail as the gate frees.
  function roll(tl, from, t) {
    var adv = 0, b, s;
    tl.marbles.forEach(function (m) { adv += clamp((t - m.t0) / (150 * tl.pace), 0, 1); });
    tl.marbles.forEach(function (m) {
      var p = t < m.t0 ? slot(0) : A.marbleAt(m, t);
      put(D.marbles[m.b], p.x, p.y);
    });
    for (b = from + 1; b < D.marbles.length; b++) { s = slot(Math.max(0, b - from - adv)); put(D.marbles[b], s.x, s.y); }
  }
  function release(st) {
    var run = st.run, b = run.entry.b, pace = A.pace(st.g.puzzle), stop, tl = A.timeline(D.lay, shape(run.entry), b, b + 1, { pace: pace });
    var an = S.anim = { st: st, b: b, pace: pace, tl: tl, fired: 0, quiet: false, over: false, missed: false, stop: null, timers: [] };
    tl.pace = pace;
    drawMain();
    stop = Core.fx.tween({ from: 0, to: tl.ms, ms: tl.ms, ease: linear, tick: function (t) { frameAt(an, t); }, done: function () { arrived(an); } });
    if (S.anim === an && !an.over) an.stop = stop;
  }
  function frameAt(an, t) {
    var ev = an.tl.events, e;
    while (an.fired < ev.length && ev[an.fired].t <= t) {
      e = ev[an.fired++];
      if (e.type === 'tip') { setLean(e.p, e.lean); if (!an.quiet) Core.sound.play(HITS, { vol: 0.35 }); }
      else landed(an, e);
    }
    roll(an.tl, an.b, t);
  }
  // The marble reaches a cup: a tick, chips and a knock that climbs when it is home, a cross and a shake when it is not.
  function landed(an, e) {
    var el = D.marbles[e.b];
    if (e.ok) {
      badge(e.b, 'tick');
      if (!an.quiet) {
        Core.sound.climb('right', e.b, { vol: 0.7 });
        chips(el, 8);
        Core.fx.ring(el, { color: A.C.teal, size: D.lay.R * 2, to: D.lay.R * 4, ms: 420, line: 3 });
        swell(el, { scale: 1.18, ms: 240 });
        Core.fx.float(el, W.cup, 'home', { rise: 30, ms: 700 });
      }
      return;
    }
    badge(e.b, 'cross');
    Core.sound.play('wrong', { vol: 0.5 });
    Core.fx.shake(el, 6, 420);
    plate(W.stray);
  }
  // The marble is in a cup.
  function arrived(an) {
    var st = an.st, entry = st.run.entry;
    if (an.over) return;
    an.over = true; an.stop = null;
    if (entry.ok) {
      S.anim = null;
      st.run = null;
      if (st === S.practice) {
        paint();
        if (st.g.outcome) S.showOff.push(Core.soon(700, function () { if (S.tut) S.tut.finished = true; }));
        return;
      }
      if (st.g.outcome) { win(st); return; }
      paint();
      return;
    }
    // a miss is looked at for a moment, then the marble goes back and the flippers are as they were set
    an.missed = true;
    drawMain();
    if (an.quiet) giveBack(an); else an.timers.push(Core.soon(900, function () { giveBack(an); }));
  }
  function giveBack(an) {
    var st = an.st, entry = st.run.entry;
    an.timers.forEach(function (off) { if (off) off(); });
    an.timers = [];
    if (S.anim === an) S.anim = null;
    st.ghost = { entry: entry };                       // only the stray marble's road is kept on the board
    st.run = null;
    hush();                                            // a word still rising when the drop was skipped goes with the marbles
    Core.fx.flash($('machine'), 'glide', 300);
    paint();
    if (st === S.practice && S.tut) S.tut.missed = true;
  }
  // A tap while a marble is rolling: the drop ends at once where it would have ended.
  function settle() {
    var an = S.anim;
    if (!an) return;
    an.quiet = true;
    if (an.stop) { an.stop(); an.stop = null; }
    if (!an.over) { frameAt(an, an.tl.ms); arrived(an); }
    else if (an.missed) giveBack(an);
  }

  // ---- the end of a level ----
  // Whatever is moving or waiting stops.
  function endShow() {
    var an = S.anim;
    if (an) { if (an.stop) an.stop(); an.timers.forEach(function (off) { if (off) off(); }); S.anim = null; }
    S.showOff.forEach(function (off) { if (off) off(); });
    S.showOff = [];
    hush();
    Core.fx.clear();
  }
  // And whatever is sounding or due to change. Used when the screen is taken down.
  function calm() {
    endShow();
    if (S.holdOff) { S.holdOff(); S.holdOff = null; }
    if (S.copyOff) { S.copyOff(); S.copyOff = null; drawCopy(); }
    if (S.idleOff) { S.idleOff(); S.idleOff = null; }
    noPlate();
    ['right', 'wrong', 'win'].concat(HITS).forEach(function (n) { Core.sound.stop(n); });
  }
  // Every marble home: the clatter, a shower of chips, and each marble in its cup gives a little hop. The flippers
  // stand still: the marbles have run the board already, one by one, and a replay would tip them faster than they turn.
  function win(st) {
    var off;
    S.winning = true;
    drawMain();
    Core.sound.play('win', { vol: 0.9, delay: 140 });
    Core.fx.confetti({ count: 70, colors: [A.C.walnut, A.C.shade, A.C.coral, A.C.teal, A.C.paper], shapes: ['rect', 'tri'], size: [6, 12] });
    if (!Core.still) {
      D.marbles.forEach(function (el, b) {
        S.showOff.push(Core.after(120 + b * 110, function () { swell(el, { scale: 1.25, ms: 260 }); chips(el, 6); }));
      });
    }
    off = Core.fx.hold(1800, function () { S.holdOff = null; endShow(); showResult(); });
    if (S.winning) S.holdOff = off;
  }
  function show(view) {
    S.view = view;
    frame.setAttribute('data-view', view);
    $('goal').hidden = view !== 'play';
    $('machine').hidden = view !== 'play';
    $('pick').hidden = view !== 'pick';
    $('result').hidden = view !== 'result';
    // beside Drop, the way back to the levels; beside Levels, the key to share (or copy) the result
    $('copy').hidden = view === 'pick' || (view === 'play' && !!S.practice);
    if (view === 'play') { $('copy').textContent = W.levels; $('copy').disabled = false; $('copy').classList.remove('wide'); }
    $('main').hidden = view === 'pick' && S.first <= 1;
    drawHeader();
    drawMain();
  }
  // The tap that skips the last show must not also press what appears under it: every control is deaf for a moment.
  function showResult() {
    S.winning = false;
    S.lock = now() + (Core.opts.demo ? 12 : 320);
    noPlate();
    drawResult();
    show('result');
    askStats();
  }
  function drawResult() {
    var st = S.cur, s = L.summary(st.g);
    $('result').classList.toggle('best', s.mark === 3);
    $('headline').textContent = s.headline;
    $('lead').textContent = s.lead;
    $('bigart').innerHTML = A.marble(88);
    $('score').textContent = '0';
    Core.fx.countUp($('score'), s.flips, 500);
    $('of').textContent = s.of;
    $('pips').innerHTML = [0, 1, 2].map(function (k) {
      return '<i' + (k < s.mark ? ' class="full"' : '') + ' style="--k:' + k + '">' + A.pip(k < s.mark) + '</i>';
    }).join('');
    drawCrowd();
    drawCopy();
  }
  // The bars: how many real players ended on each mark at this level, a stack of small marbles each, and a tag over
  // the player's own. Only today's own result has them: a practice day, or a server that could not be reached, has none.
  function drawCrowd() {
    var st = S.cur, c = st && st.today && S.mode === 'today' ? S.stats[st.n] : null, s = st && st.g.outcome ? L.summary(st.g) : null, max = 0, counts;
    $('result').classList.toggle('alone', !c || !s);
    if (!c || !s) { $('bars').innerHTML = ''; $('cap').textContent = ''; return; }
    counts = c.markCounts || {};
    MARKS.forEach(function (m) { if (Number(counts[m.k]) > max) max = Number(counts[m.k]); });
    $('bars').innerHTML = MARKS.map(function (m) {
      var n = Number(counts[m.k]) || 0, units = n ? Math.max(1, Math.round(n / max * 3)) : 0, stack = '';
      while (units-- > 0) stack += '<i></i>';
      return '<div class="col' + (s.mark === m.k ? ' you' : '') + '">' + (s.mark === m.k ? '<span class="who">You</span>' : '') + '<span class="n">' + n + '</span>' +
        '<div class="stack">' + (stack || '<i class="none"></i>') + '</div><span class="lab">' + m.label + '</span></div>';
    }).join('');
    $('cap').textContent = host().caption ? host().caption(c, FW === 320) : '';
  }
  // The key beside Levels: the shell's Share (or Log in) once there are numbers, or Copy when there is no shell to talk to.
  function shareKey() {
    var st = S.cur, c = st && st.today && S.mode === 'today' ? S.stats[st.n] : null, h = host();
    if (!c || !h.share) return null;
    if (!h.loggedIn) return { label: 'Log in', disabled: false, tap: function () { h.login(); } };
    return { label: S.sharing ? 'Sharing' : S.shared || h.commented ? 'Shared' : S.retry ? 'Try again' : 'Share as a comment', disabled: S.sharing || S.shared || !!h.commented, tap: share };
  }
  function share() {
    var st = S.cur, sum = L.summary(st.g);
    if (S.sharing || S.shared || host().commented) return;
    S.sharing = true; S.retry = false;
    drawCopy();
    host().share(L.copyLine(S.first, st.n, sum.flips, sum.par)).then(function (outcome) {
      S.sharing = false;
      if (outcome === 'ok' || outcome === 'already') S.shared = true;
      else if (outcome === 'login') host().login();
      else S.retry = true;
      drawCopy();
    }, function () { S.sharing = false; S.retry = true; drawCopy(); });
  }
  function drawCopy() {
    var k = shareKey();
    $('copy').textContent = k ? k.label : W.copy;
    $('copy').disabled = !!(k && k.disabled);
    $('copy').classList.toggle('wide', !!k);
  }
  // What the shell tells the page: the stats for a level, or null when the server could not be reached.
  UI.stats = function (variant, st) {
    S.stats[String(variant)] = st || null;
    if (S.view === 'result' && S.cur && String(S.cur.n) === String(variant)) { drawCrowd(); drawCopy(); }
  };
  // A finished level of today asks the server for its numbers, in case the shell has none to hand yet.
  function askStats() {
    var st = S.cur, n = st && st.n, h = host();
    if (!st || !st.today || S.mode !== 'today' || S.stats[n] !== undefined || S.asked[n] || !h.fetchStats) return;
    S.asked[n] = true;
    h.fetchStats(String(n)).then(function (v) { if (S.stats[n] === undefined) UI.stats(n, v); }, function () { if (S.stats[n] === undefined) UI.stats(n, null); });
  }
  function copyLine() {
    var st = S.cur, s;
    if (S.view !== 'result') return;
    s = L.summary(st.g);
    tapSound();
    Core.fx.pop($('copy'), { scale: 0.94, ms: 160 });
    Core.copy(L.copyLine(dayShown(), st.n, s.flips, s.par)).then(function (ok) {
      if (S.view !== 'result') return;
      $('copy').textContent = ok ? W.copied : W.failed;
      if (S.copyOff) S.copyOff();
      S.copyOff = Core.after(1600, function () { S.copyOff = null; drawCopy(); });
    });
  }
  // Until the first move the loose flippers hop in turn, one every two seconds or so.
  function idle() {
    if (S.idleOff) S.idleOff();
    S.idleOff = Core.every(2200, function (n) {
      var loose;
      if (S.moved || S.practice || S.view !== 'play' || S.anim || S.winning) return;
      loose = seat().g.puzzle.loose;
      Core.fx.pop(D.flips[loose[n % loose.length]], { scale: 1.1, ms: 300 });
    });
  }

  // ---- the levels ----
  // After a practice level, the next practice day is the one before, and round again.
  function endPractice() {
    if (S.mode === 'practice' && S.cur && !S.cur.today && S.view === 'result') S.pday = S.pday > 1 ? S.pday - 1 : S.first - 1;
  }
  function setMode(mode) {
    S.mode = mode;
    if (mode === 'practice' && !S.pday) S.pday = S.first - 1;
    drawPick();
    show('pick');
  }
  function showPick() {
    calm();
    S.cur = null;
    drawPick();
    show('pick');
  }
  function pips(m) {
    var out = '', k;
    for (k = 1; k <= 3; k++) out += '<i class="pip' + (k <= m ? ' on' : '') + '">' + A.pip(k <= m) + '</i>';
    return '<span class="lvpips" aria-hidden="true">' + out + '</span>';
  }
  function marblesArt(n) {
    var out = '', k;
    for (k = 0; k < n; k++) out += '<i>' + A.marble(22) + '</i>';
    return '<span class="dots" aria-hidden="true">' + out + '</span>';
  }
  function drawPick() {
    var today = S.mode === 'today';
    $('picksay').textContent = W.pick;
    $('pickcap').textContent = today ? W.pickCap : W.pickCap + ' to practice';
    $('levels').innerHTML = L.LEVELS.map(function (lv) {
      var st = today ? S.today[lv.marbles] : null, done = st && st.g.outcome, sum = done ? L.summary(st.g) : null, began = st && st.acts.length && !done;
      return '<button type="button" class="level ' + (lv.marbles === L.DEFAULT_MARBLES ? 'pref' : 'pale') + '" data-level="' + lv.marbles + '" aria-label="' + lv.name + ', ' + lv.marbles + ' marbles' +
        (sum ? ', done, ' + sum.mark + ' of 3' : began ? ', in play' : '') + '">' + marblesArt(lv.marbles) +
        '<span class="lv"><span class="lvname">' + lv.name + '</span><span class="lvsub">' + (sum ? sum.flips + (sum.flips === 1 ? ' flip' : ' flips') + ', par ' + sum.par : began ? 'In play' : lv.marbles + ' marbles') + '</span></span>' +
        (sum ? pips(sum.mark) : '<span class="lvpips none"></span>') + '</button>';
    }).join('');
  }
  // Open a level. Today's levels are kept seats; a practice level is a fresh machine of an earlier day.
  function openLevel(n) {
    var st = S.mode === 'today' ? S.today[n] : newSeat(L.createGame(S.pday, n), false);
    calm();
    S.cur = st;
    S.practice = null;
    S.winning = false;
    S.moved = st.acts.length > 0;
    S.shared = false; S.sharing = false; S.retry = false;
    frame.classList.remove('practice');
    Core.reportDay(dayShown());
    if (st.g.outcome) { drawResult(); show('result'); askStats(); return; }
    build();
    show('play');
    paint();
    idle();
  }

  // ---- the tutorial: a machine of two rows and two marbles. Watch one marble, send the next, then tip the loose flipper ----
  function openTutorial() {
    var saved = S.started ? S.view : null;       // help can be asked for at any time, so the day is kept and given back
    function parts() { return [D.zone, $('main')]; }
    calm();
    S.practice = newSeat(L.createPractice(), false);
    S.tut = { missed: false, finished: false };
    frame.classList.add('practice');
    build();
    show('play');
    paint();
    S.tutor = Core.tutorial({
      steps: [
        // watch: the hand presses Drop. Marble 1 rolls off the top flipper the way it leans, and the flipper tips over behind it
        { at: parts, say: T.steps[0], wait: 'watch', lead: 1000, ms: 2000, pad: 3, handAt: [0.82, 0.86],
          play: function () { if (S.practice && S.practice.g.k === 0 && !S.practice.run) tapMain(); } },
        // try: the player sends marble 2. It meets the top flipper leaning the other way and ends in the spare cup
        { at: '#main', say: T.steps[1], pad: 3, handAt: [0.86, 0.4], done: function () { return !!(S.tut && S.tut.missed); } },
        // finish: no hand. The stray road is drawn, the loose flipper is ringed, and Drop is open
        { at: parts, say: T.steps[2], hand: false, pad: 3, done: function () { return !!(S.tut && S.tut.finished); } }
      ],
      doneSay: T.done, go: T.go, hand: A.hand, tip: [12, 4], allow: '#sound',
      onStep: function (i) { if (i > 0) tapSound(); },
      onDone: function () {
        calm();
        S.tutor = null; S.practice = null; S.tut = null;
        frame.classList.remove('practice');
        Core.tutorialSeen(SLUG);
        if (saved === null) { showPick(); return; }             // a first visit: the levels are offered
        if (saved === 'pick') { showPick(); return; }
        if (S.cur) { build(); show(saved); paint(); if (saved === 'play') idle(); } else showPick();   // help: the day comes back as it was left
      }
    });
  }

  // ---- taps: one listener ----
  frame.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (now() < S.lock) return;
    // While a marble rolls, a tap anywhere ends the drop where it would have ended, and is used up by it.
    // Help and sound keep their own work.
    if (S.anim && !(b && (b.id === 'help' || b.id === 'sound'))) { settle(); return; }
    if (!b) { if (ev.target.closest('.railzone')) tapRail(); return; }
    if (b.classList.contains('flip')) tapFlip(+b.getAttribute('data-p'), b);
    else if (b.classList.contains('level')) { if (!S.tutor) { tapSound(); openLevel(+b.getAttribute('data-level')); } }
    else if (b.id === 'main') tapMain();
    else if (b.id === 'copy') { var k = S.view === 'result' ? shareKey() : null; if (S.view === 'play') { if (!S.winning) { tapSound(); showPick(); } } else if (k) k.tap(); else copyLine(); }
    else if (b.id === 'sound') { Core.sound.toggle(); drawKeys(); tapSound(); Core.fx.pop(b, { scale: 0.9, ms: 160 }); }
    else if (b.id === 'help') {
      settle();                                                 // a drop still rolling ends first, so the day kept is the day as played
      if (S.tutor || S.winning) return;
      tapSound();
      Core.fx.pop(b, { scale: 0.9, ms: 160 });
      openTutorial();
    }
  });

  // ---- how the page opens: once the faces and the sounds are in ----
  // a level in play: one marble dropped as dealt has missed, its stray road is on the board, and the first flip of the way home is made
  function demoPlay() {
    var st = S.today[L.DEFAULT_MARBLES], g = L.act(st.g, { type: 'drop' }), plan = g.puzzle.plan;
    st.ghost = { entry: L.lastRun(g) };
    st.g = L.act(g, plan[0]);
    S.cur = st;
    S.moved = true;
    build();
    show('play');
    paint();
  }
  // a level that ended well: one look-see drop, then the fewest flips
  function demoEnd() {
    var st = S.today[L.DEFAULT_MARBLES], g = st.g;
    L.scriptedDay(S.first, L.DEFAULT_MARBLES).forEach(function (a) { if (g.outcome === null) g = L.act(g, a); });
    st.g = g;
    S.cur = st;
    drawResult();
    show('result');
  }
  drawKeys();
  Core.ready.then(function () {
    var demo = Core.opts.demo, last;
    loadToday();
    Core.reportDay(S.first);
    last = demo ? null : Core.store.get(LAST, null);
    S.started = true;
    if (demo === 'play') demoPlay();
    else if (demo === 'result') demoEnd();
    else if (last && last.day === S.first && S.today[last.n] && S.today[last.n].acts.length) openLevel(last.n);   // reopened: the level as it was left
    else if (Core.wantsTutorial(SLUG)) openTutorial();
    else showPick();
  });
})();
