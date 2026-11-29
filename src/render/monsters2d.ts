// Uhyrerne tegnet i samme motor som ridderne (samme skelet og kampstillinger), men med egne
// kroppe: tegnefilmsagtige og dystre. Alt i meter, y op, vendt mod højre.
import type { Part } from '../combat/fighter';
import type { BodyKind } from '../data/knights';
import { at, drawKnight, frame, joint, line, poly, type Joints, type Palette, type Rig } from './knight2d';

const OUT = '#0c0709';
const BONE = '#e2d3b4';

/** Kropstypens egen holdning lagt oven på kampstillingen (krumbøjet gnaver osv.). */
export function adjustPose(body: BodyKind | undefined, j: Joints): void {
  if (body === 'gnaver') {
    j.lean += 0.5;
    j.hipY -= 0.22;
    j.kneeN -= 0.45;
    j.kneeF -= 0.45;
    j.thighN += 0.3;
    j.head -= 0.5;
  } else if (body === 'trold') {
    j.lean += 0.18;
    j.hipY -= 0.05;
    j.head -= 0.2;
  } else if (body === 'ravnemand') {
    j.head += 0.1;
  }
}

/** Tegner en figur: ridder, faldne ridder, Vogteren eller et uhyre. */
export function drawFigure(ctx: CanvasRenderingContext2D, body: BodyKind | undefined, r: Rig, pal: Palette, lost: Record<Part, boolean>, lineW: number, time: number): void {
  switch (body) {
    case 'gnaver': return drawGnaver(ctx, r, pal, lost, lineW);
    case 'trold': return drawTrold(ctx, r, pal, lost, lineW);
    case 'ravnemand': return drawRavnemand(ctx, r, pal, lost, lineW);
    case 'knoglehund': return drawHund(ctx, r, pal, lineW, time);
    case 'vogter': {
      // Aura og en krone af takker over hjelmen.
      ctx.save();
      ctx.shadowColor = 'rgba(220,220,255,0.7)';
      ctx.shadowBlur = 25;
      drawKnight(ctx, r, pal, lost, lineW);
      ctx.restore();
      if (!lost.head) at(ctx, r.head, r.aTorso, () => {
        ctx.lineWidth = lineW;
        ctx.strokeStyle = OUT;
        for (let i = -2; i <= 2; i++) poly(ctx, [i * 0.07 - 0.03, 0.2, i * 0.07 + 0.03, 0.2, i * 0.07, 0.36 + (i % 2 ? 0 : 0.06)], '#d8d2e2');
      });
      return;
    }
    default:
      return drawKnight(ctx, r, pal, lost, lineW);
  }
}

function setup(ctx: CanvasRenderingContext2D, lineW: number): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = OUT;
}

/** Tyndt, knoglet lem med knæ/albue. */
function bonyLimb(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, w: number, col: string): void {
  frame(ctx, a, b, (l) => poly(ctx, [-w, 0, w, 0, w * 0.8, -l, -w * 0.8, -l], col));
  frame(ctx, b, c, (l) => poly(ctx, [-w * 0.8, 0, w * 0.8, 0, w * 0.6, -l, -w * 0.6, -l], col));
  joint(ctx, b, w * 1.05, col);
}

function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, col: string | null, size: number): void {
  ctx.save();
  ctx.fillStyle = col ?? '#ffd23a';
  ctx.shadowColor = col ?? '#ffd23a';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- Gravgnaver: krumbøjet ådselæder med lange kløer ----------
function drawGnaver(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette, lost: Record<Part, boolean>, lineW: number): void {
  setup(ctx, lineW);
  const skin = pal.skin, dark = shadeOf(pal.skin, 0.65);
  if (!lost.legR) bonyLimb(ctx, r.hip, r.kneeF, r.footF, 0.06, dark);
  if (!lost.offArm) { bonyLimb(ctx, r.shH, r.elH, r.handH, 0.045, dark); claws(ctx, r.handH, r.aHForearm, dark); }
  at(ctx, r.hip, r.aTorso, () => {
    // Magert, krumt overkrop med ribben og en laset lændeklud.
    poly(ctx, [-0.16, 0.0, 0.14, 0.0, 0.18, 0.3, 0.1, 0.56, -0.14, 0.58, -0.2, 0.3], skin);
    for (let i = 0; i < 4; i++) line(ctx, [-0.08, 0.18 + i * 0.09, 0.1, 0.2 + i * 0.09], dark, 0.018);
    poly(ctx, [-0.17, 0.02, 0.15, 0.02, 0.13, -0.22, 0.04, -0.12, -0.03, -0.25, -0.1, -0.12, -0.17, -0.2], pal.cloth);
  });
  if (!lost.head) at(ctx, r.head, r.aTorso - 0.4, () => {
    // Stort, skaldet hoved med spidse ører, lang kæbe og gule øjne.
    poly(ctx, [-0.12, 0.08, -0.26, 0.2, -0.1, 0.16], skin);
    ctx.beginPath();
    ctx.ellipse(0.02, 0.02, 0.17, 0.15, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
    poly(ctx, [0.02, -0.08, 0.24, -0.06, 0.2, -0.16, 0.0, -0.14], dark);
    for (let i = 0; i < 4; i++) poly(ctx, [0.05 + i * 0.045, -0.08, 0.075 + i * 0.045, -0.08, 0.062 + i * 0.045, -0.12], BONE, false);
    eyes(ctx, 0.1, 0.05, pal.eyes, 0.03);
  });
  if (!lost.legL) bonyLimb(ctx, r.hip, r.kneeN, r.footN, 0.065, skin);
  if (!lost.swordArm) { bonyLimb(ctx, r.shS, r.elS, r.hand, 0.05, skin); claws(ctx, r.hand, r.aSword, skin); }
}

function claws(ctx: CanvasRenderingContext2D, hand: { x: number; y: number }, ang: number, col: string): void {
  at(ctx, hand, Math.PI - ang, () => {
    for (const dx of [-0.05, 0, 0.05]) poly(ctx, [dx - 0.015, 0, dx + 0.015, 0, dx + 0.03, 0.22], BONE);
    joint(ctx, { x: 0, y: 0 }, 0.055, col);
  });
}

// ---------- Mosetrold: stor, tung, kølle af rødder ----------
function drawTrold(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette, lost: Record<Part, boolean>, lineW: number): void {
  setup(ctx, lineW);
  const skin = pal.skin, dark = shadeOf(pal.skin, 0.7), moss = '#3a5a2a';
  if (!lost.legR) bonyLimb(ctx, r.hip, r.kneeF, r.footF, 0.13, dark);
  if (!lost.offArm) bonyLimb(ctx, r.shH, r.elH, r.handH, 0.11, dark);
  at(ctx, r.hip, r.aTorso, () => {
    // Stor vom og pukkelryg med mos.
    ctx.beginPath();
    ctx.ellipse(0.02, 0.3, 0.33, 0.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0.1, 0.22, 0.16, 0.24, 0, 0, Math.PI * 2);
    ctx.fillStyle = shadeOf(pal.skin, 1.15);
    ctx.fill();
    poly(ctx, [-0.3, 0.45, -0.1, 0.72, 0.2, 0.66, 0.05, 0.5], moss);
    poly(ctx, [-0.3, -0.02, 0.3, -0.02, 0.25, -0.2, -0.25, -0.22], '#3a2a18');
  });
  if (!lost.head) at(ctx, r.head, r.aTorso, () => {
    // Lille hoved med stødtænder og mos-hår.
    ctx.beginPath();
    ctx.ellipse(0.03, -0.04, 0.15, 0.13, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
    poly(ctx, [-0.14, 0.05, 0.12, 0.12, 0.05, 0.02, -0.12, -0.02], moss);
    poly(ctx, [0.1, -0.12, 0.14, -0.12, 0.17, -0.02], BONE);
    poly(ctx, [0.02, -0.12, 0.06, -0.12, 0.08, -0.03], BONE);
    eyes(ctx, 0.09, -0.01, pal.eyes, 0.025);
  });
  if (!lost.legL) bonyLimb(ctx, r.hip, r.kneeN, r.footN, 0.14, skin);
  if (!lost.swordArm) {
    // Køllen: en tyk, knudret rod.
    at(ctx, r.hand, Math.PI - r.aSword, () => {
      poly(ctx, [-0.05, -0.15, 0.05, -0.15, 0.1, 0.9, 0.0, 1.05, -0.12, 0.92], '#4a3020');
      for (const [x, y] of [[0.05, 0.6], [-0.06, 0.78], [0.04, 0.9]]) joint(ctx, { x, y }, 0.04, '#5a3a24');
    });
    bonyLimb(ctx, r.shS, r.elS, r.hand, 0.12, skin);
    joint(ctx, r.hand, 0.09, skin);
  }
}

// ---------- Ravnemand: kappe, fuglehoved og spyd ----------
function drawRavnemand(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette, lost: Record<Part, boolean>, lineW: number): void {
  setup(ctx, lineW);
  const robe = pal.cloth, dark = '#121018';
  if (!lost.legR) bonyLimb(ctx, r.hip, r.kneeF, r.footF, 0.045, dark);
  if (!lost.offArm) bonyLimb(ctx, r.shH, r.elH, r.handH, 0.05, robe);
  at(ctx, r.hip, r.aTorso, () => {
    // Lang, flagrende kappe med fjer langs kanten.
    poly(ctx, [-0.2, 0.62, 0.17, 0.62, 0.22, 0.0, 0.26, -0.45, 0.1, -0.38, 0.0, -0.5, -0.12, -0.38, -0.26, -0.48, -0.24, 0.0], robe);
    for (let i = 0; i < 5; i++) line(ctx, [-0.2 + i * 0.1, -0.35, -0.18 + i * 0.1, -0.48], '#3a3850', 0.02);
    // Fjerkrave
    poly(ctx, [-0.2, 0.58, 0.2, 0.58, 0.14, 0.72, 0.0, 0.66, -0.14, 0.72], '#26242e');
  });
  if (!lost.head) at(ctx, r.head, r.aTorso, () => {
    // Ravnehoved med langt næb.
    ctx.beginPath();
    ctx.ellipse(-0.02, 0.0, 0.15, 0.14, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1a22';
    ctx.fill();
    ctx.stroke();
    poly(ctx, [0.1, 0.04, 0.42, -0.04, 0.1, -0.06], '#3a3644');
    line(ctx, [0.12, -0.01, 0.38, -0.04], '#55506a', 0.012);
    poly(ctx, [-0.14, 0.08, -0.3, 0.16, -0.12, 0.0], '#1c1a22');
    eyes(ctx, 0.05, 0.03, pal.eyes, 0.022);
  });
  if (!lost.legL) bonyLimb(ctx, r.hip, r.kneeN, r.footN, 0.05, dark);
  if (!lost.swordArm) {
    // Spyddet: langt skaft, også bag hånden, og en jernspids.
    at(ctx, r.hand, Math.PI - r.aSword, () => {
      poly(ctx, [-0.018, -0.7, 0.018, -0.7, 0.018, 1.45, -0.018, 1.45], '#4a3420');
      poly(ctx, [-0.05, 1.4, 0.05, 1.4, 0.0, 1.72], '#cfd3da');
      poly(ctx, [-0.06, 1.38, 0.06, 1.38, 0.06, 1.42, -0.06, 1.42], '#6a6070');
    });
    bonyLimb(ctx, r.shS, r.elS, r.hand, 0.055, robe);
    joint(ctx, r.hand, 0.045, dark);
  }
}

// ---------- Knoglehund: skeletulv på fire ben ----------
function drawHund(ctx: CanvasRenderingContext2D, r: Rig, pal: Palette, lineW: number, time: number): void {
  setup(ctx, lineW * 0.9);
  // Hunden bruger skelettets hofte/fødder som rytme. Ligger den ned (død), vælter den.
  const dead = r.hip.y < 0.45;
  ctx.save();
  if (dead) {
    ctx.translate(0, 0.15);
    ctx.rotate(Math.PI / 2 * 0.95);
  }
  const lunge = Math.max(0, Math.min(0.5, (r.hand.x - 0.35) * 0.8));
  const step = (r.footN.x - r.footF.x) * 0.5;
  const bodyY = 0.55 + Math.sin(time * 6) * 0.01;
  const bone = pal.skin;
  // Ben: forben og bagben, to af hver (bageste lidt mørkere).
  const leg = (x: number, swing: number, col: string) => {
    const hip = { x, y: bodyY }, knee = { x: x + swing * 0.3 + 0.04, y: bodyY - 0.28 }, foot = { x: x + swing * 0.55, y: 0.0 };
    line(ctx, [hip.x, hip.y, knee.x, knee.y, foot.x, foot.y], OUT, 0.075);
    line(ctx, [hip.x, hip.y, knee.x, knee.y, foot.x, foot.y], col, 0.045);
  };
  const far = shadeOf(bone, 0.7);
  leg(-0.38, -step, far);
  leg(0.32 + lunge, step, far);
  // Halen
  line(ctx, [-0.48, bodyY + 0.02, -0.7, bodyY + 0.12, -0.85, bodyY + 0.05], OUT, 0.06);
  line(ctx, [-0.48, bodyY + 0.02, -0.7, bodyY + 0.12, -0.85, bodyY + 0.05], bone, 0.03);
  // Rygrad og ribben
  line(ctx, [-0.5, bodyY + 0.05, 0.0, bodyY + 0.12, 0.42 + lunge, bodyY + 0.1], OUT, 0.08);
  line(ctx, [-0.5, bodyY + 0.05, 0.0, bodyY + 0.12, 0.42 + lunge, bodyY + 0.1], bone, 0.05);
  for (let i = 0; i < 5; i++) {
    const x = -0.2 + i * 0.1 + lunge * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, bodyY + 0.1);
    ctx.quadraticCurveTo(x + 0.08, bodyY - 0.08, x + 0.02, bodyY - 0.16);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.05;
    ctx.stroke();
    ctx.strokeStyle = bone;
    ctx.lineWidth = 0.028;
    ctx.stroke();
  }
  ctx.strokeStyle = OUT;
  ctx.lineWidth = lineW * 0.9;
  joint(ctx, { x: -0.45, y: bodyY }, 0.09, bone); // bækken
  leg(-0.32, step, bone);
  leg(0.38 + lunge, -step, bone);
  // Kranie med snude, tænder og glødende øje.
  const hx = 0.52 + lunge, hy = bodyY + 0.18;
  poly(ctx, [hx - 0.08, hy + 0.1, hx + 0.12, hy + 0.08, hx + 0.36, hy - 0.02, hx + 0.36, hy - 0.08, hx + 0.08, hy - 0.08, hx - 0.06, hy - 0.04], bone);
  const jaw = lunge > 0.05 ? 0.1 : 0.03;
  poly(ctx, [hx + 0.04, hy - 0.08, hx + 0.3, hy - 0.1 - jaw, hx + 0.28, hy - 0.16 - jaw, hx + 0.04, hy - 0.14], shadeOf(bone, 0.85));
  for (let i = 0; i < 4; i++) poly(ctx, [hx + 0.12 + i * 0.05, hy - 0.08, hx + 0.14 + i * 0.05, hy - 0.08, hx + 0.13 + i * 0.05, hy - 0.12], '#fff', false);
  poly(ctx, [hx - 0.02, hy + 0.08, hx + 0.02, hy + 0.22, hx + 0.08, hy + 0.08], bone);
  eyes(ctx, hx + 0.1, hy + 0.02, pal.eyes, 0.028);
  ctx.restore();
}

function shadeOf(rgb: string, k: number): string {
  const m = rgb.match(/\d+/g);
  if (!m) return rgb;
  const [r, g, b] = m.map(Number);
  return `rgb(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0})`;
}
