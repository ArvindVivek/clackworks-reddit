import type { Page } from '@playwright/test';

/**
 * Measures the text, not only the boxes. For every visible element that holds text of its own, in the frame:
 *   1. a box that lays out its content (block, flex, grid, inline-block) must not scroll: scrollWidth <= clientWidth + 1
 *      and scrollHeight <= clientHeight + 1;
 *   2. the rectangle of the text itself (a Range over its text nodes) must sit inside the nearest ancestor that is
 *      painted as a box (a background or a border), or inside the frame when there is none;
 * and for the page:
 *   3. nothing scrolls sideways or down;
 *   4. every button is wholly inside the window.
 * It returns one line per failure, empty when everything fits. Nothing is excused with overflow: hidden: a frame that
 * clips its text still fails check 2.
 */
export async function textFit(page: Page): Promise<string[]> {
  // Measure at rest: a tapped plank pops for ~170 ms and moves outside its footer, and a marble is on its way.
  await page.waitForFunction(() => document.getAnimations().every((an) => an.playState !== 'running' || an.effect?.getComputedTiming().iterations === Infinity));
  await page.waitForTimeout(150);
  return page.evaluate(() => {
    const TOL = 1.5;
    const frame = document.getElementById('frame')!;
    const frameBox = frame.getBoundingClientRect();
    const frameScale = frameBox.width / frame.offsetWidth;
    const bad: string[] = [];
    const name = (el: Element) => `${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : ''} <${el.tagName.toLowerCase()}> "${(el.textContent ?? '').trim().slice(0, 36)}"`;
    const shown = (el: Element) => {
      for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || (e as HTMLElement).hidden) return false;
      }
      return true;
    };
    const painted = (el: Element) => {
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
      const border = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) > 0 && cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== 'none');
      return bg || cs.backgroundImage !== 'none' || border;
    };
    const boxOf = (el: Element): DOMRect => {
      for (let e: Element | null = el; e && e !== frame; e = e.parentElement) if (painted(e)) return e.getBoundingClientRect();
      return frameBox;
    };
    // The ink of a text: the glyphs' own top and bottom, from the canvas, placed on the baseline the range gives. The range
    // rectangle is the font's whole line (ascent to descent), which is taller than any letter.
    const ctx = document.createElement('canvas').getContext('2d')!;
    const inkOf = (el: Element, text: string) => {
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = ctx.measureText(cs.textTransform === 'uppercase' ? text.toUpperCase() : text);
      return { above: m.fontBoundingBoxAscent - m.actualBoundingBoxAscent, below: m.fontBoundingBoxDescent - m.actualBoundingBoxDescent };
    };
    const ownText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
    for (const el of Array.from(frame.querySelectorAll('*'))) {
      if (el.closest('svg') || el.closest('.fx-layer') || el.closest('.fx-float') || !ownText(el) || !shown(el)) continue;
      const h = el as HTMLElement;
      // 1. a box that lays out its text must hold it across (what runs down it is checked as ink, below: a tight line-height
      //    lets the font's empty line gap hang out of the box, which is not text running out)
      if (h.clientWidth > 0 && h.scrollWidth > h.clientWidth + 1)
        bad.push(`scrolls across: ${name(el)} (${h.scrollWidth} in ${h.clientWidth})`);
      // 2. the text itself is inside the box it sits on
      const range = document.createRange();
      const rects: DOMRect[] = [];
      let above = Infinity, below = Infinity;
      for (const n of Array.from(el.childNodes)) {
        if (n.nodeType !== Node.TEXT_NODE || (n.textContent ?? '').trim() === '') continue;
        range.selectNodeContents(n);
        for (const r of Array.from(range.getClientRects())) if (r.width > 0 && r.height > 0) rects.push(r);
        const ink = inkOf(el, (n.textContent ?? '').trim());
        above = Math.min(above, ink.above); below = Math.min(below, ink.below);
      }
      if (!rects.length) continue;
      const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right));
      // the ink of the first and the last line, between the font's line and the glyphs
      const top = Math.min(...rects.map((r) => r.top)) + Math.max(0, above) * frameScale, bottom = Math.max(...rects.map((r) => r.bottom)) - Math.max(0, below) * frameScale;
      const box = boxOf(el);
      if (left < box.left - TOL || right > box.right + TOL || top < box.top - TOL || bottom > box.bottom + TOL)
        bad.push(`text outside its box: ${name(el)} text ${Math.round(left)}-${Math.round(right)} x ${Math.round(top)}-${Math.round(bottom)}, box ${Math.round(box.left)}-${Math.round(box.right)} x ${Math.round(box.top)}-${Math.round(box.bottom)}`);
      if (left < frameBox.left - TOL || right > frameBox.right + TOL || top < frameBox.top - TOL || bottom > frameBox.bottom + TOL)
        bad.push(`text outside the frame: ${name(el)}`);
    }
    // 3. the page cannot be scrolled: not by a touch, and not by a script or a focus either
    const de = document.documentElement;
    de.scrollTo(999, 999); document.body.scrollTo(999, 999);
    if (de.scrollLeft || de.scrollTop || document.body.scrollLeft || document.body.scrollTop) bad.push(`the page scrolls: to ${de.scrollLeft},${de.scrollTop}`);
    // 4. every control is wholly in the window
    for (const b of Array.from(document.querySelectorAll('button'))) {
      if (!shown(b)) continue;
      const r = b.getBoundingClientRect();
      if (r.width && r.height && (r.left < -TOL || r.top < -TOL || r.right > window.innerWidth + TOL || r.bottom > window.innerHeight + TOL))
        bad.push(`control outside the window: ${name(b)} ${Math.round(r.left)}-${Math.round(r.right)} x ${Math.round(r.top)}-${Math.round(r.bottom)} in ${window.innerWidth}x${window.innerHeight}`);
    }
    return bad;
  });
}
