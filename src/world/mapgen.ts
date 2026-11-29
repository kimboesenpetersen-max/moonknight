// Askeriget: et net af felter, genereret ud fra et frø, så hvert spil får et nyt kort.
// Ren logik uden grafik. Koordinater: x 0..100, y 0..62 (bredformat, passer til tv).
import { makeRng } from '../core/rng';

export type NodeKind = 'castle' | 'altar' | 'town' | 'cave' | 'shrine' | 'wild';

/** Terræn: åbent land er let at krydse; skov, sump, vand og bjerge koster flere bevægelsespoint. */
export type Terrain = 'plain' | 'forest' | 'swamp' | 'water' | 'mountain';

export const TERRAIN_COST: Record<Terrain, number> = { plain: 1, forest: 2, swamp: 2, water: 2, mountain: 3 };
export const TERRAIN_NAME: Record<Terrain, string> = { plain: 'Åbent land', forest: 'Tyk skov', swamp: 'Sump', water: 'Vadested', mountain: 'Bjerge' };

export interface Region {
  id: string;
  name: string;
  x: number;
  y: number;
  /** 1 = rolig, 3 = farlig. Farligere regioner giver mere guld. */
  danger: 1 | 2 | 3;
  color: string;
}

export interface MapNode {
  id: number;
  x: number;
  y: number;
  kind: NodeKind;
  terrain: Terrain;
  region: number;
  name: string;
  /** Borgens ejer (plads 0-3). */
  owner?: number;
  /** Hulen er tømt. */
  looted?: boolean;
  /** Guld, der ligger på feltet (fx efter en død ridder). */
  gold: number;
}

export interface WorldMap {
  seed: number;
  width: number;
  height: number;
  regions: Region[];
  nodes: MapNode[];
  edges: [number, number][];
  adj: number[][];
}

export const MAP_W = 100;
export const MAP_H = 62;

const REGION_BASE: Omit<Region, 'danger'>[] = [
  { id: 'grenskov', name: 'Grenskov', x: 18, y: 15, color: '#1f2a1c' },
  { id: 'braendte', name: 'Brændte Marker', x: 50, y: 10, color: '#3a2416' },
  { id: 'knogle', name: 'Knogleklipperne', x: 82, y: 15, color: '#3a3438' },
  { id: 'sortmose', name: 'Sortmosen', x: 18, y: 48, color: '#1c2622' },
  { id: 'ruin', name: 'Ruinmarken', x: 82, y: 48, color: '#2e2a26' },
  { id: 'dal', name: 'Den Blege Dal', x: 50, y: 36, color: '#2c2630' },
];

const CASTLES = [
  { x: 7, y: 7 },
  { x: 93, y: 7 },
  { x: 7, y: 55 },
  { x: 93, y: 55 },
];

const TOWN_NAMES = ['Gravby', 'Askeholm', 'Krageby', 'Sortevad', 'Benhuse', 'Røgstad', 'Vargsted', 'Ligbro'];
const CAVE_NAMES = ['Ormehulen', 'Den Våde Grav', 'Knoglekælderen', 'Sorthul', 'Gamle Mine', 'Ulvegruben', 'Rådne Kirke', 'Kragekrypten', 'Det Tavse Tårn', 'Mosens Øje', 'Tyvenes Kælder'];
const SHRINE_NAMES = ['Den Blinde Helgen', 'Stenkorset', 'Tavse Kilde', 'Det Glemte Alter', 'Månestenen', 'Galgebakken'];

function segCross(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }): boolean {
  const o = (p: typeof a, q: typeof a, r: typeof a) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function generateMap(seed: number): WorldMap {
  const rnd = makeRng(seed);
  // Regionernes farlighed blandes, så startområdet giver nye chancer og risici hver gang.
  const dangers: (1 | 2 | 3)[] = [1, 1, 2, 2, 3];
  for (let i = dangers.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [dangers[i], dangers[j]] = [dangers[j], dangers[i]];
  }
  const regions: Region[] = REGION_BASE.map((r, i) => ({ ...r, danger: i === 5 ? 3 : dangers[i] }));
  const regionOf = (x: number, y: number) => {
    let best = 0, bd = Infinity;
    regions.forEach((r, i) => {
      const d = Math.hypot((x - r.x) * 0.9, y - r.y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };

  // Faste felter: fire borge i hjørnerne og alteret i midten.
  const pts: { x: number; y: number; fixed?: NodeKind; owner?: number }[] = [];
  CASTLES.forEach((c, i) => pts.push({ ...c, fixed: 'castle', owner: i }));
  pts.push({ x: 50, y: 34, fixed: 'altar' });
  // Spredte felter med mindsteafstand (Poisson-agtig).
  const minD = 8.6;
  let tries = 0;
  while (pts.length < 48 && tries++ < 6000) {
    const p = { x: 4 + rnd() * (MAP_W - 8), y: 4 + rnd() * (MAP_H - 8) };
    if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= minD)) pts.push(p);
  }

  // Veje: mindste udspændende træ (altid forbundet og uden krydsninger) + ekstra korte veje.
  const n = pts.length;
  const cand: [number, number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) cand.push([Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y), i, j]);
  cand.sort((a, b) => a[0] - b[0]);
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const edges: [number, number][] = [];
  for (const [, i, j] of cand) {
    const a = find(i), b = find(j);
    if (a !== b) { parent[a] = b; edges.push([i, j]); }
  }
  const deg = pts.map(() => 0);
  for (const [a, b] of edges) { deg[a]++; deg[b]++; }
  for (const [d, i, j] of cand) {
    if (d > 14.5) break;
    if (edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
    if (deg[i] >= 4 || deg[j] >= 4) continue;
    if (edges.some(([a, b]) => a !== i && a !== j && b !== i && b !== j && segCross(pts[i], pts[j], pts[a], pts[b]))) continue;
    if (rnd() < 0.75) { edges.push([i, j]); deg[i]++; deg[j]++; }
  }
  const adj: number[][] = pts.map(() => []);
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }

  // Feltyper. Byer ligger et stykke fra borgene.
  const kinds: NodeKind[] = pts.map((p) => p.fixed ?? 'wild');
  const free = pts.map((_, i) => i).filter((i) => !pts[i].fixed);
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  const farFromCastles = (i: number) => CASTLES.every((c) => Math.hypot(c.x - pts[i].x, c.y - pts[i].y) > 16);
  let towns = 0, caves = 0, shrines = 0;
  for (const i of free) {
    if (towns < 4 && farFromCastles(i) && pts.every((q, k) => kinds[k] !== 'town' || Math.hypot(q.x - pts[i].x, q.y - pts[i].y) > 22)) { kinds[i] = 'town'; towns++; }
    else if (caves < 10) { kinds[i] = 'cave'; caves++; }
    else if (shrines < 5) { kinds[i] = 'shrine'; shrines++; }
  }

  // Terræn: hver region har sit præg (Grenskov skov, Sortmosen sump, Knogleklipperne bjerge),
  // og der ligger vadesteder spredt rundt omkring. Borge, byer, helligdomme og alteret er let at nå.
  const REGION_TERRAIN: Record<string, Terrain> = { grenskov: 'forest', sortmose: 'swamp', knogle: 'mountain', braendte: 'plain', ruin: 'plain', dal: 'plain' };
  const terrains: Terrain[] = pts.map((p, i) => {
    const k = kinds[i];
    if (k === 'castle' || k === 'town' || k === 'altar' || k === 'shrine') return 'plain';
    const base = REGION_TERRAIN[REGION_BASE[regionOf(p.x, p.y)].id];
    const r = rnd();
    if (base !== 'plain') return r < 0.72 ? base : r < 0.85 ? 'plain' : 'water';
    return r < 0.62 ? 'plain' : r < 0.74 ? 'water' : r < 0.87 ? 'forest' : 'mountain';
  });

  const names = { town: [...TOWN_NAMES], cave: [...CAVE_NAMES], shrine: [...SHRINE_NAMES] };
  const pick = (list: string[]) => list.splice(Math.floor(rnd() * list.length), 1)[0] ?? '';
  const nodes: MapNode[] = pts.map((p, id) => {
    const kind = kinds[id];
    const region = regionOf(p.x, p.y);
    const name =
      kind === 'castle' ? 'Borg' :
      kind === 'altar' ? 'Måne-alteret' :
      kind === 'town' ? pick(names.town) :
      kind === 'cave' ? pick(names.cave) :
      kind === 'shrine' ? pick(names.shrine) : regions[region].name;
    return { id, x: p.x, y: p.y, kind, terrain: terrains[id], region, name, owner: p.owner, gold: 0 };
  });
  return { seed, width: MAP_W, height: MAP_H, regions, nodes, edges, adj };
}

/**
 * Alle felter, man kan nå for højst `points` bevægelsespoint. Det koster terrænets pris at
 * gå ind på et felt. Giver den billigste vej til hvert felt (Dijkstra).
 */
export function reachable(map: WorldMap, from: number, points: number): Map<number, number[]> {
  const cost = new Map<number, number>([[from, 0]]);
  const paths = new Map<number, number[]>([[from, [from]]]);
  const open = [from];
  while (open.length) {
    open.sort((a, b) => cost.get(a)! - cost.get(b)!);
    const a = open.shift()!;
    for (const b of map.adj[a]) {
      const c = cost.get(a)! + TERRAIN_COST[map.nodes[b].terrain];
      if (c > points || c >= (cost.get(b) ?? Infinity)) continue;
      cost.set(b, c);
      paths.set(b, [...paths.get(a)!, b]);
      if (!open.includes(b)) open.push(b);
    }
  }
  paths.delete(from);
  return paths;
}

/** Hvad vejen koster i bevægelsespoint. */
export function pathCost(map: WorldMap, path: number[]): number {
  return path.slice(1).reduce((a, id) => a + TERRAIN_COST[map.nodes[id].terrain], 0);
}

export function castleOf(map: WorldMap, slot: number): MapNode {
  return map.nodes.find((n) => n.kind === 'castle' && n.owner === slot)!;
}
