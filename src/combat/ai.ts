// Computer-ridderen. Den "ser" modstanderens optræk og reagerer efter en reaktionstid,
// så den kan snydes af et hurtigt mellemhug eller en finte. Alle evner kan tunes.
import { emptyControls, type Controls, type Height } from '../core/input';
import type { Tuning } from '../data/tuning';
import { isStanding, reachFor, type Attack, type Fighter } from './fighter';
import { wrapAngle } from './movement';

export interface Brain {
  /** Det angreb, vi allerede har besluttet os om. */
  seen: Attack | null;
  reactIn: number;
  blockHeight: Height;
  willBlock: boolean;
  blockHold: number;
  strafeDir: 1 | -1;
  strafeTimer: number;
  riposteDelay: number;
}

export function makeBrain(rnd: () => number): Brain {
  return { seen: null, reactIn: Infinity, blockHeight: 1, willBlock: false, blockHold: 0, strafeDir: rnd() < 0.5 ? 1 : -1, strafeTimer: 1 + rnd() * 2, riposteDelay: 0 };
}

function nearest(self: Fighter, all: readonly Fighter[], pred: (f: Fighter) => boolean): Fighter | null {
  let best: Fighter | null = null, bd = Infinity;
  for (const f of all) {
    if (f === self || !pred(f)) continue;
    const d = Math.hypot(f.body.x - self.body.x, f.body.z - self.body.z);
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}

export function aiTarget(self: Fighter, all: readonly Fighter[]): Fighter | null {
  return nearest(self, all, isStanding) ?? nearest(self, all, (f) => f.state === 'down');
}

export function aiControls(self: Fighter, all: readonly Fighter[], brain: Brain, t: Tuning, rnd: () => number, dt: number): Controls {
  const c = emptyControls();
  if (!isStanding(self)) return c;
  const target = aiTarget(self, all);
  if (!target) return c;

  const dx = target.body.x - self.body.x, dz = target.body.z - self.body.z;
  const dist = Math.hypot(dx, dz) || 1e-6;
  const ux = dx / dist, uz = dz / dist;
  const facingErr = Math.abs(wrapAngle(Math.atan2(dx, dz) - self.body.facing));
  const hugReach = reachFor('hug', t).reach;

  // 1) Trusler: en fjende, der trækker op til et hug mod os.
  for (const e of all) {
    if (e === self || !isStanding(e) || e.state !== 'windup' || !e.attack || e.attack === brain.seen) continue;
    const ex = self.body.x - e.body.x, ez = self.body.z - e.body.z;
    const ed = Math.hypot(ex, ez);
    const aimed = Math.abs(wrapAngle(Math.atan2(ex, ez) - e.body.facing)) < 1.1;
    if (ed > reachFor(e.attack.kind, t).reach + 1 || !aimed) continue;
    brain.seen = e.attack;
    const correct = rnd() < t.aiBlockSkill;
    const right: Height = e.attack.height === -1 ? -1 : e.attack.height === 1 ? 1 : rnd() < 0.5 ? 1 : -1;
    brain.blockHeight = correct ? right : right === 1 ? -1 : 1;
    brain.willBlock = !self.lost.shieldArm && rnd() < 0.9;
    const remaining = Math.max(0, e.stateDur - e.stateTime);
    const parry = correct && rnd() < t.aiParrySkill;
    // En parade kræver, at skjoldet løftes lige før hugget lander.
    brain.reactIn = parry ? Math.max(t.aiReaction * 0.5, remaining - t.parryWindow * 0.6) : t.aiReaction * (0.7 + rnd() * 0.6);
  }
  if (brain.reactIn !== Infinity) {
    brain.reactIn -= dt;
    if (brain.reactIn <= 0) {
      brain.reactIn = Infinity;
      if (brain.willBlock) brain.blockHold = 0.45 + rnd() * 0.35;
    }
  }

  // 2) Modstød lige efter en parade.
  if (self.riposteTimer > 0 && self.state === 'ready') {
    brain.riposteDelay += dt;
    if (brain.riposteDelay > t.aiReaction * 0.6) {
      c.pressed.special = true;
      brain.riposteDelay = 0;
      return aim(c, ux, uz);
    }
  } else brain.riposteDelay = 0;

  // 3) Blok, mens truslen står på.
  if (brain.blockHold > 0) {
    brain.blockHold -= dt;
    c.held.block = true;
    c.height = brain.blockHeight;
    // Træd lidt baglæns, mens skjoldet er oppe.
    if (dist < hugReach) aim(c, -ux * 0.4, -uz * 0.4);
    return c;
  }

  // 4) Angreb.
  const inRange = dist <= hugReach * 0.95; // Optrækket drejer ridderen selv mod målet.
  if (self.state === 'ready' && inRange) {
    const helpless = target.state === 'down' || target.state === 'stagger' || target.state === 'hitstun';
    const canAfford = self.stamina >= t.hugStamina * 0.8 || helpless;
    // Hug ikke ind i et optræk, man allerede har set: løft hellere skjoldet.
    const threatened = target.state === 'windup' && brain.seen === target.attack && brain.willBlock;
    if (canAfford && !threatened && (helpless || rnd() < t.aiAggression * dt)) {
      let h: Height;
      if (helpless) h = target.state === 'down' ? -1 : 1;
      else if (target.blocking) h = target.height === -1 ? 1 : -1;
      else { const r = rnd(); h = r < 0.38 ? 1 : r < 0.62 ? 0 : -1; }
      c.height = h;
      if (!helpless && rnd() < 0.25) c.pressed.thrust = true;
      else c.pressed.attack = true;
      return c;
    }
  }

  // 5) Bevægelse: hold afstand lige inden for rækkevidde og kred om modstanderen.
  brain.strafeTimer -= dt;
  if (brain.strafeTimer <= 0) { brain.strafeDir = brain.strafeDir === 1 ? -1 : 1; brain.strafeTimer = 1 + rnd() * 2.5; }
  const want = target.state === 'down' ? 1.2 : hugReach * 0.8;
  let mx = 0, mz = 0;
  if (self.exhausted && target.state !== 'down') {
    mx = -ux; mz = -uz; // Træk dig tilbage og pust ud.
  } else if (dist > want + 0.3) {
    mx = ux; mz = uz;
  } else if (dist < want - 0.5) {
    mx = -ux * 0.6; mz = -uz * 0.6;
  } else {
    mx = -uz * brain.strafeDir * 0.35; mz = ux * brain.strafeDir * 0.35;
  }
  aim(c, mx, mz);
  // Vend mod målet, når vi står stille ved det.
  if (Math.hypot(mx, mz) < 0.5 && facingErr > 0.3) aim(c, ux * 0.3 + mx, uz * 0.3 + mz);
  return c;
}

/** Verdensretning (x, z) til stik-retning (x højre, y frem = -z). */
function aim(c: Controls, x: number, z: number): Controls {
  const l = Math.hypot(x, z);
  const k = l > 1 ? 1 / l : 1;
  c.moveX = x * k;
  c.moveY = -z * k;
  return c;
}
