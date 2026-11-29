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

/** Stil den aktive ridder lige vest for et sted, så han går ind i det, når han går mod øst. */
async function besidePlace(page: Page, kind: string) {
  await page.evaluate((kind) => {
    const adv = window.__moonknight!.game.adventure!;
    const p = adv.map.places.find((x) => x.kind === kind && !x.looted)!;
    const h = adv.current;
    h.x = p.x - 2.2;
    h.y = p.y;
    adv.inside = null;
    adv.ambushRate = 0;
  }, kind);
}

async function startAdventure(page: Page, two = false) {
  await page.keyboard.press('Space');
  await frames(page, 1);
  if (two) {
    await page.keyboard.press('Enter');
    await frames(page, 1);
  }
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await page.evaluate(() => { window.__moonknight!.game.adventure!.ambushRate = 0; });
}

test('menuen: træd ind, vælg Eventyr, og gå frit rundt', async ({ page }) => {
  await page.keyboard.press('Space');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#menu button.active')).toContainText('Eventyr');
  await frames(page, 1);
  await page.keyboard.press('Enter');
  await frames(page, 1);
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).mode).toBe('map');
  await page.evaluate(() => { window.__moonknight!.game.adventure!.ambushRate = 0; });
  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('#mapbar')).toContainText('Ravnens tur');
  await expect(page.locator('#mapbar')).toContainText('Nymåne');
  await expect(page.locator('#mapbar')).toContainText('Rejse');
  let a = (await snap(page)).adventure!;
  expect(a.turn).toBe(0); // menu-trykket brugte ikke Ravnens tur
  const x0 = a.heroes[0].x, y0 = a.heroes[0].y;

  // Gå skråt ned mod højre.
  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyS');
  await frames(page, 20);
  await page.keyboard.up('KeyS');
  await page.keyboard.up('KeyD');
  a = (await snap(page)).adventure!;
  expect(a.heroes[0].x).toBeGreaterThan(x0 + 0.3);
  expect(a.heroes[0].y).toBeGreaterThan(y0 + 0.3);
  expect(a.left).toBeLessThan(a.budget);
  expect(a.heroes[1].x).toBeGreaterThan(0); // Ulven stod stille

  // Knappen gør holdt: en menu; vælg "Slå lejr", og turen går videre til Ulven.
  await page.keyboard.press('ShiftLeft');
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel')).toContainText('Slå lejr');
  await page.keyboard.press('KeyS');
  await frames(page, 2);
  await page.keyboard.press('KeyS');
  await frames(page, 2);
  await expect(page.locator('#panel button.active')).toContainText('Slå lejr');
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).adventure!.turn).toBe(1);
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('#mapbar')).toContainText('Ulvens tur');
  await expect(page.locator('#mapbar')).toContainText('lejr');
});

test('menuen kan også vælge Kamp-laboratoriet, og Esc går tilbage', async ({ page }) => {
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

test('en hule: gå ind, kæmp med ridderens liv, sejr giver guld, og hulen er tom', async ({ page }) => {
  test.setTimeout(90_000);
  await startAdventure(page);
  await page.evaluate(() => {
    window.__moonknight!.game.adventure!.heroes[0].hp = 60;
    const t = window.__moonknight!.tuning; t.aiAggression = 0; t.aiKnife = 0;
  });
  await besidePlace(page, 'cave');
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  await page.keyboard.up('KeyD');
  let s = await snap(page);
  expect(s.fighters.length).toBeGreaterThanOrEqual(2);
  expect(s.fighters[0].hp).toBe(60); // livet følger med fra kortet
  expect(s.fighters.slice(1).every((f) => f.ai)).toBe(true);
  const foes = s.fighters.length - 1;
  await page.evaluate(() => { for (const c of window.__moonknight!.game.match.combatants.slice(1)) { c.fighter.hp = 0; c.fighter.state = 'dead'; } });
  await expect.poll(async () => (await snap(page)).mode, { timeout: 20_000 }).toBe('map');
  // Skattekisten
  await expect(page.locator('#panel')).toContainText('Skattekisten');
  await page.screenshot({ path: 'test-results/kiste.png' });
  await page.keyboard.press('ShiftLeft');
  await expect(page.locator('#panel')).toBeHidden();
  s = await snap(page);
  const hero = s.adventure!.heroes[0];
  expect(hero.gold).toBeGreaterThan(10);
  expect(hero.hp).toBe(60);
  expect(hero.kills).toBe(foes);
  expect(hero.xp).toBeGreaterThan(0);
  expect(s.adventure!.log.join(' ')).toContain('kisten');
  const looted = await page.evaluate(() => window.__moonknight!.game.adventure!.map.places.filter((p) => p.looted).length);
  expect(looted).toBe(1);
});

test('dør man, vågner man ved borgen, og guldet ligger tilbage på jorden', async ({ page }) => {
  test.setTimeout(90_000);
  await startAdventure(page);
  await page.evaluate(() => { window.__moonknight!.game.adventure!.heroes[0].gold = 40; });
  await besidePlace(page, 'cave');
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  await page.keyboard.up('KeyD');
  await page.evaluate(() => { const f = window.__moonknight!.game.match.combatants[0].fighter; f.hp = 0; f.state = 'dead'; });
  await expect.poll(async () => (await snap(page)).mode, { timeout: 20_000 }).toBe('map');
  const s = await snap(page);
  expect(s.adventure!.heroes[0].gold).toBe(0);
  expect(s.adventure!.heroes[0].deaths).toBe(1);
  expect(s.adventure!.piles.reduce((a, p) => a + p.gold, 0)).toBe(40);
});

test('to riddere mødes: duel mellem to mennesker', async ({ page }) => {
  test.setTimeout(90_000);
  await startAdventure(page, true);
  await page.evaluate(() => {
    const adv = window.__moonknight!.game.adventure!;
    adv.heroes[1].x = adv.heroes[0].x + 3;
    adv.heroes[1].y = adv.heroes[0].y;
    adv.inside = null;
  });
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  await page.keyboard.up('KeyD');
  const s = await snap(page);
  expect(s.fighters.map((f) => f.name)).toEqual(['Ravnen', 'Ulven']);
  expect(s.fighters.every((f) => !f.ai)).toBe(true);
  await page.keyboard.press('ShiftRight');
  await expect.poll(async () => (await snap(page)).fighters[1]?.state, { timeout: 10_000 }).not.toBe('ready');
});

test('man kan ikke træde ind midt i et eventyr', async ({ page }) => {
  await startAdventure(page);
  await page.keyboard.press('Enter');
  await frames(page, 3);
  expect((await snap(page)).adventure!.heroes).toHaveLength(1);
});

test('byen: køb et sværd hos smeden, og forlad byen', async ({ page }) => {
  test.setTimeout(60_000);
  await startAdventure(page);
  await page.evaluate(() => { window.__moonknight!.game.adventure!.heroes[0].gold = 100; });
  await besidePlace(page, 'town');
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snap(page)).panel?.kind, { timeout: 15_000 }).toBe('town');
  await page.keyboard.up('KeyD');
  await expect(page.locator('#panel')).toContainText('Smeden');
  await page.screenshot({ path: 'test-results/by.png' });
  // Klik på sværdet (musen virker også).
  await page.locator('#panel button', { hasText: 'Smedet stålklinge' }).click();
  await expect.poll(async () => (await snap(page)).adventure!.heroes[0].gold).toBe(55);
  await expect(page.locator('#panel .note')).toContainText('Smeden');
  // Forlad byen med controlleren: op fra toppen ruller rundt til sidste punkt.
  for (let i = 0; i < 20 && !(await page.locator('#panel button.active').textContent())?.includes('Forlad'); i++) {
    await page.keyboard.press('KeyW');
    await frames(page, 2);
  }
  await expect(page.locator('#panel button.active')).toContainText('Forlad');
  await page.keyboard.press('ShiftLeft');
  await expect(page.locator('#panel')).toBeHidden();
  expect((await snap(page)).adventure!.round).toBe(2); // alene: næste tur er en ny runde
});

test('Blodmånen: Den Blege Vogter, Månehjertet og sejren', async ({ page }) => {
  test.setTimeout(120_000);
  await startAdventure(page);
  await page.evaluate(() => {
    const adv = window.__moonknight!.game.adventure!;
    adv.round = 4; // Blodmåne
    adv.turn = 0;
    const t = window.__moonknight!.tuning; t.aiAggression = 0; t.aiKnife = 0;
  });
  expect((await snap(page)).adventure!.moon).toBe(3);
  await besidePlace(page, 'altar');
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snap(page)).mode, { timeout: 15_000 }).toBe('fight');
  await page.keyboard.up('KeyD');
  let s = await snap(page);
  expect(s.fighters[1].name).toBe('Den Blege Vogter');
  await frames(page, 20);
  await page.screenshot({ path: 'test-results/vogter.png' });
  await page.evaluate(() => { const f = window.__moonknight!.game.match.combatants[1].fighter; f.hp = 0; f.state = 'dead'; });
  await expect.poll(async () => (await snap(page)).mode, { timeout: 45_000 }).toBe('map');
  s = await snap(page);
  expect(s.adventure!.heroes[0].heart).toBe(true);
  // Bær det hjem.
  await page.evaluate(() => {
    const adv = window.__moonknight!.game.adventure!;
    const c = adv.map.places.find((p) => p.kind === 'castle' && p.owner === 0)!;
    adv.turn = 0; adv.phase = 'walk'; adv.left = adv.budget; adv.inside = null;
    adv.heroes[0].x = c.x + 2; adv.heroes[0].y = c.y;
  });
  await page.keyboard.down('KeyA');
  await expect.poll(async () => (await snap(page)).panel?.kind, { timeout: 15_000 }).toBe('won');
  await page.keyboard.up('KeyA');
  await expect(page.locator('#panel')).toContainText('Ravnen er konge');
  await page.screenshot({ path: 'test-results/sejr.png' });
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await snap(page)).adventure!.round).toBe(1); // nyt eventyr
});
