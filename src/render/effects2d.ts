// Blod, pletter, gnister, støv og afhuggede lemmer. Alt i verdenskoordinater (meter):
// x til siden, y op, z i dybden. Faste grænser, så intet hober sig op.
import type { Part } from '../combat/fighter';
import { makeRng } from '../core/rng';
import { drawLimb, type Palette } from './knight2d';
import type { Stage } from './stage';

const rnd = makeRng(99);

interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number }
interface Stain { x: number; z: number; r: number; a: number; c: number }
interface Spark { x: number; y: number; z: number; vx: number; vy: number; life: number; max: number }
interface Dust { x: number; y: number; z: number; vx: number; vy: number; life: number }
interface Limb {
  part: Exclude<Part, 'torso'>;
  pal: Palette;
  x: number; y: number; z: number;
  vx: number; vy: number;
  a: number; va: number;
  dir: 1 | -1;
  rest: boolean;
  bleed: number;
}
interface Spurt { anchor: () => { x: number; y: number; z: number; dir: 1 | -1 } | null; left: number; acc: number; up: number }

const STAIN_COLORS = ['#4a0606', '#5c0808', '#3a0303'];

export class Effects {
  drops: Drop[] = [];
  stains: Stain[] = [];
  sparks: Spark[] = [];
  dust: Dust[] = [];
  limbs: Limb[] = [];
  spurts: Spurt[] = [];

  bleed(x: number, y: number, z: number, dirX: number, n: number, force = 1): void {
    for (let i = 0; i < n; i++) {
      if (this.drops.length > 700) this.drops.shift();
      const s = force * (0.8 + rnd() * 2.4);
      this.drops.push({ x, y, z, vx: dirX * s + (rnd() - 0.5) * 2, vy: 0.6 + rnd() * 3.2 * force, vz: (rnd() - 0.5) * 1.4, s: 0.02 + rnd() * 0.035 });
    }
  }

  spurt(anchor: Spurt['anchor'], seconds: number, up = 1): void {
    this.spurts.push({ anchor, left: seconds, acc: 0, up });
  }

  sparksAt(x: number, y: number, z: number, n: number, big: boolean): void {
    for (let i = 0; i < n; i++) {
      const sp = big ? 7 : 4.5;
      const life = 0.2 + rnd() * (big ? 0.35 : 0.2);
      this.sparks.push({ x, y, z, vx: (rnd() - 0.5) * sp, vy: rnd() * sp * 0.9, life, max: life });
    }
    if (this.sparks.length > 200) this.sparks.splice(0, this.sparks.length - 200);
  }

  puff(x: number, z: number, n: number, strength = 1): void {
    for (let i = 0; i < n; i++) {
      this.dust.push({ x: x + (rnd() - 0.5) * 0.3, y: 0.05, z, vx: (rnd() - 0.5) * strength * 1.2, vy: 0.2 + rnd() * 0.4 * strength, life: 0.5 + rnd() * 0.4 });
    }
    if (this.dust.length > 160) this.dust.splice(0, this.dust.length - 160);
  }

  sever(part: Exclude<Part, 'torso'>, pal: Palette, x: number, y: number, z: number, dirX: number, dir: 1 | -1): void {
    this.limbs.push({
      part, pal, x, y, z, dir,
      vx: dirX * (2 + rnd() * 1.5),
      vy: part === 'head' ? 4.5 + rnd() * 1.5 : 3 + rnd() * 1.5,
      a: 0, va: (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 8),
      rest: false, bleed: 2.5,
    });
  }

  private stain(x: number, z: number, r: number): void {
    if (this.stains.length > 600) this.stains.shift();
    this.stains.push({ x, z, r, a: rnd() * 3, c: Math.floor(rnd() * 3) });
  }

  update(dt: number): void {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.vy -= 14 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y <= 0) {
        this.stain(d.x, d.z, d.s * (1.5 + rnd() * 2.5));
        this.drops.splice(i, 1);
      }
    }
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i];
      s.left -= dt;
      const a = s.anchor();
      if (s.left <= 0 || !a) { this.spurts.splice(i, 1); continue; }
      s.acc += dt * 55 * Math.min(1, s.left);
      const n = Math.floor(s.acc);
      if (n > 0) {
        s.acc -= n;
        const pulse = 0.5 + 0.7 * Math.max(0, Math.sin(s.left * 9));
        for (let k = 0; k < n; k++) {
          this.drops.push({ x: a.x, y: a.y, z: a.z, vx: -a.dir * (0.3 + rnd()) * pulse + (rnd() - 0.5), vy: s.up * (1.5 + rnd() * 2.5) * pulse, vz: (rnd() - 0.5) * 0.8, s: 0.02 + rnd() * 0.03 });
        }
      }
    }
    for (const l of this.limbs) {
      if (l.rest) continue;
      l.vy -= 14 * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.a += l.va * dt;
      if (l.bleed > 0) {
        l.bleed -= dt;
        if (rnd() < 0.5) this.drops.push({ x: l.x, y: l.y, z: l.z, vx: -l.vx * 0.1, vy: 0, vz: 0, s: 0.025 });
      }
      const floor = l.part === 'head' ? 0.17 : 0.08;
      if (l.y < floor) {
        l.y = floor;
        this.stain(l.x, l.z, 0.12 + rnd() * 0.1);
        if (Math.abs(l.vy) < 1.3) {
          l.rest = true;
          // Læg den ned på jorden.
          l.a = Math.round(l.a / Math.PI) * Math.PI + Math.PI / 2 + (rnd() - 0.5) * 0.3;
        } else {
          l.vy = -l.vy * 0.35;
          l.vx *= 0.55;
          l.va *= 0.5;
        }
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.vy -= 9 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life -= dt;
      if (d.life <= 0) { this.dust.splice(i, 1); continue; }
      d.vx *= 1 - 3 * dt;
      d.vy -= 0.3 * dt;
      d.x += d.vx * dt;
      d.y = Math.max(0.02, d.y + d.vy * dt);
    }
  }

  /** Pletter på gulvet (tegnes før ridderne). */
  drawGround(st: Stage): void {
    const { ctx } = st;
    st.screen();
    for (const s of this.stains) {
      const k = st.scaleAt(s.z);
      ctx.fillStyle = STAIN_COLORS[s.c];
      ctx.beginPath();
      ctx.ellipse(st.sx(s.x, s.z), st.sy(0, s.z), s.r * k, s.r * k * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Afhuggede lemmer på jorden og i luften (sorteres med ridderne efter dybde). */
  limbDrawables(): { z: number; draw: (st: Stage) => void }[] {
    return this.limbs.map((l) => ({
      z: l.z,
      draw: (st: Stage) => {
        const { ctx } = st;
        const k = st.scaleAt(l.z);
        // Skygge
        st.screen();
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(st.sx(l.x, l.z), st.sy(0, l.z), 0.25 * k, 0.07 * k, 0, 0, Math.PI * 2);
        ctx.fill();
        st.enter(l.x, l.z, l.dir);
        ctx.translate(0, l.y);
        ctx.rotate(l.a);
        drawLimb(ctx, l.part, l.pal, 0.022);
      },
    }));
  }

  /** Blod i luften, gnister og støv (tegnes oven på ridderne). */
  drawAir(st: Stage): void {
    const { ctx } = st;
    st.screen();
    ctx.fillStyle = 'rgba(120,90,70,0.35)';
    for (const d of this.dust) {
      const k = st.scaleAt(d.z), r = (0.05 + (1 - d.life) * 0.15) * k;
      ctx.globalAlpha = Math.min(1, d.life * 1.5) * 0.6;
      ctx.beginPath();
      ctx.arc(st.sx(d.x, d.z), st.sy(d.y, d.z), r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#9a0808';
    for (const d of this.drops) {
      const k = st.scaleAt(d.z), r = Math.max(1.2, d.s * k);
      ctx.fillRect(st.sx(d.x, d.z) - r / 2, st.sy(d.y, d.z) - r / 2, r, r * 1.3);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const s of this.sparks) {
      const x = st.sx(s.x, s.z), y = st.sy(s.y, s.z);
      ctx.moveTo(x, y);
      ctx.lineTo(x - s.vx * 0.025 * st.cam.scale * 0.1, y + s.vy * 0.025 * st.cam.scale * 0.1);
    }
    ctx.stroke();
    ctx.restore();
  }

  clear(keepStains = 0.3): void {
    this.drops = [];
    this.sparks = [];
    this.limbs = [];
    this.spurts = [];
    this.dust = [];
    this.stains = this.stains.filter(() => rnd() < keepStains);
  }
}

/** Lysende spor efter sværdspidsen under et hug (i verdenskoordinater). */
export class Trail {
  private pts: { tx: number; ty: number; bx: number; by: number; age: number }[] = [];

  update(active: boolean, tx: number, ty: number, bx: number, by: number, dt: number): void {
    for (const p of this.pts) p.age += dt;
    if (active) this.pts.unshift({ tx, ty, bx, by, age: 0 });
    while (this.pts.length > 16 || (this.pts.length && this.pts[this.pts.length - 1].age > 0.13)) this.pts.pop();
  }

  draw(st: Stage, z: number, color: string): void {
    if (this.pts.length < 2) return;
    const { ctx } = st;
    st.screen();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1];
      const alpha = Math.max(0, 1 - a.age / 0.13) * (1 - i / this.pts.length) * 0.28;
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(st.sx(a.tx, z), st.sy(a.ty, z));
      ctx.lineTo(st.sx(b.tx, z), st.sy(b.ty, z));
      ctx.lineTo(st.sx(b.bx, z), st.sy(b.by, z));
      ctx.lineTo(st.sx(a.bx, z), st.sy(a.by, z));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  clear(): void {
    this.pts = [];
  }
}
