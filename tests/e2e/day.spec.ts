import { expect, test, type Page, type Route } from '@playwright/test';
import type { DoneResponse, InitResponse, Stats } from '../../src/shared/api';

const SHOTS = 'test-results/shots';
// A day after the first, so each tap of Drop sends every marble (day one sends one at a time).
const DAY = 3;

/** The mocked server: it remembers the saved record, the player's result and a comment, like the real one. */
type Mock = {
  username: string | null;
  players?: number;
  day?: number;
  failApi?: boolean;
  record: Record<string, unknown>;
  finished: boolean;
  commented: boolean;
  posted: Record<string, unknown[]>;
};
const newMock = (over: Partial<Mock> = {}): Mock => ({ username: null, record: {}, finished: false, commented: false, posted: {}, ...over });

const stats = (players: number, streak: number): Stats => ({
  players,
  markCounts: players === 1 ? { 1: 0, 2: 0, 3: 1 } : { 1: Math.round(players * 0.08), 2: players - Math.round(players * 0.08) - Math.round(players * 0.27), 3: Math.round(players * 0.27) },
  beatPct: players > 1 ? 87 : 0,
  streak,
});

async function mockApi(page: Page, m: Mock): Promise<void> {
  await page.route('**/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/', '');
    const body: unknown = route.request().postDataJSON() as unknown;
    (m.posted[path] ??= []).push(body);
    if (m.failApi) return route.fulfill({ status: 503, body: '' });
    const json = (data: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const mine = () => stats(m.players ?? 1234, m.username ? 4 : 0);
    if (path === 'init') {
      const init: InitResponse = {
        day: m.day ?? DAY,
        username: m.username,
        record: m.record,
        stats: m.finished ? mine() : null,
        commented: m.commented,
      };
      return json(init);
    }
    if (path === 'done') {
      if (m.username) m.finished = true;
      const done: DoneResponse = { stats: mine() };
      return json(done);
    }
    if (path === 'store') {
      m.record = (body as { record: Record<string, unknown> }).record;
      return json({ ok: true });
    }
    if (path === 'comment') {
      m.commented = true;
      return json({ ok: true });
    }
    return json({}, 404);
  });
}

/** Watches for console errors and failed page errors; the mock's own 503s are expected when failApi. */
function watchErrors(page: Page, allowApiFailures: boolean): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const t = msg.text();
    if (allowApiFailures && (/status of 503/.test(t) || /^shell:/.test(t))) return;
    errors.push(t);
  });
  return errors;
}

/** Plays today's machine with real taps: the scripted day (a first drop, the flippers that fix it, the second drop). */
async function playDay(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await expect(page.locator('#main')).toBeVisible();
  const steps = await page.evaluate((day) => {
    const w = window as unknown as { Clack: { scriptedDay(d: number): { type: string; flipper?: number }[] } };
    return w.Clack.scriptedDay(day).filter((a) => a.type === 'drop' || a.type === 'flip');
  }, DAY);
  for (const a of steps) {
    if (a.type === 'flip') await page.locator(`.flip[data-p="${a.flipper}"]`).click();
    else {
      await page.locator('#main').click();
      // a tap on the board ends the drop where it would have ended
      await page.waitForTimeout(400);
      await page.locator('#machine').click({ position: { x: 4, y: 4 }, force: true });
      await page.waitForTimeout(300);
    }
  }
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
}

/** Every element with text inside #frame fits its own box, the panel it sits in, and the frame. */
async function overflowing(page: Page): Promise<string[]> {
  // Measure at rest. A tapped plank pops (it scales to 1.03 and back in 170 ms, Core.fx.pop), and for about 100 ms it is
  // up to 3 px outside its footer: a transient of the animation, not a layout fault. So wait until no finite animation runs.
  await page.waitForFunction(() => document.getAnimations().every((an) => an.playState !== 'running' || an.effect?.getComputedTiming().iterations === Infinity));
  await page.waitForTimeout(100);
  return page.evaluate(() => {
    const frameEl = document.getElementById('frame')!;
    const frame = frameEl.getBoundingClientRect();
    const bad: string[] = [];
    const out = (r: DOMRect, box: DOMRect) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('#frame *'))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('[hidden]') || !el.textContent?.trim()) continue;
      const name = `${el.id || el.tagName}: ${el.textContent.trim().slice(0, 40)}`;
      const clipped = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (clipped && getComputedStyle(el).overflow !== 'visible') bad.push(`clipped ${name}`);
      if (out(r, frame)) bad.push(`outside the frame ${name}`);
      const panel = el.offsetParent;
      if (panel instanceof HTMLElement && panel !== frameEl && panel.closest('#frame') && out(r, panel.getBoundingClientRect()))
        bad.push(`outside its panel ${name}`);
    }
    return bad;
  });
}

test('logged in: a full day ends on the real numbers and shares as a comment', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);

  const cap = page.locator('#cap');
  const wide = info.project.name.includes('320');
  await expect(cap).toHaveText(wide ? /^1,234 played today\s+better than 87% · streak 4$/ : /^1,234 played today\s+you did better than 87% · streak 4$/);
  await expect(page.locator('#bars .col')).toHaveCount(3);
  await expect(page.locator('#bars .col.you')).toHaveCount(1);
  expect(m.posted['done']).toEqual([{ day: DAY, score: 2, mark: 3 }]);

  const share = page.locator('#copy');
  await expect(share).toHaveText('Share as a comment');
  await expect(share).toBeInViewport();
  await expect(page.locator('#mainlabel')).toHaveText('Practice');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-logged-in-${info.project.name}.png` });

  await share.click();
  await expect(share).toHaveText('Shared');
  await expect(share).toBeDisabled();
  const sent = m.posted['comment']?.[0] as { text: string };
  expect(sent.text).toMatch(/^Clackworks #3 xO Home on drop 2 of 6$/);
  expect(errors).toEqual([]);
});

test('reload: a finished day reopens on its result with the real numbers, and Shared stays', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);
  await expect(page.locator('#copy')).toHaveText('Share as a comment');
  await page.waitForTimeout(1200); // the record is saved to the server a moment after the last move
  expect(m.record['today:clackworks']).toMatchObject({ day: DAY });

  // a new app version wipes the browser's own storage: only the server's record is left
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#headline')).not.toBeEmpty();
  await expect(page.locator('#score')).toHaveText('2');
  await expect(page.locator('#cap')).toContainText('1,234 played today');
  await expect(page.locator('#copy')).toHaveText('Share as a comment');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/reload-${info.project.name}.png` });

  await page.locator('#copy').click();
  await expect(page.locator('#copy')).toHaveText('Shared');
  await page.reload();
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#copy')).toHaveText('Shared');
  await expect(page.locator('#copy')).toBeDisabled();
  expect(m.posted['done']).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('reload: a part-played day resumes where it was', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  const first = await page.evaluate((day) => {
    const w = window as unknown as { Clack: { scriptedDay(d: number): { type: string; flipper?: number }[] } };
    return w.Clack.scriptedDay(day).filter((a) => a.type === 'drop' || a.type === 'flip');
  }, DAY);
  // the first drop (a miss) and the first fix, then stop
  await page.locator('#main').click();
  await page.waitForTimeout(400);
  await page.locator('#machine').click({ position: { x: 4, y: 4 }, force: true });
  await page.waitForTimeout(400);
  await page.locator(`.flip[data-p="${first[1]?.flipper}"]`).click();
  await page.waitForTimeout(1200); // the record is saved to the server a moment after the last move
  expect(m.record['today:clackworks']).toEqual({ day: DAY, acts: [{ type: 'drop' }, { type: 'flip', flipper: first[1]?.flipper }] });
  const before = await page.locator('#mainlabel').textContent();

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'play');
  await expect(page.locator('#mainlabel')).toHaveText(before ?? '');
  await expect(page.locator('#mainlabel')).toContainText('left'); // one drop spent: "Drop, 5 left"
  await expect(page.locator(`.flip[data-p="${first[1]?.flipper}"]`)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/resume-${info.project.name}.png` });
  // and the day can be finished from there
  for (const a of first.slice(2)) {
    if (a.type === 'flip') await page.locator(`.flip[data-p="${a.flipper}"]`).click();
    else {
      await page.locator('#main').click();
      await page.waitForTimeout(400);
      await page.locator('#machine').click({ position: { x: 4, y: 4 }, force: true });
    }
  }
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  await expect(page.locator('#score')).toHaveText('2');
  expect(errors).toEqual([]);
});

test('practice: Next day offers an earlier day, never a later one, and never touches today', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);
  await expect(page.locator('#mainlabel')).toHaveText('Practice');
  await page.waitForTimeout(1200);
  const kept = m.record['today:clackworks'];
  await page.locator('#main').click();
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'play');
  await expect(page.locator('#day')).toHaveText(info.project.name.includes('320') ? 'Practice' : `#${DAY - 1} · Practice`);
  // the longer header ("#2 · Practice") stays between the two knobs
  const gaps = await page.evaluate(() => {
    const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    const name = r('.name'), day = r('#day'), help = r('#help'), sound = r('#sound');
    return { left: name.left - help.right, right: sound.left - day.right };
  });
  expect(gaps.left).toBeGreaterThan(2);
  expect(gaps.right).toBeGreaterThan(2);
  await page.screenshot({ path: `${SHOTS}/practice-${info.project.name}.png` });
  // a move in the practice day is not kept, so today's record stays as it was
  await page.locator('#main').click();
  await page.waitForTimeout(1500);
  expect(m.record['today:clackworks']).toEqual(kept);
  expect(m.posted['done']).toHaveLength(1);
  // the post still reopens on today's result
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#day')).toHaveText(`#${DAY}`);
  expect(errors).toEqual([]);
});

test('the first day has no earlier day: Next day waits for tomorrow and opens nothing', async ({ page }) => {
  const m = newMock({ username: 'tester', day: 1 });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0&demo=result');
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#mainlabel')).toHaveText('Tomorrow');
  await expect(page.locator('#main')).toHaveClass(/dull/);
  await page.waitForTimeout(500);
  await page.locator('#main').click();
  await page.waitForTimeout(500);
  await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#day')).toHaveText('#1');
  expect(errors).toEqual([]);
});

test('logged out: the day still counts locally and asks to log in to keep the streak', async ({ page }, info) => {
  const m = newMock();
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);

  await expect(page.locator('#cap')).toHaveText(/^1,234 played today\s+Log in to keep your streak$/);
  await expect(page.locator('#copy')).toHaveText('Log in');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-logged-out-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('few players: no head count, only a welcome', async ({ page }, info) => {
  const m = newMock({ username: 'tester', players: 1 });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);

  await expect(page.locator('#cap')).toHaveText("You're one of the first to play today");
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-first-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('server down: the game plays from local state and keeps Copy', async ({ page }, info) => {
  const m = newMock({ failApi: true });
  const errors = watchErrors(page, true);
  await mockApi(page, m);
  // with the server down the day comes from the clock: the third puzzle day (Pacific time)
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00-08:00'));
  await page.goto('/index.html#tut=0');
  await playDay(page);

  await expect(page.locator('#bars')).toBeHidden();
  await expect(page.locator('#cap')).toBeHidden();
  await expect(page.locator('#copy')).toHaveText('Copy');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-offline-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
