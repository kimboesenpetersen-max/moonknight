// Fejlsøgning: ?poser viser ridderen i alle kampstillinger side om side.
import { AI_KNIGHT, KNIGHTS } from '../data/knights';
import type { Part } from '../combat/fighter';
import { drawKnight, palette, solve, targetPose, type PoseInput } from '../render/knight2d';

const none: Record<Part, boolean> = { head: false, torso: false, swordArm: false, offArm: false, legL: false, legR: false };

export function runPoser(canvas: HTMLCanvasElement): void {
  const W = innerWidth, H = innerHeight, dpr = 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2a161c';
  ctx.fillRect(0, 0, W, H);
  const base: PoseInput = { state: 'ready', attackKind: null, attackHeight: 0, progress: 0, blocking: false, height: 0, walkPhase: 0, walk: 0, exhausted: false, lost: none, time: 0 };
  const poses: [string, Partial<PoseInput>][] = [
    ['garde', {}], ['garde høj', { height: 1 }], ['garde lav', { height: -1 }], ['blok', { blocking: true }], ['undvig', { state: 'dodge', progress: 0.5 }], ['går', { walk: 1, walkPhase: 1.3 }],
    ['højt optræk', { state: 'windup', attackKind: 'hug', attackHeight: 1, progress: 1 }], ['højt hug', { state: 'strike', attackKind: 'hug', attackHeight: 1, progress: 1 }],
    ['mellem optræk', { state: 'windup', attackKind: 'hug', attackHeight: 0, progress: 1 }], ['mellemhug', { state: 'strike', attackKind: 'hug', attackHeight: 0, progress: 1 }],
    ['udfald', { state: 'strike', attackKind: 'lunge', attackHeight: -1, progress: 1 }], ['bagudstik', { state: 'strike', attackKind: 'backstab', progress: 1 }],
    ['kniv optræk', { state: 'windup', attackKind: 'knife', progress: 1 }], ['opad stik', { state: 'strike', attackKind: 'stik', attackHeight: 1, progress: 1 }],
    ['vakler', { state: 'stagger' }], ['på knæ', { state: 'down', lost: { ...none, swordArm: true } }], ['ben af', { state: 'down', lost: { ...none, legL: true } }], ['død', { state: 'dead' }],
  ];
  if (new URLSearchParams(location.search).has('big')) {
    // Stort portræt af alle fem riddere.
    const all = [...KNIGHTS, AI_KNIGHT], cw2 = W / all.length, s2 = H / 2.6;
    all.forEach((def, i) => {
      const pose = { ...base, time: i };
      ctx.setTransform(dpr * s2, 0, 0, -dpr * s2, dpr * (i * cw2 + cw2 * 0.4), dpr * H * 0.95);
      drawKnight(ctx, solve(targetPose(pose), true), palette(def), pose.lost, 0.018);
    });
    (window as unknown as { __poserReady: boolean }).__poserReady = true;
    return;
  }
  const cols = 6, rows = Math.ceil(poses.length / cols), cw = W / cols, ch = H / rows, s = ch / 2.9;
  poses.forEach(([label, p], i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const pose = { ...base, ...p };
    const r = solve(targetPose(pose), !['stagger', 'down', 'dead'].includes(pose.state) && pose.attackKind !== 'knife');
    ctx.setTransform(dpr * s, 0, 0, -dpr * s, dpr * (col * cw + cw * 0.4), dpr * (row * ch + ch * 0.88));
    drawKnight(ctx, r, palette(KNIGHTS[i % 4]), pose.lost, 0.022);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.font = '14px sans-serif';
    ctx.fillText(label, col * cw + 8, row * ch + 18);
  });
  (window as unknown as { __poserReady: boolean }).__poserReady = true;
}
