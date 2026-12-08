/* Clackworks: every picture, and where each thing sits.
 * Nothing here touches the page when the file loads, so the tests can read the layout and the timing. */
var ClackArt = (function () {
  'use strict';

  // Eight colors: three woods, the wall, the ink and two paints, and the paper of the labels.
  var C = { wall: '#F5ECD8', birch: '#EBD3A4', shade: '#C7A369', walnut: '#8A5A33', ink: '#43260F', coral: '#C9452E', teal: '#17706E', paper: '#FFF9EC' };
  var TILT = 20;                       // how far a flipper leans, in degrees
  var SLOPE = Math.tan(TILT * Math.PI / 180), SIN = Math.sin(TILT * Math.PI / 180), COS = Math.cos(TILT * Math.PI / 180);

  // Where everything in the machine sits, in pixels of the machine's own box (the board element).
  // W is the frame's width. The practice machine keeps clear of the tutorial's sentence above it.
  // o.h and o.rail make a shorter machine with no rail row, for the picture on the shared screen.
  function layout(W, puzzle, o) {
    o = o || {};
    var wide = W > 340, rows = puzzle.rows, cupCount = rows + 1, practice = !!puzzle.practice;
    var bw = W - 20, bh = o.h || (wide ? 342 : 318), top = practice ? bh - 256 : 0;
    var cupH = wide ? 70 : 68, rail = o.rail || (wide ? 44 : 42);
    var V = Math.min(72, Math.floor((bh - top - rail - cupH) / rows));
    var S = Math.min(rows >= 4 ? 70 : 84, Math.floor((bw - 8) / cupCount));
    var R = rows >= 4 ? 16 : 18, th = rows >= 4 ? 10 : 12, len = Math.min(62, Math.round(S * 0.8));
    rail += bh - top - rail - cupH - V * rows;          // height left over goes to the rail row, where the plate rests
    var cx = bw / 2, cupTop = top + rail + V * rows, railY = top + rail - R - 3, flippers = [], cups = [], slots = [], r, i, c, k;
    for (r = 0; r < rows; r++) {
      for (i = 0; i <= r; i++) {
        var x = cx + (i - r / 2) * S, y = top + rail + V * (r + 1) - 12;
        flippers.push({ r: r, i: i, x: x, y: y, rest: { x: x, y: y - th / 2 - R },
          box: { x: x - S / 2, y: top + rail + V * r, w: S, h: V } });
      }
    }
    for (c = 0; c < cupCount; c++) {
      cups.push({ x: cx + (c - rows / 2) * S, y: cupTop + R + 4, r: R + 2,
        tag: { x: cx + (c - rows / 2) * S - 16, y: cupTop + 2 * R + 8, w: 32, h: 24 } });
    }
    // The marbles wait on a rail that slopes down to the gate over the top flipper. Slot 0 is the gate.
    for (k = 0; k < puzzle.marbles; k++) slots.push({ x: cx - k * (2 * R + 1), y: Math.max(top + R, railY - 1.5 * k) });
    return { W: W, wide: wide, practice: practice, bw: bw, bh: bh, top: top, rail: rail, V: V, S: S, R: R, th: th, len: len, cx: cx,
      rows: rows, cupTop: cupTop, flippers: flippers, cups: cups, slots: slots,
      // the free strip: the right half of the rail row, where the reason for a refused tap rests
      plate: { x: cx + R + 10, y: top + Math.max(2, railY - 17 - top), w: bw - 2 - (cx + R + 10), h: 34 } };
  }

  // How fast a drop is shown. A full drop on four rows is brisk, so that it stays under four seconds. The practice
  // machine, and a day that sends one marble a tap, run a third slower so that each flip can be followed.
  function pace(puzzle, single) { return puzzle.practice || single ? 1.35 : puzzle.rows >= 4 ? 0.8 : 1; }

  // One run of marbles as a list of moves in time. run is a judged drop from the rules, from and to
  // say which marbles go (to is one past the last), and o.gap and o.pace set the show: sequential at
  // an even pace for a drop, close together and quick for the clatter at the end.
  //   marbles[n] = { b, t0, t1, cup, ok, keys: [{ t, x, y, fall }] }   fall: this leg speeds up as it goes
  //   events     = [{ t, type: 'tip', p, lean } | { t, type: 'cup', b, cup, ok }], in order of time
  function timeline(lay, run, from, to, o) {
    o = o || {};
    var pace = o.pace || 1, gap = o.gap == null ? 130 : o.gap, lap = o.lap || 0, marbles = [], events = [], t = o.start || 0, b, r;
    for (b = from; b < to; b++) {
      var keys = [{ t: t, x: lay.slots[0].x, y: lay.slots[0].y, fall: false }], t0 = t, at = t + 150 * pace, f, way, next;
      keys.push({ t: at, x: lay.flippers[run.stops[b][0]].rest.x, y: lay.flippers[run.stops[b][0]].rest.y, fall: true });
      for (r = 0; r < lay.rows; r++) {
        f = lay.flippers[run.stops[b][r]]; way = run.roads[b][r] ? 1 : -1;
        at += 95 * pace;                                // it rolls down the plank to the low end
        keys.push({ t: at, x: f.rest.x + way * lay.len * 0.46, y: f.rest.y + SLOPE * lay.len * 0.46, fall: false });
        events.push({ t: at, type: 'tip', p: run.stops[b][r], lean: run.roads[b][r] ? 0 : 1, b: b });
        at += 115 * pace;                               // and drops to the flipper below, or into a cup
        next = r + 1 < lay.rows ? lay.flippers[run.stops[b][r + 1]].rest : lay.cups[run.cups[b]];
        keys.push({ t: at, x: next.x, y: next.y, fall: true });
      }
      events.push({ t: at, type: 'cup', b: b, cup: run.cups[b], ok: run.ok[b] });
      marbles.push({ b: b, t0: t0, t1: at, cup: run.cups[b], ok: run.ok[b], keys: keys });
      t = lap ? t0 + lap * pace : at + gap * pace;
    }
    events.sort(function (p, q) { return p.t - q.t; });
    return { ms: marbles.length ? Math.max.apply(null, marbles.map(function (m) { return m.t1; })) : 0, marbles: marbles, events: events };
  }
  // Where a marble of the timeline is at time t.
  function marbleAt(m, t) {
    var keys = m.keys, n, a, z, k;
    if (t <= keys[0].t) return { x: keys[0].x, y: keys[0].y };
    for (n = 1; n < keys.length; n++) {
      if (t > keys[n].t) continue;
      a = keys[n - 1]; z = keys[n]; k = (t - a.t) / (z.t - a.t);
      return { x: a.x + (z.x - a.x) * (z.fall ? Math.sqrt(k) : k), y: a.y + (z.y - a.y) * (z.fall ? k * k : k) };
    }
    return { x: keys[keys.length - 1].x, y: keys[keys.length - 1].y };
  }
  // The road one marble took, as the points it rested on: the gate, each flipper, the cup.
  function roadOf(lay, run, b) {
    var pts = [{ x: lay.slots[0].x, y: lay.slots[0].y }];
    run.stops[b].forEach(function (p) { pts.push({ x: lay.flippers[p].rest.x, y: lay.flippers[p].rest.y }); });
    pts.push({ x: lay.cups[run.cups[b]].x, y: lay.cups[run.cups[b]].y });
    return pts;
  }

  // ---------------------------------------------------------------- drawings
  var INK = 'rgba(67,38,15,', LIGHT = 'rgba(255,249,236,';
  function n1(v) { return (Math.round(v * 10) / 10).toString(); }
  function svg(w, h, body, cls) {
    return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' width="' + n1(w) + '" height="' + n1(h) + '" viewBox="0 0 ' + n1(w) + ' ' + n1(h) + '" aria-hidden="true">' + body + '</svg>';
  }

  // The board itself: birch with a round top, its lower edge in shade, light along the curve, and
  // faint grain across the field where the machine sits. The crown and the labels stay plain.
  function board(W) {
    var l = 6, r = W - 6, sh = 56, rx = (W - 12) / 2, b = 504, y, k = 0, grain = '';
    var d = 'M' + l + ' ' + (b - 12) + 'V' + sh + 'A' + rx + ' 52 0 0 1 ' + r + ' ' + sh + 'V' + (b - 12) +
      'Q' + r + ' ' + b + ' ' + (r - 12) + ' ' + b + 'H' + (l + 12) + 'Q' + l + ' ' + b + ' ' + l + ' ' + (b - 12) + 'Z';
    for (y = 132; y < 432; y += 37, k++) {
      var a = k % 2 ? 5 : -4, q = (W - 28) / 4;
      grain += '<path d="M14 ' + y + 'q' + n1(q / 2) + ' ' + a + ' ' + n1(q) + ' 0t' + n1(q) + ' 0t' + n1(q) + ' 0t' + n1(q) + ' 0" fill="none" stroke="' + C.shade + '" stroke-opacity="0.3" stroke-width="1.3" stroke-linecap="round"/>';
    }
    return svg(W, 512,
      '<path d="' + d + '" fill="' + C.shade + '" transform="translate(0 3)"/>' +
      '<path d="' + d + '" fill="' + C.birch + '"/>' +
      '<path d="M' + (l + 3) + ' ' + (sh + 1) + 'A' + (rx - 3) + ' 50 0 0 1 ' + (r - 3) + ' ' + (sh + 1) + '" fill="none" stroke="' + LIGHT + '0.8)" stroke-width="2.5" stroke-linecap="round"/>' +
      grain);
  }

  // What never moves in the machine: the rail and its gate, a wedge under each flipper, the grooves
  // a marble follows from one flipper to the next, and the cups. A spare cup has a pale dot for a tag.
  function machine(lay, puzzle, o) {
    o = o || {};
    var s = '', R = lay.R, g = lay.slots[0], yG = g.y + R + 2.5, xL = 5, yL = yG - 1.5 * (lay.cx - R - 2 - xL) / (2 * R + 1);
    if (!o.bare) {
      s += '<path d="M' + xL + ' ' + n1(yL + 2) + 'L' + n1(lay.cx - R - 2) + ' ' + n1(yG + 2) + '" stroke="' + INK + '0.22)" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M' + xL + ' ' + n1(yL) + 'L' + n1(lay.cx - R - 2) + ' ' + n1(yG) + '" stroke="' + C.walnut + '" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M' + n1(lay.cx - R + 2) + ' ' + n1(yG) + 'H' + n1(lay.cx + R - 2) + '" stroke="' + C.shade + '" stroke-width="5" stroke-linecap="round"/>' +
        '<circle cx="' + n1(lay.cx + R + 4) + '" cy="' + n1(yG - 5) + '" r="4.5" fill="' + C.walnut + '"/>';
    }
    lay.flippers.forEach(function (f) {
      [-1, 1].forEach(function (way) {
        var last = f.r + 1 >= lay.rows, to = last ? lay.cups[f.i + (way > 0 ? 1 : 0)] : lay.flippers[(f.r + 1) * (f.r + 2) / 2 + f.i + (way > 0 ? 1 : 0)];
        var x1 = f.x + way * lay.len * 0.5, y1 = f.y + SLOPE * lay.len * 0.5 + 3, x2 = to.x, y2 = last ? to.y - to.r - 1 : to.y - lay.th;
        s += '<path d="M' + n1(x1) + ' ' + n1(y1) + 'L' + n1(x2) + ' ' + n1(y2) + '" stroke="' + C.shade + '" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>';
      });
      s += '<path d="M' + n1(f.x) + ' ' + n1(f.y + 1) + 'l8 10.5h-16z" fill="' + C.walnut + '"/>';
    });
    lay.cups.forEach(function (c, k) {
      s += '<circle cx="' + n1(c.x) + '" cy="' + n1(c.y) + '" r="' + c.r + '" fill="' + C.shade + '"/>' +
        '<circle cx="' + n1(c.x) + '" cy="' + n1(c.y + 1.5) + '" r="' + (c.r - 2.5) + '" fill="' + INK + '0.16)"/>' +
        '<path d="M' + n1(c.x - c.r + 3) + ' ' + n1(c.y + 4) + 'A' + (c.r - 1) + ' ' + (c.r - 1) + ' 0 0 0 ' + n1(c.x + c.r - 3) + ' ' + n1(c.y + 4) + '" fill="none" stroke="' + LIGHT + '0.7)" stroke-width="1.6" stroke-linecap="round"/>';
      if (puzzle.wants[k] < 0) s += '<circle cx="' + n1(c.x) + '" cy="' + n1(c.tag.y + c.tag.h / 2) + '" r="4" fill="' + C.shade + '"/>';
    });
    return svg(lay.bw, lay.bh, s, 'static');
  }

  // A marble: painted wood, lit from the top left, with its shadow under it. The numeral is laid over it by the page.
  function marble(size) {
    return '<svg viewBox="0 0 40 40" width="' + size + '" height="' + size + '" aria-hidden="true">' +
      '<circle cx="20" cy="21.6" r="18" fill="' + INK + '0.3)"/>' +
      '<circle cx="20" cy="19.6" r="18" fill="' + C.coral + '"/>' +
      '<path d="M3.4 24.5A18 18 0 0 0 36.6 24.5A17.4 15.5 0 0 1 3.4 24.5Z" fill="' + INK + '0.22)"/>' +
      '<ellipse cx="11.5" cy="8.6" rx="5.6" ry="2.8" transform="rotate(-36 11.5 8.6)" fill="' + LIGHT + '0.5)"/></svg>';
  }
  // A flipper's plank: teal paint, a line of light along the top edge, shade beneath.
  function plank(len, th) {
    var h = th + 3;
    return '<svg viewBox="0 0 ' + len + ' ' + h + '" width="' + len + '" height="' + h + '" aria-hidden="true">' +
      '<rect x="0" y="3" width="' + len + '" height="' + th + '" rx="' + (th / 2) + '" fill="' + INK + '0.3)"/>' +
      '<rect x="0" y="0" width="' + len + '" height="' + th + '" rx="' + (th / 2) + '" fill="' + C.teal + '"/>' +
      '<rect x="' + (th / 2) + '" y="1.6" width="' + (len - th) + '" height="2" rx="1" fill="' + LIGHT + '0.38)"/></svg>';
  }
  // What holds a flipper. A loose one turns on a round paper knob: it is the one to tap, so it carries the
  // brightest mark on the board. A pinned one carries a hexagon bolt with a slot, in dull wood.
  function pin(loose) {
    if (loose) return '<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><circle cx="11" cy="12.6" r="7" fill="' + INK + '0.4)"/>' +
      '<circle cx="11" cy="11" r="7" fill="' + C.paper + '"/><circle cx="11" cy="11" r="3.3" fill="none" stroke="' + INK + '0.36)" stroke-width="1.7"/></svg>';
    return '<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">' +
      '<path d="M11 3.4l6.6 3.8v7.6L11 18.6l-6.6-3.8V7.2z" fill="' + INK + '0.4)" transform="translate(0 1.4)"/>' +
      '<path d="M11 3.4l6.6 3.8v7.6L11 18.6l-6.6-3.8V7.2z" fill="' + C.shade + '"/>' +
      '<path d="M11 3.4l6.6 3.8v1.8L11 5.2 4.4 9V7.2z" fill="' + LIGHT + '0.5)"/>' +
      '<path d="M7.2 12.9L14.8 8.9" stroke="' + C.ink + '" stroke-width="2.4" stroke-linecap="round"/></svg>';
  }

  // The two marks a marble takes in a cup: a tick when it is home, a cross when it is not.
  function tick(size) {
    return '<svg viewBox="0 0 20 20" width="' + size + '" height="' + size + '" aria-hidden="true"><circle cx="10" cy="10" r="9.5" fill="' + C.paper + '"/><circle cx="10" cy="10" r="8" fill="' + C.teal + '"/>' +
      '<path d="M5.6 10.4l3 3 5.8-6.6" fill="none" stroke="' + C.paper + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function cross(size) {
    return '<svg viewBox="0 0 20 20" width="' + size + '" height="' + size + '" aria-hidden="true"><circle cx="10" cy="10" r="9.5" fill="' + C.paper + '"/><circle cx="10" cy="10" r="8" fill="' + C.ink + '"/>' +
      '<path d="M6.4 6.4l7.2 7.2M13.6 6.4l-7.2 7.2" fill="none" stroke="' + C.paper + '" stroke-width="2.6" stroke-linecap="round"/></svg>';
  }
  // The sound knob: a small horn, with a stroke through it when the sound is off.
  function speaker(on) {
    return '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><path d="M4 10.5h5l6.5-5.2v17.4L9 17.5H4z" fill="' + C.paper + '"/>' +
      (on ? '<path d="M19 9.6a6.2 6.2 0 0 1 0 8.8M22 6.4a10.6 10.6 0 0 1 0 15.2" fill="none" stroke="' + C.paper + '" stroke-width="2.4" stroke-linecap="round"/>'
        : '<path d="M19 10.2l6 7.6M25 10.2l-6 7.6" fill="none" stroke="' + C.paper + '" stroke-width="2.6" stroke-linecap="round"/>') + '</svg>';
  }
  // The tutorial's pointer: a small carved hand with a painted cuff. The fingertip is 12 px across and 4 px down its box.
  var hand = '<svg viewBox="0 0 56 56" aria-hidden="true"><g transform="translate(12 4) rotate(-30)">' +
    '<g transform="translate(1.6 2.4)" fill="' + INK + '0.42)"><rect x="-5.5" y="0" width="11" height="30" rx="5.5"/><rect x="-11.5" y="19" width="25" height="26" rx="9"/><rect x="-18" y="22" width="11" height="18" rx="5.5" transform="rotate(-24 -12 31)"/><rect x="-9.5" y="41" width="21" height="10" rx="3"/></g>' +
    '<g fill="' + C.paper + '"><rect x="-5.5" y="0" width="11" height="30" rx="5.5"/><rect x="-11.5" y="19" width="25" height="26" rx="9"/><rect x="-18" y="22" width="11" height="18" rx="5.5" transform="rotate(-24 -12 31)"/></g>' +
    '<rect x="-9.5" y="41" width="21" height="10" rx="3" fill="' + C.coral + '"/>' +
    '<path d="M-2.6 4.6v20" stroke="' + C.shade + '" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/></g></svg>';
  // A pip of the mark: a small painted marble when it is won, an empty hollow when it is not.
  function pip(full) {
    if (!full) return '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="11" fill="' + C.shade + '"/><circle cx="14" cy="15.2" r="8.6" fill="' + INK + '0.16)"/></svg>';
    return '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="15.4" r="12" fill="' + INK + '0.3)"/><circle cx="14" cy="13.6" r="12" fill="' + C.coral + '"/>' +
      '<ellipse cx="8.6" cy="6.8" rx="3.8" ry="1.9" transform="rotate(-36 8.6 6.8)" fill="' + LIGHT + '0.55)"/></svg>';
  }
  // The ornament of the best mark: a star cut from paper, one on each side of the headline.
  var star = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 1.6l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.7l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z" fill="' + C.paper + '"/></svg>';

  // The road a stray marble took, as a line of dots from the gate to the cup it ended in.
  function road(lay, pts) {
    var d = pts.map(function (p, k) { return (k ? 'L' : 'M') + n1(p.x) + ' ' + n1(p.y); }).join('');
    return '<path d="' + d + '" fill="none" stroke="' + C.paper + '" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="0.1 11"/>' +
      '<path d="' + d + '" fill="none" stroke="' + C.coral + '" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="0.1 11"/>';
  }
  // The practice machine only: a dashed ring round the flipper to tip, and an arrow for the way it should fall.
  function hint(lay, f, want) {
    var r = Math.round(lay.S * 0.45), way = want ? 1 : -1, ax = f.x + way * (r - 4), ay = f.y - r + 2;
    return '<circle cx="' + n1(f.x) + '" cy="' + n1(f.y - 2) + '" r="' + r + '" fill="none" stroke="' + C.ink + '" stroke-width="2.6" stroke-dasharray="7 6" stroke-linecap="round"/>' +
      '<path d="M' + n1(f.x - way * 6) + ' ' + n1(f.y - r - 9) + 'Q' + n1(f.x + way * (r - 2)) + ' ' + n1(f.y - r - 12) + ' ' + n1(ax + way * 6) + ' ' + n1(ay + 8) + '" fill="none" stroke="' + C.ink + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M' + n1(ax + way * 6) + ' ' + n1(ay + 14) + 'l' + (-way * 8) + ' -5l' + (way * 9) + ' -5z" fill="' + C.ink + '" stroke="' + C.ink + '" stroke-width="2" stroke-linejoin="round"/>';
  }
  // The shared screen: a solid ring round the flipper that fooled most.
  function callout(lay, f) {
    var r = Math.round(lay.S * 0.47);
    return '<circle cx="' + n1(f.x) + '" cy="' + n1(f.y - 2) + '" r="' + r + '" fill="none" stroke="' + INK + '0.3)" stroke-width="5" transform="translate(0 2)"/>' +
      '<circle cx="' + n1(f.x) + '" cy="' + n1(f.y - 2) + '" r="' + r + '" fill="none" stroke="' + C.paper + '" stroke-width="5"/>';
  }

  // The shared screen: a short line from the player's tag to the knob of the flipper it names, and a dot on that knob,
  // so that a tag resting between two flippers is never read as the wrong one's.
  function leader(f, at) {
    var d = 'M' + n1(f.x) + ' ' + n1(f.y) + 'L' + n1(at.x + at.w / 2) + ' ' + n1(at.y + at.h / 2), dot = 'cx="' + n1(f.x) + '" cy="' + n1(f.y) + '"';
    return '<path d="' + d + '" fill="none" stroke="' + C.paper + '" stroke-width="6.4" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="' + C.teal + '" stroke-width="3.4" stroke-linecap="round"/>' +
      '<circle ' + dot + ' r="6.6" fill="' + C.paper + '"/><circle ' + dot + ' r="4.6" fill="' + C.teal + '"/>';
  }

  // Where a small label rests beside a flipper on the shared screen. It tries twelve places round the flipper,
  // r out from it, and takes the one that covers least: planks as they lean, cups, tags and labels already down.
  var ROUND = [-60, -120, -90, -30, -150, 0, 180, 30, 150, 60, 120, 90];
  function covered(lay, leans, box, taken) {
    var n = 0, pad = lay.th / 2 + 2;
    function near(x, y, m) { return x > box.x - m && x < box.x + box.w + m && y > box.y - m && y < box.y + box.h + m; }
    lay.flippers.forEach(function (q, p) {
      var way = leans[p] ? 1 : -1, t;
      for (t = -8; t <= 8; t++) if (near(q.x + t / 8 * lay.len / 2 * COS, q.y + way * t / 8 * lay.len / 2 * SIN, pad)) n++;
    });
    lay.cups.forEach(function (c) {
      if (near(c.x, c.y, c.r)) n += 8;
      if (near(c.tag.x + c.tag.w / 2, c.tag.y + c.tag.h / 2, c.tag.w / 2)) n += 8;
    });
    taken.forEach(function (t) { if (box.x < t.x + t.w + 2 && t.x < box.x + box.w + 2 && box.y < t.y + t.h + 2 && t.y < box.y + box.h + 2) n += 60; });
    return n;
  }
  function spot(lay, leans, f, rx, ry, w, h, taken) {
    var best = null;
    ROUND.forEach(function (deg) {
      var a = deg * Math.PI / 180;
      var x = Math.round(Math.min(lay.bw - w - 2, Math.max(2, f.x + rx * Math.cos(a) - w / 2)));
      var y = Math.round(Math.min(lay.bh - h, Math.max(0, f.y - 2 + ry * Math.sin(a) - h / 2)));
      var cost = covered(lay, leans, { x: x, y: y, w: w, h: h }, taken || []);
      if (!best || cost < best.cost) best = { x: x, y: y, w: w, h: h, cost: cost };
    });
    return best;
  }

  return { C: C, TILT: TILT, layout: layout, spot: spot, pace: pace, timeline: timeline, marbleAt: marbleAt, roadOf: roadOf, svg: svg,
    board: board, machine: machine, marble: marble, plank: plank, pin: pin, tick: tick, cross: cross, speaker: speaker,
    hand: hand, pip: pip, star: star, road: road, hint: hint, callout: callout, leader: leader };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ClackArt;
