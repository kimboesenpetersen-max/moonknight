// Kamppladsen set fra siden: himmel med Blodmånen, lag af bjerge, ruiner og døde træer,
// og et gulv med dybde (z), som ridderne kan gå op og ned på.
import { makeRng } from '../core/rng';

export interface Cam {
  x: number;
  /** Pixels pr. meter ved z = 0. */
  scale: number;
  shakeX: number;
  shakeY: number;
}

interface Shape {
  pts: number[];
}

export class Stage {
  readonly ctx: CanvasRenderingContext2D;
  w = 1;
  h = 1;
  dpr = 1;
  cam: Cam = { x: 0, scale: 100, shakeX: 0, shakeY: 0 };
  private sky: HTMLCanvasElement | null = null;
  private far: Shape[] = [];
  private mid: { kind: 'tree' | 'pillar' | 'arch'; x: number; s: number; seed: number }[] = [];
  private stubble: { x: number; z: number; h: number; lean: number }[] = [];
  private front: { x: number; s: number; seed: number }[] = [];
  private embers: { x: number; y: number; v: number; ph: number }[] = [];

  constructor(private canvas: HTMLCanvasElement, seed = 7) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D virker ikke');
    this.ctx = ctx;
    const rnd = makeRng(seed);
    // Fjerne bjerge (parallakse 0.15).
    for (let k = 0; k < 2; k++) {
      const pts: number[] = [];
      for (let x = -60; x <= 60; x += 2.5) pts.push(x, 3 + k * -1.2 + rnd() * (4 - k) + Math.sin(x * 0.13 + k) * 2);
      this.far.push({ pts });
    }
    // Ruiner og døde træer i mellemgrunden (parallakse 0.45).
    for (let i = 0; i < 26; i++) {
      const r = rnd();
      this.mid.push({ kind: r < 0.55 ? 'tree' : r < 0.85 ? 'pillar' : 'arch', x: -40 + i * 3.1 + rnd() * 2, s: 0.7 + rnd() * 0.8, seed: Math.floor(rnd() * 1e6) });
    }
    for (let i = 0; i < 260; i++) this.stubble.push({ x: -22 + rnd() * 44, z: -4.5 + rnd() * 9, h: 0.08 + rnd() * 0.22, lean: (rnd() - 0.5) * 0.6 });
    for (let i = 0; i < 14; i++) this.front.push({ x: -30 + i * 4.6 + rnd() * 2, s: 0.6 + rnd() * 0.9, seed: Math.floor(rnd() * 1e6) });
    for (let i = 0; i < 70; i++) this.embers.push({ x: rnd(), y: rnd(), v: 0.02 + rnd() * 0.05, ph: rnd() * 6 });
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || innerHeight);
    // Begræns opløsningen på store skærme (4K-tv), så billedraten holder.
    const budget = Math.sqrt(3_000_000 / (w * h));
    this.dpr = Math.max(0.5, Math.min(devicePixelRatio || 1, 2, budget));
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.w = w;
    this.h = h;
    this.sky = null;
  }

  /** Jordlinjen (z = 0) på skærmen. */
  get groundY(): number {
    return this.h * 0.7;
  }

  /** Hvor meget en meter dybde flytter på skærmen (lodret). */
  get depthY(): number {
    return this.cam.scale * 0.42;
  }

  /** Skala ved dybde z: tættere på (større z) = lidt større. */
  scaleAt(z: number): number {
    return this.cam.scale * (1 + z * 0.06);
  }

  sx(x: number, z = 0): number {
    return this.w / 2 + (x - this.cam.x) * this.scaleAt(z) + this.cam.shakeX;
  }

  sy(y: number, z = 0): number {
    return this.groundY + z * this.depthY - y * this.scaleAt(z) + this.cam.shakeY;
  }

  /** Sætter ctx op, så man tegner i meter (y op) ved en given position på gulvet. */
  enter(x: number, z: number, dir: 1 | -1): void {
    const s = this.scaleAt(z);
    this.ctx.setTransform(this.dpr * s * dir, 0, 0, -this.dpr * s, this.dpr * this.sx(x, z), this.dpr * this.sy(0, z));
  }

  screen(): void {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private buildSky(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = Math.round(this.w * this.dpr);
    c.height = Math.round(this.h * this.dpr);
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    const grad = g.createLinearGradient(0, 0, 0, this.groundY);
    grad.addColorStop(0, '#08040a');
    grad.addColorStop(0.55, '#1c0a12');
    grad.addColorStop(1, '#3a1216');
    g.fillStyle = grad;
    g.fillRect(0, 0, this.w, this.h);
    const rnd = makeRng(3);
    g.fillStyle = '#d9c9b0';
    for (let i = 0; i < 160; i++) {
      const x = rnd() * this.w, y = rnd() * this.groundY * 0.7, s = rnd() < 0.1 ? 1.6 : 0.9;
      g.globalAlpha = 0.3 + rnd() * 0.6;
      g.fillRect(x, y, s, s);
    }
    g.globalAlpha = 1;
    // Blodmånen
    const mx = this.w * 0.72, my = this.groundY * 0.3, mr = Math.min(this.w, this.h) * 0.13;
    const halo = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3);
    halo.addColorStop(0, 'rgba(255,70,40,0.35)');
    halo.addColorStop(1, 'rgba(255,40,20,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, this.w, this.h);
    const mg = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    mg.addColorStop(0, '#e2492c');
    mg.addColorStop(1, '#9a1f14');
    g.fillStyle = mg;
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(80,10,8,0.35)';
    for (const [dx, dy, r] of [[-0.3, -0.1, 0.22], [0.25, 0.2, 0.16], [0.1, -0.35, 0.1], [-0.1, 0.35, 0.12]]) {
      g.beginPath();
      g.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  /** Alt bag ridderne: himmel, bjerge, ruiner og gulv. */
  drawBack(time: number, halfWidth: number, halfDepth: number): void {
    const { ctx } = this;
    if (!this.sky) this.sky = this.buildSky();
    this.screen();
    ctx.drawImage(this.sky, 0, 0, this.w, this.h);
    const s = this.cam.scale;

    // Bjerge (langt væk)
    const far = ['#200d16', '#170a10'];
    this.far.forEach((sh, k) => {
      const par = 0.12 + k * 0.08;
      ctx.fillStyle = far[k];
      ctx.beginPath();
      ctx.moveTo(0, this.groundY);
      for (let i = 0; i < sh.pts.length; i += 2) {
        ctx.lineTo(this.w / 2 + (sh.pts[i] - this.cam.x * par) * s * 0.45, this.groundY - 40 - sh.pts[i + 1] * s * 0.25);
      }
      ctx.lineTo(this.w, this.groundY);
      ctx.closePath();
      ctx.fill();
    });

    // Mellemgrund: ruiner og døde træer som silhuetter.
    const midPar = 0.45, midS = s * 0.6, base = this.groundY - halfDepth * this.depthY - 4;
    ctx.fillStyle = '#110709';
    for (const m of this.mid) {
      const x = this.w / 2 + (m.x - this.cam.x * midPar) * midS;
      if (x < -200 || x > this.w + 200) continue;
      const k = m.s * midS;
      const rnd = makeRng(m.seed);
      if (m.kind === 'tree') {
        ctx.beginPath();
        ctx.moveTo(x - 0.12 * k, base);
        ctx.lineTo(x - 0.05 * k, base - 3.2 * k);
        ctx.lineTo(x + 0.05 * k, base - 3.4 * k);
        ctx.lineTo(x + 0.14 * k, base);
        ctx.fill();
        ctx.lineWidth = 0.06 * k;
        ctx.strokeStyle = '#110709';
        for (let i = 0; i < 5; i++) {
          const y0 = base - (1.6 + i * 0.35) * k, dir = rnd() < 0.5 ? -1 : 1, len = (0.6 + rnd() * 0.9) * k;
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.lineTo(x + dir * len, y0 - len * (0.4 + rnd() * 0.6));
          ctx.lineTo(x + dir * len * 1.3, y0 - len * 0.8 - rnd() * 0.3 * k);
          ctx.stroke();
        }
      } else if (m.kind === 'pillar') {
        const h = (1.6 + rnd() * 2.2) * k;
        ctx.fillRect(x - 0.3 * k, base - h, 0.6 * k, h);
        ctx.beginPath();
        ctx.moveTo(x - 0.3 * k, base - h);
        ctx.lineTo(x - 0.1 * k, base - h - 0.4 * k);
        ctx.lineTo(x + 0.3 * k, base - h + 0.1 * k);
        ctx.fill();
      } else {
        ctx.fillRect(x - 1.4 * k, base - 3 * k, 0.45 * k, 3 * k);
        ctx.fillRect(x + 0.95 * k, base - 2.2 * k, 0.45 * k, 2.2 * k);
        ctx.beginPath();
        ctx.arc(x, base - 3 * k, 1.4 * k, Math.PI, Math.PI * 1.55);
        ctx.lineTo(x - 0.55 * k, base - 3 * k);
        ctx.arc(x, base - 3 * k, 0.95 * k, Math.PI * 1.45, Math.PI, true);
        ctx.fill();
      }
    }

    // Tåge ved horisonten
    const fogY = base;
    const fog = ctx.createLinearGradient(0, fogY - 80, 0, fogY + 30);
    fog.addColorStop(0, 'rgba(60,20,28,0)');
    fog.addColorStop(1, 'rgba(60,20,28,0.55)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, fogY - 80, this.w, 110);

    // Gulvet: fra den bageste kant til forkanten.
    const zBack = -halfDepth - 0.6, zFront = halfDepth + 1.2;
    const gTop = this.sy(0, zBack), gBot = this.sy(0, zFront);
    const gg = ctx.createLinearGradient(0, gTop, 0, Math.max(gBot, this.h));
    gg.addColorStop(0, '#2a1710');
    gg.addColorStop(0.5, '#3a2216');
    gg.addColorStop(1, '#1e110b');
    ctx.fillStyle = gg;
    ctx.fillRect(0, gTop, this.w, this.h - gTop);
    // Trampet kampplads
    ctx.fillStyle = 'rgba(70,40,26,0.55)';
    ctx.beginPath();
    ctx.moveTo(this.sx(-halfWidth, -halfDepth), this.sy(0, -halfDepth));
    ctx.lineTo(this.sx(halfWidth, -halfDepth), this.sy(0, -halfDepth));
    ctx.lineTo(this.sx(halfWidth, halfDepth), this.sy(0, halfDepth));
    ctx.lineTo(this.sx(-halfWidth, halfDepth), this.sy(0, halfDepth));
    ctx.closePath();
    ctx.fill();
    // Brændte strå
    ctx.strokeStyle = '#5a4320';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const st of this.stubble) {
      if (Math.abs(st.x) < halfWidth && Math.abs(st.z) < halfDepth && st.h > 0.15) continue;
      const x = this.sx(st.x, st.z), y = this.sy(0, st.z);
      if (x < -10 || x > this.w + 10) continue;
      const hh = st.h * this.scaleAt(st.z);
      ctx.moveTo(x, y);
      ctx.lineTo(x + st.lean * hh, y - hh);
    }
    ctx.stroke();

    // Kantsten, der markerer kamppladsen.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const z = -halfDepth + (i + 0.5) * (halfDepth * 2) / 4;
        this.stone(side * (halfWidth + 0.35), z, 0.35 + ((i * 7) % 3) * 0.08);
      }
    }
    // Gløder, der stiger op.
    ctx.fillStyle = '#ff7a30';
    for (const e of this.embers) {
      const y = (1 - ((e.y + time * e.v) % 1)) * this.groundY * 1.1;
      const x = ((e.x * this.w * 1.3 - this.cam.x * 6 + Math.sin(time + e.ph) * 12) % (this.w * 1.3) + this.w * 1.3) % (this.w * 1.3) - this.w * 0.15;
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(time * 3 + e.ph);
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  /** En sten på gulvet. */
  stone(x: number, z: number, r: number): void {
    const { ctx } = this;
    const cx = this.sx(x, z), cy = this.sy(0, z), k = this.scaleAt(z);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * k * 1.1, r * k * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3438';
    ctx.strokeStyle = '#0c0709';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - r * k, cy);
    ctx.lineTo(cx - r * k * 0.7, cy - r * k * 0.9);
    ctx.lineTo(cx + r * k * 0.2, cy - r * k * 1.1);
    ctx.lineTo(cx + r * k * 0.9, cy - r * k * 0.5);
    ctx.lineTo(cx + r * k, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  /** Silhuetter helt forrest (foran ridderne). */
  drawFront(): void {
    const { ctx } = this;
    this.screen();
    const par = 1.35, s = this.cam.scale * 1.25, base = this.h + 6;
    ctx.fillStyle = '#080406';
    for (const f of this.front) {
      const x = this.w / 2 + (f.x - this.cam.x * par) * s;
      if (x < -150 || x > this.w + 150) continue;
      const rnd = makeRng(f.seed);
      ctx.beginPath();
      ctx.moveTo(x - 0.8 * f.s * s, base);
      for (let i = 0; i < 7; i++) {
        const bx = x + (-0.7 + i * 0.22) * f.s * s;
        ctx.lineTo(bx + (rnd() - 0.5) * 0.15 * s, base - (0.25 + rnd() * 0.45) * f.s * s);
        ctx.lineTo(bx + 0.11 * f.s * s, base - 0.08 * f.s * s);
      }
      ctx.lineTo(x + 0.8 * f.s * s, base);
      ctx.fill();
    }
    // Mørk vignet
    const v = ctx.createRadialGradient(this.w / 2, this.h * 0.55, Math.min(this.w, this.h) * 0.35, this.w / 2, this.h * 0.55, Math.max(this.w, this.h) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
