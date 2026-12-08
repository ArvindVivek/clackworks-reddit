// Clackworks: the page. The rules are in logic.js and every picture is in art.js.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var L = window.Clack, A = window.ClackArt, SLUG = 'clackworks', W = L.WORDS;
  var frame = Core.mount($('frame')), FW = frame.getAttribute('data-w') === '320' ? 320 : 390;
  var TAPS = ['tap1', 'tap2'], HITS = ['hit1', 'hit2', 'hit3'];
  var T = L.TUTORIAL;
  // A seat is one machine being played: g is its state in the rules, run is the drop being shown (j, the judged
  // run, and next, how many marbles have left the rail), ghost is the stray road left by the last miss, homes
  // counts the marbles home in this drop. today is the day's seat and practice is the tutorial's, while it is open.
  // anim: marbles are rolling, or a miss is being looked at. winning: the day is over and its last show is running.
  var S = { day: Core.day(L.DAYS), today: null, practice: null, tut: null, tutor: null, view: 'play', started: false, winning: false, lock: 0,
    anim: null, holdOff: null, copyOff: null, plateOff: null, idleOff: null, showOff: [] };
  // what is drawn: the layout, and the elements laid out by it
  var D = { lay: null, zone: null, flips: [], marbles: [], badges: [], ghost: null, road: null, plate: null };

  function seat() { return S.practice || S.today; }
  function now() { return window.performance.now(); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function linear(k) { return k; }
  function newSeat(g) { return { g: g, run: null, ghost: null, homes: 0 }; }
  // On day one, and for the first drop of the practice, each tap sends one marble.
  function stepwise(st) { return st === S.practice ? st.g.drops === 1 : L.oneByOne(st.g.day); }
  // A drop that has marbles still on the rail, waiting for the next tap.
  function waiting(st) { return !!st.run && st.run.next < st.run.j.ran; }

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
    html += '<p class="plate" hidden style="left:' + lay.plate.x + 'px;top:' + lay.plate.y + 'px;width:' + lay.plate.w + 'px;height:' + lay.plate.h + 'px"></p>';
    // The zone is the part of the board the machine fills. The practice machine keeps to the lower part, under the sentence.
    $('machine').innerHTML = '<div class="zone" style="top:' + lay.top + 'px;height:' + (lay.bh - lay.top) + 'px"><div class="in" style="top:' + (-lay.top) + 'px">' + html + '</div></div>';
    D.zone = $('machine').firstChild;
    D.flips = Array.prototype.slice.call($('machine').querySelectorAll('.flip'));
    D.marbles = Array.prototype.slice.call($('machine').querySelectorAll('.marble:not(.ghost)'));
    D.badges = D.marbles.map(function (el) { return el.querySelector('.badge'); });
    D.ghost = $('machine').querySelector('.ghost');
    D.road = $('machine').querySelector('svg.road');
    D.plate = $('machine').querySelector('.plate');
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
  // The flippers as they stand: the player's setting, or the setting part way through a drop.
  function leansShown(st) {
    return st.run && st.run.next ? L.simulate(st.g.puzzle.rows, st.run.next, st.run.j.leans).end : st.g.leans;
  }
  function mainWords() {
    var st = seat();
    if (S.view === 'result') return { text: W.see, dull: false };
    if (S.view === 'community') return { text: W.nextDay, dull: false };
    if (S.anim || S.winning) return { text: W.skip, dull: true };     // the button lies flat while anything runs
    if (waiting(st)) return { text: W.next, dull: false };
    return L.mainWords(st.g);
  }
  function drawMain() {
    var w = mainWords();
    $('main').classList.toggle('dull', !!w.dull);
    if ($('mainlabel').textContent !== w.text) $('mainlabel').textContent = w.text;
  }
  function drawGhost() {
    var st = seat(), g = st.g, gh = st.ghost, lay = D.lay, html = '', f, c;
    if (gh) html += A.road(lay, A.roadOf(lay, gh.j, gh.b));
    // the practice machine only: a ring and an arrow on the flipper to tip, until it has been tipped
    if (st === S.practice && gh && g.outcome === null && !waiting(st)) {
      f = g.puzzle.loose[0];
      if (g.leans[f] !== g.puzzle.solution[f]) html += A.hint(lay, lay.flippers[f], g.puzzle.solution[f]);
    }
    D.road.innerHTML = html;
    D.ghost.hidden = !gh;
    if (gh) { c = lay.cups[gh.j.cups[gh.b]]; D.ghost.querySelector('b').textContent = String(gh.b + 1); put(D.ghost, c.x, c.y); }
  }
  function paint() {
    var st = seat(), run = st.run, lean = leansShown(st), n = run ? run.next : 0;
    D.flips.forEach(function (el, p) { setLean(p, lean[p]); });
    D.marbles.forEach(function (el, b) {
      var c, s;
      if (b < n) { c = D.lay.cups[run.j.cups[b]]; put(el, c.x, c.y); badge(b, run.j.ok[b] ? 'tick' : 'cross'); }
      else { s = slot(b - n); put(el, s.x, s.y); badge(b, ''); }
    });
    drawGhost();
    drawMain();
    $('day').textContent = '#' + S.day;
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
    if (waiting(st)) { refuse(el, W.busy); return; }
    why = L.refusal(g, { type: 'flip', flipper: p });
    if (why) { refuse(el, why); return; }
    st.g = L.act(g, { type: 'flip', flipper: p });
    S.moved = true;
    noPlate();
    tapSound();
    Core.fx.pop(el, { scale: 0.9, ms: 170 });
    paint();
  }
  function tapMain() {
    var st, g, why, after, sum;
    if (S.view === 'result') { press(); calm(); show('community'); drawShared(); return; }
    if (S.view === 'community') { press(); startDay(L.nextDayOf(S.day)); return; }
    if (S.winning) return;
    if (S.anim) { settle(); return; }                  // the tap skips the roll, and is used up by it
    st = seat(); g = st.g;
    if (waiting(st)) { press(); release(st, st.run.next + 1); return; }
    if (g.outcome) return;
    why = L.refusal(g, { type: 'drop' });
    if (why) { refuse($('main'), why); return; }
    after = L.act(g, { type: 'drop' });
    st.g = after; st.ghost = null; st.homes = 0;
    st.run = { j: L.lastRun(after), next: 0 };
    S.moved = true;
    // the hub is told the moment the day is decided, before any of it is shown
    if (after.outcome && st === S.today) { sum = L.summary(after); Core.report('done', { score: sum.score, mark: sum.mark, share: L.copyLine(S.day, sum.score) }); }
    noPlate();
    press();
    paint();
    release(st, stepwise(st) ? 1 : st.run.j.ran);
  }
  // A tap on the marbles waiting on the rail: they go when Drop is pressed.
  function tapRail() {
    if (S.view !== 'play' || S.winning || S.anim || seat().g.outcome) return;
    plate(W.rail);
    Core.fx.pop($('main'), { scale: 1.05, ms: 220 });
  }

  // ---- a drop: the marbles leave the rail in order, and each tips every flipper it rolls off ----
  // The state has moved on already. This is the showing of it, and a tap at any time ends it where it would have ended.
  // Where every marble of a timeline is at time t. Those still waiting roll up the rail as the gate frees.
  function roll(tl, from, to, pace, t) {
    var adv = 0, b, s;
    tl.marbles.forEach(function (m) { adv += clamp((t - m.t0) / (150 * pace), 0, 1); });
    tl.marbles.forEach(function (m) {
      var p = t < m.t0 ? slot(Math.max(0, m.b - from - adv)) : A.marbleAt(m, t);
      put(D.marbles[m.b], p.x, p.y);
    });
    for (b = to; b < D.marbles.length; b++) { s = slot(Math.max(0, b - from - adv)); put(D.marbles[b], s.x, s.y); }
  }
  function release(st, to) {
    var run = st.run, from = run.next, pace = A.pace(st.g.puzzle, stepwise(st)), stop;
    var an = S.anim = { st: st, from: from, to: to, pace: pace, tl: A.timeline(D.lay, run.j, from, to, { pace: pace }),
      fired: 0, quiet: false, over: false, missed: false, stop: null, timers: [] };
    drawMain();
    stop = Core.fx.tween({ from: 0, to: an.tl.ms, ms: an.tl.ms, ease: linear, tick: function (t) { frameAt(an, t); }, done: function () { arrived(an); } });
    if (S.anim === an && !an.over) an.stop = stop;
  }
  function frameAt(an, t) {
    var ev = an.tl.events, e;
    while (an.fired < ev.length && ev[an.fired].t <= t) {
      e = ev[an.fired++];
      if (e.type === 'tip') { setLean(e.p, e.lean); if (!an.quiet) Core.sound.play(HITS, { vol: 0.35 }); }
      else landed(an, e);
    }
    roll(an.tl, an.from, an.to, an.pace, t);
  }
  // One marble reaches a cup: a tick, chips and a knock that climbs when it is home, a cross and a shake when it is not.
  function landed(an, e) {
    var st = an.st, el = D.marbles[e.b];
    if (e.ok) {
      badge(e.b, 'tick');
      if (!an.quiet) {
        Core.sound.climb('right', st.homes, { vol: 0.7 });
        chips(el, 8);
        Core.fx.ring(el, { color: A.C.teal, size: D.lay.R * 2, to: D.lay.R * 4, ms: 420, line: 3 });
        swell(el, { scale: 1.18, ms: 240 });
        Core.fx.float(el, W.cup, 'home', { rise: 30, ms: 700 });
      }
      st.homes++;
      return;
    }
    badge(e.b, 'cross');
    Core.sound.play('wrong', { vol: 0.5 });
    Core.fx.shake(el, 6, 420);
    plate(W.stray);
  }
  // Every marble released is in a cup.
  function arrived(an) {
    var st = an.st, run = st.run;
    if (an.over) return;
    an.over = true; an.stop = null;
    run.next = an.to;
    if (run.next < run.j.ran) { S.anim = null; drawMain(); return; }      // one marble a tap: the rest wait at the gate
    if (run.j.solved) {
      S.anim = null;
      if (st !== S.practice) { win(); return; }
      drawMain();
      S.showOff.push(Core.soon(700, function () { if (S.tut) S.tut.finished = true; }));
      return;
    }
    // a miss is looked at for a moment, then the player's own setting comes back
    an.missed = true;
    drawMain();
    if (an.quiet) restore(an); else an.timers.push(Core.soon(900, function () { restore(an); }));
  }
  function restore(an) {
    var st = an.st, j = st.run.j;
    an.timers.forEach(function (off) { if (off) off(); });
    an.timers = [];
    if (S.anim === an) S.anim = null;
    st.ghost = { j: j, b: j.stray };                   // only the stray marble's road is kept on the board
    st.run = null;
    hush();                                            // a word still rising when the drop was skipped goes with the marbles
    Core.fx.flash($('machine'), 'glide', 300);
    paint();
    if (st === S.practice && S.tut) S.tut.missed = true;
    if (st.g.outcome === 'failed') lose();
  }
  // A tap while marbles are rolling: the drop ends at once where it would have ended.
  function settle() {
    var an = S.anim;
    if (!an) return;
    an.quiet = true;
    if (an.stop) { an.stop(); an.stop = null; }
    if (!an.over) { frameAt(an, an.tl.ms); arrived(an); }
    else if (an.missed) restore(an);
  }

  // ---- the end of a day ----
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
    if (S.copyOff) { S.copyOff(); S.copyOff = null; $('copy').textContent = W.copy; }
    if (S.idleOff) { S.idleOff(); S.idleOff = null; }
    noPlate();
    ['right', 'wrong', 'win'].concat(HITS).forEach(function (n) { Core.sound.stop(n); });
  }
  // Every marble home: the clatter, a shower of chips, and the marbles run the board twice more, quick and close together.
  function win() {
    var st = S.today, off;
    S.winning = true;
    drawMain();
    Core.sound.play('win', { vol: 0.9, delay: 140 });
    Core.fx.confetti({ count: 70, colors: [A.C.walnut, A.C.shade, A.C.coral, A.C.teal, A.C.paper], shapes: ['rect', 'tri'], size: [6, 12] });
    if (!Core.still) S.showOff.push(Core.after(200, function () { lap(st, 0); }));
    off = Core.fx.hold(2600, function () { S.holdOff = null; endShow(); showResult(); });
    if (S.winning) S.holdOff = off;
  }
  function lap(st, n) {
    var j = st.run.j, count = D.marbles.length, tl = A.timeline(D.lay, j, 0, count, { pace: 0.55, lap: 170 }), fired = 0;
    if (!S.winning) return;
    // back to the rail, with the flippers as the player set them
    Core.fx.flash($('machine'), 'glide', 240);
    j.leans.forEach(function (v, p) { setLean(p, v); });
    D.marbles.forEach(function (el, b) { var s = slot(b); badge(b, ''); put(el, s.x, s.y); });
    S.showOff.push(Core.after(250, function () {
      S.showOff.push(Core.fx.tween({ from: 0, to: tl.ms, ms: tl.ms, ease: linear,
        tick: function (t) {
          var e;
          while (fired < tl.events.length && tl.events[fired].t <= t) {
            e = tl.events[fired++];
            if (e.type === 'tip') setLean(e.p, e.lean);
            else { badge(e.b, 'tick'); chips(D.marbles[e.b], 6); swell(D.marbles[e.b], { scale: 1.25, ms: 260 }); }
          }
          roll(tl, 0, count, 0.55, t);
        },
        done: function () { if (n < 1) lap(st, n + 1); } }));
    }));
  }
  // Out of drops: the flippers tip to the setting that works, so the answer is seen, and the result follows.
  function lose() {
    var st = S.today, off;
    S.winning = true;
    st.ghost = null;
    drawGhost();
    st.g.puzzle.solution.forEach(function (v, p) { setLean(p, v); });
    plate(W.answer);
    tapSound();
    drawMain();
    off = Core.fx.hold(1800, function () { S.holdOff = null; endShow(); showResult(); });
    if (S.winning) S.holdOff = off;
  }
  function show(view) {
    S.view = view;
    frame.setAttribute('data-view', view);
    $('goal').hidden = view !== 'play';
    $('machine').hidden = view !== 'play';
    $('result').hidden = view !== 'result';
    $('shared').hidden = view !== 'community';
    $('copy').hidden = view !== 'result';
    $('day').textContent = '#' + S.day;
    drawMain();
  }
  // The tap that skips the last show must not also press what appears under it: every control is deaf for a moment.
  function showResult() {
    S.winning = false;
    S.lock = now() + (Core.opts.demo ? 12 : 320);
    noPlate();
    drawResult();
    show('result');
  }
  function drawResult() {
    var s = L.summary(S.today.g), b = L.bars(S.day, s.score), cut = s.lead.lastIndexOf(' ');
    $('result').classList.toggle('best', s.mark === 3);
    $('result').classList.toggle('lost', !s.home);
    $('headline').textContent = s.headline;
    $('lead').innerHTML = '<span>' + s.lead.slice(0, cut) + '</span> <span>' + s.lead.slice(cut + 1) + '</span>';
    $('bigart').innerHTML = A.marble(88);
    $('score').textContent = '1';
    Core.fx.countUp($('score'), s.drop, 500);
    $('of').textContent = s.of;
    $('pips').innerHTML = [0, 1, 2].map(function (k) {
      return '<i' + (k < s.mark ? ' class="full"' : '') + ' style="--k:' + k + '">' + A.pip(k < s.mark) + '</i>';
    }).join('');
    // the bars: a stack of small marbles for each drop the sample players came home on, and a tag over the player's own
    $('bars').innerHTML = b.bins.map(function (bin) {
      var units = bin.count ? Math.max(1, Math.round(bin.count / b.max * 6)) : 0, stack = '';
      while (units-- > 0) stack += '<i></i>';
      return '<div class="col' + (bin.you ? ' you' : '') + '">' + (bin.you ? '<span class="who">You</span>' : '') + '<span class="n">' + bin.count + '</span>' +
        '<div class="stack">' + (stack || '<i class="none"></i>') + '</div><span class="lab">' + bin.label + '</span></div>';
    }).join('');
    $('cap').textContent = b.caption;
    $('copy').textContent = W.copy;
  }
  // Everyone: the machine as dealt, with a ring on the flipper where most first drops went wrong and a tag on the player's own.
  function drawShared() {
    var g = S.today.g, z = g.puzzle, k = L.shared(S.day, g), lay = A.layout(FW, z, { h: 268, rail: 6 }), r = Math.round(lay.S * 0.47), html, p, who, at;
    html = A.machine(lay, z, { bare: true }) + tagsHtml(lay, z);
    for (p = 0; p < z.flippers.length; p++) html += flipHtml(lay, z, p, false);
    if (k.culprit >= 0) html += A.svg(lay.bw, lay.bh, A.callout(lay, lay.flippers[k.culprit]), 'ring');
    if (k.yours >= 0) html += '<span class="who">You</span>';
    $('mini').innerHTML = html;
    each($('mini').querySelectorAll('.flip'), function (el, n) { el.classList.toggle('r', !!z.start[n]); });
    // The tag rests where it covers least: on the ring when the player slipped where most did, close by its own flipper when not.
    who = $('mini').querySelector('.who');
    if (who) {
      at = k.yours === k.culprit ? A.spot(lay, z.start, lay.flippers[k.yours], r, r, who.offsetWidth || 38, 22, [])
        : A.spot(lay, z.start, lay.flippers[k.yours], 30, 28, who.offsetWidth || 38, 22, []);
      who.style.left = at.x + 'px';
      who.style.top = at.y + 'px';
      // away from the ring a short line ties the tag to its own flipper, so it is never read as a neighbor's
      if (k.yours !== k.culprit) who.insertAdjacentHTML('beforebegin', A.svg(lay.bw, lay.bh, A.leader(lay.flippers[k.yours], at), 'lead'));
    }
    $('line').textContent = k.line;
    $('thread').textContent = k.thread;
  }
  function copyLine() {
    if (S.view !== 'result') return;
    tapSound();
    Core.fx.pop($('copy'), { scale: 0.94, ms: 160 });
    Core.copy(L.copyLine(S.day, S.today.g.score)).then(function (ok) {
      if (S.view !== 'result') return;
      $('copy').textContent = ok ? W.copied : W.failed;
      if (S.copyOff) S.copyOff();
      S.copyOff = Core.after(1600, function () { S.copyOff = null; $('copy').textContent = W.copy; });
    });
  }
  // Until the first move the loose flippers hop in turn, one every two seconds or so.
  function idle() {
    if (S.idleOff) S.idleOff();
    S.idleOff = Core.every(2200, function (n) {
      var loose;
      if (S.moved || S.practice || S.view !== 'play' || S.anim || S.winning) return;
      loose = S.today.g.puzzle.loose;
      Core.fx.pop(D.flips[loose[n % loose.length]], { scale: 1.1, ms: 300 });
    });
  }
  function startDay(day) {
    calm();
    S.day = day; S.today = newSeat(L.createGame(day)); S.practice = null; S.started = true; S.winning = false; S.moved = false;
    frame.classList.remove('practice');
    show('play');
    build();
    paint();
    idle();
    Core.reportDay(day);
  }

  // ---- the tutorial: a machine of two rows and two marbles. Watch one marble, send the next, then set the machine right ----
  function openTutorial() {
    var saved = S.started ? S.view : null;       // help can be asked for at any time, so the day is kept and given back
    function parts() { return [D.zone, $('main')]; }
    calm();
    S.practice = newSeat(L.createPractice());
    S.tut = { missed: false, finished: false };
    frame.classList.add('practice');
    show('play');
    build();
    paint();
    S.tutor = Core.tutorial({
      steps: [
        // watch: the hand presses Drop. Marble 1 rolls off the top flipper the way it leans, and the flipper tips over behind it
        { at: parts, say: T.steps[0], wait: 'watch', lead: 1000, ms: 2000, pad: 3, handAt: [0.82, 0.86],
          play: function () { if (S.practice && S.practice.g.drops === 0) tapMain(); } },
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
        if (saved === null) { startDay(S.day); return; }       // a first visit: today starts now
        show(saved);                                            // help: the day comes back as it was left
        if (saved === 'play') { build(); paint(); idle(); }
      }
    });
  }

  // ---- taps: one listener ----
  frame.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (now() < S.lock) return;
    // While marbles roll, a tap anywhere ends the drop where it would have ended, and is used up by it.
    // Help and sound keep their own work.
    if (S.anim && !(b && (b.id === 'help' || b.id === 'sound'))) { settle(); return; }
    if (!b) { if (ev.target.closest('.railzone')) tapRail(); return; }
    if (b.classList.contains('flip')) tapFlip(+b.getAttribute('data-p'), b);
    else if (b.id === 'main') tapMain();
    else if (b.id === 'copy') copyLine();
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
  // a day in play: one drop as dealt has missed, its stray road is on the board, and a loose flipper on that road is tipped
  function demoPlay() {
    var st = S.today, g = L.act(st.g, { type: 'drop' }), j = L.lastRun(g), z = g.puzzle, on;
    on = j.stops[j.stray].filter(function (p) { return z.flippers[p].loose; });
    st.ghost = { j: j, b: j.stray };
    st.g = L.act(g, { type: 'flip', flipper: on.length ? on[on.length - 1] : z.loose[0] });
    S.moved = true;
    paint();
  }
  // a day that ended well: one miss, the fix, and home on the second drop
  function demoEnd() {
    var g = S.today.g;
    L.scriptedDay(S.day).forEach(function (a) { if (g.outcome === null) g = L.act(g, a); });
    S.today.g = g;
  }
  drawKeys();
  Core.ready.then(function () {
    var demo = Core.opts.demo;
    drawKeys();
    if (Core.wantsTutorial(SLUG)) { openTutorial(); return; }
    startDay(S.day);
    if (demo === 'play') demoPlay();
    if (demo === 'result' || demo === 'community') {
      demoEnd();
      drawResult();
      show('result');
      if (demo === 'community') { show('community'); drawShared(); }
    }
    if (demo === 'selftest') selftest();
  });

  // ---- the self-test ----
  function selftest() {
    Core.selftest(function (step, expect) {
      function clean(o) { var bad = Core.audit(o); expect(!bad.length, bad.join('; ')); }
      function words(s) { return s.split(/\s+/).filter(Boolean).length; }
      function flat(el) { return el.textContent.replace(/\s+/g, ' ').trim(); }
      function tut() { return frame.querySelector('.tut'); }
      function label() { return $('mainlabel').textContent; }
      function dull() { return $('main').classList.contains('dull'); }
      function main() { $('main').click(); }
      function flip(p) { D.flips[p].click(); }
      function plateSays() { return D.plate.hidden ? '' : D.plate.textContent; }
      function shown() { return D.flips.map(function (el) { return el.classList.contains('r') ? 1 : 0; }); }
      function same(a, b) { return a.join('') === b.join(''); }
      function marks(kind) { return D.marbles.filter(function (el) { return el.getAttribute('data-in') === kind; }).length; }
      function onRail() { return marks(''); }
      // a whole drop: one tap, or one tap a marble on day one
      function drop() { main(); while (waiting(seat())) main(); }
      var z = L.buildPuzzle(S.day), day0 = S.day;

      step('first screen', function () {
        var box = Core.box($('machine'));
        expect(flat($('goal')) === W.goal && words(W.goal) <= 8, 'the goal line reads "' + flat($('goal')) + '"');
        expect(D.flips.length === z.flippers.length && D.marbles.length === z.marbles, 'the machine does not match the day');
        expect(label() === 'Drop, 6 left' && !dull(), 'the button reads "' + label() + '"');
        expect($('day').textContent === '#' + S.day, 'the day is not shown');
        expect(same(shown(), z.start) && onRail() === z.marbles, 'the machine is not as dealt');
        D.flips.forEach(function (el, p) {
          var c = Core.box(el);
          expect(c.w >= 40 && c.h >= 40, 'flipper ' + p + ' is a target under 40 px');
          expect(c.x >= box.x - 0.5 && c.x + c.w <= box.x + box.w + 0.5 && c.y >= box.y && c.y + c.h <= box.y + box.h, 'flipper ' + p + ' leaves the machine');
          expect(!!el.querySelector('.pin path') === !z.flippers[p].loose, 'flipper ' + p + ' does not show whether it is bolted');
        });
        D.marbles.forEach(function (el) { expect(parseFloat(getComputedStyle(el.querySelector('b')).fontSize) >= 24, 'a marble numeral is under 24 px'); });
        each($('machine').querySelectorAll('.tag'), function (el) { expect(parseFloat(getComputedStyle(el).fontSize) >= 24, 'a cup numeral is under 24 px'); });
        expect($('machine').querySelectorAll('.tag').length === z.marbles, 'a cup that wants a marble has no tag');
        expect(D.plate.hidden && D.ghost.hidden && !D.road.innerHTML, 'the fresh board is not bare');
        clean({ words: 16, goal: true });
      });
      step('a tap tips a loose flipper, and a bolted one says why', function () {
        var a = z.loose[0], pinned = z.flippers.map(function (f) { return f.loose; }).indexOf(false), before;
        flip(a);
        expect(S.today.g.leans[a] !== z.start[a] && same(shown(), S.today.g.leans) && S.today.g.flips === 1, 'the tap did not tip the flipper');
        expect(label() === 'Drop, 6 left' && !dull(), 'the button reads "' + label() + '"');
        flip(a);
        expect(same(shown(), z.start), 'a second tap did not tip it back');
        before = S.today.g;
        flip(pinned);
        expect(S.today.g === before && plateSays() === W.pinned, 'a bolted flipper did not say why');
        $('machine').querySelector('.railzone').click();
        expect(S.today.g === before && plateSays() === W.rail, 'a tap on the waiting marbles was not answered');
        clean({ words: 16, goal: true, minGoal: 18 });
      });
      step('a miss shows the stray road and gives the setting back', function () {
        var j = L.judge(z, z.start), before;
        if (L.oneByOne(S.day) && j.ran > 1) {                  // day one: one marble for one tap, so the flip is seen
          main();
          expect(!!S.today.run && S.today.run.next === 1 && marks('tick') === 1 && onRail() === z.marbles - 1, 'day one did not send one marble for one tap');
          expect(label() === W.next && !dull(), 'between marbles the button reads "' + label() + '"');
          expect(shown()[0] !== z.start[0], 'the top flipper did not tip behind the marble');
          before = S.today.g;
          flip(z.loose[0]);
          expect(S.today.g === before && plateSays() === W.busy, 'a flipper tipped in the middle of a drop');
          clean({ words: 16, goal: true, minGoal: 18 });
          while (waiting(S.today)) main();
        } else drop();
        expect(S.today.g.drops === 1 && S.today.g.outcome === null && !S.anim && !S.today.run, 'the first drop did not end as a miss');
        expect(same(shown(), z.start) && onRail() === z.marbles, 'the setting did not come back after the miss');
        expect(!D.ghost.hidden && D.ghost.querySelector('b').textContent === String(j.stray + 1) && !!D.ghost.querySelector('.badge path'), 'the stray marble is not left in its cup with a cross');
        expect(D.road.querySelectorAll('path').length === 2 && D.road.querySelectorAll('circle').length === 0, 'the stray road is not drawn alone');
        expect(plateSays() === W.stray, 'the plate does not say why');
        expect(label() === W.tip && dull(), 'after a miss the button reads "' + label() + '"');
        clean({ words: 16, goal: true, minGoal: 18 });
      });
      step('a setting already tried is refused at no cost', function () {
        var before = S.today.g, a = z.loose[0];
        main();
        expect(S.today.g === before && plateSays() === W.tip, 'the same setting was dropped twice running');
        flip(a);
        expect(label() === 'Drop, 5 left' && !dull(), 'with a new setting the button reads "' + label() + '"');
        expect(!D.ghost.hidden && D.road.querySelectorAll('path').length === 2, 'the stray road went before the next drop');
        flip(a);
        expect(label() === W.tried && dull(), 'back on the tried setting the button reads "' + label() + '"');
        before = S.today.g;
        main();
        expect(S.today.g === before && S.today.g.drops === 1 && plateSays() === W.tried, 'a setting already tried cost a drop');
        clean({ words: 16, goal: true, minGoal: 18 });
      });
      step('help keeps the day', function () {
        var kept = S.today.g;
        $('help').click();
        expect(!!tut() && !!S.practice && frame.classList.contains('practice') && D.flips.length === 3, 'help did not open the practice machine');
        frame.querySelector('.tut-skip').click();
        expect(!tut() && !S.practice && S.today.g === kept && D.flips.length === z.flippers.length, 'help did not give the day back');
        expect(same(shown(), kept.leans) && !D.ghost.hidden && label() === W.tried && dull(), 'the day did not come back as it was left');
        clean({ words: 16, goal: true, minGoal: 18 });
      });
      step('every marble home ends the day, and two quick taps stop on the result', function () {
        L.solutionSteps(S.today.g).forEach(function (a) { if (a.type === 'flip') flip(a.flipper); });
        expect(same(shown(), z.solution) && label() === 'Drop, 5 left' && !dull(), 'on the working setting the button reads "' + label() + '"');
        drop();
        main();
        flip(z.loose[0]);
        expect(S.view === 'result' && S.today.g.outcome === 'solved' && S.today.g.drops === 2 && !S.winning, 'the result did not open, or a second tap went through it');
        expect($('score').textContent === '2' && $('of').textContent === 'of 6' && flat($('lead')) === 'Home on drop',
          'the score reads "' + flat($('lead')) + ' ' + $('score').textContent + ' ' + $('of').textContent + '"');
        expect($('headline').textContent === L.HEADLINES[1] && $('pips').querySelectorAll('.full').length === 3 && $('result').classList.contains('best'), 'two drops do not show three pips and the stars');
        expect($('bars').children.length === 7 && $('bars').querySelectorAll('.you').length === 1 && $('bars').children[1].classList.contains('you') && !!$('bars').children[1].querySelector('.who'),
          'the bars do not show the player on drop 2');
        expect(/sample players/.test($('cap').textContent), 'the bars do not say the players are samples');
        expect($('machine').hidden && $('goal').hidden && !$('copy').hidden && label() === W.see && !dull(), 'the result is not laid out as a result');
        return Core.wait(40).then(function () { clean({ words: 24 }); });
      });
      step('help on the result', function () {
        var score = $('score').textContent;
        $('help').click();
        expect(!!tut() && !!S.practice && S.view === 'play' && !$('machine').hidden && $('result').hidden, 'help did not open on the result');
        frame.querySelector('.tut-skip').click();
        expect(!tut() && !S.practice && S.view === 'result' && !$('result').hidden && $('machine').hidden && $('score').textContent === score, 'help did not give the result back');
        clean({ words: 24 });
      });
      step('the line to copy', function () {
        var line = L.copyLine(S.day, S.today.g.score);
        expect(line.indexOf('Clackworks #' + S.day + ' xO') === 0, 'the line reads "' + line + '"');
        $('copy').click();
        return Core.wait(300).then(function () {
          var said = $('copy').textContent;
          expect(said === W.copied || said === W.failed, 'Copy did not say how it went: "' + said + '"');
          clean({ words: 24 });
        });
      });
      step('everyone', function () {
        var k = L.shared(S.day, S.today.g);
        main();
        expect(S.view === 'community' && !$('shared').hidden && $('result').hidden && $('copy').hidden, 'the shared screen did not open');
        expect($('line').textContent === k.line && /sample players/.test(k.line), 'the sentence reads "' + $('line').textContent + '"');
        expect($('thread').textContent === W.thread, 'the question for the thread is missing');
        expect($('mini').querySelectorAll('.flip').length === z.flippers.length && !$('mini').querySelector('button'), 'the small machine is wrong, or looks tappable');
        expect(!!$('mini').querySelector('svg.ring circle') && $('mini').querySelectorAll('.who').length === 1, 'the ring or the player\'s own tag is missing');
        expect((k.yours >= 0 && k.yours !== k.culprit) === !!$('mini').querySelector('svg.lead path'), 'away from the ring the player\'s tag must be tied to its flipper, and on the ring it needs no line');
        each($('mini').querySelectorAll('.who'), function (el) {
          var t = Core.box(el), m = Core.box($('mini'));
          expect(t.w >= 30 && t.x >= m.x && t.x + t.w <= m.x + m.w && t.y >= m.y && t.y + t.h <= m.y + m.h, 'the player\'s tag leaves the small machine');
        });
        expect(label() === W.nextDay && !dull(), 'the button reads "' + label() + '"');
        clean({ words: 24 });
      });
      step('next day', function () {
        main();
        z = L.buildPuzzle(S.day);
        expect(S.day === L.nextDayOf(day0) && S.view === 'play' && S.today.g.drops === 0 && S.today.g.outcome === null, 'the next day did not start');
        expect(D.flips.length === z.flippers.length && D.marbles.length === z.marbles && same(shown(), z.start), 'the next day is not drawn');
        expect(label() === 'Drop, 6 left' && !dull() && D.ghost.hidden && D.plate.hidden && !$('machine').hidden && !$('goal').hidden, 'the next day does not open fresh');
        clean({ words: 16, goal: true });
      });
      step('six misses end the day with one pip', function () {
        var home = L.looseMask(z, z.solution), n = 0, m, want;
        function set(p) { if (S.today.g.leans[p] !== want[p]) flip(p); }
        for (m = 0; m < (1 << z.loose.length) && n < 6; m++) {
          if (m === home) continue;
          want = L.looseLeans(z, m);
          z.loose.forEach(set);
          drop();
          n++;
          if (n < 6) expect(S.view === 'play' && S.today.g.drops === n && label() === W.tip && dull() && same(shown(), want), 'miss ' + n + ' did not give the setting back');
        }
        expect(S.view === 'result' && S.today.g.outcome === 'failed' && !S.winning, 'six misses did not end the day');
        expect($('score').textContent === '6' && flat($('lead')) === 'Out after drop' && $('headline').textContent === L.HEADLINES[6], 'the lost day reads "' + $('headline').textContent + '"');
        expect($('pips').querySelectorAll('.full').length === 1 && $('result').classList.contains('lost') && !$('result').classList.contains('best'), 'a lost day does not show one pip');
        expect($('bars').lastElementChild.classList.contains('you'), 'the player is not on the last bar');
        return Core.wait(40).then(function () {
          clean({ words: 24 });
          main();
          expect(S.view === 'community' && !$('shared').hidden, 'the shared screen did not open after a lost day');
          clean({ words: 24 });
        });
      });
      step('tutorial: watch', function () {
        $('help').click();
        expect(!!tut() && tut().getAttribute('data-step') === '1' && words(frame.querySelector('.tut-say').textContent) <= 8, 'the first step is missing or over eight words');
        expect(S.practice.g.drops === 1 && !!S.practice.run && S.practice.run.next === 1 && marks('tick') === 1 && onRail() === 1, 'the watched marble did not roll home alone');
        expect(shown()[0] === 1, 'the top flipper did not tip behind it');
        expect(label() === W.next && !dull(), 'after the watched marble the button reads "' + label() + '"');
        clean();
      });
      step('tutorial: try', function () {
        var before;
        frame.querySelector('.tut-next').click();
        expect(tut().getAttribute('data-step') === '2', 'the second step did not open');
        before = S.practice.g;
        flip(2);
        expect(S.practice.g === before && S.practice.run.next === 1, 'a tap off the ring got through');
        clean();
        main();
        expect(S.practice.g.drops === 1 && !S.practice.run && S.tut.missed, 'marble 2 did not stray');
        expect(same(shown(), [0, 0, 1]) && !D.ghost.hidden && D.ghost.querySelector('b').textContent === '2' && plateSays() === W.stray, 'the miss is not shown as a miss');
        return Core.wait(60);
      });
      step('tutorial: finish', function () {
        var before = S.practice.g;
        expect(tut().getAttribute('data-step') === '3', 'the miss did not move to step 3');
        expect(D.road.querySelectorAll('circle').length === 1 && label() === W.tip && dull(), 'the loose flipper is not ringed, or the button reads "' + label() + '"');
        clean();
        main();
        expect(S.practice.g === before, 'the tried setting was dropped again in practice');
        flip(0);
        expect(S.practice.g === before && plateSays() === W.pinned, 'a bolted practice flipper tipped');
        flip(2);
        expect(S.practice.g.leans[2] === 0 && label() === 'Drop, 5 left' && !dull() && D.road.querySelectorAll('circle').length === 0, 'the tip did not light the button');
        clean();
        main();
        expect(S.practice.g.outcome === 'solved' && marks('tick') === 2 && label() === W.home && dull(), 'the practice was not finished');
        return Core.wait(60);
      });
      step('tutorial: play today', function () {
        var card;
        expect(tut().getAttribute('data-step') === 'go' && !!frame.querySelector('.tut-go'), 'no Play today button');
        card = Core.box('.tut-bubble');
        expect(card.y + card.h <= Core.box(D.zone).y + 2, 'the last card covers the finished practice machine');
        clean();
        frame.querySelector('.tut-go').click();
        expect(!tut() && !S.practice && S.view === 'community' && $('mini').children.length > 0 && !$('shared').hidden, 'the shared screen did not come back after the tutorial');
        clean({ words: 24 });
        main();
        expect(S.view === 'play' && S.day === L.nextDayOf(L.nextDayOf(day0)) && label() === 'Drop, 6 left', 'the day after did not start');
        clean({ words: 16, goal: true });
      });
    });
  }
})();
