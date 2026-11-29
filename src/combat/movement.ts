// Ren bevægelseslogik uden Three.js, så den kan testes og tunes.
import type { Tuning } from '../data/tuning';

export interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Retning i radianer. 0 = mod +z (mod kameraet), samme som Three.js rotation.y. */
  facing: number;
  radius: number;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface MoveIntent {
  /** Skærmretning: x højre, y frem (væk fra kameraet). */
  moveX: number;
  moveY: number;
  blocking: boolean;
  /** Låst mod en fjende: drej ikke efter stikket, og gå lige så hurtigt sidelæns. */
  strafe?: boolean;
}

export function makeBody(x: number, z: number, facing: number, radius: number): Body {
  return { x, z, vx: 0, vz: 0, facing, radius };
}

export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/** Drejer `from` mod `to` med højst `maxStep` radianer, ad den korteste vej. */
export function turnToward(from: number, to: number, maxStep: number): number {
  const d = wrapAngle(to - from);
  if (Math.abs(d) <= maxStep) return wrapAngle(to);
  return wrapAngle(from + Math.sign(d) * maxStep);
}

/**
 * Et skridt for én ridder. Ridderen er tung: han accelererer langsomt, drejer med en
 * begrænset fart og går langsommere, mens han vender sig mod en ny retning.
 */
export function stepBody(b: Body, intent: MoveIntent, t: Tuning, dt: number): void {
  const mag = Math.min(1, Math.hypot(intent.moveX, intent.moveY));
  if (mag > 0.01 && !intent.strafe) {
    const want = Math.atan2(intent.moveX, -intent.moveY);
    b.facing = turnToward(b.facing, want, t.turnRate * dt);
  }
  const align = intent.strafe ? 1 : mag > 0.01 ? Math.max(0, Math.cos(wrapAngle(Math.atan2(intent.moveX, -intent.moveY) - b.facing))) : 0;
  const speed = t.walkSpeed * mag * (intent.blocking ? t.blockMoveFactor : 1) * (0.3 + 0.7 * align);
  const tx = mag > 0.01 ? (intent.moveX / mag) * speed : 0;
  const tz = mag > 0.01 ? (-intent.moveY / mag) * speed : 0;
  const rate = (mag > 0.01 ? t.accel : t.decel) * dt;
  const dvx = tx - b.vx, dvz = tz - b.vz, dl = Math.hypot(dvx, dvz);
  if (dl <= rate) { b.vx = tx; b.vz = tz; }
  else { b.vx += (dvx / dl) * rate; b.vz += (dvz / dl) * rate; }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
}

/** Skubber ridderne fra hinanden og væk fra sten og arenaens kant. */
export function resolveCollisions(bodies: Body[], obstacles: readonly Circle[], arenaRadius: number): void {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      let dx = b.x - a.x, dz = b.z - a.z;
      let d = Math.hypot(dx, dz);
      const min = a.radius + b.radius;
      if (d >= min) continue;
      const push = (min - d) / 2;
      if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
      a.x -= (dx / d) * push; a.z -= (dz / d) * push;
      b.x += (dx / d) * push; b.z += (dz / d) * push;
    }
  }
  for (const b of bodies) {
    for (const o of obstacles) {
      const dx = b.x - o.x, dz = b.z - o.z;
      const d = Math.hypot(dx, dz), min = b.radius + o.r;
      if (d < min) {
        const nx = d < 1e-6 ? 1 : dx / d, nz = d < 1e-6 ? 0 : dz / d;
        b.x = o.x + nx * min; b.z = o.z + nz * min;
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) { b.vx -= vn * nx; b.vz -= vn * nz; }
      }
    }
    const d = Math.hypot(b.x, b.z), max = arenaRadius - b.radius;
    if (d > max) {
      const nx = b.x / d, nz = b.z / d;
      b.x = nx * max; b.z = nz * max;
      const vn = b.vx * nx + b.vz * nz;
      if (vn > 0) { b.vx -= vn * nx; b.vz -= vn * nz; }
    }
  }
}
