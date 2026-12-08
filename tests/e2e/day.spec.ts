import { expect, test, type Page, type Route } from '@playwright/test';
import type { DoneResponse, InitResponse, Stats } from '../../src/shared/api';

const SHOTS = 'test-results/shots';
// A day after the first, so that Practice has an earlier day to offer.
const DAY = 3;
const LEVELS = { easy: 3, medium: 4, hard: 5 } as const;
/** How long a flipper takes to turn (style.css, `.flip .arm`): a marble must never meet it sooner than this. */
const TIP_MS = 140;

/** The mocked server: it remembers the saved record, each level's result and a comment, like the real one. */
type Mock = {
  username: string | null;
  players?: number;
  day?: number;
  failApi?: boolean;
  record: Record<string, unknown>;
  finished: Record<string, boolean>;
  commented: boolean;
  posted: Record<string, unknown[]>;
};
const newMock = (over: Partial<Mock> = {}): Mock => ({ username: null, record: {}, finished: {}, commented: false, posted: {}, ...over });

const stats = (players: number, streak: number): Stats => ({
  players,
  markCounts: players === 1 ? { 1: 0, 2: 0, 3: 1 } : { 1: Math.round(players * 0.08), 2: players - Math.round(players * 0.08) - Math.round(players * 0.27), 3: Math.round(players * 0.27) },
  beatPct: players > 1 ? 87 : 0,
  streak,
});

async function mockApi(page: Page, m: Mock): Promise<void> {
  await page.route('**/api/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/', '');
    const body: unknown = route.request().method() === 'POST' ? (route.request().postDataJSON() as unknown) : null;
    (m.posted[path] ??= []).push(body);
    if (m.failApi) return route.fulfill({ status: 503, body: '' });
    const json = (data: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const mine = () => stats(m.players ?? 1234, m.username ? 4 : 0);
    if (path === 'init') {
      const init: InitResponse = { day: m.day ?? DAY, username: m.username, record: m.record, stats: null, commented: m.commented };
      return json(init);
    }
    if (path === 'stats') return json({ stats: mine() });
    if (path === 'done') {
      const done = body as { variant?: string };
      if (m.username) m.finished[done.variant ?? ''] = true;
      const res: DoneResponse = { stats: mine() };
      return json(res);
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

type Act = { type: string; flipper?: number };
const scripted = (page: Page, day: number, marbles: number) =>
  page.evaluate(([d, n]) => (window as unknown as { Clack: { scriptedDay(d: number, n: number): Act[] } }).Clack.scriptedDay(d as number, n as number), [day, marbles]);

async function boot(page: Page, hash = '#tut=0'): Promise<void> {
  await page.goto(`/index.html${hash}`);
  await expect(page.locator('body')).not.toHaveClass(/booting/);
}
const view = (page: Page) => page.locator('#frame');
/** From a result to the levels: the first tap may only end the celebration, so tap until the levels open. */
async function toLevels(page: Page): Promise<void> {
  await expect(async () => {
    await page.locator('#main').click();
    await expect(view(page)).toHaveAttribute('data-view', 'pick', { timeout: 1200 });
  }).toPass({ timeout: 10_000 });
}

/** One drop with a real tap, then a tap on the board, which ends the marble's roll where it would have ended. */
async function drop(page: Page): Promise<void> {
  await page.locator('#main').click();
  await page.waitForTimeout(350);
  await page.locator('#machine').click({ position: { x: 4, y: 4 }, force: true });
  await page.waitForTimeout(250);
}
async function play(page: Page, steps: Act[]): Promise<void> {
  for (const a of steps) {
    if (a.type === 'flip') await page.locator(`.flip[data-p="${a.flipper}"]`).click();
    else await drop(page);
  }
}
/** Opens a level from the levels screen and plays the scripted day to its result. */
async function playLevel(page: Page, marbles: number, day = DAY): Promise<void> {
  await page.locator(`.level[data-level="${marbles}"]`).click();
  await expect(view(page)).toHaveAttribute('data-view', 'play');
  await play(page, await scripted(page, day, marbles));
  await expect(view(page)).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  await page.waitForTimeout(450); // every control is deaf for 320 ms after the result opens, on purpose
}
const par = (page: Page, marbles: number, day = DAY) =>
  page.evaluate(([d, n]) => (window as unknown as { Clack: { buildPuzzle(d: number, n: number): { par: number } } }).Clack.buildPuzzle(d as number, n as number).par, [day, marbles]);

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
      if (panel instanceof HTMLElement && panel !== frameEl && panel.closest('#frame') && out(r, panel.getBoundingClientRect()) && !el.closest('#machine'))
        bad.push(`outside its panel ${name}`);
    }
    return bad;
  });
}

test('levels: Medium is marked, each level is its own machine, and a level plays one marble at a time', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await expect(view(page)).toHaveAttribute('data-view', 'pick');
  await expect(page.locator('.level')).toHaveCount(3);
  await expect(page.locator('.level .lvname')).toHaveText(['Easy', 'Medium', 'Hard']);
  await expect(page.locator('.level.pref .lvname')).toHaveText('Medium');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/levels-${info.project.name}.png` });

  for (const [name, n] of Object.entries(LEVELS)) {
    await page.locator(`.level[data-level="${n}"]`).click();
    await expect(page.locator('#machine .marble:not(.ghost)')).toHaveCount(n);
    await expect(page.locator('#mainlabel')).toHaveText('Drop marble 1');
    await expect(page.locator('.count')).toHaveText('Flips 0');
    const rows = await page.evaluate(() => document.querySelectorAll('#machine .flip').length);
    expect(rows, `${name}: flippers`).toBe(n === 3 ? 6 : 10);
    await page.screenshot({ path: `${SHOTS}/${name}-${info.project.name}.png` });
    // the way back to the levels is beside Drop
    await expect(page.locator('#copy')).toHaveText('Levels');
    await page.locator('#copy').click();
    await expect(view(page)).toHaveAttribute('data-view', 'pick');
  }

  // one marble at a time: drop the first marble as dealt, tip, drop again, and only one marble is ever in a cup
  await page.locator('.level[data-level="4"]').click();
  const steps = await scripted(page, DAY, 4);
  await drop(page); // the look-see: it misses and goes back
  await expect(page.locator('#mainlabel')).toHaveText('Tip a flipper');
  await expect(page.locator('#machine .marble[data-in="tick"]')).toHaveCount(0);
  const flips = steps.filter((a, i) => a.type === 'flip' && i < steps.findIndex((x, k) => k > 0 && x.type === 'drop'));
  await play(page, flips);
  await expect(page.locator('.count')).toHaveText(`Flips ${flips.length}`);
  await drop(page);
  await expect(page.locator('#machine .marble[data-in="tick"]')).toHaveCount(1);
  await expect(page.locator('#mainlabel')).toHaveText('Drop marble 2');
  expect(errors).toEqual([]);
});

test('logged in: a full level ends on its own numbers and shares as a comment', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await playLevel(page, 4);

  const wide = info.project.name.includes('320');
  const p = await par(page, 4);
  await expect(page.locator('#score')).toHaveText(String(p));
  await expect(page.locator('#of')).toHaveText(`Par ${p}`);
  await expect(page.locator('#headline')).toHaveText('Clean run');
  await expect(page.locator('#cap')).toHaveText(wide ? /^1,234 played today\s+better than 87% · streak 4$/ : /^1,234 played today\s+you did better than 87% · streak 4$/);
  await expect(page.locator('#bars .col')).toHaveCount(3);
  await expect(page.locator('#bars .col.you .lab')).toHaveText('Par');
  expect(m.posted['done']).toEqual([{ day: DAY, score: p, mark: 3, variant: '4' }]);

  const share = page.locator('#copy');
  await expect(share).toHaveText('Share as a comment');
  await expect(share).toBeInViewport();
  await expect(page.locator('#mainlabel')).toHaveText('Levels');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-logged-in-${info.project.name}.png` });

  await share.click();
  await expect(share).toHaveText('Shared');
  await expect(share).toBeDisabled();
  const sent = m.posted['comment']?.[0] as { text: string };
  expect(sent.text).toBe(`Clackworks #${DAY} Medium: ${p} flips, par ${p}`);
  expect(errors).toEqual([]);
});

test('each level has its own result, its own numbers and its own record', async ({ page }) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await playLevel(page, 4);
  await toLevels(page);
  // Medium shows its pips and its result, the others are untouched
  await expect(page.locator('.level[data-level="4"] .lvsub')).toHaveText(`${await par(page, 4)} flips, par ${await par(page, 4)}`);
  await expect(page.locator('.level[data-level="3"] .lvsub')).toHaveText('3 marbles');
  await expect(page.locator('.level[data-level="4"] .lvpips .pip.on')).toHaveCount(3);
  // Easy starts from its own machine, with no flips
  await page.locator('.level[data-level="3"]').click();
  await expect(page.locator('.count')).toHaveText('Flips 0');
  await expect(page.locator('#mainlabel')).toHaveText('Drop marble 1');
  await play(page, await scripted(page, DAY, 3));
  await expect(view(page)).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  expect(m.posted['done']).toEqual([
    { day: DAY, score: await par(page, 4), mark: 3, variant: '4' },
    { day: DAY, score: await par(page, 3), mark: 3, variant: '3' },
  ]);
  await page.waitForTimeout(1200);
  expect(Object.keys(m.record).filter((k) => k.startsWith('today:clackworks:')).sort()).toEqual(['today:clackworks:3', 'today:clackworks:4']);
  expect(errors).toEqual([]);
});

test('reload: each level comes back as it was left, from the server record alone', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  // Medium part-played: the look-see drop and the first flip
  await page.locator('.level[data-level="4"]').click();
  const steps = await scripted(page, DAY, 4);
  await drop(page);
  const firstFlip = steps[1];
  await page.locator(`.flip[data-p="${firstFlip.flipper}"]`).click();
  // Easy played to its end
  await page.locator('#copy').click(); // Levels
  await expect(view(page)).toHaveAttribute('data-view', 'pick');
  await page.locator('.level[data-level="3"]').click();
  await play(page, await scripted(page, DAY, 3));
  await expect(view(page)).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  await page.waitForTimeout(1500); // the record is saved to the server a moment after the last move
  expect(m.record['today:clackworks:4']).toEqual({ day: DAY, a: `d,${firstFlip.flipper}` });

  // a new app version wipes the browser's own storage: only the server's record is left
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  // it opens on the level touched last, with the real numbers
  await expect(view(page)).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#score')).toHaveText(String(await par(page, 3)));
  await expect(page.locator('#cap')).toContainText('1,234 played today');
  await expect(page.locator('#copy')).toHaveText('Share as a comment');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/reload-result-${info.project.name}.png` });
  // the part-played level is where it was left
  await toLevels(page);
  await expect(page.locator('.level[data-level="4"] .lvsub')).toHaveText('In play');
  await expect(page.locator('.level[data-level="3"] .lvpips .pip.on')).toHaveCount(3);
  await page.locator('.level[data-level="4"]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'play');
  await expect(page.locator('.count')).toHaveText('Flips 1');
  await expect(page.locator('#mainlabel')).toHaveText('Drop marble 1');
  await page.screenshot({ path: `${SHOTS}/resume-${info.project.name}.png` });
  // and it can be finished from there
  await play(page, steps.slice(2));
  await expect(view(page)).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  await expect(page.locator('#score')).toHaveText(String(await par(page, 4)));
  // nothing was reported twice
  expect(m.posted['done']).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('reload: Shared stays, and a finished level opens on its result with the server\'s numbers', async ({ page }) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await playLevel(page, 5);
  await page.locator('#copy').click();
  await expect(page.locator('#copy')).toHaveText('Shared');
  await page.waitForTimeout(1500);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(view(page)).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#copy')).toHaveText('Shared');
  await expect(page.locator('#copy')).toBeDisabled();
  await expect(page.locator('#cap')).toContainText('1,234 played today');
  expect(m.posted['done']).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('practice: earlier days only, never reported, never touching today', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await playLevel(page, 3);
  await page.waitForTimeout(1200);
  const kept = m.record['today:clackworks:3'];
  await toLevels(page);
  await expect(page.locator('#mainlabel')).toHaveText('Practice');
  await page.locator('#main').click();
  await expect(page.locator('#mainlabel')).toHaveText('Today');
  await expect(page.locator('#day')).toHaveText(info.project.name.includes('320') ? 'Practice' : `#${DAY - 1} · Practice`);
  await expect(page.locator('.level .lvpips .pip.on')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/practice-levels-${info.project.name}.png` });
  // an earlier day, at Hard, played to its end
  await page.locator('.level[data-level="5"]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'play');
  await play(page, await scripted(page, DAY - 1, 5));
  await expect(view(page)).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  await expect(page.locator('#copy')).toHaveText('Copy');
  await expect(page.locator('#bars .col')).toHaveCount(0);
  await expect(page.locator('#cap')).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/practice-result-${info.project.name}.png` });
  expect(m.posted['done']).toHaveLength(1);
  await page.waitForTimeout(1200);
  expect(m.record['today:clackworks:3']).toEqual(kept);
  expect(m.record['today:clackworks:5']).toBeUndefined();
  // the post still reopens on today's level
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(view(page)).toHaveAttribute('data-view', 'result');
  await expect(page.locator('#day')).toHaveText(`#${DAY}`);
  expect(errors).toEqual([]);
});

test('the first day has no earlier day to practice', async ({ page }) => {
  const m = newMock({ username: 'tester', day: 1 });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await expect(view(page)).toHaveAttribute('data-view', 'pick');
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('#day')).toHaveText('#1');
  expect(errors).toEqual([]);
});

test('no flipper turns faster than it can, and none moves once the last marble is home', async ({ page }) => {
  // Root cause of the old glitch: the end of a day ran every marble round the board again, 93 ms apart, which is less
  // than the 140 ms a flipper takes to turn (art.js timeline `lap` x pace, style.css `.flip .arm`), so the top flipper
  // fluttered R, L, R, L under marbles that were passing it. There is no replay now; this pins it.
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await page.locator('.level[data-level="5"]').click();
  await page.evaluate(() => {
    const w = window as unknown as { __flips: [number, number, string][]; __ticks: number[] };
    w.__flips = []; w.__ticks = [];
    const t0 = performance.now();
    new MutationObserver((ms) => ms.forEach((mu) => {
      const el = mu.target as HTMLElement;
      if (el.classList.contains('flip')) w.__flips.push([Math.round(performance.now() - t0), Number(el.getAttribute('data-p')), el.classList.contains('r') ? 'R' : 'L']);
      else if (mu.attributeName === 'data-in' && el.getAttribute('data-in') === 'tick') w.__ticks.push(Math.round(performance.now() - t0));
    })).observe(document.getElementById('frame')!, { subtree: true, attributes: true, attributeFilter: ['class', 'data-in'] });
  });
  const steps = await scripted(page, DAY, 5);
  for (const a of steps) {
    if (a.type === 'flip') {
      await page.locator(`.flip[data-p="${a.flipper}"]`).click();
      await page.waitForTimeout(TIP_MS + 20); // a player's own taps are a flipper's turn apart
    } else {
      // no skipping here: a tap on the board would snap the flippers back at once
      await page.locator('#main').click();
      await page.waitForTimeout(200);
      await expect(page.locator('#mainlabel')).not.toHaveText('Tap to skip', { timeout: 8_000 }).catch(() => undefined);
      await page.waitForTimeout(150);
    }
  }
  await expect(view(page)).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
  const { flips, ticks } = await page.evaluate(() => {
    const w = window as unknown as { __flips: [number, number, string][]; __ticks: number[] };
    return { flips: w.__flips, ticks: w.__ticks };
  });
  const byFlipper = new Map<number, number[]>();
  for (const [t, p] of flips) byFlipper.set(p, [...(byFlipper.get(p) ?? []), t]);
  for (const [p, times] of byFlipper) for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!, `flipper ${p} turned again after`).toBeGreaterThanOrEqual(TIP_MS - 20);
  // the last flipper to move turned for the last marble, before it landed: the celebration moves no flipper
  const lastTip = Math.max(...flips.map((f) => f[0])), lastLanding = Math.max(...ticks);
  expect(lastTip).toBeLessThanOrEqual(lastLanding);
  expect(errors).toEqual([]);
});

test('the tutorial: watch, try, tip, then the levels', async ({ page }, info) => {
  const m = newMock({ username: 'tester' });
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page, '');
  await expect(page.locator('.tut-say')).toHaveText('Marbles roll the way a flipper leans.');
  await expect(page.locator('.tut-say')).toHaveText('Each marble tips the flippers it hits.', { timeout: 10_000 });
  await page.locator('#main').click({ force: true });
  await expect(page.locator('.tut-say')).toHaveText('Tip the loose flipper, then drop.', { timeout: 10_000 });
  await page.screenshot({ path: `${SHOTS}/tutorial-${info.project.name}.png` });
  await page.locator('.flip.loose').click({ force: true });
  await page.locator('#main').click({ force: true });
  await expect(page.locator('.tut-go')).toBeVisible({ timeout: 10_000 });
  await page.locator('.tut-go').click();
  await expect(view(page)).toHaveAttribute('data-view', 'pick');
  expect(await overflowing(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('logged out: the level still counts locally and asks to log in to keep the streak', async ({ page }, info) => {
  const m = newMock();
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await boot(page);
  await playLevel(page, 4);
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
  await boot(page);
  await playLevel(page, 4);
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
  await boot(page);
  await playLevel(page, 4);
  await expect(page.locator('#bars')).toBeHidden();
  await expect(page.locator('#cap')).toBeHidden();
  await expect(page.locator('#copy')).toHaveText('Copy');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-offline-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
