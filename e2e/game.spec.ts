import { test, expect, type Page } from '@playwright/test';

// Falske controllere: testen styrer window.__pads, og navigator.getGamepads læser dem.
const padMock = () => {
  const w = window as unknown as { __pads: unknown[] };
  w.__pads = [];
  const make = (index: number) => ({
    index, id: `Testpad ${index}`, connected: true, mapping: 'standard', timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  });
  (w as unknown as { __makePad: typeof make }).__makePad = make;
  Object.defineProperty(navigator, 'getGamepads', { value: () => w.__pads, configurable: true });
};

async function setPad(page: Page, index: number, patch: { axes?: number[]; press?: number[] } | null) {
  await page.evaluate(([i, p]) => {
    const w = window as unknown as { __pads: unknown[]; __makePad: (i: number) => { axes: number[]; buttons: { pressed: boolean; value: number }[] } };
    if (p === null) { w.__pads[i as number] = null; return; }
    const pad = (w.__pads[i as number] as ReturnType<typeof w.__makePad>) ?? w.__makePad(i as number);
    w.__pads[i as number] = pad;
    const patch = p as { axes?: number[]; press?: number[] };
    if (patch.axes) pad.axes = patch.axes;
    pad.buttons.forEach((b, n) => { const on = (patch.press ?? []).includes(n); b.pressed = on; b.value = on ? 1 : 0; });
  }, [index, patch] as const);
}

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
  await page.addInitScript(padMock);
  await page.goto('./');
  await page.waitForFunction(() => (window.__moonknight?.snapshot().frames ?? 0) > 2);
  // Disse tests handler om kamp-laboratoriet.
  await page.evaluate(() => { window.__moonknight!.game.menuIndex = 1; window.__moonknight!.game.startLab(); });
});
test.afterEach(() => expect(errors).toEqual([]));

test('titelskærmen viser, hvordan man kommer med', async ({ page }) => {
  await page.evaluate(() => window.__moonknight!.game.toTitle());
  await expect(page).toHaveTitle('Moonknight');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('#title')).toContainText('Træd ind');
  await expect(page.locator('.card.empty')).toHaveCount(4);
  // Billedet er ikke sort: 3D-scenen tegnes.
  const shot = await page.locator('#view').screenshot();
  expect(shot.byteLength).toBeGreaterThan(30_000);
});

test('to spillere på ét tastatur', async ({ page }) => {
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('#joinbar')).toBeVisible();
  await expect.poll(async () => (await snap(page)).players.map((p) => p.name), { timeout: 15_000 }).toEqual(['Ravnen', 'Ulven']);
  let s = await snap(page);
  const [r0, u0] = s.players;

  await page.keyboard.down('KeyW');
  await page.keyboard.down('ArrowLeft');
  await frames(page, 15);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ArrowLeft');
  s = await snap(page);
  expect(s.players[0].z).toBeLessThan(r0.z - 0.3); // op = ind i billedet
  expect(Math.abs(s.players[0].x - r0.x)).toBeLessThan(0.3);
  expect(s.players[0].dir).toBe(1); // vender stadig mod Ulven
  expect(s.players[1].x).toBeLessThan(u0.x - 0.3);
  expect(s.players[1].dir).toBe(-1);

  // Én knap + retning: Shift + skråt ned tilbage = blok.
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyS');
  await frames(page, 2);
  s = await snap(page);
  expect(s.players[0].blocking).toBe(true);
  await expect(page.locator('.card').first()).toContainText('Blokerer');
  await page.keyboard.up('KeyA');
  // Shift + ned = undvig ud mod skærmen.
  const zBefore = (await snap(page)).players[0].z;
  await expect.poll(async () => (await snap(page)).players[0].state, { timeout: 10_000 }).toBe('dodge');
  await page.keyboard.up('KeyS');
  await page.keyboard.up('ShiftLeft');
  await frames(page, 10);
  expect((await snap(page)).players[0].z).toBeGreaterThan(zBefore + 0.3);

  await page.keyboard.press('Backquote');
  await frames(page, 2);
  s = await snap(page);
  expect(s.players.map((p) => p.name)).toEqual(['Ulven']);
  await expect(page.locator('.card').first()).toHaveClass(/empty/);
});

test('controller: tilmeld, gå, blok, frakobl og sæt i igen', async ({ page }) => {
  await page.evaluate(() => { window.__moonknight!.tuning.aiAggression = 0; });
  await setPad(page, 0, { press: [0] });
  await frames(page, 2);
  await setPad(page, 0, {});
  let s = await snap(page);
  expect(s.players).toHaveLength(1);
  expect(s.players[0].deviceLabel).toBe('Controller 1');
  await expect(page.locator('.toast').first()).toBeVisible();
  const x0 = s.players[0].x;

  await setPad(page, 0, { axes: [1, 0, 0, 0] });
  await frames(page, 15);
  s = await snap(page);
  expect(s.players[0].x).toBeGreaterThan(x0 + 0.2);
  // X inde + stick skråt ned tilbage = blok.
  await setPad(page, 0, { axes: [-1, 1, 0, 0], press: [2] });
  await frames(page, 3);
  s = await snap(page);
  expect(s.players[0].blocking).toBe(true);

  await setPad(page, 0, null);
  await frames(page, 2);
  s = await snap(page);
  expect(s.players[0].connected).toBe(false);
  await expect(page.locator('.card').first()).toContainText('frakoblet');

  await setPad(page, 0, {});
  await frames(page, 2);
  s = await snap(page);
  expect(s.players[0].connected).toBe(true);
  expect(s.players[0].blocking).toBe(false);
});

test('fire spillere blandet, og en femte kan ikke komme ind', async ({ page }) => {
  await setPad(page, 0, { press: [0] });
  await setPad(page, 2, { press: [9] });
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await frames(page, 2);
  await setPad(page, 1, { press: [0] });
  await frames(page, 2);
  await setPad(page, 3, { press: [0] });
  await frames(page, 2);
  const s = await snap(page);
  // Én mod én: to på banen, to i kø, og den femte kom ikke ind.
  expect(s.fighters).toHaveLength(2);
  expect(s.queue).toHaveLength(2);
  expect(s.waiting).toHaveLength(2);
  expect(s.players.some((p) => p.device === 'pad-3')).toBe(false);
  await expect(page.locator('#joinbar')).toBeHidden();
  await expect(page.locator('.card.empty')).toHaveCount(0);
  await expect(page.locator('.card.waiting')).toHaveCount(2);
  await expect(page.locator('.card.waiting').first()).toContainText('i kø');
});

test('tune-panelet ændrer fart og husker det efter genindlæsning', async ({ page }) => {
  await page.keyboard.press('F2');
  await expect(page.locator('#tune')).toBeVisible();
  await page.locator('#tune summary', { hasText: 'Bevægelse' }).click();
  const slider = page.locator('#tune input[data-key="walkSpeed"]');
  await slider.fill('4.5');
  expect(await page.evaluate(() => window.__moonknight!.tuning.walkSpeed)).toBe(4.5);
  await page.getByRole('button', { name: 'Gem' }).click();
  await expect(page.locator('.tune-msg')).toContainText('Gemt');
  await page.keyboard.press('F2');
  await expect(page.locator('#tune')).toBeHidden();
  await page.reload();
  await page.waitForFunction(() => (window.__moonknight?.snapshot().frames ?? 0) > 2);
  expect(await page.evaluate(() => window.__moonknight!.tuning.walkSpeed)).toBe(4.5);
  await page.keyboard.press('F2');
  await page.getByRole('button', { name: 'Nulstil' }).click();
  await page.getByRole('button', { name: 'Gem' }).click();
  expect(await page.evaluate(() => window.__moonknight!.tuning.walkSpeed)).toBe(2.6);
});

for (const vp of [
  { name: 'Steam Deck', width: 1280, height: 800 },
  { name: '4K-tv', width: 3840, height: 2160 },
  { name: 'telefon', width: 390, height: 844 },
]) {
  test(`layout passer på ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.keyboard.press('Space');
    await frames(page, 3);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight);
    expect(overflow).toBe(false);
    const box = await page.locator('#cards').boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
  });
}

test('tål misbrug: spam ind/ud, taster holdt ved fokustab, ændret vinduesstørrelse', async ({ page }) => {
  test.setTimeout(120_000);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Space');
    await frames(page, 0);
    await page.keyboard.press('Backquote');
    await frames(page, 0);
  }
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await frames(page, 2);
  expect((await snap(page)).players.map((p) => p.name)).toEqual(['Ravnen', 'Ulven']);

  // Hold en tast, og lad vinduet miste fokus: ridderen må ikke gå videre af sig selv.
  await page.keyboard.down('KeyD');
  await frames(page, 4);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await frames(page, 30);
  const a = (await snap(page)).players[0];
  await frames(page, 10);
  const b = (await snap(page)).players[0];
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.02);
  await page.keyboard.up('KeyD');

  for (const [w, h] of [[320, 240], [1920, 1080], [800, 1200]]) {
    await page.setViewportSize({ width: w, height: h });
    await frames(page, 2);
  }
  const size = await page.evaluate(() => {
    const c = document.getElementById('view') as HTMLCanvasElement;
    return { cw: c.clientWidth, ch: c.clientHeight, w: c.width };
  });
  expect(size.cw).toBe(800);
  expect(size.ch).toBe(1200);
  expect(size.w).toBeGreaterThan(0);

  // Gå ind i en væg i lang tid: man bliver i arenaen.
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyW');
  await frames(page, 40);
  const p = (await snap(page)).players[0];
  const t = await page.evaluate(() => window.__moonknight!.tuning);
  expect(Math.abs(p.x)).toBeLessThanOrEqual(t.arenaHalfWidth);
  expect(Math.abs(p.z)).toBeLessThanOrEqual(t.arenaHalfDepth);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyW');
});

test('alene møder man Den Sorte', async ({ page }) => {
  await page.keyboard.press('Enter');
  await frames(page, 2);
  const s = await snap(page);
  expect(s.fighters.map((f) => f.name)).toEqual(['Ravnen', 'Den Sorte']);
  expect(s.fighters[1].ai).toBe(true);
  await expect(page.locator('.card[data-slot="4"]')).toBeVisible();
  await expect(page.locator('.card[data-slot="4"]')).toContainText('Computer-ridder');
});

test('duel: træf, blok, død, sejr og ny runde', async ({ page }) => {
  test.setTimeout(120_000);
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await frames(page, 2);
  const round0 = (await snap(page)).round;
  // Gå tæt på hinanden.
  await page.keyboard.down('KeyD');
  await expect.poll(async () => { const s = await snap(page); return s.fighters[1].x - s.fighters[0].x; }, { timeout: 30_000 }).toBeLessThan(1.7);
  await page.keyboard.up('KeyD');
  await frames(page, 6);

  // Uforsvaret sving (venstre Shift + frem): Ulven mister liv.
  const swing = async () => {
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyD');
    await frames(page, 3);
    await page.keyboard.up('KeyD');
    await page.keyboard.up('ShiftLeft');
  };
  await swing();
  await expect.poll(async () => (await snap(page)).fighters[1].hp, { timeout: 30_000 }).toBeLessThan(100);
  const hpAfterHit = (await snap(page)).fighters[1].hp;
  await frames(page, 25);

  // Ulven blokerer (højre Shift + skråt ned tilbage = højre + ned) i god tid; Ravnens sving bliver blokeret.
  await page.keyboard.down('ShiftRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowDown');
  await frames(page, 8);
  const stBefore = (await snap(page)).fighters[1].stamina;
  await swing();
  await frames(page, 25);
  let s = await snap(page);
  expect(s.fighters[1].hp).toBe(hpAfterHit);
  expect(s.fighters[1].stamina).toBeLessThan(stBefore);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ShiftRight');
  await frames(page, 25);

  // Et dræbende hug afslutter runden.
  await page.evaluate(() => { const t = window.__moonknight!.tuning; t.hugMidDamage = 999; t.severChance = 0; });
  await swing();
  await expect.poll(async () => (await snap(page)).phase, { timeout: 30_000 }).toBe('finish');
  s = await snap(page);
  expect(s.winner).toBe('Ravnen');
  expect(s.wins[0]).toBe(1);
  expect(s.fighters[1].state).toBe('dead');
  await expect(page.locator('#banner')).toContainText('Ravnen vinder runden');
  await expect(page.locator('.card').nth(1)).toContainText('Død');
  await expect.poll(async () => (await snap(page)).round, { timeout: 60_000 }).toBe(round0 + 1);
  s = await snap(page);
  expect(s.fighters.map((f) => [f.state, f.hp, f.maxHp])).toEqual([['ready', 100, 100], ['ready', 100, 100]]);
  await expect(page.locator('.card').first()).toContainText('1 ✦');
});

test('går man væk fra modstanderen, træder man baglæns og vender stadig mod ham', async ({ page }) => {
  await page.evaluate(() => { window.__moonknight!.tuning.aiAggression = 0; });
  await page.keyboard.press('Space');
  await frames(page, 2);
  const x0 = (await snap(page)).fighters[0].x;
  await page.keyboard.down('KeyA');
  await frames(page, 20);
  await page.keyboard.up('KeyA');
  const s = await snap(page);
  expect(s.fighters[0].x).toBeLessThan(x0 - 0.2);
  expect(s.fighters[0].dir).toBe(1);
});
