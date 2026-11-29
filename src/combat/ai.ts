// Computer-ridderen. Den "ser" modstanderens optræk og reagerer efter en reaktionstid,
// så den kan snydes af et hurtigt mellemhug eller en finte. Alle evner kan tunes.
import type { AiStyle } from '../data/knights';
import { emptyControls, type Controls, type Height } from '../core/input';
import type { Tuning } from '../data/tuning';
import { isStanding, reachFor, type Attack, type Fighter } from './fighter';

export interface Brain {
  /** Det angreb, vi allerede har besluttet os om. */
  seen: Attack | null;
  reactIn: number;
  blockHeight: Height;
  willBlock: boolean;
  willDodge: boolean;
  /** Uhyrets egen kampstil. */
  style: AiStyle;
  blockHold: number;
  /** Hvor tæt den vil stå lige nu; skifter, så den "danser" frem og tilbage. */
  spacing: number;
  spacingTimer: number;
  riposteDelay: number;
}

export function makeBrain(rnd: () => number, style: AiStyle = {}): Brain {
  return { seen: null, reactIn: Infinity, blockHeight: 1, willBlock: false, willDodge: false, blockHold: 0, spacing: 0.85, spacingTimer: 1 + rnd() * 2, style, riposteDelay: 0 };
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
  return nearest(self, all, (f) => f.team !== self.team && isStanding(f)) ?? nearest(self, all, (f) => f.team !== self.team && f.state === 'down');
}

export function aiControls(self: Fighter, all: readonly Fighter[], brain: Brain, t: Tuning, rnd: () => number, dt: number): Controls {
  const c = emptyControls();
  if (!isStanding(self)) return c;
  const target = aiTarget(self, all);
  if (!target) return c;

  const dx = target.body.x - self.body.x;
  const dist = Math.abs(dx) || 1e-6;
  const ux = Math.sign(dx) || self.body.dir;
  const hugReach = reachFor('hug', t) * (self.mods.reach ?? 1);
  // I en flok skiftes de til at angribe: den nærmeste går på, de andre lurer lidt bagved
  // (ellers er en flok umulig for én ridder, og det er ikke sjovt).
  let rank = 0;
  for (const o of all) {
    if (o === self || o.team !== self.team || !isStanding(o)) continue;
    const od = Math.hypot(o.body.x - target.body.x, o.body.z - target.body.z);
    if (od < Math.hypot(self.body.x - target.body.x, self.body.z - target.body.z)) rank++;
  }
  const lurk = rank === 0 ? 1 : rank === 1 ? t.aiPackSecond : 0;

  // 1) Trusler: en fjende, der trækker op til et hug mod os.
  for (const e of all) {
    if (e === self || e.team === self.team || !isStanding(e) || e.state !== 'windup' || !e.attack || e.attack === brain.seen) continue;
    const ed = Math.abs(self.body.x - e.body.x) + Math.abs(self.body.z - e.body.z) * 2;
    const aimed = Math.sign(self.body.x - e.body.x) === e.body.dir;
    if (ed > reachFor(e.attack.kind, t) + 1 || !aimed) continue;
    brain.seen = e.attack;
    const correct = rnd() < t.aiBlockSkill;
    const high = e.attack.height === 1;
    // Rigtigt svar: blok mod lave og mellemste slag, undvig slag oppefra.
    brain.blockHeight = 0;
    brain.willBlock = (correct ? !high : high || rnd() < 0.5) && rnd() < (brain.style.block ?? 1);
    brain.willDodge = self.stamina > t.dodgeStamina * 1.2 && (correct ? (high && rnd() < (brain.style.dodge ?? 1) * 2) || rnd() < (brain.style.dodge ?? t.aiDodge) : !brain.willBlock && rnd() < 0.5);
    if (brain.willDodge) brain.willBlock = false;
    if (!correct && rnd() < 0.15) { brain.willBlock = false; brain.willDodge = false; }
    const remaining = Math.max(0, e.stateDur - e.stateTime);
    const parry = correct && brain.willBlock && rnd() < t.aiParrySkill;
    // En parade kræver, at blokken kommer lige før hugget lander.
    brain.reactIn = parry ? Math.max(t.aiReaction * 0.5, remaining - t.parryWindow * 0.6) : t.aiReaction * (0.7 + rnd() * 0.6);
  }
  if (brain.reactIn !== Infinity) {
    brain.reactIn -= dt;
    if (brain.reactIn <= 0) {
      brain.reactIn = Infinity;
      if (brain.willBlock) brain.blockHold = 0.45 + rnd() * 0.35;
      if (brain.willDodge && self.state === 'ready') {
        brain.willDodge = false;
        c.pressed.dodge = true;
        c.moveY = 1;
        return c;
      }
    }
  }

  // 2) Modstød lige efter en parade.
  if (self.riposteTimer > 0 && self.state === 'ready') {
    brain.riposteDelay += dt;
    if (brain.riposteDelay > t.aiReaction * 0.6) {
      c.pressed.attack = true;
      brain.riposteDelay = 0;
      return c;
    }
  } else brain.riposteDelay = 0;

  // 3) Blok, mens truslen står på.
  if (brain.blockHold > 0) {
    brain.blockHold -= dt;
    c.held.block = true;
    c.height = brain.blockHeight;
    // Træd lidt baglæns, mens den blokerer.
    if (dist < hugReach) c.moveX = -ux * 0.5;
    return c;
  }

  // 4) Kast en kniv på afstand en gang imellem.
  if (self.state === 'ready' && self.knives > 0 && dist > 3.2 && Math.abs(target.body.z - self.body.z) < t.depthReach * 0.6 && target.state !== 'down' && rnd() < t.aiKnife * dt) {
    c.pressed.special = true;
    return c;
  }

  // 5) Angreb.
  const inRange = dist <= hugReach * 0.95 && Math.abs(target.body.z - self.body.z) <= t.depthReach * 0.8; // Optrækket drejer ridderen selv mod målet.
  if (self.state === 'ready' && inRange) {
    const helpless = target.state === 'down' || target.state === 'stagger' || target.state === 'hitstun';
    const canAfford = self.stamina >= t.hugStamina * 0.8 || helpless;
    // Hug ikke ind i et optræk, man allerede har set: forsvar dig hellere.
    const threatened = target.state === 'windup' && brain.seen === target.attack && brain.willBlock;
    if (canAfford && !threatened && (helpless || rnd() < t.aiAggression * (brain.style.aggression ?? 1) * lurk * dt)) {
      let h: Height;
      if (helpless) h = target.state === 'down' ? -1 : 1;
      else if (target.blocking) h = 1;
      else { const r = rnd(); h = r < 0.38 ? 1 : r < 0.62 ? 0 : -1; }
      c.height = h;
      if (!helpless && rnd() < (brain.style.thrust ?? 0.25)) c.pressed.thrust = true;
      else c.pressed.attack = true;
      return c;
    }
  }

  // 6) Bevægelse: hold afstand lige inden for rækkevidde, og ryk lidt frem og tilbage.
  brain.spacingTimer -= dt;
  if (brain.spacingTimer <= 0) {
    brain.spacing = 0.6 + rnd() * 0.55;
    brain.spacingTimer = 0.8 + rnd() * 2;
  }
  const want = target.state === 'down' ? 1.0 : hugReach * brain.spacing + (rank > 0 ? 1.2 + rank * 0.6 : 0);
  if (self.exhausted && target.state !== 'down') c.moveX = -ux; // Træk dig tilbage og pust ud.
  else if (dist > want + 0.25) c.moveX = ux;
  else if (dist < want - 0.35) c.moveX = -ux * 0.8;
  // Gå op eller ned, så vi står på linje med målet (ellers rammer ingen nogen).
  const dz = target.body.z - self.body.z;
  if (Math.abs(dz) > t.depthReach * 0.4) c.moveY = -Math.sign(dz) * Math.min(1, Math.abs(dz) * 2);
  return c;
}
