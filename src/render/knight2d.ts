// Ridderen tegnet fra siden i 2D: et skelet af led (hofte, knæ, skuldre, albuer), som
// poseres ud fra kamptilstanden og tegnes som flade, kantede plader. Alt i meter, y op.
// Tegnes altid vendt mod højre; spejles ved dir = -1.
import type { Height } from '../core/input';
import type { AttackKind, FState, Part } from '../combat/fighter';

export interface KnightLook {
  tabard: number;
  plume: number;
  armor: number;
  eyes?: number;
}

export interface PoseInput {
  state: FState;
  attackKind: AttackKind | null;
  attackHeight: Height;
  progress: number;
  blocking: boolean;
  height: Height;
  walkPhase: number;
  /** -1..1: fart frem (+) eller baglæns (-), i forhold til hvor han vender. */
  walk: number;
  exhausted: boolean;
  lost: Record<Part, boolean>;
  time: number;
}

/** Vinkler: 0 = peger lige ned, + = drejet frem (mod modstanderen), π = lige op. */
export interface Joints {
  hipY: number;
  root: number;
  lean: number;
  head: number;
  sArm: number;
  sElbow: number;
  sword: number;
  hArm: number;
  hElbow: number;
  thighN: number;
  kneeN: number;
  thighF: number;
  kneeF: number;
  cape: number;
}

export interface Rig {
  hip: P;
  neck: P;
  head: P;
  shS: P;
  elS: P;
  hand: P;
  tip: P;
  shH: P;
  elH: P;
  handH: P;
  kneeN: P;
  footN: P;
  kneeF: P;
  footF: P;
  /** Absolutte vinkler, til tegning. */
  aTorso: number;
  aSword: number;
  aHForearm: number;
}

export type P = { x: number; y: number };

const THIGH = 0.47, SHIN = 0.47, TORSO = 0.62, UPPER = 0.32, FORE = 0.3, BLADE = 1.32, GRIP = 0.17;

export function restPose(): Joints {
  return { hipY: 0.93, root: 0, lean: 0.05, head: 0, sArm: 0.5, sElbow: 1.0, sword: 0.6, hArm: -0.25, hElbow: 0.55, thighN: 0.1, kneeN: -0.15, thighF: -0.1, kneeF: -0.15, cape: 0.15 };
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

interface Swing { w: Partial<Joints>; s: Partial<Joints> }

/** Optræk (w) og slutstilling (s) for hvert angreb. */
function swing(kind: AttackKind, h: Height): Swing {
  if (kind !== 'hug') {
    const up = kind === 'riposte' ? 0 : h * 0.35;
    return {
      w: { sArm: -0.35 + up * 0.5, sElbow: 1.85, sword: 0.0 + up * 0.4, lean: -0.05, thighN: 0.35, thighF: -0.35 },
      s: { sArm: 1.45 + up * 0.8, sElbow: 0.05, sword: 0.05 + up * 0.2, lean: 0.3, thighN: 0.6, kneeN: -0.2, thighF: -0.5 },
    };
  }
  if (h === 1) {
    // Højt hug: over hovedet og ned mod modstanderens hoved.
    return {
      w: { sArm: 2.95, sElbow: 0.45, sword: 0.75, lean: -0.12, thighN: 0.3, thighF: -0.3 },
      s: { sArm: 1.65, sElbow: 0.05, sword: -0.3, lean: 0.32, thighN: 0.55, kneeN: -0.25, thighF: -0.45 },
    };
  }
  if (h === -1) {
    // Lavt hug: fejende mod benene.
    return {
      w: { sArm: -0.5, sElbow: 0.35, sword: -0.45, lean: 0.2, hipY: 0.85, thighN: 0.45, kneeN: -0.5, thighF: -0.35 },
      s: { sArm: 0.6, sElbow: 0.1, sword: -0.1, lean: 0.5, hipY: 0.8, thighN: 0.75, kneeN: -0.6, thighF: -0.5 },
    };
  }
  // Mellemhug: fra skulderen og vandret frem i brysthøjde.
  return {
    w: { sArm: -0.45, sElbow: 1.95, sword: 2.15, lean: -0.08, thighN: 0.3, thighF: -0.3 },
    s: { sArm: 1.5, sElbow: 0.05, sword: -0.2, lean: 0.25, thighN: 0.5, kneeN: -0.2, thighF: -0.4 },
  };
}

function apply(j: Joints, from: Partial<Joints>, to: Partial<Joints>, k: number): void {
  for (const key of Object.keys(to) as (keyof Joints)[]) {
    const a = from[key] ?? j[key];
    j[key] = lerp(a, to[key]!, k);
  }
}

/** Mål-positur ud fra ridderens tilstand. */
export function targetPose(p: PoseInput): Joints {
  const j = restPose();
  const w = Math.abs(p.walk);
  const sw = Math.sin(p.walkPhase) * w * Math.sign(p.walk || 1);
  const breathe = Math.sin(p.time * 2.1) * 0.012;

  // Garde i valgt højde.
  if (p.height === 1) { j.sArm = 1.25; j.sElbow = 0.85; j.sword = 0.55; }
  else if (p.height === -1) { j.sArm = 0.25; j.sElbow = 0.75; j.sword = 0.35; }
  j.hipY = 0.93 - 0.03 * w + Math.abs(Math.cos(p.walkPhase)) * 0.04 * w + breathe;
  j.thighN = 0.1 + sw * 0.42;
  j.thighF = -0.1 - sw * 0.42;
  j.kneeN = -0.15 - Math.max(0, -sw) * 0.55;
  j.kneeF = -0.15 - Math.max(0, sw) * 0.55;
  j.lean = 0.05 + 0.05 * w;
  j.cape = 0.15 + w * 0.3 + Math.sin(p.time * 3) * 0.05;
  if (p.exhausted) {
    j.lean = 0.35;
    j.hipY -= 0.05;
    j.sArm = 0.15; j.sElbow = 0.3; j.sword = 0.4;
    j.head = 0.3;
  }

  if (p.blocking) {
    // Sværdet holdes foran kroppen med spidsen nedad: dækker fra skulderen og ned.
    j.sArm = 0.9; j.sElbow = 0.6; j.sword = -1.32 + (p.height === -1 ? -0.1 : 0);
    j.hArm = 0.75; j.hElbow = 0.75;
    j.lean = 0.12;
    j.hipY -= 0.05;
    j.kneeN -= 0.15;
    j.kneeF -= 0.15;
    j.thighN += 0.1;
  }

  const k = p.progress;
  if ((p.state === 'windup' || p.state === 'strike' || p.state === 'recover') && p.attackKind) {
    const s = swing(p.attackKind, p.attackHeight);
    const guard = { ...j };
    if (p.state === 'windup') apply(j, guard, s.w, ease(Math.min(1, k * 1.2)));
    else if (p.state === 'strike') { apply(j, { ...guard, ...s.w }, s.s, Math.min(1, k * 1.15)); }
    else apply(j, { ...guard, ...s.s }, guard, ease(k));
    j.cape += 0.2;
  }

  if (p.state === 'stagger') {
    j.lean = -0.35 + Math.sin(p.time * 9) * 0.08;
    j.sArm = -0.4; j.sElbow = 0.3; j.sword = 0.9;
    j.hArm = 1.2; j.hElbow = 0.2;
    j.head = -0.3;
    j.thighN = -0.3; j.thighF = 0.25; j.kneeN = -0.3; j.kneeF = -0.2;
  }
  if (p.state === 'dodge') {
    // Dukker sig og springer.
    const e = Math.sin(Math.min(1, k) * Math.PI);
    j.hipY = 0.93 - 0.25 * e;
    j.lean = 0.45 * e;
    j.thighN = 0.6 * e; j.kneeN = -1.0 * e;
    j.thighF = -0.5 * e; j.kneeF = -0.9 * e;
    j.hArm = 1.1; j.hElbow = 0.6;
    j.sArm = -0.2; j.sElbow = 0.6; j.sword = 0.3;
    j.head = 0.2;
    j.cape = 0.6;
  }
  if (p.state === 'hitstun') {
    const e = 1 - ease(k);
    j.lean -= 0.5 * e;
    j.head = -0.5 * e;
    j.sArm = lerp(j.sArm, -0.3, e);
    j.thighN -= 0.2 * e;
  }
  if (p.state === 'down') {
    if (p.lost.legL || p.lost.legR) {
      // Faldet om på ryggen, prøver at rejse sig.
      j.root = -1.45; j.hipY = 0.18; j.lean = 0.2 + Math.sin(p.time * 1.5) * 0.06;
      j.sArm = 2.2; j.sElbow = 0.6; j.hArm = 1.8; j.hElbow = 0.5;
      j.thighN = 0.2; j.kneeN = -0.3; j.thighF = 0.1;
    } else {
      // På knæ uden sværdarm.
      j.hipY = 0.52;
      j.thighN = 1.45; j.kneeN = -1.5;
      j.thighF = -0.1; j.kneeF = -1.5;
      j.lean = 0.35 + Math.sin(p.time * 1.7) * 0.05;
      j.head = 0.45;
      j.hArm = 0.3; j.hElbow = 0.4;
    }
    j.cape = 0.05;
  }
  if (p.state === 'dead') {
    j.root = -1.52; j.hipY = 0.16; j.lean = 0; j.head = -0.2;
    j.sArm = 2.8; j.sElbow = 0.2; j.sword = 0.3;
    j.hArm = 2.5; j.hElbow = 0.3;
    j.thighN = 0.15; j.kneeN = -0.25; j.thighF = -0.05; j.kneeF = -0.1;
    j.cape = 0;
  }
  return j;
}

export function poseRate(p: PoseInput): number {
  if (p.state === 'strike') return 40;
  if (p.state === 'dodge') return 26;
  if (p.state === 'windup') return 18;
  if (p.state === 'dead') return 6;
  if (p.state === 'down') return 7;
  if (p.state === 'hitstun') return 24;
  return p.blocking ? 24 : 14;
}

export function dampPose(cur: Joints, target: Joints, rate: number, dt: number): void {
  const k = 1 - Math.exp(-rate * dt);
  for (const key of Object.keys(target) as (keyof Joints)[]) cur[key] += (target[key] - cur[key]) * k;
}

// Retning for en vinkel (0 = ned, + = frem).
const d = (a: number, len: number): P => ({ x: Math.sin(a) * len, y: -Math.cos(a) * len });
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });

/** 2-leds-løser: albue og hånd, så hånden når målet (albuen bøjer nedad). */
function reach(sh: P, target: P, a: number, b: number): { elbow: P; hand: P } {
  let dx = target.x - sh.x, dy = target.y - sh.y;
  let dist = Math.hypot(dx, dy);
  const max = a + b - 0.001;
  if (dist > max) { dx *= max / dist; dy *= max / dist; dist = max; }
  dist = Math.max(dist, Math.abs(a - b) + 0.001);
  const base = Math.atan2(dy, dx);
  const ang = Math.acos(Math.max(-1, Math.min(1, (a * a + dist * dist - b * b) / (2 * a * dist))));
  const e1 = { x: sh.x + Math.cos(base + ang) * a, y: sh.y + Math.sin(base + ang) * a };
  const e2 = { x: sh.x + Math.cos(base - ang) * a, y: sh.y + Math.sin(base - ang) * a };
  const elbow = e1.y < e2.y ? e1 : e2;
  return { elbow, hand: { x: sh.x + dx, y: sh.y + dy } };
}

/** Regner leddenes positioner ud (vendt mod højre, fødder ved y = 0). */
/**
 * Regner leddenes positioner ud. grip = begge hænder på tohåndssværdet: den frie arm
 * findes med en lille 2-leds-løser, så hånden sidder på fæstet under sværdhånden.
 */
export function solve(j: Joints, grip = false): Rig {
  const hip = { x: 0, y: j.hipY };
  const up = (a: number, len: number): P => ({ x: Math.sin(a) * len, y: Math.cos(a) * len });
  const neck = add(hip, up(j.lean, TORSO));
  const head = add(neck, up(j.lean + j.head, 0.2));
  const shS = add(hip, add(up(j.lean, TORSO - 0.08), { x: 0.02, y: 0 }));
  const shH = add(hip, add(up(j.lean, TORSO - 0.08), { x: -0.04, y: 0 }));
  const elS = add(shS, d(j.sArm + j.lean, UPPER));
  const hand = add(elS, d(j.sArm + j.sElbow + j.lean, FORE));
  const aSword = j.sArm + j.sElbow + j.sword + j.lean;
  const tip = add(hand, d(aSword, BLADE));
  let elH = add(shH, d(j.hArm + j.lean, UPPER));
  let aHForearm = j.hArm + j.hElbow + j.lean;
  let handH = add(elH, d(aHForearm, FORE));
  if (grip) {
    const target = add(hand, d(aSword, -GRIP));
    const ik = reach(shH, target, UPPER, FORE);
    elH = ik.elbow;
    handH = ik.hand;
    aHForearm = Math.atan2(handH.x - elH.x, -(handH.y - elH.y));
  }
  const kneeN = add(hip, d(j.thighN, THIGH));
  const footN = add(kneeN, d(j.thighN + j.kneeN, SHIN));
  const kneeF = add(hip, d(j.thighF, THIGH));
  const footF = add(kneeF, d(j.thighF + j.kneeF, SHIN));
  const rig: Rig = { hip, neck, head, shS, elS, hand, tip, shH, elH, handH, kneeN, footN, kneeF, footF, aTorso: j.lean, aSword, aHForearm };
  if (j.root !== 0) {
    // Hele kroppen vælter om hoften (fx død på ryggen).
    const c = Math.cos(j.root), s = Math.sin(j.root);
    for (const key of Object.keys(rig) as (keyof Rig)[]) {
      const v = rig[key];
      if (typeof v === 'number') continue;
      const rx = v.x - hip.x, ry = v.y - hip.y;
      v.x = hip.x + rx * c + ry * s;
      v.y = hip.y - rx * s + ry * c;
    }
    rig.aTorso += j.root;
    rig.aSword += j.root;
    rig.aHForearm += j.root;
  }
  return rig;
}

// ---------- Tegning ----------

const OUT = '#0c0709';
const hex = (c: number, k = 1) => {
  const r = Math.min(255, ((c >> 16) & 255) * k), g = Math.min(255, ((c >> 8) & 255) * k), b = Math.min(255, (c & 255) * k);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};

export interface Palette {
  armor: string;
  armorDark: string;
  armorLight: string;
  cloth: string;
  clothDark: string;
  plume: string;
  dark: string;
  steel: string;
  eyes: string | null;
}

export function palette(c: KnightLook, flash = 0): Palette {
  const f = (s: string) => (flash > 0 ? mixRed(s, flash) : s);
  return {
    armor: f(hex(c.armor)),
    armorDark: f(hex(c.armor, 0.62)),
    armorLight: f(hex(c.armor, 1.35)),
    cloth: f(hex(c.tabard)),
    clothDark: f(hex(c.tabard, 0.6)),
    plume: hex(c.plume),
    dark: '#151012',
    steel: '#cfd3da',
    eyes: c.eyes ? hex(c.eyes) : null,
  };
}

function mixRed(rgb: string, k: number): string {
  const m = rgb.match(/\d+/g)!.map(Number);
  return `rgb(${(m[0] + (255 - m[0]) * k * 0.7) | 0},${(m[1] * (1 - k * 0.6)) | 0},${(m[2] * (1 - k * 0.6)) | 0})`;
}

/** En tilspidset plade mellem to punkter. */
function seg(ctx: CanvasRenderingContext2D, a: P, b: P, wa: number, wb: number, fill: string): void {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1e-6;
  const nx = -dy / l, ny = dx / l;
  ctx.beginPath();
  ctx.moveTo(a.x + nx * wa, a.y + ny * wa);
  ctx.lineTo(b.x + nx * wb, b.y + ny * wb);
  ctx.lineTo(b.x - nx * wb, b.y - ny * wb);
  ctx.lineTo(a.x - nx * wa, a.y - ny * wa);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function poly(ctx: CanvasRenderingContext2D, pts: number[], fill: string, stroke = true): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

function joint(ctx: CanvasRenderingContext2D, p: P, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

/** Transformer, så tegningen følger en vinkel (lokal y = op langs vinklen). */
function at(ctx: CanvasRenderingContext2D, p: P, angleFromUp: number, draw: () => void): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-angleFromUp);
  draw();
  ctx.restore();
}

export function drawHead(ctx: CanvasRenderingContext2D, pal: Palette): void {
  // Spandhjelm set fra siden, i lokale koordinater (0,0 = midt i hovedet, vendt mod højre).
  poly(ctx, [-0.16, -0.17, 0.17, -0.17, 0.18, 0.12, 0.08, 0.2, -0.12, 0.2, -0.17, 0.1], pal.armor);
  poly(ctx, [-0.04, 0.2, 0.06, 0.2, 0.0, 0.27], pal.armorDark);
  // Visir-sprække
  ctx.fillStyle = pal.eyes ?? pal.dark;
  ctx.fillRect(0.06, 0.02, 0.12, 0.035);
  if (pal.eyes) {
    ctx.save();
    ctx.shadowColor = pal.eyes;
    ctx.shadowBlur = 12;
    ctx.fillRect(0.09, 0.02, 0.07, 0.035);
    ctx.restore();
  }
  // Åndehuller
  ctx.fillStyle = pal.dark;
  for (let i = 0; i < 3; i++) ctx.fillRect(0.12, -0.06 - i * 0.04, 0.04, 0.015);
  // Fjerbusk
  ctx.lineWidth *= 0.7;
  poly(ctx, [-0.02, 0.24, -0.08, 0.5, -0.26, 0.52, -0.14, 0.38, -0.32, 0.36, -0.12, 0.25], pal.plume);
}

function drawSword(ctx: CanvasRenderingContext2D, pal: Palette): void {
  // Tohåndssværd. Lokalt: sværdhånden i (0,0), klingen op ad y, langt fæste nedad.
  poly(ctx, [-0.04, 0.08, 0.04, 0.08, 0.034, BLADE - 0.12, 0.0, BLADE, -0.034, BLADE - 0.12], pal.steel);
  ctx.save();
  ctx.strokeStyle = 'rgba(80,85,95,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, 0.14);
  ctx.lineTo(0, BLADE - 0.2);
  ctx.stroke();
  ctx.restore();
  poly(ctx, [-0.2, 0.05, 0.2, 0.05, 0.22, 0.1, -0.22, 0.1], '#9a7a3a');
  poly(ctx, [-0.028, -GRIP - 0.12, 0.028, -GRIP - 0.12, 0.028, 0.05, -0.028, 0.05], '#3a2416');
  joint(ctx, { x: 0, y: -GRIP - 0.15 }, 0.045, '#9a7a3a');
}

/**
 * Tegner ridderen. ctx skal allerede være transformeret til meter med y op og vendt mod højre.
 * lost: afhuggede dele tegnes ikke (de flyver rundt for sig selv).
 */
export function drawKnight(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette, lost: Record<Part, boolean>, lineW: number, swordOut = true): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = OUT;

  // Kappe bag ved
  const capeTop = { x: r.neck.x - 0.12, y: r.neck.y - 0.05 };
  const sway = Math.sin(r.aTorso) * 0.2;
  poly(ctx, [capeTop.x, capeTop.y, r.hip.x - 0.32 - sway, r.hip.y - 0.55, r.hip.x - 0.05, r.hip.y - 0.5, r.hip.x - 0.02, r.hip.y + 0.1], pal.clothDark);

  // Bageste ben (mørkere)
  if (!lost.legR) {
    seg(ctx, r.hip, r.kneeF, 0.1, 0.085, pal.armorDark);
    seg(ctx, r.kneeF, r.footF, 0.085, 0.07, pal.armorDark);
    poly(ctx, [r.footF.x - 0.06, r.footF.y, r.footF.x + 0.17, r.footF.y, r.footF.x + 0.13, r.footF.y + 0.08, r.footF.x - 0.06, r.footF.y + 0.09], pal.dark);
  }
  // Den frie arm bag kroppen.
  if (!lost.offArm) {
    seg(ctx, r.shH, r.elH, 0.075, 0.065, pal.armorDark);
    seg(ctx, r.elH, r.handH, 0.065, 0.055, pal.armorDark);
    joint(ctx, r.handH, 0.06, pal.dark);
  }

  // Krop: brystplade og våbenkjortel
  at(ctx, r.hip, r.aTorso, () => {
    poly(ctx, [-0.2, 0.0, 0.18, 0.0, 0.22, 0.45, 0.14, 0.6, -0.16, 0.6, -0.22, 0.4], pal.armor);
    poly(ctx, [-0.21, -0.02, 0.19, -0.02, 0.22, 0.38, -0.22, 0.38], pal.cloth);
    poly(ctx, [-0.2, -0.02, 0.18, -0.02, 0.15, -0.36, -0.17, -0.36], pal.cloth);
    poly(ctx, [-0.2, 0.0, 0.19, 0.0, 0.19, 0.06, -0.2, 0.06], '#2a1b12');
    ctx.fillStyle = pal.armorLight;
    ctx.fillRect(0.1, 0.42, 0.06, 0.14);
    poly(ctx, [-0.03, 0.1, 0.03, 0.1, 0.03, 0.34, -0.03, 0.34], pal.plume, false);
  });

  // Hoved
  if (!lost.head) {
    at(ctx, r.head, r.aTorso, () => drawHead(ctx, pal));
  } else {
    joint(ctx, r.neck, 0.08, '#6a0a0a');
  }


  // Forreste ben
  if (!lost.legL) {
    seg(ctx, r.hip, r.kneeN, 0.11, 0.09, pal.armor);
    joint(ctx, r.kneeN, 0.075, pal.armorLight);
    seg(ctx, r.kneeN, r.footN, 0.09, 0.075, pal.armor);
    poly(ctx, [r.footN.x - 0.06, r.footN.y, r.footN.x + 0.18, r.footN.y, r.footN.x + 0.14, r.footN.y + 0.09, r.footN.x - 0.06, r.footN.y + 0.1], pal.dark);
  }

  // Sværdarm forrest
  if (!lost.swordArm) {
    joint(ctx, r.shS, 0.12, pal.armorLight);
    seg(ctx, r.shS, r.elS, 0.08, 0.07, pal.armor);
    joint(ctx, r.elS, 0.06, pal.armorLight);
    seg(ctx, r.elS, r.hand, 0.07, 0.06, pal.armor);
    if (swordOut) at(ctx, r.hand, Math.PI - r.aSword, () => drawSword(ctx, pal));
    joint(ctx, r.hand, 0.065, pal.dark);
  }
}

/** Tegner et afhugget lem i dets egen ramme (0,0 = stumpen, peger "ned" langs -y). */
export function drawLimb(ctx: CanvasRenderingContext2D, part: Exclude<Part, 'torso'>, pal: Palette, lineW: number): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = OUT;
  const o = { x: 0, y: 0 };
  if (part === 'head') {
    drawHead(ctx, pal);
    joint(ctx, { x: 0, y: -0.17 }, 0.06, '#6a0a0a');
  } else if (part === 'legL' || part === 'legR') {
    const k = { x: 0, y: -THIGH }, f = { x: 0.05, y: -THIGH - SHIN };
    seg(ctx, o, k, 0.11, 0.09, pal.armor);
    seg(ctx, k, f, 0.09, 0.075, pal.armor);
    poly(ctx, [f.x - 0.06, f.y, f.x + 0.18, f.y, f.x + 0.14, f.y - 0.09, f.x - 0.06, f.y - 0.1], pal.dark);
    joint(ctx, o, 0.08, '#6a0a0a');
  } else {
    const e = { x: 0, y: -UPPER }, h = { x: 0.05, y: -UPPER - FORE };
    seg(ctx, o, e, 0.08, 0.07, pal.armor);
    seg(ctx, e, h, 0.07, 0.06, pal.armor);
    if (part === 'swordArm') at(ctx, h, Math.PI * 0.85, () => drawSword(ctx, pal));
    else joint(ctx, h, 0.06, pal.dark);
    joint(ctx, o, 0.07, '#6a0a0a');
  }
}

/** Hvor hvert lem sidder på kroppen (til blod fra stumpen og startpunkt for flyvende lemmer). */
export function limbAnchor(r: Rig, part: Exclude<Part, 'torso'>): P {
  switch (part) {
    case 'head': return r.head;
    case 'swordArm': return r.shS;
    case 'offArm': return r.shH;
    default: return r.hip;
  }
}
