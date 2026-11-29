// Kampens regler. Ren logik uden grafik, så alt kan testes og tunes.
// Én Fighter er én ridder i en kamp. resolveStrikes() afgør, hvad der sker, når et sværd når frem.
import type { Controls, Height } from '../core/input';
import type { KnightMods } from '../data/knights';
import type { Tuning } from '../data/tuning';

export type FState = 'ready' | 'windup' | 'strike' | 'recover' | 'stagger' | 'hitstun' | 'dodge' | 'down' | 'dead';
export type AttackKind = 'hug' | 'stik' | 'riposte' | 'lunge' | 'backstab' | 'knife';

/** De otte kampbevægelser med fire-knappen holdt inde (som originalen). */
export type ClassicMove = 'knife' | 'chop' | 'thrustUp' | 'backstab' | 'swing' | 'block' | 'dodge' | 'lunge' | 'guard';
export type Part = 'head' | 'torso' | 'swordArm' | 'offArm' | 'legL' | 'legR';
export const PARTS: readonly Part[] = ['head', 'torso', 'swordArm', 'offArm', 'legL', 'legR'];

export interface Attack {
  kind: AttackKind;
  height: Height;
  /** Har ramt noget (krop, blok eller parade). Et sværdhug stopper ved første kontakt. */
  done: boolean;
  /** Kniven er sluppet (kun knivkast). */
  thrown?: boolean;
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
  /** Hold: 0 = ridderne, 1 = monstrene. I laboratoriet har alle hver sit hold. */
  team: number;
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
  /** Klassisk styring: den bevægelse, der allerede er udført med denne retning (undvig og kniv gentages ikke). */
  latch: ClassicMove | null;
  /** Kastevåben tilbage i denne runde. */
  knives: number;
  /** Klassisk styring: retningen og hvor længe den har ligget fast (så skrå taster når at "lande"). */
  aimMove: ClassicMove | null;
  aimTime: number;
  /** Klassisk styring: der er allerede sket noget, mens knappen har været holdt. */
  didAct: boolean;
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
  | { type: 'noKnife'; f: number }
  | { type: 'knifeBlocked'; target: number; x: number }
  | { type: 'noRiposte'; f: number };

const none = (): Record<Part, boolean> => ({ head: false, torso: false, swordArm: false, offArm: false, legL: false, legR: false });
const zero = (): Record<Part, number> => ({ head: 0, torso: 0, swordArm: 0, offArm: 0, legL: 0, legR: 0 });

export function makeFighter(id: number, name: string, mods: KnightMods, x: number, z: number, dir: 1 | -1, t: Tuning): Fighter {
  const maxHp = t.hpMax * mods.hp;
  const maxStamina = t.staminaMax * mods.stamina;
  return {
    id, team: id, name, mods,
    body: { x, z, vx: 0, vz: 0, dir, radius: t.knightRadius },
    hp: maxHp, maxHp, stamina: maxStamina, maxStamina, exhausted: false,
    state: 'ready', stateTime: 0, stateDur: 0, attack: null, height: 0,
    blocking: false, blockTime: Infinity, riposteTimer: 0, regenDelay: 0,
    lost: none(), wounds: zero(), downTime: 0, buffered: null, move: { x: 0, y: 0 }, latch: null, knives: t.knives, aimMove: null, aimTime: 0, didAct: false,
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

export interface KindStats {
  windup: number;
  active: number;
  recovery: number;
  damage: number;
  reach: number;
  stamina: number;
  lunge: number;
}

/** Alle tal for et angreb ét sted (læses fra tune-panelet). */
export function kindStats(kind: AttackKind, height: Height, t: Tuning): KindStats {
  switch (kind) {
    case 'riposte':
      return { windup: t.riposteWindup, active: t.stikActive, recovery: t.stikRecovery * 0.7, damage: t.riposteDamage, reach: t.stikReach, stamina: t.stikStamina * 0.5, lunge: t.stikLunge };
    case 'stik':
      return { windup: t.stikWindup, active: t.stikActive, recovery: t.stikRecovery, damage: t.stikDamage, reach: t.stikReach, stamina: t.stikStamina, lunge: t.stikLunge };
    case 'lunge':
      return { windup: t.lungeWindup, active: t.stikActive, recovery: t.lungeRecovery, damage: t.lungeDamage, reach: t.lungeReach, stamina: t.lungeStamina, lunge: t.lungeLunge };
    case 'backstab':
      return { windup: t.backstabWindup, active: t.stikActive, recovery: t.stikRecovery, damage: t.backstabDamage, reach: t.backstabReach, stamina: t.stikStamina, lunge: 0 };
    case 'knife':
      return { windup: t.knifeWindup, active: 0.05, recovery: t.knifeRecovery, damage: t.knifeDamage, reach: 0, stamina: t.knifeStamina, lunge: 0 };
    default:
      return {
        windup: t.hugWindup * (height === 0 ? t.hugMidWindupFactor : 1),
        active: t.hugActive,
        recovery: t.hugRecovery,
        damage: height === 1 ? t.hugHighDamage : height === -1 ? t.hugLowDamage : t.hugMidDamage,
        reach: t.hugReach,
        stamina: t.hugStamina,
        lunge: t.hugLunge,
      };
  }
}

export function windupFor(kind: AttackKind, height: Height, t: Tuning): number {
  return kindStats(kind, height, t).windup;
}

export function damageFor(kind: AttackKind, height: Height, t: Tuning): number {
  return kindStats(kind, height, t).damage;
}

export function reachFor(kind: AttackKind, t: Tuning): number {
  return kindStats(kind, 0, t).reach;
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
  const height: Height = kind === 'riposte' || kind === 'backstab' || kind === 'knife' ? 0 : kind === 'lunge' ? -1 : f.height;
  const st = kindStats(kind, height, t);
  f.attack = { kind, height, done: kind === 'knife' };
  if (kind === 'knife') f.knives--;
  spend(f, st.stamina, t, events);
  setState(f, 'windup', st.windup * (kind === 'riposte' ? 1 : slow(f, t)));
  f.riposteTimer = 0;
}

/** Læser spillerens (eller computerens) knapper og starter handlinger. */
/**
 * Klassisk styring som originalen: hold fire-knappen inde + retning = kampbevægelse
 * (set fra ridderen, så "frem" er mod modstanderen):
 *   ↖ kast kniv    ↑ hug oppefra   ↗ opadgående stik
 *   ← bagudstik    (ingen) sving   → sving
 *   ↙ blok/parade  ↓ undvig        ↘ udfald
 */
export function classicMove(fwd: number, up: number): ClassicMove {
  const u = up > 0.5, d = up < -0.5, f = fwd > 0.5, b = fwd < -0.5;
  if (u) return b ? 'knife' : f ? 'thrustUp' : 'chop';
  if (d) return b ? 'block' : f ? 'lunge' : 'dodge';
  return b ? 'backstab' : f ? 'swing' : 'guard';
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
  if (c?.classic) return applyClassic(f, c, t, events);

  // Direkte styring (computer-ridderen og tests): hver handling har sin egen knap.
  f.height = c?.height ?? 0;
  if (c?.pressed.dodge && f.state === 'ready') {
    startDodge(f, c.moveX, c.moveY, t, events);
    return;
  }
  if (c?.pressed.attack) f.buffered = { action: 'attack', age: 0 };
  else if (c?.pressed.thrust) f.buffered = { action: 'thrust', age: 0 };
  else if (c?.pressed.special) f.buffered = { action: 'special', age: 0 };

  if (f.state !== 'ready') return;

  const b = f.buffered;
  if (b && !f.lost.swordArm) {
    f.buffered = null;
    if (b.action === 'special') {
      // Kast kniv.
      if (f.knives > 0) startAttack(f, 'knife', t, events);
      else events.push({ type: 'noKnife', f: f.id });
      return;
    }
    // Lige efter en parade bliver ethvert angreb til et lynhurtigt modstød.
    startAttack(f, f.riposteTimer > 0 ? 'riposte' : b.action === 'attack' ? 'hug' : 'stik', t, events);
    return;
  }

  const wantBlock = !!c?.held.block;
  if (wantBlock && !f.blocking) f.blockTime = 0;
  if (!wantBlock) f.blockTime = Infinity;
  f.blocking = wantBlock;
}

function applyClassic(f: Fighter, c: Controls, t: Tuning, events: CombatEvent[]): void {
  const fire = c.held.attack;
  if (!fire) {
    // Et kort tryk på knappen uden retning er et sving (som originalen).
    const tap = f.aimMove === 'guard' && !f.didAct && f.state === 'ready' && !f.lost.swordArm;
    f.latch = null;
    f.aimMove = null;
    f.didAct = false;
    if (tap) {
      f.height = 0;
      startAttack(f, f.riposteTimer > 0 ? 'riposte' : 'hug', t, events);
      return;
    }
    f.blocking = false;
    f.blockTime = Infinity;
    f.height = 0;
    return;
  }
  // Med fire-knappen inde går man ikke; retningen er en kampbevægelse.
  f.move.x = 0;
  f.move.y = 0;
  const move = classicMove(c.moveX * f.body.dir, c.moveY);
  if (move !== f.aimMove) {
    f.aimMove = move;
    f.aimTime = 0;
  }
  f.height = move === 'chop' || move === 'thrustUp' ? 1 : move === 'lunge' ? -1 : 0;

  const wantBlock = move === 'block' && f.state === 'ready';
  if (wantBlock && !f.blocking) f.blockTime = 0;
  if (!wantBlock) f.blockTime = Infinity;
  f.blocking = wantBlock;
  if (move !== f.latch && (f.latch === 'dodge' || f.latch === 'knife')) f.latch = null;

  if (move === 'block') f.didAct = true;
  if (f.state !== 'ready' || move === 'block') return;
  // Knappen holdt uden retning: sving efter et øjeblik (og igen, så længe man holder).
  if (move === 'guard') {
    if (f.aimTime < t.neutralSwingDelay || f.lost.swordArm) return;
    f.didAct = true;
    f.height = 0;
    startAttack(f, f.riposteTimer > 0 ? 'riposte' : 'hug', t, events);
    return;
  }
  // Vent et øjeblik, så en skrå retning på tastaturet når at lande (A så S er ↙, ikke ←).
  if (f.aimTime < t.aimSettle) return;
  // Undvig og kniv kræver en ny bevægelse; angreb gentages, så længe man holder.
  if ((move === 'dodge' || move === 'knife') && f.latch === move) return;
  f.latch = move;
  f.didAct = true;
  if (move === 'dodge') return startDodge(f, 0, -1, t, events);
  if (f.lost.swordArm) return;
  if (move === 'knife') {
    if (f.knives > 0) startAttack(f, 'knife', t, events);
    else events.push({ type: 'noKnife', f: f.id });
    return;
  }
  const kind: AttackKind = move === 'chop' || move === 'swing' ? 'hug' : move === 'thrustUp' ? 'stik' : move === 'lunge' ? 'lunge' : 'backstab';
  // Lige efter en parade bliver ethvert angreb til et lynhurtigt modstød.
  startAttack(f, f.riposteTimer > 0 && kind !== 'backstab' ? 'riposte' : kind, t, events);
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
  f.aimTime += dt;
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
        setState(f, 'strike', kindStats(a.kind, a.height, t).active);
        events.push({ type: 'swing', f: f.id, kind: a.kind, height: a.height });
        break;
      }
      case 'strike': {
        const a = f.attack!;
        if (!a.done) events.push({ type: 'whiff', f: f.id });
        setState(f, 'recover', kindStats(a.kind, a.height, t).recovery * (a.kind === 'riposte' ? 1 : slow(f, t)));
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
    b.vx += b.dir * kindStats(f.attack.kind, f.attack.height, t).lunge;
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
  if (kind === 'backstab' || kind === 'knife') return 'torso';
  if (kind !== 'hug') {
    // Stik, udfald og modstød går efter hoved og krop (udfaldet efter benene).
    p = height === 1 ? (r < 0.55 ? 'head' : 'torso') : height === -1 ? (r < 0.6 ? (r < 0.3 ? 'legL' : 'legR') : 'torso') : r < 0.15 ? 'head' : 'torso';
  } else if (height === 1) {
    p = r < 0.4 ? 'head' : r < 0.55 ? 'swordArm' : r < 0.7 ? 'offArm' : 'torso';
  } else if (height === -1) {
    p = r < 0.36 ? 'legL' : r < 0.72 ? 'legR' : 'torso';
  } else {
    p = r < 0.2 ? 'swordArm' : r < 0.4 ? 'offArm' : 'torso';
  }
  return lost[p] ? 'torso' : p;
}

const PART_LABEL: Record<Part, string> = {
  head: 'blev halshugget', torso: 'blev hugget ned', swordArm: 'mistede sværdarmen', offArm: 'mistede venstre arm', legL: 'mistede et ben', legR: 'mistede et ben',
};

/**
 * Afgør alle hug, der er i rammevinduet lige nu. Returnerer hvem der blev ramt hvordan,
 * og ændrer tilstanden på både angriber og forsvarer.
 */
export function resolveStrikes(fighters: readonly Fighter[], t: Tuning, rnd: () => number, events: CombatEvent[]): void {
  for (const f of fighters) {
    if (f.state !== 'strike' || !f.attack || f.attack.done || f.attack.kind === 'knife') continue;
    const a = f.attack;
    const reach = reachFor(a.kind, t) * (f.mods.reach ?? 1);
    let best: Fighter | null = null;
    let bestD = Infinity;
    for (const g of fighters) {
      if (g === f || g.state === 'dead' || g.team === f.team) continue;
      // Bagudstikket rammer bag ved ridderen.
      const ahead = (g.body.x - f.body.x) * f.body.dir * (a.kind === 'backstab' ? -1 : 1);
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

  // Blok: man skal vende mod hugget.
  const frontal = g.body.dir === -nx;
  // Sværdet tager alt fra skulderen og ned. Slag oppefra kan ikke blokeres; dem må man undvige.
  const covers = a.height !== 1;
  const canBlock = g.blocking && g.state === 'ready' && !g.lost.swordArm && frontal;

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
  const damage = damageFor(a.kind, a.height, t) * f.mods.damage * partMul * (open ? t.wrongBlockBonus : 1) * (1 - Math.min(0.85, t.armorReduction + (g.mods.armor ?? 0)));
  const hpBefore = g.hp;
  g.hp -= damage;
  events.push({ type: 'hit', f: f.id, target: g.id, part, damage, kind: a.kind, height: a.height, open });

  let severed = false;
  if (part !== 'torso' && damage >= t.severMinDamage && (a.kind === 'hug' || part !== 'head')) {
    // En frisk ridder mister sjældent et lem; en såret ridder meget lettere (målt før slaget).
    const worn = 0.35 + 0.65 * (1 - Math.max(0, hpBefore) / g.maxHp);
    const chance = t.severChance * (damage / 30) * worn + g.wounds[part] * t.severWoundBonus;
    if (rnd() < chance) severed = true;
  }
  g.wounds[part]++;

  if (severed) {
    g.lost[part] = true;
    events.push({ type: 'sever', f: f.id, target: g.id, part });
    if (part === 'head') return kill(g, f.id, PART_LABEL.head, events);
  }
  if (g.hp <= 0) return kill(g, f.id, severed ? PART_LABEL[part] : part === 'head' ? 'fik hjelmen flækket' : 'blev hugget ned', events);
  if (severed && (part === 'legL' || part === 'legR' || part === 'swordArm')) return down(g, f.id, PART_LABEL[part], events);

  g.attack = null;
  setState(g, 'hitstun', t.hitstun);
  g.body.vx = nx * t.knockback;
}

/**
 * En kastet kniv rammer ridderen g. Den kan blokeres (hvis han vender mod den) eller
 * undviges. En kniv hugger aldrig lemmer af, men kan give nådesstødet.
 */
export function knifeHit(g: Fighter, owner: number, ownerMods: KnightMods, dirX: number, t: Tuning, rnd: () => number, events: CombatEvent[]): 'pass' | 'blocked' | 'hit' {
  if (g.state === 'dead') return 'pass';
  if (g.state === 'dodge' && g.stateTime < t.dodgeInvuln) {
    events.push({ type: 'evade', f: g.id, target: owner });
    return 'pass';
  }
  if (g.state === 'down') {
    events.push({ type: 'hit', f: owner, target: g.id, part: 'torso', damage: g.hp, kind: 'knife', height: 0, open: true });
    kill(g, owner, 'fik nådesstødet', events);
    return 'hit';
  }
  if (g.blocking && g.state === 'ready' && g.body.dir === -Math.sign(dirX)) {
    g.stamina = Math.max(0, g.stamina - t.knifeDamage * 0.5);
    g.regenDelay = t.staminaRegenDelay;
    events.push({ type: 'knifeBlocked', target: g.id, x: g.body.x });
    return 'blocked';
  }
  const part: Part = rnd() < 0.25 && !g.lost.head ? 'head' : 'torso';
  const damage = t.knifeDamage * ownerMods.damage * (part === 'head' ? t.headMultiplier : 1) * (1 - Math.min(0.85, t.armorReduction + (g.mods.armor ?? 0)));
  g.hp -= damage;
  events.push({ type: 'hit', f: owner, target: g.id, part, damage, kind: 'knife', height: 0, open: false });
  g.wounds[part]++;
  if (g.hp <= 0) {
    kill(g, owner, part === 'head' ? 'fik en kniv i visiret' : 'fik en kniv i brystet', events);
    return 'hit';
  }
  if (g.state === 'ready' || g.state === 'recover' || g.state === 'windup') {
    g.attack = null;
    setState(g, 'hitstun', t.hitstun * 0.6);
    g.body.vx = Math.sign(dirX) * t.knockback * 0.3;
  }
  return 'hit';
}
