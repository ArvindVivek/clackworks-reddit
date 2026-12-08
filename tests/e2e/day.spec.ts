import { expect, test, type Page, type Route } from '@playwright/test';
import type { DoneResponse, InitResponse, Stats } from '../../src/shared/api';

const SHOTS = 'test-results/shots';
// A day after the first, so each tap of Drop sends every marble (day one sends one at a time).
const DAY = 3;

type Mock = { username: string | null; failApi?: boolean; commented?: boolean; posted: Record<string, unknown[]> };

const stats = (players: number, beatPct: number | null, streak: number): Stats => ({
  players,
  markCounts: { 1: 0, 2: players - 1, 3: 1 },
  beatPct,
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
    if (path === 'init') {
      const init: InitResponse = {
        day: DAY,
        username: m.username,
        record: null,
        stats: stats(0, null, 0),
        result: null,
        commented: m.commented ?? false,
      };
      return json(init);
    }
    if (path === 'done') {
      const done: DoneResponse = {
        stats: stats(1234, 87, m.username ? 4 : 0),
        result: { score: 1, mark: 3 },
        recorded: m.username !== null,
      };
      return json(done);
    }
    if (path === 'store') return json({ ok: true });
    if (path === 'comment') return json({ ok: true, commentId: 't1_x' });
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

/** Plays today's machine with real taps: the scripted day (a first drop, the flippers that fix it, the second drop), then See everyone. */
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
  await expect(page.locator('#mainlabel')).toContainText(/everyone/i);
  // the first tap may only end the result's celebration (a tap skips it), so tap until the next screen opens
  await expect(async () => {
    await page.locator('#main').click();
    await expect(page.locator('#frame')).toHaveAttribute('data-view', 'community', { timeout: 1200 });
  }).toPass({ timeout: 10_000 });
}

/** Every element with text inside #frame fits its own box, the panel it sits in, and the frame. */
async function overflowing(page: Page): Promise<string[]> {
  await page.waitForTimeout(800); // let the screen change and the button press settle before measuring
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

test('logged in: a full day ends on the stats line and shares as a comment', async ({ page }, info) => {
  const m: Mock = { username: 'tester', posted: {} };
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);

  const statsEl = page.locator('#rd-stats');
  await expect(statsEl).toBeVisible();
  await expect(statsEl).toHaveText('1,234 played today · you did better than 87% · streak 4');
  expect(m.posted['done']).toEqual([{ day: DAY, score: 2, mark: 3 }]);

  const share = page.locator('#rd-share');
  await expect(share).toHaveText('Share as a comment');
  await expect(share).toBeInViewport();
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-logged-in-${info.project.name}.png` });

  await share.click();
  await expect(share).toHaveText('Shared as a comment');
  await expect(share).toBeDisabled();
  const sent = m.posted['comment']?.[0] as { text: string };
  expect(sent.text).toMatch(/^Clackworks #3 xO Home on drop 2 of 6$/);
  expect(errors).toEqual([]);
});

test('logged out: the day still counts locally and asks to log in to keep the streak', async ({ page }, info) => {
  const m: Mock = { username: null, posted: {} };
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playDay(page);

  await expect(page.locator('#rd-stats')).toContainText('1,234 played today · you did better than 87%');
  await expect(page.locator('#rd-stats')).not.toContainText('streak 0');
  await expect(page.locator('#rd-share')).toHaveText('Log in to keep your streak');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-logged-out-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('server down: the game plays from local state and keeps its own end screen', async ({ page }, info) => {
  const m: Mock = { username: null, failApi: true, posted: {} };
  const errors = watchErrors(page, true);
  await mockApi(page, m);
  // with the server down the day comes from the clock: the third puzzle day (Pacific time)
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00-08:00'));
  await page.goto('/index.html#tut=0');
  await playDay(page);

  await expect(page.locator('#rd-stats')).toBeHidden();
  await expect(page.locator('#rd-share')).toBeHidden();
  await expect(page.locator('#thread')).toHaveText('Which flipper fooled you first?');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-offline-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
