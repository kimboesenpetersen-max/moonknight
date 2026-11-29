import { test, expect, type Page } from '@playwright/test';

const snap = (page: Page) => page.evaluate(() => window.__moonknight!.snapshot());
async function frames(page: Page, n: number) {
  const start = (await snap(page)).frames;
  await expect.poll(async () => (await snap(page)).frames, { timeout: 30_000 }).toBeGreaterThan(start + n);
}

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('./');
  await page.waitForFunction(() => (window.__moonknight?.snapshot().frames ?? 0) > 2);
});
test.afterEach(() => expect(errors).toEqual([]));

/** Gå direkte til et bestemt felt (springer terningen over), som når brikken når frem. */
async function walkTo(page: Page, kind: string) {
  await page.evaluate((kind) => {
    const adv = window.__moonknight!.game.adventure!;
    const n = adv.map.nodes.find((x) => x.kind === kind && !x.looted)!;
    adv.phase = 'moving';
    adv.path = [n.id];
  }, kind);
}

test('menuen: træd ind, vælg Eventyr, vælg felt og gå (ingen terning)', async ({ page }) => {
  await page.keyboard.press('Space');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#menu button.active')).toContainText('Eventyr');
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('#mapbar')).toContainText('Ravnens tur');
  await expect(page.locator('#mapbar')).toContainText('Nymåne');
  await expect(page.locator('#mapbar')).toContainText('bevægelsespoint');
  let a = (await snap(page)).adventure!;
  expect(a.phase).toBe('choose');
  expect(a.turn).toBe(0); // menu-trykket brugte ikke Ravnens tur
  expect(a.options.length).toBeGreaterThan(1);
  const start = a.heroes[0].node;
  expect(a.selected).toBe(start);
  await expect(page.locator('#mapbar')).toContainText('Bliv her og hvil');

  // Styr markeringen væk fra borgen og gå.
  for (const k of ['KeyD', 'KeyS', 'KeyD']) {
    await page.keyboard.press(k);
    await frames(page, 2);
    if ((await snap(page)).adventure!.selected !== start) break;
  }
  a = (await snap(page)).adventure!;
  expect(a.selected).not.toBe(start);
  await expect(page.locator('#mapbar')).toContainText('point');
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).adventure!.log.length, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect.poll(async () => (await snap(page)).adventure!.heroes[0].node, { timeout: 15_000 }).not.toBe(start);
  await expect(page.locator('#log')).toBeVisible();
});

test('menuen kan også vælge Kamp-laboratoriet, og Esc to gange går tilbage', async ({ page }) => {
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyS');
  await frames(page, 2);
  await expect(page.locator('#menu button.active')).toContainText('Kamp-laboratoriet');
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('lab');
  expect((await snap(page)).fighters.map((f) => f.name)).toEqual(['Ravnen', 'Den Sorte']);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await snap(page)).mode).toBe('title');
});

test('en hule: kamp fra kortet med ridderens liv, sejr giver guld, og hulen er tom', async ({ page }) => {
  test.setTimeout(90_000);
  await page.keyboard.press('Space');
  await frames(page, 1);
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await page.evaluate(() => { window.__moonknight!.game.adventure!.heroes[0].hp = 60; });
  await walkTo(page, 'cave');
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  let s = await snap(page);
  expect(s.fighters).toHaveLength(2);
  expect(s.fighters[0].hp).toBe(60); // livet følger med fra kortet
  expect(s.fighters[1].ai).toBe(true);
  await expect(page.locator('#banner')).toContainText('mod');
  // Monstret falder.
  await page.evaluate(() => { const f = window.__moonknight!.game.match.combatants[1].fighter; f.hp = 0; f.state = 'dead'; });
  await expect.poll(async () => (await snap(page)).mode, { timeout: 20_000 }).toBe('map');
  s = await snap(page);
  const hero = s.adventure!.heroes[0];
  expect(hero.gold).toBeGreaterThan(10);
  expect(hero.hp).toBe(60);
  expect(hero.kills).toBe(1);
  expect(s.adventure!.log.join(' ')).toContain('fældede');
  const looted = await page.evaluate(() => window.__moonknight!.game.adventure!.map.nodes.filter((n) => n.looted).length);
  expect(looted).toBe(1);
});

test('dør man, vågner man i borgen, og guldet ligger tilbage', async ({ page }) => {
  test.setTimeout(90_000);
  await page.keyboard.press('Space');
  await frames(page, 1);
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await page.evaluate(() => { window.__moonknight!.game.adventure!.heroes[0].gold = 40; });
  await walkTo(page, 'cave');
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  await page.evaluate(() => { const f = window.__moonknight!.game.match.combatants[0].fighter; f.hp = 0; f.state = 'dead'; });
  await expect.poll(async () => (await snap(page)).mode, { timeout: 20_000 }).toBe('map');
  const s = await snap(page);
  expect(s.adventure!.heroes[0].gold).toBe(0);
  expect(s.adventure!.heroes[0].deaths).toBe(1);
  const pile = await page.evaluate(() => window.__moonknight!.game.adventure!.map.nodes.reduce((a, n) => a + n.gold, 0));
  expect(pile).toBe(40);
});

test('to riddere på samme felt: duel mellem to mennesker', async ({ page }) => {
  test.setTimeout(90_000);
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await frames(page, 1);
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await page.evaluate(() => {
    const adv = window.__moonknight!.game.adventure!;
    const n = adv.map.nodes.find((x) => x.kind === 'wild')!;
    adv.heroes[1].node = n.id;
    adv.phase = 'moving';
    adv.path = [n.id];
  });
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  const s = await snap(page);
  expect(s.fighters.map((f) => f.name)).toEqual(['Ravnen', 'Ulven']);
  expect(s.fighters.every((f) => !f.ai)).toBe(true);
  // Ulven svinger (højre Shift) i duellen: den rigtige spiller styrer sin egen ridder.
  await page.keyboard.press('ShiftRight');
  await expect.poll(async () => (await snap(page)).fighters[1]?.state, { timeout: 10_000 }).not.toBe('ready');
});

test('man kan ikke træde ind midt i et eventyr', async ({ page }) => {
  await page.keyboard.press('Space');
  await frames(page, 1);
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await page.keyboard.press('Enter');
  await frames(page, 3);
  expect((await snap(page)).adventure!.heroes).toHaveLength(1);
});
