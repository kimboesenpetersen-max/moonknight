import { describe, expect, it } from 'vitest';
import { T, TERRAIN_COST, castleOf, generateMap, regionAt, terrainAt } from '../src/world/mapgen';
import { Adventure, PLACE_RADIUS } from '../src/world/adventure';
import { makeRng } from '../src/core/rng';

describe('landskabet', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => i * 977 + 3);
  it('er ens med samme frø og forskelligt med forskellige frø', () => {
    expect(generateMap(5)).toEqual(generateMap(5));
    expect(generateMap(5).terrain).not.toEqual(generateMap(6).terrain);
  });
  it('har fire borge i hjørnerne, ét alter, byer, huler og helligdomme', () => {
    for (const s of seeds) {
      const m = generateMap(s);
      const count = (k: string) => m.places.filter((p) => p.kind === k).length;
      expect(count('castle')).toBe(4);
      expect(count('altar')).toBe(1);
      expect(count('town')).toBeGreaterThanOrEqual(3);
      expect(count('cave')).toBeGreaterThanOrEqual(8);
      expect(count('shrine')).toBeGreaterThanOrEqual(3);
      for (let slot = 0; slot < 4; slot++) expect(castleOf(m, slot)).toBeTruthy();
      // Steder ligger ikke oven i hinanden.
      for (const a of m.places) for (const b of m.places) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(PLACE_RADIUS * 2);
    }
  });
  it('borgene ligger på tørt land, og der er floder', () => {
    for (const s of seeds) {
      const m = generateMap(s);
      for (let slot = 0; slot < 4; slot++) {
        const c = castleOf(m, slot);
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) expect(terrainAt(m, c.x + dx, c.y + dy)).not.toBe(T.Water);
      }
      expect(m.rivers.length).toBeGreaterThanOrEqual(2);
    }
  });
  it('alle terræntyper findes, og stederne står på fri grund', () => {
    for (const s of seeds) {
      const m = generateMap(s);
      const kinds = new Set(m.terrain);
      for (const t of [T.Plain, T.Forest, T.Swamp, T.Mountain, T.Road]) expect(kinds.has(t)).toBe(true);
      for (const p of m.places) expect([T.Plain, T.Road]).toContain(terrainAt(m, p.x, p.y));
    }
  });
  it('regionerne har deres præg: skov i Grenskov, sump i Sortmosen, bjerge i Knogleklipperne', () => {
    const m = generateMap(3);
    const share = (id: string, t: number) => {
      const r = m.regions.findIndex((x) => x.id === id);
      let n = 0, hit = 0;
      for (let i = 0; i < m.terrain.length; i++) if (m.regionOf[i] === r) { n++; if (m.terrain[i] === t) hit++; }
      return hit / n;
    };
    expect(share('grenskov', T.Forest)).toBeGreaterThan(0.3);
    expect(share('sortmose', T.Swamp)).toBeGreaterThan(0.3);
    expect(share('knogle', T.Mountain)).toBeGreaterThan(0.15);
  });
  it('vejene forbinder borge, byer og alteret', () => {
    const m = generateMap(9);
    const hubs = m.places.filter((p) => p.kind !== 'cave' && p.kind !== 'shrine').length;
    expect(m.roads).toHaveLength(hubs - 1);
  });
  it('Den Blege Dal er altid farligst; resten blandes', () => {
    const variants = new Set<string>();
    for (const s of seeds) {
      const m = generateMap(s);
      expect(m.regions.find((r) => r.id === 'dal')!.danger).toBe(3);
      variants.add(m.regions.map((r) => r.danger).join());
    }
    expect(variants.size).toBeGreaterThan(3);
  });
});

/** Gå i en retning, indtil turen slutter, eller noget sker (højst `secs` sekunder). */
function walkFor(a: Adventure, dx: number, dy: number, secs: number) {
  const startTurn = a.turn, startRound = a.round;
  for (let i = 0; i < secs * 60; i++) {
    a.walk(dx, dy, 1 / 60);
    if (a.phase !== 'walk' || a.turn !== startTurn || a.round !== startRound) break;
  }
}

describe('fri rejse', () => {
  const mk = (slots = [0, 1], seed = 1) => {
    const a = new Adventure(slots, 100, makeRng(seed), 1234);
    a.ambushRate = 0; // ingen overfald i de fleste tests
    return a;
  };

  it('rækkevidden pr. tur er cirka fra ét sted til det næste (ikke en tredjedel af kortet)', () => {
    const a = mk([0]);
    const near = a.map.places.map((p) => Math.min(...a.map.places.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
    const median = near.sort((x, y) => x - y)[Math.floor(near.length / 2)];
    expect(a.budget).toBeGreaterThan(median * 0.8);
    expect(a.budget).toBeLessThan(median * 1.6);
    expect(a.budget).toBeLessThan(a.map.width / 6);
  });

  it('ridderne starter ved hver sin borg, og turen går på skift', () => {
    const a = mk([0, 2]);
    const c0 = castleOf(a.map, 0), c2 = castleOf(a.map, 2);
    expect(Math.hypot(a.hero(0).x - c0.x, a.hero(0).y - c0.y)).toBeLessThan(4);
    expect(Math.hypot(a.hero(2).x - c2.x, a.hero(2).y - c2.y)).toBeLessThan(4);
    expect(a.current.slot).toBe(0);
    a.camp();
    expect(a.current.slot).toBe(2);
  });

  it('man går frit i alle retninger, og rejsemåleren tømmes', () => {
    const a = mk([0]);
    const h = a.current, x0 = h.x, y0 = h.y;
    for (let i = 0; i < 30; i++) a.walk(1, 0, 1 / 60);
    expect(h.x).toBeGreaterThan(x0);
    expect(h.dir).toBe(1);
    for (let i = 0; i < 30; i++) a.walk(0, -1, 1 / 60);
    expect(h.y).toBeGreaterThan(y0); // ned på skærmen = sydpå
    expect(a.left).toBeLessThan(a.budget);
  });

  it('når rejsemåleren er tom, slår ridderen lejr, og det er den næstes tur', () => {
    const a = mk([0, 1]);
    walkFor(a, 1, -1, 10);
    expect(a.current.slot).toBe(1);
    expect(a.left).toBe(a.budget);
    expect(a.log.join(' ')).toMatch(/lejr|går ind|drikker|hviler|møder|står ved|finder|ro|hvisker|går ned|tom/);
  });

  it('tungt terræn: man kommer kortere for den samme rejse', () => {
    const a = mk([0]);
    const h = a.current;
    const dist = (t: number) => {
      // Find en celle med terrænet og gå ét sekund derfra.
      for (let i = 0; i < a.map.terrain.length; i++) {
        if (a.map.terrain[i] !== t) continue;
        const x = (i % a.map.width) + 0.5, y = Math.floor(i / a.map.width) + 0.5;
        if (a.placeAt(x, y)) continue;
        h.x = x; h.y = y; a.left = a.budget; a.inside = null;
        const x0 = h.x;
        a.walk(1, 0, 0.05);
        return h.x - x0;
      }
      return NaN;
    };
    const plain = dist(T.Plain), mountain = dist(T.Mountain), road = dist(T.Road);
    expect(mountain).toBeCloseTo(plain / TERRAIN_COST[T.Mountain], 2);
    expect(road).toBeGreaterThan(plain);
  });

  it('man kan ikke gå ud over kortets kant', () => {
    const a = mk([0]);
    walkFor(a, -1, 1, 10);
    expect(a.hero(0).x).toBeGreaterThanOrEqual(0.5);
    expect(a.hero(0).y).toBeGreaterThanOrEqual(0.5);
  });

  it('slår man lejr uden at gå, hviler man og får lidt liv', () => {
    const a = mk([0, 1]);
    a.hero(0).hp = 50;
    a.camp();
    expect(a.hero(0).hp).toBe(65);
  });

  /** Sæt ridderen lige uden for et sted og gå ind. */
  function walkInto(a: Adventure, kind: string) {
    const p = a.map.places.find((x) => x.kind === kind && !x.looted)!;
    const h = a.current;
    h.x = p.x - PLACE_RADIUS - 0.3;
    h.y = p.y;
    a.inside = null;
    a.left = a.budget;
    walkFor(a, 1, 0, 2);
    return p;
  }

  it('en hule giver kamp; vinder man, får man guld, og hulen er tom', () => {
    const a = mk([0]);
    const cave = walkInto(a, 'cave');
    expect(a.phase).toBe('fight');
    expect(a.fight?.foe.kind).toBe('monster');
    const gold = a.hero(0).gold;
    a.fightResult(0, 40);
    expect(a.hero(0).gold).toBeGreaterThan(gold);
    expect(a.hero(0).hp).toBe(40);
    expect(cave.looted).toBe(true);
    expect(a.phase).toBe('loot');
  });

  it('døden: guldet bliver liggende, ridderen vågner ved borgen, og en anden kan samle det op', () => {
    const a = mk([0, 1]);
    a.hero(0).gold = 55;
    walkInto(a, 'cave');
    const fx = a.fight!.x, fy = a.fight!.y;
    a.fightResult(null, 0);
    const c0 = castleOf(a.map, 0);
    expect(Math.hypot(a.hero(0).x - c0.x, a.hero(0).y - c0.y)).toBeLessThan(4);
    expect(a.hero(0).gold).toBe(0);
    expect(a.hero(0).deaths).toBe(1);
    expect(a.piles).toEqual([{ x: fx, y: fy, gold: 55 }]);
    // Ulven går hen over bunken.
    const u = a.current;
    u.x = fx - 1.6; u.y = fy;
    walkFor(a, 1, 0, 0.5);
    expect(a.hero(1).gold).toBe(10 + 55);
  });

  it('møder man en anden ridder, kæmper man, og vinderen tager guldet', () => {
    const a = mk([0, 1]);
    const r = a.hero(0), u = a.hero(1);
    u.x = r.x + 3; u.y = r.y; u.gold = 30;
    a.inside = null;
    walkFor(a, 1, 0, 2);
    expect(a.fight?.foe).toEqual({ kind: 'hero', slot: 1 });
    a.fightResult(0, 33);
    expect(a.hero(0).gold).toBe(40);
    expect(a.hero(0).kills).toBe(1);
    expect(a.hero(1).deaths).toBe(1);
  });

  it('byen: seng heler for guld, smeden sælger, forlad byen slutter turen; borgen heler helt', () => {
    const a = mk([0, 1]);
    a.hero(0).hp = 20;
    a.hero(0).gold = 100;
    walkInto(a, 'town');
    expect(a.phase).toBe('town');
    expect(a.townAction('bed')).toBe(true);
    expect(a.hero(0).hp).toBe(a.hero(0).maxHp);
    expect(a.hero(0).gold).toBe(90);
    expect(a.townAction('bed')).toBe(false); // allerede helet
    expect(a.townAction('sword')).toBe(true);
    expect(a.hero(0).gear.sword).toBe(1);
    expect(a.hero(0).gold).toBe(45);
    expect(a.modsOf(a.hero(0)).damage).toBeGreaterThan(1);
    expect(a.townAction('armor')).toBe(true);
    expect(a.modsOf(a.hero(0)).armor).toBeGreaterThan(0);
    expect(a.townAction('sword')).toBe(false); // for fattig
    a.townAction('leave');
    expect(a.phase).toBe('walk');
    expect(a.current.slot).toBe(1);
    a.camp();
    a.hero(0).hp = 5;
    const c = castleOf(a.map, 0);
    a.current.x = c.x + PLACE_RADIUS + 0.4; a.current.y = c.y; a.inside = null;
    walkFor(a, -1, 0, 1);
    expect(a.hero(0).hp).toBe(a.hero(0).maxHp);
  });

  it('træning koster erfaring og giver mere liv', () => {
    const a = mk([0]);
    a.hero(0).xp = 200;
    walkInto(a, 'town');
    const before = a.hero(0).maxHp;
    expect(a.townAction('train:liv')).toBe(true);
    expect(a.hero(0).xp).toBe(160);
    expect(a.hero(0).maxHp).toBeGreaterThan(before);
    expect(a.hero(0).gear.stats.liv).toBe(1);
  });

  it('en hule giver en skattekiste med guld; lukker man den, slutter turen', () => {
    const a = mk([0, 1]);
    walkInto(a, 'cave');
    a.fightResult(0, 50);
    expect(a.phase).toBe('loot');
    expect(a.loot!.gold).toBeGreaterThan(0);
    expect(a.hero(0).xp).toBeGreaterThan(0);
    a.closeLoot();
    expect(a.phase).toBe('walk');
    expect(a.current.slot).toBe(1);
  });

  it('Blodmånen: Vogteren på alteret giver Månehjertet; hjem til borgen = sejr', () => {
    const a = mk([0]);
    a.ambushRate = 0;
    while (!a.bloodMoon) a.camp();
    walkInto(a, 'altar');
    expect(a.phase).toBe('fight');
    expect(a.fight!.foe.kind === 'monster' && a.fight!.foe.boss).toBe(true);
    a.fightResult(0, 30);
    expect(a.hero(0).heart).toBe(true);
    expect(a.heartTaken).toBe(true);
    const c = castleOf(a.map, 0);
    a.current.x = c.x + PLACE_RADIUS + 0.4; a.current.y = c.y; a.inside = null; a.phase = 'walk'; a.left = a.budget;
    walkFor(a, -1, 0, 1);
    expect(a.phase).toBe('won');
    expect(a.winner).toBe(0);
  });

  it('dør bæreren, falder Månehjertet; en anden ridder kan tage det', () => {
    const a = mk([0, 1]);
    a.hero(0).heart = true;
    a.heartTaken = true;
    walkInto(a, 'cave');
    a.fightResult(null, 0);
    expect(a.hero(0).heart).toBe(false);
    const pile = a.piles.find((p) => p.heart)!;
    expect(pile).toBeTruthy();
    a.current.x = pile.x - 1.6; a.current.y = pile.y;
    walkFor(a, 1, 0, 0.5);
    expect(a.hero(1).heart).toBe(true);
  });

  it('gudernes nåde: dræbt af et uhyre beholder man guldet', () => {
    const a = mk([0]);
    a.hero(0).gold = 80;
    a.hero(0).blessed = true;
    walkInto(a, 'cave');
    a.fightResult(null, 0);
    expect(a.hero(0).gold).toBe(80);
    expect(a.hero(0).blessed).toBe(false);
    expect(a.piles).toHaveLength(0);
  });

  it('eliksiren heler på kortet', () => {
    const a = mk([0]);
    a.hero(0).hp = 10;
    expect(a.drinkPotion()).toBe(true);
    expect(a.hero(0).hp).toBe(10 + a.hero(0).maxHp * 0.5);
    expect(a.hero(0).potions).toBe(0);
    expect(a.drinkPotion()).toBe(false);
  });

  it('man går ikke ind i det samme sted igen, før man har forladt det', () => {
    const a = mk([0]);
    const shrine = walkInto(a, 'shrine');
    const logLen = a.log.length;
    // Ny tur, står stadig i helligdommen og går lidt rundt i den.
    a.current.x = shrine.x; a.current.y = shrine.y;
    a.inside = shrine.id;
    a.walk(0.3, 0, 0.05);
    expect(a.log.length).toBe(logLen);
  });

  it('overfald sker oftere i farlige regioner', () => {
    const a = new Adventure([0], 100, makeRng(1), 1234);
    const rnd = makeRng(5);
    const count = (danger: number) => {
      const r = a.map.regions.findIndex((x) => x.danger === danger && x.id !== 'dal');
      const cells: number[] = [];
      for (let i = 0; i < a.map.terrain.length; i++) if (a.map.regionOf[i] === r && a.map.terrain[i] !== T.Water && a.map.terrain[i] !== T.Mountain && a.map.terrain[i] !== T.Road) cells.push(i);
      let n = 0;
      for (let k = 0; k < 300; k++) {
        const c = cells[Math.floor(rnd() * cells.length)];
        const h = a.current;
        h.x = (c % a.map.width) + 0.5; h.y = Math.floor(c / a.map.width) + 0.5;
        if (a.placeAt(h.x, h.y)) continue;
        a.phase = 'walk'; a.fight = null; a.left = a.budget; a.inside = null;
        for (let i = 0; i < 30 && a.phase === 'walk'; i++) a.walk(rnd() * 2 - 1, rnd() * 2 - 1, 1 / 30);
        const f = a.fight as { foe: { kind: string; cave?: boolean } } | null;
        if (f && f.foe.kind === 'monster' && !f.foe.cave) n++;
      }
      return n;
    };
    const safe = count(1), deadly = count(3);
    expect(deadly).toBeGreaterThan(safe);
  });

  it('månen skifter for hver runde, og hver 4. runde er Blodmåne', () => {
    const a = mk([0]);
    const moons: number[] = [];
    for (let i = 0; i < 8; i++) { moons.push(a.moon); a.camp(); }
    expect(moons).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });

  it('300 sekunders tilfældig rejse for fire riddere går uden fejl', () => {
    const rnd = makeRng(9);
    const a = new Adventure([0, 1, 2, 3], 100, rnd, 77);
    let dx = 1, dy = 0;
    for (let i = 0; i < 60 * 300; i++) {
      if (i % 40 === 0) { dx = rnd() * 2 - 1; dy = rnd() * 2 - 1; }
      a.walk(dx, dy, 1 / 60);
      if (a.phase === 'fight') a.fightResult(rnd() < 0.6 ? a.fight!.hero : null, 30);
      if (a.phase === 'loot') a.closeLoot();
      if (a.phase === 'town') { a.townAction(['bed', 'sword', 'potion', 'ale'][i % 4]); a.townAction('leave'); }
      for (const h of a.heroes) {
        expect(Number.isFinite(h.x) && Number.isFinite(h.y)).toBe(true);
        expect(h.hp).toBeGreaterThan(0);
      }
    }
    expect(a.round).toBeGreaterThan(5);
    void regionAt;
  });
});
