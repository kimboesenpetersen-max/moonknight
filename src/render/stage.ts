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

export type ThemeName = 'field' | 'forest' | 'swamp' | 'bones' | 'ruin' | 'cave' | 'altar' | 'dal';

type MidKind = 'tree' | 'oak' | 'pillar' | 'arch' | 'spire' | 'stone' | 'reeds';

interface Theme {
  sky: [string, string, string];
  moon: 'red' | 'pale' | null;
  far: [string, string];
  farShape: 'hills' | 'jagged' | 'dunes' | 'none';
  mid: [MidKind, number][];
  midColor: string;
  leaf: string;
  ground: [string, string, string];
  tuft: string;
  fog: string;
  puddles: boolean;
  cave: boolean;
  ember: string;
}

/** Kamppladsens udseende efter hvor kampen er (tegnefilmsagtigt og dystert). */
export const THEMES: Record<ThemeName, Theme> = {
  field: { sky: ['#08040a', '#1c0a12', '#3a1216'], moon: 'red', far: ['#200d16', '#170a10'], farShape: 'hills', mid: [['tree', 5], ['pillar', 3], ['arch', 1]], midColor: '#110709', leaf: '', ground: ['#2a1710', '#3a2216', '#1e110b'], tuft: '#5a4320', fog: '60,20,28', puddles: false, cave: false, ember: '#ff7a30' },
  forest: { sky: ['#050a0a', '#0d1a16', '#1a2a20'], moon: 'pale', far: ['#0f1a14', '#0a140f'], farShape: 'hills', mid: [['oak', 6], ['tree', 2]], midColor: '#1a120c', leaf: '#16301a', ground: ['#1a2414', '#24301a', '#101a0c'], tuft: '#3a5a2a', fog: '20,40,30', puddles: false, cave: false, ember: '#b0ff70' },
  swamp: { sky: ['#0a0d0c', '#1a2420', '#2a3430'], moon: 'pale', far: ['#18221e', '#121a16'], farShape: 'hills', mid: [['tree', 4], ['reeds', 4], ['oak', 1]], midColor: '#121612', leaf: '#1e2e1e', ground: ['#1e2a20', '#26342a', '#141e16'], tuft: '#5a6a3a', fog: '60,80,70', puddles: true, cave: false, ember: '#a0ffa0' },
  bones: { sky: ['#0c0810', '#2a1a2a', '#5a2e2a'], moon: 'pale', far: ['#2e1e2e', '#221622'], farShape: 'jagged', mid: [['spire', 5], ['tree', 1]], midColor: '#1e1418', leaf: '', ground: ['#4a3a30', '#5a4636', '#2e2420'], tuft: '#7a6a58', fog: '90,60,60', puddles: false, cave: false, ember: '#ffb070' },
  ruin: { sky: ['#140806', '#4a1c10', '#8a3a1a'], moon: 'red', far: ['#3a1c10', '#2a140c'], farShape: 'dunes', mid: [['pillar', 4], ['arch', 3], ['tree', 1]], midColor: '#1e100a', leaf: '', ground: ['#6a3e22', '#7a4a2a', '#3a2214'], tuft: '#8a6a3a', fog: '120,60,30', puddles: false, cave: false, ember: '#ff9a40' },
  cave: { sky: ['#050304', '#0c0808', '#140c0c'], moon: null, far: ['#1a1212', '#120c0c'], farShape: 'none', mid: [['spire', 4], ['pillar', 2]], midColor: '#0c0808', leaf: '', ground: ['#2a1e18', '#33251c', '#170f0c'], tuft: '#4a3a30', fog: '40,20,20', puddles: false, cave: true, ember: '#ff7a30' },
  altar: { sky: ['#0a0204', '#3a0608', '#7a1010'], moon: 'red', far: ['#2a0a0c', '#1a0608'], farShape: 'hills', mid: [['stone', 6], ['arch', 2]], midColor: '#140a0c', leaf: '', ground: ['#2a1a1a', '#3a2222', '#1a0e0e'], tuft: '#5a3a3a', fog: '120,20,20', puddles: false, cave: false, ember: '#ff4020' },
  dal: { sky: ['#06060c', '#141428', '#2a2a40'], moon: 'pale', far: ['#1a1a28', '#12121e'], farShape: 'hills', mid: [['stone', 2], ['oak', 2], ['tree', 2]], midColor: '#100c12', leaf: '#1a2420', ground: ['#202a20', '#2a362a', '#141a14'], tuft: '#4a5a3a', fog: '60,60,90', puddles: false, cave: false, ember: '#c0c0ff' },
};

export class Stage {
  readonly ctx: CanvasRenderingContext2D;
  w = 1;
  h = 1;
  dpr = 1;
  cam: Cam = { x: 0, scale: 100, shakeX: 0, shakeY: 0 };
  private sky: HTMLCanvasElement | null = null;
  private far: Shape[] = [];
  private mid: { kind: MidKind; x: number; s: number; seed: number }[] = [];
  theme: Theme = THEMES.field;
  themeName: ThemeName = 'field';
  private puddles: { x: number; z: number; r: number }[] = [];
  private seed: number;
  private stubble: { x: number; z: number; h: number; lean: number }[] = [];
  private front: { x: number; s: number; seed: number }[] = [];
  private embers: { x: number; y: number; v: number; ph: number }[] = [];

  constructor(private canvas: HTMLCanvasElement, seed = 7) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D virker ikke');
    this.ctx = ctx;
    this.seed = seed;
    const rnd = makeRng(seed);
    // Fjerne bjerge (parallakse 0.15).
    for (let k = 0; k < 2; k++) {
      const pts: number[] = [];
      for (let x = -60; x <= 60; x += 2.5) pts.push(x, 3 + k * -1.2 + rnd() * (4 - k) + Math.sin(x * 0.13 + k) * 2);
      this.far.push({ pts });
    }
    this.setTheme('field');
    for (let i = 0; i < 260; i++) this.stubble.push({ x: -22 + rnd() * 44, z: -4.5 + rnd() * 9, h: 0.08 + rnd() * 0.22, lean: (rnd() - 0.5) * 0.6 });
    for (let i = 0; i < 14; i++) this.front.push({ x: -30 + i * 4.6 + rnd() * 2, s: 0.6 + rnd() * 0.9, seed: Math.floor(rnd() * 1e6) });
    for (let i = 0; i < 70; i++) this.embers.push({ x: rnd(), y: rnd(), v: 0.02 + rnd() * 0.05, ph: rnd() * 6 });
    this.resize();
  }

  /** Skift kampplads (skov, mose, hule ...). */
  setTheme(name: ThemeName, seed = this.seed, bloodMoon = false): void {
    this.themeName = name;
    this.theme = { ...THEMES[name] };
    if (bloodMoon && this.theme.moon) this.theme.moon = 'red';
    this.sky = null;
    const rnd = makeRng(seed + name.length * 97);
    const total = this.theme.mid.reduce((a, [, w]) => a + w, 0);
    this.mid = [];
    for (let i = 0; i < 26; i++) {
      let r = rnd() * total, kind: MidKind = this.theme.mid[0][0];
      for (const [k, w] of this.theme.mid) { if ((r -= w) <= 0) { kind = k; break; } }
      this.mid.push({ kind, x: -40 + i * 3.1 + rnd() * 2, s: 0.7 + rnd() * 0.8, seed: Math.floor(rnd() * 1e6) });
    }
    this.puddles = [];
    if (this.theme.puddles) for (let i = 0; i < 9; i++) this.puddles.push({ x: -12 + rnd() * 24, z: -2.5 + rnd() * 5, r: 0.5 + rnd() * 1.2 });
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
    const th = this.theme;
    grad.addColorStop(0, th.sky[0]);
    grad.addColorStop(0.55, th.sky[1]);
    grad.addColorStop(1, th.sky[2]);
    g.fillStyle = grad;
    g.fillRect(0, 0, this.w, this.h);
    const rnd = makeRng(3);
    if (th.cave) {
      // Hulevæg: klippeflader, drypsten og to fakler.
      const rk = makeRng(5);
      for (let i = 0; i < 26; i++) {
        const x = rk() * this.w, w2 = 40 + rk() * 120;
        g.fillStyle = i % 2 ? '#1a1210' : '#140e0c';
        g.fillRect(x, 0, w2, this.groundY);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(x + w2 - 8, 0, 8, this.groundY);
      }
      g.fillStyle = '#0a0606';
      for (let i = 0; i < 30; i++) {
        const x = rk() * this.w, len = 20 + rk() * 90;
        g.beginPath();
        g.moveTo(x - 10, 0);
        g.lineTo(x, len);
        g.lineTo(x + 10, 0);
        g.fill();
      }
      for (const fx of [0.18, 0.82]) {
        const tx = this.w * fx, ty = this.groundY * 0.5;
        const glow = g.createRadialGradient(tx, ty, 2, tx, ty, 160);
        glow.addColorStop(0, 'rgba(255,150,60,0.45)');
        glow.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, this.w, this.h);
        g.fillStyle = '#3a2416';
        g.fillRect(tx - 4, ty, 8, 40);
        g.fillStyle = '#ffb040';
        g.beginPath();
        g.ellipse(tx, ty - 6, 9, 16, 0, 0, Math.PI * 2);
        g.fill();
      }
      return c;
    }
    g.fillStyle = '#d9c9b0';
    for (let i = 0; i < 160; i++) {
      const x = rnd() * this.w, y = rnd() * this.groundY * 0.7, s = rnd() < 0.1 ? 1.6 : 0.9;
      g.globalAlpha = 0.3 + rnd() * 0.6;
      g.fillRect(x, y, s, s);
    }
    g.globalAlpha = 1;
    if (!th.moon) return c;
    const red = th.moon === 'red';
    // Månen (rød under Blodmånen)
    const mx = this.w * 0.72, my = this.groundY * 0.3, mr = Math.min(this.w, this.h) * 0.13;
    const halo = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3);
    halo.addColorStop(0, red ? 'rgba(255,70,40,0.35)' : 'rgba(210,220,255,0.22)');
    halo.addColorStop(1, red ? 'rgba(255,40,20,0)' : 'rgba(200,210,255,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, this.w, this.h);
    const mg = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    mg.addColorStop(0, red ? '#e2492c' : '#f2eee2');
    mg.addColorStop(1, red ? '#9a1f14' : '#b8b4a8');
    g.fillStyle = mg;
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = red ? 'rgba(80,10,8,0.35)' : 'rgba(120,115,105,0.35)';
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
    const th = this.theme;
    const far = th.far;
    if (th.farShape !== 'none') this.far.forEach((sh, k) => {
      const par = 0.12 + k * 0.08;
      ctx.fillStyle = far[k];
      ctx.beginPath();
      ctx.moveTo(0, this.groundY);
      for (let i = 0; i < sh.pts.length; i += 2) {
        const hgt = th.farShape === 'jagged' ? sh.pts[i + 1] * (1.6 + (i % 4 === 0 ? 0.8 : 0)) : th.farShape === 'dunes' ? sh.pts[i + 1] * 0.5 + 1 : sh.pts[i + 1];
        ctx.lineTo(this.w / 2 + (sh.pts[i] - this.cam.x * par) * s * 0.45, this.groundY - 40 - hgt * s * 0.25);
      }
      ctx.lineTo(this.w, this.groundY);
      ctx.closePath();
      ctx.fill();
    });

    // Mellemgrund: ruiner og døde træer som silhuetter.
    const midPar = 0.45, midS = s * 0.6, base = this.groundY - halfDepth * this.depthY - 4;
    ctx.fillStyle = th.midColor;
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
        ctx.strokeStyle = th.midColor;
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
      } else if (m.kind === 'oak') {
        // Stort, knudret træ med tung krone (tegnefilmsagtigt).
        ctx.fillStyle = '#2a1a12';
        ctx.beginPath();
        ctx.moveTo(x - 0.5 * k, base);
        ctx.quadraticCurveTo(x - 0.15 * k, base - 1.2 * k, x - 0.25 * k, base - 2.6 * k);
        ctx.lineTo(x + 0.25 * k, base - 2.6 * k);
        ctx.quadraticCurveTo(x + 0.15 * k, base - 1.2 * k, x + 0.55 * k, base);
        ctx.fill();
        for (const [dx, dy, rr] of [[0, 3.4, 1.4], [-1, 2.9, 1.0], [1.1, 3.0, 1.05], [0.4, 4.1, 0.9], [-0.6, 3.9, 0.8]]) {
          ctx.fillStyle = th.leaf;
          ctx.beginPath();
          ctx.arc(x + dx * k, base - dy * k, rr * k, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(80,140,60,0.18)';
          ctx.beginPath();
          ctx.arc(x + dx * k - rr * k * 0.25, base - dy * k - rr * k * 0.3, rr * k * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = th.midColor;
      } else if (m.kind === 'spire') {
        // Klippetinde
        const hh = (2.5 + rnd() * 3) * k;
        ctx.beginPath();
        ctx.moveTo(x - 0.9 * k, base);
        ctx.lineTo(x - 0.3 * k, base - hh);
        ctx.lineTo(x + 0.1 * k, base - hh * 0.8);
        ctx.lineTo(x + 0.8 * k, base);
        ctx.fill();
      } else if (m.kind === 'stone') {
        // Stående sten (stencirkel)
        const hh = (1.8 + rnd() * 1.2) * k;
        ctx.beginPath();
        ctx.moveTo(x - 0.35 * k, base);
        ctx.lineTo(x - 0.3 * k, base - hh);
        ctx.quadraticCurveTo(x, base - hh - 0.3 * k, x + 0.32 * k, base - hh);
        ctx.lineTo(x + 0.38 * k, base);
        ctx.fill();
      } else if (m.kind === 'reeds') {
        ctx.lineWidth = 0.05 * k;
        ctx.strokeStyle = th.midColor;
        for (let i = 0; i < 7; i++) {
          const rx = x + (i - 3) * 0.12 * k;
          ctx.beginPath();
          ctx.moveTo(rx, base);
          ctx.quadraticCurveTo(rx + 0.1 * k, base - 0.8 * k, rx + (rnd() - 0.5) * 0.4 * k, base - (1.2 + rnd() * 0.6) * k);
          ctx.stroke();
        }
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
    fog.addColorStop(0, `rgba(${th.fog},0)`);
    fog.addColorStop(1, `rgba(${th.fog},0.55)`);
    ctx.fillStyle = fog;
    ctx.fillRect(0, fogY - 80, this.w, 110);

    // Gulvet: fra den bageste kant til forkanten.
    const zBack = -halfDepth - 0.6, zFront = halfDepth + 1.2;
    const gTop = this.sy(0, zBack), gBot = this.sy(0, zFront);
    const gg = ctx.createLinearGradient(0, gTop, 0, Math.max(gBot, this.h));
    gg.addColorStop(0, th.ground[0]);
    gg.addColorStop(0.5, th.ground[1]);
    gg.addColorStop(1, th.ground[2]);
    ctx.fillStyle = gg;
    ctx.fillRect(0, gTop, this.w, this.h - gTop);
    // Trampet kampplads
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.moveTo(this.sx(-halfWidth, -halfDepth), this.sy(0, -halfDepth));
    ctx.lineTo(this.sx(halfWidth, -halfDepth), this.sy(0, -halfDepth));
    ctx.lineTo(this.sx(halfWidth, halfDepth), this.sy(0, halfDepth));
    ctx.lineTo(this.sx(-halfWidth, halfDepth), this.sy(0, halfDepth));
    ctx.closePath();
    ctx.fill();
    // Vandpytter i mosen
    for (const p of this.puddles) {
      const x = this.sx(p.x, p.z), y = this.sy(0, p.z), k = this.scaleAt(p.z);
      ctx.fillStyle = 'rgba(20,40,36,0.75)';
      ctx.beginPath();
      ctx.ellipse(x, y, p.r * k, p.r * k * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,200,180,0.12)';
      ctx.beginPath();
      ctx.ellipse(x - p.r * k * 0.2, y - 1, p.r * k * 0.5, p.r * k * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Strå / græs / knogler
    ctx.strokeStyle = th.tuft;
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
    ctx.fillStyle = th.ember;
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
