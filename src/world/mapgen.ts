// Askeriget: et sammenhængende landskab (ikke felter), som ridderne går frit rundt i.
// Terrænet ligger i et gitter af celler (1 x 1 enhed). Steder (borge, byer, huler, ...) er punkter.
// Ren logik uden grafik, genereret ud fra et frø, så hvert spil får et nyt rige.
import { makeRng } from '../core/rng';

export type PlaceKind = 'castle' | 'altar' | 'town' | 'cave' | 'shrine';

/** Terræn. Rejsemåleren tømmes lige hurtigt, men man kommer kortere i tungt terræn. */
export const T = { Plain: 0, Forest: 1, Swamp: 2, Water: 3, Mountain: 4, Road: 5, Field: 6, Desert: 7 } as const;
export type T = (typeof T)[keyof typeof T];

export const TERRAIN_COST = [1, 1.8, 2.1, 2.6, 3, 0.6, 1, 1.2] as const;
export const TERRAIN_NAME = ['Åbent land', 'Tyk skov', 'Sump', 'Vand', 'Bjerge', 'Vej', 'Marker', 'Ødemark'] as const;

export interface Region {
  id: string;
  name: string;
  x: number;
  y: number;
  /** 1 = rolig, 3 = farlig. Farligere regioner giver flere overfald og mere guld. */
  danger: 1 | 2 | 3;
  color: string;
}

export interface Place {
  id: number;
  x: number;
  y: number;
  kind: PlaceKind;
  name: string;
  region: number;
  /** Borgens ejer (plads 0-3). */
  owner?: number;
  /** Hulen er tømt. */
  looted?: boolean;
}

export interface WorldMap {
  seed: number;
  width: number;
  height: number;
  regions: Region[];
  places: Place[];
  roads: [number, number][];
  /** Floder som punktlister (tegnes som bløde vandløb; cellerne er vand). */
  rivers: { x: number; y: number }[][];
  /** Terræn pr. celle, række for række (width * height). */
  terrain: Uint8Array;
  /** Højde pr. celle (0 = lavland, over 0,7 = bjerge); giver relief i tegningen. */
  elevation: Float32Array;
  /** Region pr. celle. */
  regionOf: Uint8Array;
}

export const MAP_W = 120;
export const MAP_H = 75;

const REGION_BASE: Omit<Region, 'danger'>[] = [
  { id: 'grenskov', name: 'Grenskov', x: 22, y: 18, color: '#24321f' },
  { id: 'braendte', name: 'Brændte Marker', x: 60, y: 12, color: '#3d2818' },
  { id: 'knogle', name: 'Knogleklipperne', x: 98, y: 18, color: '#3a3438' },
  { id: 'sortmose', name: 'Sortmosen', x: 22, y: 58, color: '#1e2a24' },
  { id: 'ruin', name: 'Ruinmarken', x: 98, y: 58, color: '#332d27' },
  { id: 'dal', name: 'Den Blege Dal', x: 60, y: 44, color: '#2e2833' },
];

const CASTLES = [{ x: 7, y: 7 }, { x: MAP_W - 7, y: 7 }, { x: 7, y: MAP_H - 7 }, { x: MAP_W - 7, y: MAP_H - 7 }];

const TOWN_NAMES = ['Gravby', 'Askeholm', 'Krageby', 'Sortevad', 'Benhuse', 'Røgstad', 'Vargsted', 'Ligbro'];
const CAVE_NAMES = ['Ormehulen', 'Den Våde Grav', 'Knoglekælderen', 'Sorthul', 'Gamle Mine', 'Ulvegruben', 'Rådne Kirke', 'Kragekrypten', 'Det Tavse Tårn', 'Mosens Øje', 'Tyvenes Kælder'];
const SHRINE_NAMES = ['Den Blinde Helgen', 'Stenkorset', 'Tavse Kilde', 'Det Glemte Alter', 'Månestenen', 'Galgebakken'];

/** Glat støj (værdistøj) til skove, moser og bjerge i pletter. */
function noise2(seed: number, scale: number): (x: number, y: number) => number {
  const rnd = makeRng(seed);
  const G = 64;
  const grid = Array.from({ length: G * G }, () => rnd());
  const at = (i: number, j: number) => grid[((j % G) + G) % G * G + (((i % G) + G) % G)];
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / scale, fy = y / scale;
    const i = Math.floor(fx), j = Math.floor(fy), u = sm(fx - i), v = sm(fy - j);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return a + (b - a) * v;
  };
}

export function generateMap(seed: number): WorldMap {
  const rnd = makeRng(seed);
  const W = MAP_W, H = MAP_H;
  // Regionernes farlighed blandes, så startområdet giver nye chancer og risici hver gang.
  const dangers: (1 | 2 | 3)[] = [1, 1, 2, 2, 3];
  for (let i = dangers.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [dangers[i], dangers[j]] = [dangers[j], dangers[i]];
  }
  const regions: Region[] = REGION_BASE.map((r, i) => ({ ...r, danger: i === 5 ? 3 : dangers[i] }));
  const nearestRegion = (x: number, y: number) => {
    let best = 0, bd = Infinity;
    regions.forEach((r, i) => {
      const d = Math.hypot((x - r.x) * 0.85, y - r.y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };

  // Steder: borge i hjørnerne, alteret i midten, og resten spredt med mindsteafstand.
  const places: Place[] = [];
  const add = (x: number, y: number, kind: PlaceKind, owner?: number) => places.push({ id: places.length, x, y, kind, name: '', region: nearestRegion(x, y), owner });
  CASTLES.forEach((c, i) => add(c.x, c.y, 'castle', i));
  add(W / 2, H / 2 + 6, 'altar');
  const free = (x: number, y: number, d: number) => places.every((p) => Math.hypot(p.x - x, p.y - y) >= d);
  const want: [PlaceKind, number][] = [['town', 4], ['cave', 11], ['shrine', 5]];
  for (const [kind, count] of want) {
    let n = 0, tries = 0;
    while (n < count && tries++ < 4000) {
      const x = 6 + rnd() * (W - 12), y = 6 + rnd() * (H - 12);
      const farCastle = CASTLES.every((c) => Math.hypot(c.x - x, c.y - y) > (kind === 'town' ? 22 : 12));
      const farSame = kind !== 'town' || places.every((p) => p.kind !== 'town' || Math.hypot(p.x - x, p.y - y) > 30);
      if (farCastle && farSame && free(x, y, 10)) { add(x, y, kind); n++; }
    }
  }
  const names = { town: [...TOWN_NAMES], cave: [...CAVE_NAMES], shrine: [...SHRINE_NAMES] };
  const pick = (list: string[]) => list.splice(Math.floor(rnd() * list.length), 1)[0] ?? '';
  for (const p of places) {
    p.name = p.kind === 'castle' ? 'Borg' : p.kind === 'altar' ? 'Måne-alteret' : pick(names[p.kind]);
  }

  // Højdekort: bløde bakker, bjergkæder langs rigets kanter, en ring af bjerge om Den Blege
  // Dal med Måne-alteret i midten, og takkede kamme i Knogleklipperne. Borgene i hjørnerne
  // ligger i lavland, så man altid kan komme ud.
  const n1 = noise2(seed + 1, 6), n2 = noise2(seed + 2, 9), n3 = noise2(seed + 3, 4), n4 = noise2(seed + 4, 14);
  const altar = places.find((p) => p.kind === 'altar')!;
  const passes = [rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2];
  const sm = (e0: number, e1: number, x: number) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const elevation = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let h = 0.32 + (n2(x, y) - 0.5) * 0.28 + (n3(x, y) - 0.5) * 0.1;
    // Bjergkæder langs kanten (i stræk, ikke hele vejen rundt).
    const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
    const chain = sm(0.45, 0.7, n4(x * 0.5 + y * 0.5, x * 0.3 - y * 0.4));
    h += sm(10, 1, edge) * chain * (0.55 + 0.35 * n1(x * 1.5, y * 1.5));
    // Ring om dalen, med tre pas.
    const dx = x + 0.5 - altar.x, dy = (y + 0.5 - altar.y) * 1.25, r = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    let gap = 1;
    for (const pa of passes) { const d = Math.atan2(Math.sin(ang - pa), Math.cos(ang - pa)); gap *= 1 - Math.exp(-(d * d) / 0.05); }
    h += Math.exp(-((r - 8) ** 2) / 3.5) * (0.5 + 0.2 * n1(x * 2, y * 2)) * gap;
    // Takkede kamme i Knogleklipperne.
    const rk = regions.find((q) => q.id === 'knogle')!;
    const dk = Math.hypot((x - rk.x) * 0.85, y - rk.y);
    h += sm(30, 12, dk) * Math.pow(1 - Math.abs(n2(x * 1.7, y * 1.7) * 2 - 1), 4) * 0.55;
    // Lavland om borgene.
    for (const c of CASTLES) h = h - sm(12, 3, Math.hypot(c.x - x, c.y - y)) * Math.max(0, h - 0.3);
    elevation[y * W + x] = h;
  }

  // Terræn: højden giver bjerge og lavninger; resten afgøres af regionen (som i originalen
  // er hver region ét stort, sammenhængende landskab).
  const terrain = new Uint8Array(W * H);
  const regionOf = new Uint8Array(W * H);
  const wobbly = (x: number, y: number) => {
    const ox = (n2(x + 300, y) - 0.5) * 14, oy = (n2(x, y + 300) - 0.5) * 14;
    let best = 0, bd = Infinity;
    regions.forEach((r, i) => {
      const d = Math.hypot((x + ox - r.x) * 0.85, y + oy - r.y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r = wobbly(x + 0.5, y + 0.5);
      regionOf[y * W + x] = r;
      const a = n1(x, y), c = n3(x, y), h = elevation[y * W + x];
      const id = regions[r].id;
      let t: T;
      if (h > 0.72) t = T.Mountain;
      else if (id === 'sortmose') t = h < 0.3 && a > 0.45 && CASTLES.every((q) => Math.hypot(q.x - x, q.y - y) > 7) ? T.Water : c > 0.78 ? T.Forest : T.Swamp; // sødistrikt
      else if (h < 0.12 && CASTLES.every((q) => Math.hypot(q.x - x, q.y - y) > 12)) t = T.Water;
      else if (id === 'grenskov') t = a < 0.22 ? T.Plain : T.Forest;
      else if (id === 'knogle') t = c > 0.72 ? T.Forest : T.Desert;
      else if (id === 'braendte') t = a > 0.74 ? T.Forest : T.Field;
      else if (id === 'ruin') t = a > 0.8 ? T.Swamp : T.Desert;
      else t = a > 0.72 ? T.Forest : T.Plain;
      terrain[y * W + x] = t;
    }
  }
  // Floder: udspringer i bjergene og løber ned ad bakke mod søer eller kanten; flere kan løbe sammen.
  const rivers: { x: number; y: number }[][] = [];
  const hAt = (x: number, y: number) => elevation[Math.max(0, Math.min(H - 1, Math.floor(y))) * W + Math.max(0, Math.min(W - 1, Math.floor(x)))];
  for (let k = 0, tries = 0; k < 6 && tries < 600; tries++) {
    const sx = 8 + rnd() * (W - 16), sy = 8 + rnd() * (H - 16);
    const h0 = hAt(sx, sy);
    if (h0 < 0.5 || h0 > 0.85) continue;
    let x = sx, y = sy;
    const line = [{ x, y }];
    const own = new Set<number>();
    let ang = rnd() * Math.PI * 2;
    for (let i = 0; i < 300; i++) {
      // Find den stejleste vej ned (med lidt slyngning).
      let bestA = ang, bestH = Infinity;
      for (let j = -3; j <= 3; j++) {
        const a2 = ang + j * 0.45;
        const hh = hAt(x + Math.cos(a2) * 1.5, y + Math.sin(a2) * 1.5) + (n3(x * 3 + j, y * 3) - 0.5) * 0.04;
        if (hh < bestH) { bestH = hh; bestA = a2; }
      }
      ang = ang * 0.35 + bestA * 0.65;
      x += Math.cos(ang) * 0.5;
      y += Math.sin(ang) * 0.5;
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      if (!free(x, y, 2.5) || CASTLES.some((q) => Math.hypot(q.x - x, q.y - y) < 7)) { ang += 0.9; continue; }
      line.push({ x, y });
      const cell = Math.floor(y) * W + Math.floor(x);
      if (terrain[cell] === T.Water && !own.has(cell)) break; // nået en sø eller en anden flod
      own.add(cell);
      terrain[cell] = T.Water;
    }
    if (line.length > 25) { rivers.push(line); k++; }
    else for (const c of own) terrain[c] = T.Plain;
  }
  // Fri plads omkring stederne.
  for (const p of places) {
    for (let y = Math.floor(p.y - 2); y <= p.y + 2; y++) for (let x = Math.floor(p.x - 2); x <= p.x + 2; x++) {
      if (x >= 0 && y >= 0 && x < W && y < H && Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) < 2.2) terrain[y * W + x] = T.Plain;
    }
  }
  // Veje mellem borge, byer og alteret (mindste udspændende træ). Over vand bliver de til broer.
  const hubs = places.filter((p) => p.kind === 'castle' || p.kind === 'town' || p.kind === 'altar');
  const roads: [number, number][] = [];
  const inTree = new Set([hubs[0].id]);
  while (inTree.size < hubs.length) {
    let best: [number, number] | null = null, bd = Infinity;
    for (const a of hubs) if (inTree.has(a.id)) for (const b of hubs) if (!inTree.has(b.id)) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < bd) { bd = d; best = [a.id, b.id]; }
    }
    roads.push(best!);
    inTree.add(best![1]);
  }
  for (const [ia, ib] of roads) {
    for (const pt of roadPath(places[ia], places[ib], ia)) {
      const x = Math.floor(pt.x), y = Math.floor(pt.y);
      if (x >= 0 && y >= 0 && x < W && y < H) terrain[y * W + x] = T.Road;
    }
  }
  return { seed, width: W, height: H, regions, places, roads, rivers, terrain, elevation, regionOf };
}

/** Vejens forløb mellem to steder (let slynget), som punkter med en halv enheds mellemrum. */
export function roadPath(a: { x: number; y: number }, b: { x: number; y: number }, seed: number): { x: number; y: number }[] {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
  const nx = -(b.y - a.y), ny = b.x - a.x, nl = Math.hypot(nx, ny) || 1;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const wob = Math.sin(t * Math.PI * 2 + seed) * 1.5 * Math.sin(t * Math.PI);
    pts.push({ x: a.x + (b.x - a.x) * t + (nx / nl) * wob, y: a.y + (b.y - a.y) * t + (ny / nl) * wob });
  }
  return pts;
}

export function terrainAt(map: WorldMap, x: number, y: number): T {
  const cx = Math.max(0, Math.min(map.width - 1, Math.floor(x)));
  const cy = Math.max(0, Math.min(map.height - 1, Math.floor(y)));
  return map.terrain[cy * map.width + cx] as T;
}

export function regionAt(map: WorldMap, x: number, y: number): Region {
  const cx = Math.max(0, Math.min(map.width - 1, Math.floor(x)));
  const cy = Math.max(0, Math.min(map.height - 1, Math.floor(y)));
  return map.regions[map.regionOf[cy * map.width + cx]];
}

export function castleOf(map: WorldMap, slot: number): Place {
  return map.places.find((p) => p.kind === 'castle' && p.owner === slot)!;
}
