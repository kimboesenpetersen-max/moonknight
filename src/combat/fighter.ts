// Kampens regler. Ren logik uden grafik, så alt kan testes og tunes.
// Én Fighter er én ridder i en kamp. resolveStrikes() afgør, hvad der sker, når et sværd når frem.
import type { Controls, Height } from '../core/input';
import type { KnightMods } from '../data/knights';
import type { Tuning } from '../data/tuning';

export type FState = 'ready' | 'windup' | 'strike' | 'recover' | 'stagger' | 'hitstun' | 'dodge' | 'down' | 'dead';
export type AttackKind = 'hug' | 'stik' | 'riposte';
export type Part = 'head' | 'torso' | 'swordArm' | 'shieldArm' | 'legL' | 'legR';
export const PARTS: readonly Part[] = ['head', 'torso', 'swordArm', 'shieldArm', 'legL', 'legR'];

export interface Attack {
  kind: AttackKind;
  height: Height;
  /** Har ramt noget (krop, skjold eller parade). Et sværdhug stopper ved første kontakt. */
  done: boolean;
}

/**
 * Kampen ses fra siden, men pladsen har dybde: x er til siden, z er ind/ud af billedet
 * (positiv z = tættere på skærmen). Ridderen vender altid ansigtet mod modstanderen.
 */
export interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** 1 = vender mod højre, -1 = mod venstre. */
  dir: 1 | -1;
  radius: number;
}

export interface Fighter {
  id: number;
  name: string;
  body: Body;
  mods: KnightMods;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
  state: FState;
  /** Tid brugt i nuværende tilstand. */
  stateTime: number;
  /** Hvor længe nuværende tilstand varer (for windup/strike/recover/stagger/hitstun). */
  stateDur: number;
  attack: Attack | null;
  /** Garde-højde fra højre stick. */
  height: Height;
  blocking: boolean;
  /** Sekunder siden blokken blev løftet. */
  blockTime: number;
  riposteTimer: number;
  regenDelay: number;
  lost: Record<Part, boolean>;
  wounds: Record<Part, number>;
  /** Tid som nedlagt; forbløder ved tuning.bleedOut. */
  downTime: number;
  buffered: { action: 'attack' | 'thrust' | 'special'; age: number } | null;
  /** Bevægelse fra stikket, gemt så fysikken kan bruge den i delskridt. */
  move: { x: number; y: number };
  /** Klassisk styring: forsvarstast + op er allerede brugt til en undvigelse. */
  dodgeLatch: boolean;
  /** Hvem der lagde ham ned eller dræbte ham. */
  killedBy: number | null;
  causeOfDeath: string;
}

export type CombatEvent =
  | { type: 'swing'; f: number; kind: AttackKind; height: Height }
  | { type: 'hit'; f: number; target: number; part: Part; damage: number; kind: AttackKind; height: Height; open: boolean }
  | { type: 'block'; f: number; target: number }
  | { type: 'parry'; f: number; target: number }
  | { type: 'guardbreak'; f: number; target: number }
  | { type: 'sever'; f: number; target: number; part: Part }
  | { type: 'down'; target: number; by: number | null; reason: string }
  | { type: 'death'; target: number; by: number | null; reason: string }
  | { type: 'exhausted'; f: number }
  | { type: 'whiff'; f: number }
  | { type: 'dodge'; f: number }
  | { type: 'evade'; f: number; target: number }
  | { type: 'noRiposte'; f: number };

const none = (): Record<Part, boolean> => ({ head: false, torso: false, swordArm: false, shieldArm: false, legL: false, legR: false });
const zero = (): Record<Part, number> => ({ head: 0, torso: 0, swordArm: 0, shieldArm: 0, legL: 0, legR: 0 });

export function makeFighter(id: number, name: string, mods: KnightMods, x: number, z: number, dir: 1 | -1, t: Tuning): Fighter {
  const maxHp = t.hpMax * mods.hp;
  const maxStamina = t.staminaMax * mods.stamina;
  return {
    id, name, mods,
    body: { x, z, vx: 0, vz: 0, dir, radius: t.knightRadius },
    hp: maxHp, maxHp, stamina: maxStamina, maxStamina, exhausted: false,
    state: 'ready', stateTime: 0, stateDur: 0, attack: null, height: 0,
    blocking: false, blockTime: Infinity, riposteTimer: 0, regenDelay: 0,
    lost: none(), wounds: zero(), downTime: 0, buffered: null, move: { x: 0, y: 0 }, dodgeLatch: false,
    killedBy: null, causeOfDeath: '',
  };
}

export const isAlive = (f: Fighter) => f.state !== 'dead';
/** Står op og kan kæmpe. */
export const isStanding = (f: Fighter) => f.state !== 'dead' && f.state !== 'down';

function setState(f: Fighter, s: FState, dur = 0): void {
  f.state = s;
  f.stateTime = 0;
  f.stateDur = dur;
  if (s !== 'ready') f.blocking = false;
}

/** Hvor meget langsommere end normalt (udmattet og/eller hurtig ridder). */
function slow(f: Fighter, t: Tuning): number {
  return (f.exhausted ? t.exhaustedSlow : 1) / f.mods.speed;
}

export function windupFor(kind: AttackKind, height: Height, t: Tuning): number {
  if (kind === 'riposte') return t.riposteWindup;
  if (kind === 'stik') return t.stikWindup;
  return t.hugWindup * (height === 0 ? t.hugMidWindupFactor : 1);
}

export function damageFor(kind: AttackKind, height: Height, t: Tuning): number {
  if (kind === 'riposte') return t.riposteDamage;
  if (kind === 'stik') return t.stikDamage;
  return height === 1 ? t.hugHighDamage : height === -1 ? t.hugLowDamage : t.hugMidDamage;
}

export function reachFor(kind: AttackKind, t: Tuning): number {
  return kind === 'hug' ? t.hugReach : t.stikReach;
}

function spend(f: Fighter, amount: number, t: Tuning, events: CombatEvent[]): void {
  f.stamina -= amount;
  f.regenDelay = t.staminaRegenDelay;
  if (f.stamina <= 0) {
    f.stamina = 0;
    if (!f.exhausted) {
      f.exhausted = true;
      events.push({ type: 'exhausted', f: f.id });
    }
  }
}

function startAttack(f: Fighter, kind: AttackKind, t: Tuning, events: CombatEvent[]): void {
  const height = kind === 'riposte' ? 0 : f.height;
  f.attack = { kind, height, done: false };
  spend(f, kind === 'hug' ? t.hugStamina : kind === 'stik' ? t.stikStamina : t.stikStamina * 0.5, t, events);
  setState(f, 'windup', windupFor(kind, height, t) * (kind === 'riposte' ? 1 : slow(f, t)));
  f.riposteTimer = 0;
}

/** Læser spillerens (eller computerens) knapper og starter handlinger. */
export function applyControls(f: Fighter, c: Controls | undefined, t: Tuning, events: CombatEvent[]): void {
  f.move.x = c?.moveX ?? 0;
  f.move.y = c?.moveY ?? 0;
  if (!isStanding(f)) {
    f.blocking = false;
    f.buffered = null;
    return;
  }
  const classic = !!c?.classic;
  const up = f.move.y > 0.5, down = f.move.y < -0.5;
  const forward = f.move.x * f.body.dir > 0.5, back = f.move.x * f.body.dir < -0.5;
  const defend = !!c?.held.block;

  if (classic) {
    // Som i originalen: retningen bestemmer handlingen. Forsvar + op = undvig,
    // forsvar + tilbage/ned = blok (parade, hvis det er i sidste øjeblik).
    if (!defend || !up) f.dodgeLatch = false;
    f.height = defend ? (down ? -1 : 1) : up ? 1 : down ? -1 : 0;
    if (defend || c?.held.attack) { f.move.x = 0; f.move.y = 0; } // man står fast, mens man slår eller forsvarer
    if (defend && up && !f.dodgeLatch && f.state === 'ready') {
      f.dodgeLatch = true;
      startDodge(f, c!.moveX, c!.moveY, t, events);
      return;
    }
  } else {
    f.height = c?.height ?? 0;
    if (c?.pressed.dodge && f.state === 'ready') {
      startDodge(f, c.moveX, c.moveY, t, events);
      return;
    }
  }
  if (c?.pressed.attack) f.buffered = { action: 'attack', age: 0 };
  else if (c?.pressed.thrust) f.buffered = { action: 'thrust', age: 0 };
  else if (c?.pressed.special) f.buffered = { action: 'special', age: 0 };

  if (f.state !== 'ready') return;

  const b = f.buffered;
  if (b) {
    if (b.action === 'special') {
      f.buffered = null;
      if (f.riposteTimer > 0 && !f.lost.swordArm) startAttack(f, 'riposte', t, events);
      else events.push({ type: 'noRiposte', f: f.id });
      if (f.state !== 'ready') return;
    } else if (!f.lost.swordArm) {
      // Klassisk: vent et øjeblik på retningen, hvis man trykkede slå før retningen.
      const aimed = up || down || forward || back;
      if (classic && b.action === 'attack' && !aimed && b.age < t.classicAimWindow) {
        f.blocking = false;
        return;
      }
      f.buffered = null;
      let kind: AttackKind = b.action === 'attack' ? 'hug' : 'stik';
      if (classic && b.action === 'attack') {
        kind = forward && !up && !down ? 'stik' : 'hug';
        f.height = up ? 1 : down ? -1 : 0;
      }
      // Lige efter en parade bliver ethvert angreb til et lynhurtigt modstød.
      startAttack(f, f.riposteTimer > 0 ? 'riposte' : kind, t, events);
      return;
    }
  }

  const wantBlock = defend && !f.lost.shieldArm && !(classic && up);
  if (wantBlock && !f.blocking) f.blockTime = 0;
  if (!wantBlock) f.blockTime = Infinity;
  f.blocking = wantBlock;
}

/** Undvigelse: et hurtigt spring (som standard ind i billedet), hvor man ikke kan rammes et øjeblik. */
function startDodge(f: Fighter, mx: number, my: number, t: Tuning, events: CombatEvent[]): void {
  if (f.stamina < t.dodgeStamina * 0.5) {
    events.push({ type: 'noRiposte', f: f.id });
    return;
  }
  spend(f, t.dodgeStamina, t, events);
  f.buffered = null;
  setState(f, 'dodge', t.dodgeTime);
  // Op (ind i billedet) som standard; skråt op tager også lidt til siden.
  let dz = my > 0.3 ? -1 : my < -0.3 ? 1 : -1;
  let dx = Math.abs(mx) > 0.3 ? Math.sign(mx) * 0.7 : 0;
  const l = Math.hypot(dx, dz);
  dx /= l; dz /= l;
  f.body.vx = dx * t.dodgeSpeed;
  f.body.vz = dz * t.dodgeSpeed;
  events.push({ type: 'dodge', f: f.id });
}

/** Fremskriver timere: optræk → hug → komme sig, vaklen, udholdenhed og forblødning. */
export function updateFighter(f: Fighter, dt: number, t: Tuning, events: CombatEvent[]): void {
  f.stateTime += dt;
  if (f.blocking) f.blockTime += dt;
  if (f.riposteTimer > 0) f.riposteTimer = Math.max(0, f.riposteTimer - dt);
  if (f.buffered) {
    f.buffered.age += dt;
    if (f.buffered.age > t.inputBuffer) f.buffered = null;
  }

  if (f.state === 'down') {
    f.downTime += dt;
    if (f.downTime >= t.bleedOut) kill(f, f.killedBy, 'forblødte', events);
    return;
  }
  if (f.state === 'dead') return;

  // Udholdenhed
  if (f.regenDelay > 0) f.regenDelay -= dt;
  else if (f.state === 'ready' || f.state === 'stagger' || f.state === 'hitstun') {
    f.stamina = Math.min(f.maxStamina, f.stamina + t.staminaRegen * dt * (f.blocking ? t.staminaBlockRegen : 1));
  }
  if (f.exhausted && f.stamina >= Math.min(t.exhaustedRecoverAt, f.maxStamina)) f.exhausted = false;

  if (f.state !== 'ready' && f.stateTime >= f.stateDur) {
    switch (f.state) {
      case 'windup': {
        const a = f.attack!;
        setState(f, 'strike', a.kind === 'hug' ? t.hugActive : t.stikActive);
        events.push({ type: 'swing', f: f.id, kind: a.kind, height: a.height });
        break;
      }
      case 'strike': {
        const a = f.attack!;
        if (!a.done) events.push({ type: 'whiff', f: f.id });
        setState(f, 'recover', (a.kind === 'hug' ? t.hugRecovery : t.stikRecovery) * (a.kind === 'riposte' ? 0.7 : slow(f, t)));
        break;
      }
      default:
        f.attack = null;
        setState(f, 'ready');
    }
  }
}

/**
 * Bevægelse på kamppladsen: frit til siden og op/ned (i dybden). Ridderen vender altid
 * mod modstanderen; går man væk fra ham, træder man baglæns og holder fronten mod ham.
 */
export function moveFighter(f: Fighter, target: Fighter | null, t: Tuning, dt: number): void {
  const b = f.body;
  const st = f.state;
  if (st === 'dead' || st === 'down') {
    const k = Math.max(0, 1 - 8 * dt);
    b.vx *= k;
    b.vz *= k;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    return;
  }
  // Vend mod modstanderen (men ikke midt i et hug).
  if (target && (st === 'ready' || st === 'stagger' || st === 'hitstun')) {
    const dx = target.body.x - b.x;
    if (Math.abs(dx) > 0.1) b.dir = dx > 0 ? 1 : -1;
  }
  if (st === 'ready') {
    let mx = f.move.x, mz = -f.move.y; // stik op = ind i billedet (negativ z)
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    if (l < 0.15) { mx = 0; mz = 0; }
    const back = mx !== 0 && Math.sign(mx) !== b.dir;
    const k = t.walkSpeed * (f.blocking ? t.blockMoveFactor : 1);
    const wx = mx * k * (back ? t.backpedalFactor : 1);
    const wz = mz * k * t.depthSpeedFactor;
    const rate = (l >= 0.15 ? t.accel : t.decel) * dt;
    const dvx = wx - b.vx, dvz = wz - b.vz, dl = Math.hypot(dvx, dvz);
    if (dl <= rate) { b.vx = wx; b.vz = wz; }
    else { b.vx += (dvx / dl) * rate; b.vz += (dvz / dl) * rate; }
  } else if (st === 'dodge') {
    const k = Math.max(0, 1 - 4 * dt);
    b.vx *= k;
    b.vz *= k;
  } else {
    // Under angreb og vaklen står man plantet; kun lunge og tilbageslag flytter en.
    const k = Math.max(0, 1 - t.decel * 0.6 * dt);
    b.vx *= k;
    b.vz *= k;
  }
  if (st === 'strike' && f.attack && f.stateTime < dt * 1.5) {
    b.vx += b.dir * (f.attack.kind === 'hug' ? t.hugLunge : t.stikLunge);
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
}

/** Ridderne kan ikke gå igennem hinanden eller ud af kamppladsen. */
export function resolveBodies(fs: readonly Fighter[], halfWidth: number, halfDepth: number): void {
  const live = fs.filter((f) => f.state !== 'dead');
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i].body, b = live[j].body;
      const min = a.radius + b.radius;
      let dx = b.x - a.x, dz = (b.z - a.z) * 1.6; // dybden tæller lidt mere, så man kan gå forbi hinanden
      let d = Math.hypot(dx, dz);
      if (d >= min) continue;
      if (d < 1e-6) { dx = a.dir; dz = 0; d = 1; }
      const push = (min - Math.hypot(b.x - a.x, (b.z - a.z) * 1.6)) / 2;
      a.x -= (dx / d) * push; a.z -= (dz / d) * push / 1.6;
      b.x += (dx / d) * push; b.z += (dz / d) * push / 1.6;
    }
  }
  for (const f of fs) {
    const b = f.body, lim = halfWidth - b.radius;
    if (b.x > lim) { b.x = lim; if (b.vx > 0) b.vx = 0; }
    if (b.x < -lim) { b.x = -lim; if (b.vx < 0) b.vx = 0; }
    if (b.z > halfDepth) { b.z = halfDepth; if (b.vz > 0) b.vz = 0; }
    if (b.z < -halfDepth) { b.z = -halfDepth; if (b.vz < 0) b.vz = 0; }
  }
}

function down(f: Fighter, by: number | null, reason: string, events: CombatEvent[]): void {
  if (f.state === 'down' || f.state === 'dead') return;
  f.attack = null;
  f.killedBy = by;
  f.causeOfDeath = reason;
  setState(f, 'down');
  f.downTime = 0;
  events.push({ type: 'down', target: f.id, by, reason });
}

function kill(f: Fighter, by: number | null, reason: string, events: CombatEvent[]): void {
  if (f.state === 'dead') return;
  f.attack = null;
  f.hp = Math.min(f.hp, 0);
  f.killedBy = by ?? f.killedBy;
  f.causeOfDeath = reason;
  setState(f, 'dead');
  events.push({ type: 'death', target: f.id, by: f.killedBy, reason });
}

/** Hvilken kropsdel rammes. Højden afgør, terningen resten. */
export function pickPart(kind: AttackKind, height: Height, rnd: () => number, lost: Record<Part, boolean>): Part {
  const r = rnd();
  let p: Part;
  if (kind !== 'hug') {
    // Stik og modstød går efter hoved og krop.
    p = height === 1 ? (r < 0.55 ? 'head' : 'torso') : height === -1 ? (r < 0.6 ? (r < 0.3 ? 'legL' : 'legR') : 'torso') : r < 0.15 ? 'head' : 'torso';
  } else if (height === 1) {
    p = r < 0.4 ? 'head' : r < 0.55 ? 'swordArm' : r < 0.7 ? 'shieldArm' : 'torso';
  } else if (height === -1) {
    p = r < 0.36 ? 'legL' : r < 0.72 ? 'legR' : 'torso';
  } else {
    p = r < 0.2 ? 'swordArm' : r < 0.4 ? 'shieldArm' : 'torso';
  }
  return lost[p] ? 'torso' : p;
}

const PART_LABEL: Record<Part, string> = {
  head: 'blev halshugget', torso: 'blev hugget ned', swordArm: 'mistede sværdarmen', shieldArm: 'mistede skjoldarmen', legL: 'mistede et ben', legR: 'mistede et ben',
};

/**
 * Afgør alle hug, der er i rammevinduet lige nu. Returnerer hvem der blev ramt hvordan,
 * og ændrer tilstanden på både angriber og forsvarer.
 */
export function resolveStrikes(fighters: readonly Fighter[], t: Tuning, rnd: () => number, events: CombatEvent[]): void {
  for (const f of fighters) {
    if (f.state !== 'strike' || !f.attack || f.attack.done) continue;
    const a = f.attack;
    const reach = reachFor(a.kind, t);
    let best: Fighter | null = null;
    let bestD = Infinity;
    for (const g of fighters) {
      if (g === f || g.state === 'dead') continue;
      const ahead = (g.body.x - f.body.x) * f.body.dir;
      // Kun det, der står foran sværdet og på næsten samme dybde, kan rammes.
      if (ahead < -g.body.radius * 0.5 || ahead > reach + g.body.radius * 0.5) continue;
      if (Math.abs(g.body.z - f.body.z) > t.depthReach) continue;
      // Midt i en undvigelse kan man ikke rammes.
      if (g.state === 'dodge' && g.stateTime < t.dodgeInvuln) {
        if (!f.attack!.done) {
          f.attack!.done = true;
          events.push({ type: 'evade', f: g.id, target: f.id });
        }
        best = null;
        break;
      }
      if (ahead < bestD) { bestD = ahead; best = g; }
    }
    if (!best) continue;
    a.done = true;
    strike(f, best, t, rnd, events);
  }
}

function strike(f: Fighter, g: Fighter, t: Tuning, rnd: () => number, events: CombatEvent[]): void {
  const a = f.attack!;
  // Retning fra angriber mod forsvarer.
  const nx = g.body.x === f.body.x ? f.body.dir : Math.sign(g.body.x - f.body.x);

  // Nådesstød: en nedlagt ridder dør af ethvert slag.
  if (g.state === 'down') {
    events.push({ type: 'hit', f: f.id, target: g.id, part: 'torso', damage: g.hp, kind: a.kind, height: a.height, open: true });
    kill(g, f.id, 'fik nådesstødet', events);
    return;
  }

  // Blok: skjoldet skal vende mod hugget og være i rigtig højde.
  const frontal = g.body.dir === -nx;
  const blockH: Height = g.height === -1 ? -1 : 1;
  const covers = a.height === 0 || a.height === blockH;
  const canBlock = g.blocking && g.state === 'ready' && !g.lost.shieldArm && frontal;

  if (canBlock && covers) {
    if (g.blockTime <= t.parryWindow) {
      events.push({ type: 'parry', f: g.id, target: f.id });
      f.attack = null;
      setState(f, 'stagger', t.parryStagger);
      g.riposteTimer = t.riposteWindow;
      f.body.vx = -nx * 1.5;
      return;
    }
    const cost = damageFor(a.kind, a.height, t) * f.mods.damage * t.blockStaminaFactor;
    if (g.stamina < cost) {
      g.stamina = 0;
      g.exhausted = true;
      g.regenDelay = t.staminaRegenDelay;
      setState(g, 'stagger', t.guardBreakStagger);
      g.body.vx = nx * t.knockback * 0.6;
      events.push({ type: 'guardbreak', f: f.id, target: g.id });
      return;
    }
    g.stamina -= cost;
    g.regenDelay = t.staminaRegenDelay;
    g.body.vx = nx * t.knockback * 0.35;
    f.body.vx = -nx * 1.2;
    f.attack = null;
    setState(f, 'recover', t.blockRecoil + t.hugRecovery * 0.5);
    events.push({ type: 'block', f: f.id, target: g.id });
    return;
  }

  // Træf. Står man med blokken i forkert højde, er man ekstra åben.
  const open = g.blocking && !covers;
  const part = pickPart(a.kind, a.height, rnd, g.lost);
  const partMul = part === 'head' ? t.headMultiplier : part === 'torso' ? 1 : t.limbMultiplier;
  const damage = damageFor(a.kind, a.height, t) * f.mods.damage * partMul * (open ? t.wrongBlockBonus : 1) * (1 - t.armorReduction);
  g.hp -= damage;
  events.push({ type: 'hit', f: f.id, target: g.id, part, damage, kind: a.kind, height: a.height, open });

  let severed = false;
  if (part !== 'torso' && damage >= t.severMinDamage && (a.kind === 'hug' || part !== 'head')) {
    // En frisk ridder mister sjældent et lem; en såret og træt ridder meget lettere.
    const worn = 0.35 + 0.65 * (1 - Math.max(0, g.hp) / g.maxHp);
    const chance = t.severChance * (damage / 30) * worn + g.wounds[part] * t.severWoundBonus;
    if (rnd() < chance) severed = true;
  }
  g.wounds[part]++;

  if (severed) {
    g.lost[part] = true;
    events.push({ type: 'sever', f: f.id, target: g.id, part });
    if (part === 'head') return kill(g, f.id, PART_LABEL.head, events);
    if (part === 'shieldArm') g.blocking = false;
  }
  if (g.hp <= 0) return kill(g, f.id, severed ? PART_LABEL[part] : part === 'head' ? 'fik hjelmen flækket' : 'blev hugget ned', events);
  if (severed && (part === 'legL' || part === 'legR' || part === 'swordArm')) return down(g, f.id, PART_LABEL[part], events);

  g.attack = null;
  setState(g, 'hitstun', t.hitstun);
  g.body.vx = nx * t.knockback;
}
