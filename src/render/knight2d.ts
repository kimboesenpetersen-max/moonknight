// Ridderen tegnet fra siden i 2D: et skelet af led (hofte, knæ, skuldre, albuer), som
// poseres ud fra kamptilstanden og tegnes som flade, kantede plader. Alt i meter, y op.
// Tegnes altid vendt mod højre; spejles ved dir = -1.
import type { Height } from '../core/input';
import type { AttackKind, FState, Part } from '../combat/fighter';

export interface KnightLook {
  id?: string;
  skin?: number;
  body?: string;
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
  if (kind === 'lunge') {
    // Udfald: langt, lavt stik med hele kroppen.
    return {
      w: { sArm: -0.4, sElbow: 1.8, sword: 0.1, lean: 0.0, thighN: 0.3, thighF: -0.3, hipY: 0.9 },
      s: { sArm: 1.15, sElbow: 0.05, sword: 0.05, lean: 0.6, hipY: 0.74, thighN: 1.05, kneeN: -1.0, thighF: -0.75, kneeF: -0.1 },
    };
  }
  if (kind === 'backstab') {
    // Bagudstik: klingen vendes og stødes bagud.
    return {
      w: { sArm: 0.9, sElbow: 1.1, sword: -0.3, lean: 0.1 },
      s: { sArm: -0.95, sElbow: 0.15, sword: -0.75, lean: -0.2, thighN: -0.1, thighF: -0.45 },
    };
  }
  if (kind === 'knife') {
    // Knivkast med den frie arm; sværdet holdes i garde.
    return {
      w: { hArm: 2.9, hElbow: 0.7, lean: -0.1, thighN: 0.25, thighF: -0.3 },
      s: { hArm: 1.3, hElbow: 0.05, lean: 0.25, thighN: 0.45, thighF: -0.4 },
    };
  }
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
const BONE = '#e2d3b4';
const hex = (c: number, k = 1) => {
  const r = Math.min(255, ((c >> 16) & 255) * k), g = Math.min(255, ((c >> 8) & 255) * k), b = Math.min(255, (c & 255) * k);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};

export interface Palette {
  armor: string;
  armorDark: string;
  armorLight: string;
  armorShade: string;
  cloth: string;
  clothDark: string;
  clothLight: string;
  plume: string;
  plumeDark: string;
  mail: string;
  dark: string;
  steel: string;
  eyes: string | null;
  emblem: string;
  /** Hud (uhyrer) og kropstype, så afhuggede lemmer tegnes rigtigt. */
  skin: string;
  body: string;
}

export function palette(c: KnightLook, flash = 0): Palette {
  const f = (s: string) => (flash > 0 ? mixRed(s, flash) : s);
  return {
    armor: f(hex(c.armor)),
    armorDark: f(hex(c.armor, 0.62)),
    armorLight: f(hex(c.armor, 1.4)),
    armorShade: f(hex(c.armor, 0.8)),
    cloth: f(hex(c.tabard)),
    clothDark: f(hex(c.tabard, 0.55)),
    clothLight: f(hex(c.tabard, 1.3)),
    plume: hex(c.plume),
    plumeDark: hex(c.plume, 0.6),
    mail: f(hex(c.armor, 0.7)),
    dark: '#151012',
    steel: '#cfd3da',
    eyes: c.eyes ? hex(c.eyes) : null,
    emblem: c.id ?? '',
    skin: f(hex(c.skin ?? c.armor)),
    body: c.body ?? 'knight',
  };
}

function mixRed(rgb: string, k: number): string {
  const m = rgb.match(/\d+/g)!.map(Number);
  return `rgb(${(m[0] + (255 - m[0]) * k * 0.7) | 0},${(m[1] * (1 - k * 0.6)) | 0},${(m[2] * (1 - k * 0.6)) | 0})`;
}

export function poly(ctx: CanvasRenderingContext2D, pts: number[], fill: string, stroke = true): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

export function joint(ctx: CanvasRenderingContext2D, p: P, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

export function line(ctx: CanvasRenderingContext2D, pts: number[], color: string, w: number): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
  ctx.restore();
}

/** Transformer, så tegningen følger en vinkel (lokal y = op langs vinklen). */
export function at(ctx: CanvasRenderingContext2D, p: P, angleFromUp: number, draw: () => void): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-angleFromUp);
  draw();
  ctx.restore();
}

/** Lokal ramme for et lem: a i (0,0) og b nedad ad -y. Giver længden. */
export function frame(ctx: CanvasRenderingContext2D, a: P, b: P, draw: (len: number) => void): void {
  const dx = b.x - a.x, dy = b.y - a.y;
  const ang = Math.atan2(dx, -dy);
  at(ctx, a, -ang, () => draw(Math.hypot(dx, dy)));
}

/** En rustningsplade langs et lem med lys kant foran og skygge bagtil. */
function plate(ctx: CanvasRenderingContext2D, len: number, wa: number, wb: number, pal: Palette, far: boolean): void {
  const base = far ? pal.armorDark : pal.armor;
  poly(ctx, [-wa, 0, wa, 0, wb, -len, -wb, -len], base);
  if (!far) {
    poly(ctx, [wa * 0.35, -0.02, wa * 0.8, -0.02, wb * 0.8, -len + 0.02, wb * 0.35, -len + 0.02], pal.armorLight, false);
    poly(ctx, [-wa * 0.85, -0.02, -wa * 0.5, -0.02, -wb * 0.5, -len + 0.02, -wb * 0.85, -len + 0.02], pal.armorShade, false);
  }
}

/** Ben: lårplade, knæbule med vinge, skinneben og leddelt jernsko. */
function drawLeg(ctx: CanvasRenderingContext2D, hip: P, knee: P, foot: P, pal: Palette, far: boolean): void {
  frame(ctx, hip, knee, (l) => plate(ctx, l, 0.11, 0.09, pal, far));
  frame(ctx, knee, foot, (l) => {
    plate(ctx, l, 0.088, 0.07, pal, far);
    line(ctx, [0.0, -0.06, 0.0, -l + 0.06], far ? pal.armorShade : pal.armorLight, 0.012);
  });
  // Knæbule
  ctx.save();
  ctx.translate(knee.x, knee.y);
  poly(ctx, [0.02, 0.07, 0.11, 0.0, 0.02, -0.07, -0.05, 0.0], far ? pal.armorShade : pal.armorLight);
  ctx.restore();
  joint(ctx, knee, 0.065, far ? pal.armorDark : pal.armor);
  // Jernsko med lameller
  const fx = foot.x, fy = foot.y;
  poly(ctx, [fx - 0.07, fy, fx + 0.2, fy, fx + 0.15, fy + 0.07, fx + 0.04, fy + 0.11, fx - 0.07, fy + 0.11], far ? '#0f0b0c' : pal.dark);
  line(ctx, [fx + 0.03, fy + 0.11, fx + 0.06, fy + 0.0], pal.armorShade, 0.01);
  line(ctx, [fx + 0.09, fy + 0.08, fx + 0.11, fy + 0.0], pal.armorShade, 0.01);
}

/** Arm: overarm, albuebule, underarm og handske. */
function drawArm(ctx: CanvasRenderingContext2D, sh: P, el: P, hand: P, pal: Palette, far: boolean): void {
  frame(ctx, sh, el, (l) => plate(ctx, l, 0.075, 0.065, pal, far));
  frame(ctx, el, hand, (l) => {
    plate(ctx, l, 0.065, 0.058, pal, far);
    // Handskens krave
    poly(ctx, [-0.075, -l + 0.07, 0.075, -l + 0.07, 0.06, -l + 0.01, -0.06, -l + 0.01], far ? pal.armorShade : pal.armorLight);
  });
  // Albuebule (vifteformet)
  frame(ctx, el, hand, () => {
    poly(ctx, [-0.02, 0.05, -0.1, 0.0, -0.02, -0.06, 0.04, 0.0], far ? pal.armorShade : pal.armorLight);
  });
  joint(ctx, el, 0.055, far ? pal.armorDark : pal.armor);
  joint(ctx, hand, 0.055, pal.dark);
}

/** Skulderplade i lag (kun den forreste skulder ses). */
function drawPauldron(ctx: CanvasRenderingContext2D, sh: P, torsoAngle: number, pal: Palette): void {
  at(ctx, sh, torsoAngle, () => {
    // To lameller under en kuplet skulderplade, lidt frem over armen.
    const lame = (y: number, w: number, h: number, fill: string) => {
      ctx.beginPath();
      ctx.moveTo(-w + 0.02, y);
      ctx.quadraticCurveTo(0.02, y + h * 2, w + 0.02, y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
    };
    lame(-0.17, 0.1, 0.045, pal.armorShade);
    lame(-0.12, 0.12, 0.05, pal.armorShade);
    lame(-0.075, 0.145, 0.08, pal.armor);
    line(ctx, [-0.06, -0.005, 0.07, -0.01], pal.armorLight, 0.016);
  });
}

/** Våbenmærke på brystet: ravn, ulv, tyr, slange eller kranie. Tegnes i lokale koordinater (ca. 0,14 m). */
function drawEmblem(ctx: CanvasRenderingContext2D, id: string): void {
  ctx.save();
  ctx.fillStyle = BONE;
  ctx.strokeStyle = BONE;
  ctx.lineWidth = 0.018;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (id) {
    case 'ravnen': // Ravn i profil med spredte vinger
      ctx.moveTo(-0.07, 0.0); ctx.lineTo(0.02, 0.02); ctx.lineTo(0.06, 0.05); ctx.lineTo(0.09, 0.035);
      ctx.lineTo(0.06, 0.02); ctx.lineTo(0.03, -0.02); ctx.lineTo(-0.02, -0.035); ctx.lineTo(-0.08, -0.06);
      ctx.lineTo(-0.05, -0.02); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.02, 0.01); ctx.lineTo(-0.06, 0.08); ctx.lineTo(0.0, 0.05); ctx.lineTo(0.03, 0.09); ctx.lineTo(0.02, 0.01); ctx.closePath(); ctx.fill();
      break;
    case 'ulven': // Ulvehoved med spidse ører
      ctx.moveTo(-0.06, 0.07); ctx.lineTo(-0.03, 0.02); ctx.lineTo(0.02, 0.03); ctx.lineTo(0.04, 0.08); ctx.lineTo(0.05, 0.01);
      ctx.lineTo(0.1, -0.03); ctx.lineTo(0.05, -0.05); ctx.lineTo(0.0, -0.08); ctx.lineTo(-0.05, -0.03); ctx.closePath(); ctx.fill();
      break;
    case 'tyren': // Tyrehoved med horn
      ctx.moveTo(-0.04, 0.03); ctx.lineTo(0.04, 0.03); ctx.lineTo(0.03, -0.05); ctx.lineTo(0.0, -0.08); ctx.lineTo(-0.03, -0.05); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.04, 0.03); ctx.quadraticCurveTo(-0.11, 0.03, -0.09, 0.09); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.04, 0.03); ctx.quadraticCurveTo(0.11, 0.03, 0.09, 0.09); ctx.stroke();
      break;
    case 'slangen': // Slange i S-form med hoved og kløvet tunge
      ctx.lineWidth = 0.022;
      ctx.moveTo(0.03, 0.075); ctx.bezierCurveTo(-0.1, 0.07, -0.08, 0.0, 0.0, 0.0); ctx.bezierCurveTo(0.08, 0.0, 0.09, -0.07, -0.07, -0.085); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0.05, 0.078, 0.032, 0.022, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 0.008;
      ctx.beginPath(); ctx.moveTo(0.08, 0.08); ctx.lineTo(0.11, 0.08); ctx.lineTo(0.125, 0.095); ctx.moveTo(0.11, 0.08); ctx.lineTo(0.125, 0.068); ctx.stroke();
      ctx.fillStyle = '#1a0d0f'; ctx.beginPath(); ctx.arc(0.056, 0.085, 0.006, 0, Math.PI * 2); ctx.fill();
      break;
    default: // Kranie
      ctx.arc(0, 0.02, 0.06, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-0.035, -0.06, 0.07, 0.05);
      ctx.fillStyle = '#1a0d0f';
      ctx.beginPath(); ctx.arc(-0.022, 0.02, 0.016, 0, Math.PI * 2); ctx.arc(0.022, 0.02, 0.016, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-0.004, -0.02, 0.008, 0.02);
  }
  ctx.restore();
}

export function drawHead(ctx: CanvasRenderingContext2D, pal: Palette): void {
  // Tøndehjelm set fra siden. Lokalt: (0,0) = midt i hovedet, vendt mod højre.
  // Fjerbusk bagerst (bag hjelmen).
  const feather = (x: number, y: number, len: number, bend: number, col: string) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - len * 0.3, y + len * 0.9, x - len * (0.9 + bend), y + len * 0.75);
    ctx.quadraticCurveTo(x - len * 0.35, y + len * 0.45, x + 0.03, y);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.stroke();
  };
  feather(-0.02, 0.22, 0.34, 0.25, pal.plumeDark);
  feather(0.0, 0.23, 0.38, 0.0, pal.plume);
  feather(0.02, 0.22, 0.28, -0.2, pal.plume);
  // Hjelmen
  ctx.beginPath();
  ctx.moveTo(-0.16, -0.18);
  ctx.lineTo(0.18, -0.18);
  ctx.lineTo(0.19, 0.1);
  ctx.quadraticCurveTo(0.17, 0.2, 0.06, 0.22);
  ctx.lineTo(-0.08, 0.22);
  ctx.quadraticCurveTo(-0.17, 0.2, -0.18, 0.08);
  ctx.closePath();
  ctx.fillStyle = pal.armor;
  ctx.fill();
  ctx.stroke();
  // Lys kant foran og skygge bagtil
  poly(ctx, [0.11, -0.16, 0.16, -0.16, 0.17, 0.1, 0.12, 0.12], pal.armorLight, false);
  poly(ctx, [-0.16, -0.16, -0.11, -0.16, -0.12, 0.12, -0.16, 0.08], pal.armorShade, false);
  // Forstærket pande og næse-kryds
  poly(ctx, [-0.17, 0.045, 0.19, 0.045, 0.19, 0.085, -0.175, 0.085], pal.armorShade);
  poly(ctx, [0.15, -0.17, 0.2, -0.17, 0.2, 0.09, 0.15, 0.09], pal.armor);
  // Visir-sprækker
  ctx.fillStyle = pal.eyes ?? pal.dark;
  ctx.fillRect(0.06, 0.0, 0.09, 0.035);
  ctx.fillRect(0.06, -0.012, 0.09, 0.008);
  if (pal.eyes) {
    ctx.save();
    ctx.shadowColor = pal.eyes;
    ctx.shadowBlur = 14;
    ctx.fillRect(0.08, 0.0, 0.06, 0.035);
    ctx.restore();
  }
  // Åndehuller og nitter
  ctx.fillStyle = pal.dark;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) ctx.fillRect(0.155 + k * 0.022, -0.06 - i * 0.035, 0.012, 0.012);
  ctx.fillStyle = pal.armorLight;
  for (const [x, y] of [[-0.12, 0.065], [-0.04, 0.065], [0.04, 0.065], [-0.13, -0.14], [0.11, -0.14]]) {
    ctx.beginPath();
    ctx.arc(x, y, 0.011, 0, Math.PI * 2);
    ctx.fill();
  }
  // Halskrave
  poly(ctx, [-0.12, -0.17, 0.13, -0.17, 0.15, -0.24, -0.13, -0.24], pal.armorShade);
}

function drawSword(ctx: CanvasRenderingContext2D, pal: Palette): void {
  // Tohåndssværd. Lokalt: sværdhånden i (0,0), klingen op ad y, langt fæste nedad.
  poly(ctx, [-0.04, 0.08, 0.04, 0.08, 0.034, BLADE - 0.12, 0.0, BLADE, -0.034, BLADE - 0.12], pal.steel);
  poly(ctx, [0.0, 0.1, 0.034, 0.1, 0.028, BLADE - 0.13, 0.0, BLADE - 0.03], '#eef0f4', false);
  line(ctx, [0, 0.14, 0, BLADE - 0.22], 'rgba(80,85,95,0.9)', 0.012);
  // Parérstang med let nedadbøjede ender
  poly(ctx, [-0.2, 0.1, -0.18, 0.06, 0.18, 0.06, 0.2, 0.1, 0.17, 0.11, 0.15, 0.095, -0.15, 0.095, -0.17, 0.11], '#9a7a3a');
  joint(ctx, { x: 0, y: 0.08 }, 0.03, '#b8944a');
  // Fæste med læderviklinger
  poly(ctx, [-0.028, -GRIP - 0.12, 0.028, -GRIP - 0.12, 0.028, 0.05, -0.028, 0.05], '#3a2416');
  for (let y = -GRIP - 0.1; y < 0.04; y += 0.05) line(ctx, [-0.028, y, 0.028, y + 0.03], '#5a3a22', 0.01);
  // Kugleformet knop
  joint(ctx, { x: 0, y: -GRIP - 0.16 }, 0.048, '#9a7a3a');
}

/** Kappe med flænset kant, der svajer. */
function drawCape(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette): void {
  const top = { x: r.neck.x - 0.13, y: r.neck.y - 0.04 };
  const sway = Math.sin(r.aTorso) * 0.25;
  const bx = r.hip.x - 0.36 - sway, by = r.hip.y - 0.6;
  const pts = [top.x + 0.1, top.y, top.x, top.y];
  // Flænset kant
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const x = bx + k * 0.38, y = by + (i % 2 ? 0.07 : 0) + k * 0.05;
    pts.push(x, y);
  }
  pts.push(r.hip.x + 0.0, r.hip.y + 0.1);
  poly(ctx, pts, pal.clothDark);
  line(ctx, [top.x + 0.02, top.y - 0.05, bx + 0.12, by + 0.1], 'rgba(0,0,0,0.35)', 0.02);
}

/**
 * Tegner ridderen. ctx skal allerede være transformeret til meter med y op og vendt mod højre.
 * lost: afhuggede dele tegnes ikke (de flyver rundt for sig selv).
 */
export function drawKnight(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette, lost: Record<Part, boolean>, lineW: number, swordOut = true): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = OUT;

  drawCape(ctx, r, pal);

  // Bageste ben og den frie arm (mørkere, bag kroppen)
  if (!lost.legR) drawLeg(ctx, r.hip, r.kneeF, r.footF, pal, true);
  if (!lost.offArm) drawArm(ctx, r.shH, r.elH, r.handH, pal, true);

  // Krop: ringbrynje, brystplade, våbenkjortel med mærke, bælte
  at(ctx, r.hip, r.aTorso, () => {
    // Ringbrynjeskørt under kjortlen
    poly(ctx, [-0.2, 0.02, 0.19, 0.02, 0.2, -0.4, -0.21, -0.4], pal.mail);
    ctx.fillStyle = pal.armorDark;
    for (let y = -0.37; y < 0; y += 0.04) for (let x = -0.18 + ((y * 100) % 2 ? 0.02 : 0); x < 0.18; x += 0.04) ctx.fillRect(x, y, 0.018, 0.012);
    // Brystplade
    poly(ctx, [-0.2, 0.0, 0.18, 0.0, 0.23, 0.42, 0.15, 0.6, -0.16, 0.6, -0.22, 0.4], pal.armor);
    poly(ctx, [0.14, 0.05, 0.2, 0.05, 0.23, 0.41, 0.16, 0.56, 0.12, 0.5], pal.armorLight, false);
    // Våbenkjortel foran (overkrop og skød med flænset kant)
    poly(ctx, [-0.21, -0.02, 0.2, -0.02, 0.22, 0.4, -0.22, 0.4], pal.cloth);
    poly(ctx, [0.13, 0.0, 0.2, 0.0, 0.21, 0.38, 0.15, 0.38], pal.clothLight, false);
    const hem = [-0.21, -0.02, 0.19, -0.02];
    for (let i = 0; i <= 6; i++) hem.push(0.17 - i * 0.063, -0.36 - (i % 2 ? 0.05 : 0));
    poly(ctx, hem, pal.cloth);
    // Bælte med spænde
    poly(ctx, [-0.21, -0.01, 0.21, -0.01, 0.21, 0.06, -0.21, 0.06], '#2a1b12');
    poly(ctx, [0.08, -0.02, 0.15, -0.02, 0.15, 0.07, 0.08, 0.07], '#9a7a3a');
    // Våbenmærke på brystet
    ctx.save();
    ctx.translate(0.02, 0.23);
    ctx.scale(1.15, 1.15);
    drawEmblem(ctx, pal.emblem);
    ctx.restore();
  });

  // Hoved
  if (!lost.head) {
    at(ctx, r.head, r.aTorso, () => drawHead(ctx, pal));
  } else {
    joint(ctx, r.neck, 0.08, '#6a0a0a');
    joint(ctx, { x: r.neck.x, y: r.neck.y + 0.02 }, 0.035, BONE);
  }

  // Forreste ben
  if (!lost.legL) drawLeg(ctx, r.hip, r.kneeN, r.footN, pal, false);

  // Sværdarm forrest med skulderplade
  if (!lost.swordArm) {
    if (swordOut) at(ctx, r.hand, Math.PI - r.aSword, () => drawSword(ctx, pal));
    drawArm(ctx, r.shS, r.elS, r.hand, pal, false);
    drawPauldron(ctx, r.shS, r.aTorso, pal);
  } else {
    joint(ctx, r.shS, 0.08, '#6a0a0a');
  }
}

/** Tegner et afhugget lem i dets egen ramme (0,0 = stumpen, peger "ned" langs -y). */
export function drawLimb(ctx: CanvasRenderingContext2D, part: Exclude<Part, 'torso'>, pal: Palette, lineW: number): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = OUT;
  if (pal.body !== 'knight' && pal.body !== 'faldne' && pal.body !== 'vogter') {
    // Uhyrernes lemmer: hud og knogle.
    if (part === 'head') {
      joint(ctx, { x: 0, y: 0 }, 0.17, pal.skin);
      ctx.fillStyle = pal.eyes ?? '#fff';
      ctx.fillRect(0.04, 0.02, 0.06, 0.04);
      joint(ctx, { x: 0, y: -0.16 }, 0.06, '#6a0a0a');
    } else {
      const long = part === 'legL' || part === 'legR' ? THIGH + SHIN : UPPER + FORE;
      poly(ctx, [-0.06, 0, 0.06, 0, 0.045, -long, -0.045, -long], pal.skin);
      joint(ctx, { x: 0, y: 0 }, 0.07, '#6a0a0a');
      joint(ctx, { x: 0, y: 0 }, 0.03, BONE);
    }
    return;
  }
  const o = { x: 0, y: 0 };
  if (part === 'head') {
    drawHead(ctx, pal);
    joint(ctx, { x: 0, y: -0.2 }, 0.06, '#6a0a0a');
  } else if (part === 'legL' || part === 'legR') {
    drawLeg(ctx, o, { x: 0, y: -THIGH }, { x: 0.05, y: -THIGH - SHIN }, pal, false);
    joint(ctx, o, 0.08, '#6a0a0a');
    joint(ctx, o, 0.035, BONE);
  } else {
    const e = { x: 0, y: -UPPER }, h = { x: 0.05, y: -UPPER - FORE };
    if (part === 'swordArm') at(ctx, h, Math.PI * 0.85, () => drawSword(ctx, pal));
    drawArm(ctx, o, e, h, pal, false);
    joint(ctx, o, 0.07, '#6a0a0a');
    joint(ctx, o, 0.03, BONE);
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

/** En kastet kniv (lokalt: midt i kniven, spidsen mod +x). */
export function drawKnife(ctx: CanvasRenderingContext2D, lineW: number): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = OUT;
  poly(ctx, [-0.02, -0.025, 0.2, 0.0, -0.02, 0.025], '#cfd3da');
  poly(ctx, [-0.03, -0.05, -0.01, -0.05, -0.01, 0.05, -0.03, 0.05], '#9a7a3a');
  poly(ctx, [-0.13, -0.017, -0.03, -0.017, -0.03, 0.017, -0.13, 0.017], '#3a2416');
}
