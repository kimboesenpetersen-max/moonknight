// Placering af arenaens sten og træer. Ren data, så den kan testes.
import { makeRng } from '../core/rng';
import type { Circle } from './movement';

export interface ArenaLayout {
  radius: number;
  spawns: { x: number; z: number; facing: number }[];
  /** Ting man ikke kan gå igennem. */
  obstacles: (Circle & { kind: 'rock' | 'tree' | 'pillar' })[];
  /** Pynt uden for den gangbare cirkel. */
  scenery: { kind: 'rock' | 'tree'; x: number; z: number; s: number; rot: number }[];
}

export const ARENA_RADIUS = 11;

export function makeArenaLayout(seed = 7): ArenaLayout {
  const rnd = makeRng(seed);
  const r = ARENA_RADIUS;
  // Fire startpladser i et kryds, alle vendt mod midten.
  const sp = 3.2;
  const spawns = [
    { x: -sp, z: -sp },
    { x: sp, z: sp },
    { x: sp, z: -sp },
    { x: -sp, z: sp },
  ].map((p) => ({ ...p, facing: Math.atan2(-p.x, -p.z) }));

  const obstacles: ArenaLayout['obstacles'] = [];
  // Ruinsøjler i en ødelagt ring langs kanten.
  for (let i = 0; i < 9; i++) {
    if (i === 2 || i === 6) continue;
    const a = (i / 9) * Math.PI * 2 + 0.2;
    obstacles.push({ kind: 'pillar', x: Math.cos(a) * (r - 1.4), z: Math.sin(a) * (r - 1.4), r: 0.45 });
  }
  // Spredte sten og et par døde træer inde i arenaen, men aldrig tæt på midten eller startpladserne.
  let tries = 0;
  while (obstacles.length < 16 && tries++ < 500) {
    const a = rnd() * Math.PI * 2, d = 5 + rnd() * (r - 7);
    const o = { kind: (rnd() < 0.3 ? 'tree' : 'rock') as 'tree' | 'rock', x: Math.cos(a) * d, z: Math.sin(a) * d, r: 0.35 + rnd() * 0.45 };
    if (o.kind === 'tree') o.r = 0.3;
    const clear = spawns.every((s) => Math.hypot(s.x - o.x, s.z - o.z) > 2.2) &&
      obstacles.every((p) => Math.hypot(p.x - o.x, p.z - o.z) > p.r + o.r + 1.4);
    if (clear) obstacles.push(o);
  }

  const scenery: ArenaLayout['scenery'] = [];
  for (let i = 0; i < 28; i++) {
    const a = rnd() * Math.PI * 2, d = r + 1 + rnd() * 22;
    scenery.push({ kind: rnd() < 0.55 ? 'tree' : 'rock', x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.7 + rnd() * 0.9, rot: rnd() * 6.28 });
  }
  return { radius: r, spawns, obstacles, scenery };
}
