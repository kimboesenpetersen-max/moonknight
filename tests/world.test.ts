import { describe, expect, it } from 'vitest';
import { castleOf, generateMap, pathCost, reachable, TERRAIN_COST } from '../src/world/mapgen';
import { Adventure } from '../src/world/adventure';
import { makeRng } from '../src/core/rng';

describe('kortet', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i * 977 + 3);
  it('er ens med samme frø og forskelligt med forskellige frø', () => {
    expect(generateMap(5)).toEqual(generateMap(5));
    expect(generateMap(5).nodes.map((n) => n.kind)).not.toEqual(generateMap(6).nodes.map((n) => n.kind));
  });
  it('har fire borge i hjørnerne, ét alter, byer, huler og helligdomme', () => {
    for (const s of seeds) {
      const m = generateMap(s);
      const count = (k: string) => m.nodes.filter((n) => n.kind === k).length;
      expect(count('castle')).toBe(4);
      expect(count('altar')).toBe(1);
      expect(count('town')).toBeGreaterThanOrEqual(3);
      expect(count('cave')).toBeGreaterThanOrEqual(8);
      expect(count('shrine')).toBeGreaterThanOrEqual(3);
      for (let slot = 0; slot < 4; slot++) expect(castleOf(m, slot)).toBeTruthy();
    }
  });
  it('alle felter hænger sammen', () => {
    for (const s of seeds) {
      const m = generateMap(s);
      const seen = new Set([0]);
      const q = [0];
      while (q.length) for (const b of m.adj[q.shift()!]) if (!seen.has(b)) { seen.add(b); q.push(b); }
      expect(seen.size).toBe(m.nodes.length);
    }
  });
  it('ingen veje krydser hinanden', () => {
    const m = generateMap(42);
    const P = m.nodes;
    const o = (a: number, b: number, c: number) => Math.sign((P[b].x - P[a].x) * (P[c].y - P[a].y) - (P[b].y - P[a].y) * (P[c].x - P[a].x));
    for (const [a, b] of m.edges) for (const [c, d] of m.edges) {
      if (new Set([a, b, c, d]).size < 4) continue;
      expect(o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0).toBe(false);
    }
  });
  it('Den Blege Dal er altid farligst; resten blandes', () => {
    const dangers = new Set<string>();
    for (const s of seeds) {
      const m = generateMap(s);
      expect(m.regions.find((r) => r.id === 'dal')!.danger).toBe(3);
      dangers.add(m.regions.map((r) => r.danger).join());
    }
    expect(dangers.size).toBeGreaterThan(3);
  });
  it('rækkevidde: terrænet koster, og man når aldrig længere end pointene', () => {
    for (const seed of seeds.slice(0, 10)) {
      const m = generateMap(seed);
      const one = reachable(m, 0, 1);
      // Med 1 point når man kun de naboer, der er åbent land.
      expect([...one.keys()].sort()).toEqual(m.adj[0].filter((b) => TERRAIN_COST[m.nodes[b].terrain] === 1).sort());
      expect(reachable(m, 0, 6).size).toBeGreaterThan(one.size);
      for (const [id, path] of reachable(m, 0, 6)) {
        expect(path[0]).toBe(0);
        expect(path[path.length - 1]).toBe(id);
        expect(pathCost(m, path)).toBeLessThanOrEqual(6);
        for (let i = 1; i < path.length; i++) expect(m.adj[path[i - 1]]).toContain(path[i]);
      }
    }
  });
  it('vejen er den billigste: bjerge og skov undgås, hvis det er billigere udenom', () => {
    const m = generateMap(11);
    const all = reachable(m, 0, 30);
    for (const [id, path] of all) {
      // Ingen anden nabo-vej kan være billigere end den fundne (simpel kontrol via Dijkstra-egenskaben).
      const c = pathCost(m, path);
      for (const nb of m.adj[id]) {
        const p2 = nb === 0 ? [0] : all.get(nb);
        if (p2) expect(c).toBeLessThanOrEqual(pathCost(m, p2) + TERRAIN_COST[m.nodes[id].terrain]);
      }
    }
  });
  it('regionerne har deres terræn: skov i Grenskov, sump i Sortmosen, bjerge i Knogleklipperne', () => {
    const m = generateMap(3);
    const share = (regionId: string, t: string) => {
      const r = m.regions.findIndex((x) => x.id === regionId);
      const ns = m.nodes.filter((n) => n.region === r && n.kind !== 'castle' && n.kind !== 'town' && n.kind !== 'shrine');
      return ns.filter((n) => n.terrain === t).length / Math.max(1, ns.length);
    };
    expect(share('grenskov', 'forest')).toBeGreaterThan(0.4);
    expect(share('sortmose', 'swamp')).toBeGreaterThan(0.4);
    expect(share('knogle', 'mountain')).toBeGreaterThan(0.4);
  });
});

describe('eventyret', () => {
  const mk = (slots = [0, 1], seed = 1) => new Adventure(slots, 100, makeRng(seed), 1234);

  it('ridderne starter i hver sin borg, og turen går på skift', () => {
    const a = mk([0, 2]);
    expect(a.hero(0).node).toBe(castleOf(a.map, 0).id);
    expect(a.hero(2).node).toBe(castleOf(a.map, 2).id);
    expect(a.current.slot).toBe(0);
    a.steer(1, 0);
    a.confirm();
    a.arrive();
    if (a.phase === 'fight') a.fightResult(0, 50);
    expect(a.current.slot).toBe(2);
  });

  it('ingen terning: turen begynder med det samme, og man kan vælge inden for rækkevidden', () => {
    const a = mk();
    expect(a.phase).toBe('choose');
    expect(a.options.size).toBeGreaterThan(1);
    for (const p of a.options.values()) expect(pathCost(a.map, p)).toBeLessThanOrEqual(a.points);
    expect(a.selected).toBe(a.current.node); // start: bliv stående
  });

  it('styring flytter markeringen til et andet muligt felt', () => {
    const a = mk();
    for (const [dx, dy] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) a.steer(dx, dy);
    expect(a.options.has(a.selected)).toBe(true);
  });

  it('bliver man stående, hviler man og får lidt liv, og turen går videre', () => {
    const a = mk([0, 1]);
    a.hero(0).hp = 50;
    a.confirm();
    a.arrive();
    expect(a.hero(0).hp).toBe(65);
    expect(a.current.slot).toBe(1);
  });

  it('månen skifter for hver runde, og hver 4. runde er Blodmåne', () => {
    const a = mk([0]);
    const moons: number[] = [];
    for (let i = 0; i < 8; i++) {
      moons.push(a.moon);
      a.endTurn();
    }
    expect(moons).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(a.round).toBe(9);
  });

  it('en hule giver kamp; vinder man, får man guld, og hulen er tom', () => {
    const a = mk([0]);
    const cave = a.map.nodes.find((n) => n.kind === 'cave')!;
    a.phase = 'moving';
    a.path = [cave.id];
    a.arrive();
    expect(a.phase).toBe('fight');
    expect(a.fight?.foe.kind).toBe('monster');
    const gold = a.hero(0).gold;
    a.fightResult(0, 40);
    expect(a.hero(0).gold).toBeGreaterThan(gold);
    expect(a.hero(0).hp).toBe(40);
    expect(cave.looted).toBe(true);
    a.phase = 'moving';
    a.path = [cave.id];
    a.arrive();
    expect(a.phase).toBe('choose'); // tom hule, ingen kamp
  });

  it('døden: guldet bliver liggende, ridderen vågner i borgen, og den næste kan samle det op', () => {
    const a = mk([0, 1]);
    const cave = a.map.nodes.find((n) => n.kind === 'cave')!;
    a.hero(0).gold = 55;
    a.phase = 'moving';
    a.path = [cave.id];
    a.arrive();
    a.fightResult(null, 0);
    expect(a.hero(0).node).toBe(castleOf(a.map, 0).id);
    expect(a.hero(0).gold).toBe(0);
    expect(a.hero(0).deaths).toBe(1);
    expect(cave.gold).toBe(55);
    // Ulven går derhen og tager guldet (og møder monstret).
    a.phase = 'moving';
    a.path = [cave.id];
    a.arrive();
    expect(a.hero(1).gold).toBe(10 + 55);
  });

  it('to riddere på samme felt kæmper, og vinderen tager alt guldet', () => {
    const a = mk([0, 1]);
    const n = a.map.nodes.find((x) => x.kind === 'wild')!;
    a.hero(1).node = n.id;
    a.hero(1).gold = 30;
    a.phase = 'moving';
    a.path = [n.id];
    a.arrive();
    expect(a.fight?.foe).toEqual({ kind: 'hero', slot: 1 });
    a.fightResult(0, 33);
    expect(a.hero(0).gold).toBe(10 + 30);
    expect(a.hero(0).kills).toBe(1);
    expect(a.hero(1).node).toBe(castleOf(a.map, 1).id);
  });

  it('byen heler for guld, eller lapper lidt sammen uden', () => {
    const a = mk([0]);
    const town = a.map.nodes.find((n) => n.kind === 'town')!;
    a.hero(0).hp = 20;
    a.phase = 'moving';
    a.path = [town.id];
    a.arrive();
    expect(a.hero(0).hp).toBe(a.hero(0).maxHp);
    expect(a.hero(0).gold).toBe(0);
    a.hero(0).hp = 20;
    a.phase = 'moving';
    a.path = [town.id, town.id]; // går ind i byen igen (ikke "bliv stående")
    a.arrive();
    expect(a.hero(0).hp).toBe(45);
  });

  it('hjemme i borgen heler man helt', () => {
    const a = mk([0]);
    a.hero(0).hp = 5;
    a.hero(0).node = a.map.adj[castleOf(a.map, 0).id][0];
    a.phase = 'moving';
    a.path = [a.hero(0).node, castleOf(a.map, 0).id];
    a.arrive();
    expect(a.hero(0).hp).toBe(a.hero(0).maxHp);
  });

  it('100 tilfældige ture går uden fejl', () => {
    const rnd = makeRng(9);
    const a = new Adventure([0, 1, 2, 3], 100, rnd, 77);
    for (let i = 0; i < 100; i++) {
      a.steer(rnd() * 2 - 1, rnd() * 2 - 1);
      a.steer(rnd() * 2 - 1, rnd() * 2 - 1);
      a.confirm();
      a.arrive();
      if (a.phase === 'fight') a.fightResult(rnd() < 0.5 ? a.fight!.hero : null, 30);
      expect(a.phase).toBe('choose');
      for (const h of a.heroes) {
        expect(h.hp).toBeGreaterThan(0);
        expect(h.gold).toBeGreaterThanOrEqual(0);
      }
    }
    expect(a.round).toBe(26);
  });
});
