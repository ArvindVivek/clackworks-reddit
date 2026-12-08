import { expect, test, type Page, type Route } from '@playwright/test';
import type { InitResponse, Stats } from '../../src/shared/api';
import { textFit } from './fit';

// Every screen at every window size: no text runs out of its box, nothing scrolls, no control leaves the window.
// The sizes are phones, the tall phones that show space around the frame, landscape, Reddit's desktop inline (552x512)
// and popup (717x640), a tablet and two desktops. The pixel ratio goes 1, 2, 3 down the list.
const SIZES: [number, number][] = [
  [320, 480], [360, 640], [375, 667], [390, 512], [390, 844], [414, 896], [430, 932],
  [844, 390], [552, 512], [717, 640], [768, 1024], [1280, 800], [1920, 1080],
];
const SHOTS = 'test-results/shots';
const DAY = 3;

const stats = (players: number): Stats => ({ players, markCounts: { 1: 12, 2: 84, 3: 28 }, beatPct: 87, streak: 14 });

async function mockApi(page: Page, opts: { day?: number; username?: string | null }): Promise<void> {
  await page.route('**/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/', '');
    const json = (data: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (path === 'init') {
      const init: InitResponse = { day: opts.day ?? DAY, username: opts.username === undefined ? 'tester' : opts.username, record: {}, stats: null, commented: false };
      return json(init);
    }
    if (path === 'stats' || path === 'done') return json({ stats: stats(1234) });
    return json({ ok: true });
  });
}
async function boot(page: Page, hash = '#tut=0'): Promise<void> {
  await page.goto(`/index.html${hash}`);
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await page.waitForTimeout(400);
}
async function fits(page: Page, what: string): Promise<void> {
  expect(await textFit(page), what).toEqual([]);
}
async function drop(page: Page): Promise<void> {
  await page.locator('#main').click();
  await page.waitForTimeout(350);
  await page.locator('#machine').click({ position: { x: 4, y: 4 }, force: true });
  await page.waitForTimeout(250);
}

SIZES.forEach(([w, h], i) => {
  const dpr = [1, 2, 3][i % 3]!;
  const size = `${w}x${h}@${dpr}x`;
  test.describe(size, () => {
    test.use({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });

    test('the levels, and Practice', async ({ page }) => {
      await mockApi(page, {});
      await boot(page);
      await expect(page.locator('#frame')).toHaveAttribute('data-view', 'pick');
      await fits(page, 'levels');
      await page.locator('#main').click(); // Practice
      await expect(page.locator('#day')).toContainText('Practice');
      await fits(page, 'levels, practice');
      await page.screenshot({ path: `${SHOTS}/fit-${w}x${h}-practice-levels.png` });
    });

    test('the first day has no Practice', async ({ page }) => {
      await mockApi(page, { day: 1 });
      await boot(page);
      await fits(page, 'levels on day 1');
    });

    test('play, at each level, with a refusal and a wrong cup on the plate', async ({ page }) => {
      await mockApi(page, {});
      await boot(page);
      for (const n of [3, 4, 5]) {
        await page.locator(`.level[data-level="${n}"]`).click();
        await expect(page.locator('#frame')).toHaveAttribute('data-view', 'play');
        await fits(page, `play at ${n} marbles`);
        // a bolted flipper says so on the plate
        await page.locator('#machine .flip.pinned').first().click({ force: true });
        await expect(page.locator('.plate')).toBeVisible();
        await fits(page, `play at ${n} marbles, with a refusal on the plate`);
        // the first marble as dealt misses: the cross, the road and the word Wrong cup
        await drop(page);
        await expect(page.locator('.plate')).toBeVisible();
        await fits(page, `play at ${n} marbles, after a wrong cup`);
        if (n === 4) await page.screenshot({ path: `${SHOTS}/fit-${w}x${h}-play.png` });
        await page.locator('#copy').click(); // Levels
        await expect(page.locator('#frame')).toHaveAttribute('data-view', 'pick');
      }
      // a level in play shows its tally in the picker
      await fits(page, 'levels with a level in play');
    });

    test('an earlier day, as practice', async ({ page }) => {
      await mockApi(page, {});
      await boot(page);
      await page.locator('#main').click(); // Practice
      await page.locator('.level[data-level="5"]').click();
      await expect(page.locator('#day')).toContainText('Practice');
      await fits(page, 'practice play');
    });

    test('the result, with numbers, with the first-players welcome, logged out and with no server', async ({ page }) => {
      await mockApi(page, {});
      await boot(page, '#tut=0&demo=result');
      await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result');
      await page.waitForTimeout(500);
      const push = (st: Stats | null) => page.evaluate((v) => (window as unknown as { ClackUI: { stats(a: string, b: unknown): void } }).ClackUI.stats('4', v), st);
      // a long caption, and the largest counts it can show
      await push({ players: 99999, markCounts: { 1: 9999, 2: 99999, 3: 9999 }, beatPct: 100, streak: 365 });
      await fits(page, 'result with the largest numbers');
      await push(stats(1234));
      await expect(page.locator('#cap')).toContainText('1,234 played today');
      await fits(page, 'result with numbers');
      await page.screenshot({ path: `${SHOTS}/fit-${w}x${h}-result.png` });
      await push({ players: 1, markCounts: { 1: 0, 2: 0, 3: 1 }, beatPct: 0, streak: 1 });
      await fits(page, 'result with the welcome');
      await push(null);
      await fits(page, 'result with no numbers');
    });

    test('the result when logged out and when over par', async ({ page }) => {
      await mockApi(page, { username: null });
      await boot(page);
      await page.locator('.level[data-level="3"]').click();
      const steps = await page.evaluate(([d, n]) => (window as unknown as { Clack: { scriptedDay(d: number, n: number): { type: string; flipper?: number }[] } }).Clack.scriptedDay(d as number, n as number), [DAY, 3]);
      // twenty-odd extra flips: a long way over par
      for (const [k, a] of steps.entries()) {
        if (k === steps.length - 1) for (let t = 0; t < 24; t++) await page.locator(`.flip.loose`).first().click();
        if (a.type === 'flip') await page.locator(`.flip[data-p="${a.flipper}"]`).click();
        else await drop(page);
      }
      await expect(page.locator('#frame')).toHaveAttribute('data-view', 'result', { timeout: 20_000 });
      await page.waitForTimeout(500);
      await fits(page, 'result, logged out, a long way over par');
      await expect(page.locator('#headline')).toHaveText('Got there');
    });

    test('the tutorial', async ({ page }) => {
      await mockApi(page, {});
      await boot(page, '');
      await expect(page.locator('.tut-say')).toHaveText('Marbles roll the way a flipper leans.');
      await fits(page, 'tutorial, step 1');
      await expect(page.locator('.tut-say')).toHaveText('Each marble tips the flippers it hits.', { timeout: 10_000 });
      await fits(page, 'tutorial, step 2');
      await page.locator('#main').click({ force: true });
      await expect(page.locator('.tut-say')).toHaveText('Tip the loose flipper, then drop.', { timeout: 10_000 });
      await fits(page, 'tutorial, step 3');
      await page.locator('.flip.loose').click({ force: true });
      await page.locator('#main').click({ force: true });
      await expect(page.locator('.tut-go')).toBeVisible({ timeout: 10_000 });
      await fits(page, 'tutorial, the last card');
    });

    test('help, asked in the middle of a level', async ({ page }) => {
      await mockApi(page, {});
      await boot(page);
      await page.locator('.level[data-level="5"]').click();
      await page.locator('#help').click();
      await expect(page.locator('.tut-say')).toBeVisible();
      await fits(page, 'help over a level');
    });
  });
});

// The check has to be able to fail: text that runs out of its plank, a control pushed off the window, a page that scrolls.
test.describe('the fit check finds what it should', () => {
  test.use({ viewport: { width: 320, height: 480 }, deviceScaleFactor: 2 });
  test('a label too long for its plank, a card whose text runs out, a control outside the window', async ({ page }) => {
    await mockApi(page, {});
    await boot(page);
    expect(await textFit(page)).toEqual([]);
    await page.evaluate(() => { document.getElementById('mainlabel')!.textContent = 'Back tomorrow or later'; });
    const long = await textFit(page);
    expect(long.some((l) => /#mainlabel|main/.test(l) && /outside its box|scrolls across/.test(l)), long.join(' | ')).toBe(true);
    await page.evaluate(() => { document.getElementById('mainlabel')!.textContent = 'Practice'; document.querySelector('.lvname')!.textContent = 'A level with a very long name indeed'; });
    const name = await textFit(page);
    expect(name.some((l) => /lvname/.test(l)), name.join(' | ')).toBe(true);
    await page.evaluate(() => { document.querySelector('.lvname')!.textContent = 'Easy'; (document.getElementById('main') as HTMLElement).style.marginTop = '300px'; });
    const out = await textFit(page);
    expect(out.some((l) => /control outside the window/.test(l)), out.join(' | ')).toBe(true);
  });
});
