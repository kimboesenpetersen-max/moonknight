// Askeriget set oppefra som et malet landskab. Kameraet følger den ridder, der har tur,
// og ridderne er små, animerede udgaver af kampfigurerne. Alt tegnet i kode.
import { makeRng } from '../core/rng';
import { KNIGHTS } from '../data/knights';
import type { Adventure, Hero } from '../world/adventure';
import { T, roadPath, type Place, type WorldMap } from '../world/mapgen';
import { dampPose, drawKnight, palette, restPose, solve, targetPose, type Joints } from './knight2d';

/** Pixels pr. kortenhed i det forudtegnede landskab. */
const P = 20;
const OUT = '#0c0709';
const NONE = { head: false, torso: false, swordArm: false, offArm: false, legL: false, legR: false };

interface Walker {
  joints: Joints;
  phase: number;
  lastX: number;
  lastY: number;
  speed: number;
}

export class MapView {
  private land: HTMLCanvasElement | null = null;
  private landSeed = -1;
  private walkers = new Map<number, Walker>();
  /** Kameraets midte (kortenheder) og zoom (pixels pr. enhed på skærmen). */
  cx = 0;
  cy = 0;
  zoom = 30;
  /** Sættes af spillet, så ridderne tegnes skarpt på skærme med høj opløsning. */
  dprScale = 1;
  private w = 1;
  private h = 1;

  constructor(private ctx: CanvasRenderingContext2D) {}

  sx(x: number): number {
    return this.w / 2 + (x - this.cx) * this.zoom;
  }

  sy(y: number): number {
    return this.h / 2 + (y - this.cy) * this.zoom;
  }

  /** Hele riget på én skærm (som originalen), med plads til linjen øverst og kortene nederst. */
  layout(map: WorldMap, w: number, h: number, top: number, bottom: number): void {
    this.w = w;
    this.h = h;
    this.zoom = Math.min((w - 24) / map.width, (h - top - bottom) / map.height);
    this.cx = map.width / 2;
    this.cy = map.height / 2 - (top - bottom) / 2 / this.zoom;
  }

  private landscape(map: WorldMap): HTMLCanvasElement {
    if (this.land && this.landSeed === map.seed) return this.land;
    const c = document.createElement('canvas');
    c.width = map.width * P;
    c.height = map.height * P;
    const g = c.getContext('2d')!;
    const rnd = makeRng(map.seed + 5);
    const W = map.width, H = map.height;
    const tAt = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : map.terrain[y * W + x]);
    // Grundmaling pr. celle.
    const BASE: Record<number, string[]> = {
      [T.Plain]: ['#4a5a2a', '#526430', '#45562a'],
      [T.Forest]: ['#16301a', '#1a361d', '#132a16'],
      [T.Swamp]: ['#2e3d28', '#34442c', '#2a3826'],
      [T.Water]: ['#2f6f8e', '#327594', '#2b6888'],
      [T.Mountain]: ['#8a6a4e', '#7e6048', '#94745a'],
      [T.Road]: ['#6a4e30'],
      [T.Field]: ['#9a8040', '#7a8a3a', '#a06a38', '#6a7a30', '#b09048'],
      [T.Desert]: ['#a8743e', '#b07c44', '#9c6c3a'],
    };
    // Flodceller males som landet omkring; selve floden tegnes som et blødt vandløb.
    const riverCell = new Uint8Array(W * H);
    for (const line of map.rivers) for (const p of line) riverCell[Math.floor(p.y) * W + Math.floor(p.x)] = 1;
    const landAround = (x: number, y: number) => {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
        const n = tAt(x + dx, y + dy);
        if (n !== T.Water && n !== -1) return n;
      }
      return T.Plain;
    };
    // Malet underlag: hvert pixel slår op i et let forvrænget punkt, så grænserne mellem
    // landskaberne bliver organiske i stedet for firkantede, og kysterne bliver bløde kurver.
    {
      const Q = 10; // pixels pr. celle i underlaget
      const bw = W * Q, bh = H * Q;
      const base = document.createElement('canvas');
      base.width = bw;
      base.height = bh;
      const bg = base.getContext('2d')!;
      const img = bg.createImageData(bw, bh);
      const noise = valueNoise(map.seed);
      const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
      const PAL: Record<number, number[][]> = {};
      for (const k of Object.keys(BASE)) PAL[+k] = BASE[+k].map(rgb);
      const MOUNT = [rgb('#86664c'), rgb('#9c8270')];
      // Vandfeltet: 1 i søer, 0 på land, glattet bilineært.
      const isLake = (x: number, y: number) => {
        const t = tAt(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)));
        return t === T.Water && !riverCell[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))] ? 1 : 0;
      };
      const lake = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) lake[y * W + x] = isLake(x, y);
      const lakeAt = (fx: number, fy: number) => {
        const x0 = Math.max(0, Math.min(W - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 1, Math.floor(fy)));
        const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
        const u = Math.max(0, Math.min(1, fx - x0)), v = Math.max(0, Math.min(1, fy - y0));
        const sm = (k: number) => k * k * (3 - 2 * k);
        const a = lake[y0 * W + x0] + (lake[y0 * W + x1] - lake[y0 * W + x0]) * sm(u);
        const b = lake[y1 * W + x0] + (lake[y1 * W + x1] - lake[y1 * W + x0]) * sm(u);
        return a + (b - a) * sm(v);
      };
      for (let py = 0; py < bh; py++) for (let px = 0; px < bw; px++) {
        const fx = px / Q, fy = py / Q;
        // Forvrængning (to oktaver) giver bløde, krogede grænser.
        const wx = (noise(fx * 0.35, fy * 0.35) - 0.5) * 1.6 + (noise(fx * 1.3 + 9, fy * 1.3) - 0.5) * 0.5;
        const wy = (noise(fx * 0.35 + 31, fy * 0.35 + 17) - 0.5) * 1.6 + (noise(fx * 1.3, fy * 1.3 + 9) - 0.5) * 0.5;
        const cx = Math.max(0, Math.min(W - 1, Math.floor(fx + wx))), cy = Math.max(0, Math.min(H - 1, Math.floor(fy + wy)));
        let t = tAt(cx, cy);
        if (t === T.Water) t = riverCell[cy * W + cx] ? landAround(cx, cy) : T.Plain;
        if (t === T.Road) t = landAround(cx, cy) === T.Road ? T.Plain : landAround(cx, cy);
        let col: number[];
        if (t === T.Mountain) col = map.elevation[cy * W + cx] > 0.9 ? MOUNT[1] : MOUNT[0];
        else if (t === T.Field) {
          const lx = Math.floor((fx + wx * 0.3 + Math.sin(fy * 0.7) * 1.3) / 3), ly = Math.floor((fy + wy * 0.3 + Math.sin(fx * 0.5) * 1.1) / 2.4);
          col = PAL[t][Math.abs(lx * 7 + ly * 13) % PAL[t].length];
        } else col = PAL[t][Math.floor(noise(fx * 0.8 + 50, fy * 0.8) * PAL[t].length * 0.999)];
        // Malerisk struktur: store pletter og fine strøg.
        let k = 0.86 + noise(fx * 0.6 + 70, fy * 0.6) * 0.2 + (noise(fx * 4, fy * 4 + 70) - 0.5) * 0.12;
        // Søer
        const wv = lakeAt(fx + wx * 0.35 - 0.5, fy + wy * 0.35 - 0.5);
        let r = col[0] * k, gg = col[1] * k, b = col[2] * k;
        if (wv > 0.5) {
          const deep = Math.min(1, (wv - 0.5) * 3);
          r = 47 - deep * 22; gg = 111 - deep * 40; b = 142 - deep * 30;
          k = 0.92 + noise(fx * 2 + 5, fy * 6) * 0.16;
          r *= k; gg *= k; b *= k;
          if (wv < 0.56) { r = 225; gg = 238; b = 240; } // skum langs kysten
        } else if (wv > 0.43) { r *= 0.55; gg *= 0.55; b *= 0.5; } // mørk kystkant (tegnefilmsstreg)
        const i = (py * bw + px) * 4;
        img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
      bg.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(base, 0, 0, W * P, H * P);
    }
    // Relief: skygger og lys fra højdekortet (lyset falder skråt fra øverst til venstre), så
    // bjerge og bakker ser ud til at rejse sig fra kortet.
    {
      const R = 4; // underinddeling pr. celle
      const sw = W * R, sh = H * R;
      const shade = document.createElement('canvas');
      shade.width = sw;
      shade.height = sh;
      const sg = shade.getContext('2d')!;
      const img = sg.createImageData(sw, sh);
      const el = map.elevation;
      const hAt = (fx: number, fy: number) => {
        const x0 = Math.max(0, Math.min(W - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 1, Math.floor(fy)));
        const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
        const u = Math.max(0, Math.min(1, fx - x0)), v = Math.max(0, Math.min(1, fy - y0));
        const a = el[y0 * W + x0] + (el[y0 * W + x1] - el[y0 * W + x0]) * u;
        const b = el[y1 * W + x0] + (el[y1 * W + x1] - el[y1 * W + x0]) * u;
        return a + (b - a) * v;
      };
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const fx = x / R - 0.5, fy = y / R - 0.5;
        const gx = hAt(fx + 0.5, fy) - hAt(fx - 0.5, fy), gy = hAt(fx, fy + 0.5) - hAt(fx, fy - 0.5);
        const lit = -(gx + gy) * 3.2; // positiv = mod lyset
        const i = (y * sw + x) * 4;
        if (lit > 0) { img.data[i] = 255; img.data[i + 1] = 235; img.data[i + 2] = 200; img.data[i + 3] = Math.min(110, lit * 255); }
        else { img.data[i] = 20; img.data[i + 1] = 8; img.data[i + 2] = 24; img.data[i + 3] = Math.min(170, -lit * 300); }
        // Højt oppe: sne og lys sten.
        const h = hAt(fx, fy);
        if (h > 0.95) { img.data[i] = 235; img.data[i + 1] = 230; img.data[i + 2] = 235; img.data[i + 3] = Math.min(200, (h - 0.95) * 900); }
      }
      sg.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(shade, 0, 0, W * P, H * P);
    }
    // Ødemark: klitter og prikker
    for (let i = 0; i < W * H * 3; i++) {
      const x = rnd() * W, y = rnd() * H, t = tAt(Math.floor(x), Math.floor(y));
      if (t === T.Desert) { g.fillStyle = rnd() < 0.5 ? 'rgba(90,50,20,0.35)' : 'rgba(230,190,120,0.3)'; g.fillRect(x * P, y * P, 2, 2); }
      else if (t === T.Plain) { g.fillStyle = rnd() < 0.5 ? 'rgba(20,35,10,0.35)' : 'rgba(150,170,80,0.25)'; g.fillRect(x * P, y * P, 2, 2); }
    }
    // Vand: små bølger på søerne
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (tAt(x, y) !== T.Water || riverCell[y * W + x]) continue;
      let inner = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (tAt(x + dx, y + dy) !== T.Water) inner = false;
      if (inner && rnd() < 0.35) {
        g.strokeStyle = 'rgba(200,230,245,0.4)';
        g.lineWidth = 1.5;
        const X = x * P + rnd() * P, Y = y * P + rnd() * P;
        g.beginPath();
        g.moveTo(X - 4, Y);
        g.quadraticCurveTo(X, Y - 3, X + 4, Y);
        g.stroke();
      }
    }
    // Floder: lyse, slyngede vandløb med skum langs bredden.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const line of map.rivers) {
      for (const [w, col] of [[P * 1.15, 'rgba(225,240,245,0.85)'], [P * 0.85, '#3a86a8'], [P * 0.3, 'rgba(170,215,235,0.6)']] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        line.forEach((p, i) => (i ? g.lineTo(p.x * P, p.y * P) : g.moveTo(p.x * P, p.y * P)));
        g.stroke();
      }
    }
    // Veje
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [ia, ib] of map.roads) {
      const pts = roadPath(map.places[ia], map.places[ib], ia);
      for (const [w, col] of [[P * 0.7, '#3e2a18'], [P * 0.45, '#8a6a44']] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(p.x * P, p.y * P) : g.moveTo(p.x * P, p.y * P)));
        g.stroke();
      }
    }
    // Pynt pr. terræn, tegnet oppefra og ned, så det overlapper som et malet kort.
    const items: { y: number; draw: () => void }[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = tAt(x, y);
      if (t === T.Forest) {
        for (let k = 0; k < 3; k++) {
          const tx = (x + rnd()) * P, ty = (y + rnd()) * P, s = P * (0.5 + rnd() * 0.35);
          const dead = rnd() < 0.08;
          items.push({ y: ty, draw: () => tree(g, tx, ty, s, dead) });
        }
      } else if (t === T.Mountain && rnd() < 0.45 && map.elevation[y * W + x] > 0.78) {
        const X = (x + rnd()) * P, Y = (y + rnd()) * P, s = P * (1.2 + rnd() * 1.1);
        items.push({ y: Y, draw: () => peak(g, X, Y, s) });
      } else if (t === T.Swamp) {
        const X = (x + rnd()) * P, Y = (y + rnd()) * P;
        const sd = rnd();
        items.push({ y: Y, draw: () => reeds(g, X, Y, P * 0.55, makeRng(Math.floor(sd * 1e6) + 1)) });
      } else if (t === T.Plain && rnd() < 0.08) {
        const X = (x + rnd()) * P, Y = (y + rnd()) * P;
        items.push({ y: Y, draw: () => tree(g, X, Y, P * 0.5, false) });
      }
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    // Regionernes navne skrevet svagt i landskabet
    g.textAlign = 'center';
    g.font = `700 ${P * 2.2}px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif`;
    for (const r of map.regions) {
      g.fillStyle = 'rgba(233,220,198,0.16)';
      g.fillText(r.name.toUpperCase(), r.x * P, (r.y - 4) * P);
    }
    g.strokeStyle = '#0d070b';
    g.lineWidth = P;
    g.strokeRect(0, 0, c.width, c.height);
    this.land = c;
    this.landSeed = map.seed;
    return c;
  }

  draw(adv: Adventure, dpr: number, time: number, dt: number): void {
    const { ctx } = this;
    const map = adv.map, z = this.zoom;
    this.dprScale = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0d070b';
    ctx.fillRect(0, 0, this.w, this.h);
    const land = this.landscape(map);
    const vx = this.cx - this.w / 2 / z, vy = this.cy - this.h / 2 / z;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(land, vx * P, vy * P, (this.w / z) * P, (this.h / z) * P, 0, 0, this.w, this.h);
    // Mørk vignet over kortet og en tyk ramme: dystert, som et gammelt kort i stearinlys.
    {
      const x0 = this.sx(0), y0 = this.sy(0), x1 = this.sx(map.width), y1 = this.sy(map.height);
      const vg = ctx.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, Math.min(x1 - x0, y1 - y0) * 0.35, (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) * 0.55);
      vg.addColorStop(0, 'rgba(10,4,8,0)');
      vg.addColorStop(1, adv.bloodMoon ? 'rgba(70,0,0,0.6)' : 'rgba(10,4,8,0.6)');
      ctx.fillStyle = vg;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.lineWidth = Math.max(4, z * 0.6);
      ctx.strokeStyle = '#1a0e0a';
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.lineWidth = Math.max(1.5, z * 0.15);
      ctx.strokeStyle = adv.bloodMoon ? '#a02818' : '#6a4a2a';
      ctx.strokeRect(x0 + z * 0.45, y0 + z * 0.45, x1 - x0 - z * 0.9, y1 - y0 - z * 0.9);
    }

    // Hvor langt den aktive ridder kan nå på åbent land endnu.
    const cur = adv.current;
    if (adv.phase === 'walk' && adv.left > 0.3) {
      ctx.save();
      ctx.setLineDash([z * 0.5, z * 0.4]);
      ctx.strokeStyle = 'rgba(255,215,140,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.sx(cur.x), this.sy(cur.y), adv.left * z, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Steder, guld og riddere sorteret oppefra og ned.
    const items: { y: number; draw: () => void }[] = [];
    for (const p of map.places) {
      if (this.sx(p.x) < -200 || this.sx(p.x) > this.w + 200 || this.sy(p.y) < -200 || this.sy(p.y) > this.h + 200) continue;
      items.push({ y: p.y, draw: () => this.drawPlace(p, adv, time) });
    }
    for (const pile of adv.piles) items.push({ y: pile.y, draw: () => {
      if (pile.gold > 0) coins(ctx, this.sx(pile.x), this.sy(pile.y), z * 0.35);
      if (pile.heart) heartGem(ctx, this.sx(pile.x), this.sy(pile.y) - z * 0.6, z * 0.5, time);
    } });
    for (const h of adv.heroes) items.push({ y: h.y + 0.01, draw: () => this.drawHero(h, adv, time, dt) });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    this.drawMoon(adv, time);
  }

  private drawPlace(p: Place, adv: Adventure, time: number): void {
    const { ctx } = this;
    const X = this.sx(p.x), Y = this.sy(p.y), s = this.zoom * 1.05;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUT;
    ctx.lineWidth = Math.max(1.2, s * 0.1);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(X, Y + s * 0.5, s * 1.8, s * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    switch (p.kind) {
      case 'castle': {
        const col = KNIGHTS[p.owner!].css;
        ctx.fillStyle = '#4e484c';
        box(ctx, X - s * 1.4, Y - s * 1.6, s * 2.8, s * 2.1);
        box(ctx, X - s * 1.8, Y - s * 2.6, s * 0.9, s * 3.1);
        box(ctx, X + s * 0.9, Y - s * 2.6, s * 0.9, s * 3.1);
        for (const tx of [-1.8, 0.9]) for (let i = 0; i < 2; i++) box(ctx, X + (tx + i * 0.55) * s, Y - s * 2.95, s * 0.35, s * 0.35);
        ctx.fillStyle = '#140b0c';
        ctx.beginPath();
        ctx.moveTo(X - s * 0.45, Y + s * 0.5);
        ctx.lineTo(X - s * 0.45, Y - s * 0.3);
        ctx.quadraticCurveTo(X, Y - s * 0.9, X + s * 0.45, Y - s * 0.3);
        ctx.lineTo(X + s * 0.45, Y + s * 0.5);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(X, Y - s * 1.6);
        ctx.lineTo(X, Y - s * 3.8);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(X, Y - s * 3.8);
        ctx.lineTo(X + s * 1.6 + Math.sin(time * 3 + p.id) * s * 0.2, Y - s * 3.35);
        ctx.lineTo(X, Y - s * 2.9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'town': {
        for (const [dx, dy, k] of [[-1.2, 0.2, 0.9], [0.8, 0.3, 1], [-0.2, -0.7, 1.15], [1.6, -0.6, 0.8]] as const) {
          const x = X + dx * s, y = Y + dy * s, q = k * s;
          ctx.fillStyle = '#5c4b3b';
          box(ctx, x - q * 0.6, y - q * 0.55, q * 1.2, q * 0.9);
          ctx.fillStyle = '#6a2a1e';
          ctx.beginPath();
          ctx.moveTo(x - q * 0.75, y - q * 0.5);
          ctx.lineTo(x, y - q * 1.3);
          ctx.lineTo(x + q * 0.75, y - q * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = `rgba(255,190,90,${0.7 + 0.2 * Math.sin(time * 3 + dx)})`;
          ctx.fillRect(x - q * 0.14, y - q * 0.3, q * 0.25, q * 0.28);
        }
        break;
      }
      case 'cave': {
        ctx.fillStyle = p.looted ? '#3a3438' : '#4e484c';
        ctx.beginPath();
        ctx.moveTo(X - s * 1.8, Y + s * 0.6);
        ctx.lineTo(X - s * 1.2, Y - s * 1.2);
        ctx.lineTo(X - s * 0.1, Y - s * 1.8);
        ctx.lineTo(X + s * 1.2, Y - s * 1.3);
        ctx.lineTo(X + s * 1.8, Y + s * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#050304';
        ctx.beginPath();
        ctx.moveTo(X - s * 0.7, Y + s * 0.6);
        ctx.quadraticCurveTo(X, Y - s * 1.4, X + s * 0.7, Y + s * 0.6);
        ctx.closePath();
        ctx.fill();
        if (!p.looted) {
          ctx.fillStyle = `rgba(255,60,30,${0.5 + 0.4 * Math.sin(time * 2 + p.id)})`;
          ctx.fillRect(X - s * 0.25, Y - s * 0.15, s * 0.14, s * 0.09);
          ctx.fillRect(X + s * 0.1, Y - s * 0.15, s * 0.14, s * 0.09);
        }
        break;
      }
      case 'shrine': {
        ctx.save();
        ctx.shadowColor = 'rgba(140,170,255,0.8)';
        ctx.shadowBlur = s * (1 + 0.5 * Math.sin(time * 2 + p.id));
        ctx.fillStyle = '#6a6470';
        ctx.beginPath();
        ctx.moveTo(X - s * 0.5, Y + s * 0.5);
        ctx.lineTo(X - s * 0.4, Y - s * 2);
        ctx.lineTo(X, Y - s * 2.4);
        ctx.lineTo(X + s * 0.4, Y - s * 2);
        ctx.lineTo(X + s * 0.5, Y + s * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(170,200,255,0.85)';
        ctx.beginPath();
        ctx.moveTo(X, Y - s * 1.7); ctx.lineTo(X, Y - s * 0.4);
        ctx.moveTo(X - s * 0.3, Y - s * 1.3); ctx.lineTo(X + s * 0.3, Y - s * 1.3);
        ctx.stroke();
        break;
      }
      case 'altar': {
        const blood = adv.bloodMoon && !adv.heartTaken;
        ctx.save();
        ctx.shadowColor = blood ? 'rgba(255,40,20,0.95)' : 'rgba(200,200,230,0.4)';
        ctx.shadowBlur = s * (blood ? 4 + Math.sin(time * 3) : 1.5);
        ctx.fillStyle = blood ? '#7a1a12' : '#4a4452';
        ctx.beginPath();
        ctx.ellipse(X, Y, s * 2.6, s * 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.stroke();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          ctx.fillStyle = '#6a6470';
          box(ctx, X + Math.cos(a) * s * 3 - s * 0.25, Y + Math.sin(a) * s * 1.7 - s * 1.2, s * 0.5, s * 1.3);
        }
        if (!adv.heartTaken) heartGem(ctx, X, Y - s * 0.5, s * (blood ? 0.9 : 0.6), time, !blood);
        break;
      }
    }
    // Navneskilt: lys skrift med mørk kant, så det kan læses på et tv på afstand.
    const fs = Math.max(11, this.zoom * 1.25);
    ctx.font = `700 ${fs}px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif`;
    ctx.textAlign = 'center';
    const label = p.kind === 'castle' ? `${KNIGHTS[p.owner!].name}s borg` : p.name;
    const ly = Y + s * 1.55 + fs * 0.8;
    ctx.lineWidth = Math.max(3, fs * 0.28);
    ctx.strokeStyle = 'rgba(12,7,9,0.85)';
    ctx.strokeText(label, X, ly);
    ctx.fillStyle = p.kind === 'castle' ? KNIGHTS[p.owner!].css : p.kind === 'cave' && p.looted ? '#8a7e74' : '#f0e4cc';
    ctx.fillText(label, X, ly);
  }

  /** Ridderen som lille, gående figur (samme tegning som i kampene). */
  private drawHero(h: Hero, adv: Adventure, time: number, dt: number): void {
    const { ctx } = this;
    let w = this.walkers.get(h.slot);
    if (!w) {
      w = { joints: restPose(), phase: 0, lastX: h.x, lastY: h.y, speed: 0 };
      this.walkers.set(h.slot, w);
    }
    const moved = Math.hypot(h.x - w.lastX, h.y - w.lastY);
    w.lastX = h.x;
    w.lastY = h.y;
    // Teleport (død, ny tur) tæller ikke som gang.
    const step = moved < 2 ? moved : 0;
    const sp = dt > 0 ? step / dt : 0;
    w.speed += (sp - w.speed) * Math.min(1, dt * 12);
    w.phase += step * 2.4;
    const walking = w.speed > 0.4;
    const pose = { state: 'ready' as const, attackKind: null, attackHeight: 0 as const, progress: 0, blocking: false, height: 0 as const, walkPhase: w.phase, walk: walking ? 1 : 0, exhausted: false, lost: NONE, time: time + h.slot };
    dampPose(w.joints, targetPose(pose), 14, dt);
    const active = adv.current === h;
    const X = this.sx(h.x), Y = this.sy(h.y), s = Math.max(20, this.zoom * 3.1);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(X, Y, s * 0.5, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = KNIGHTS[h.slot].css;
    ctx.lineWidth = active ? 3 : 2;
    ctx.globalAlpha = active ? 0.6 + 0.3 * Math.sin(time * 5) : 0.55;
    ctx.beginPath();
    ctx.ellipse(X, Y, s * 0.55, s * 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.save();
    const d = this.dprScale;
    ctx.setTransform(d * s * h.dir, 0, 0, -d * s, d * X, d * Y);
    drawKnight(ctx, solve(w.joints, true), palette(KNIGHTS[h.slot]), NONE, 0.035);
    ctx.restore();
    if (h.heart) heartGem(ctx, X, Y - s * 2.3, s * 0.32, time);
    if (active) {
      ctx.font = `700 ${Math.max(11, this.zoom * 1.1)}px 'Palatino Linotype', Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(h.name, X + 1, Y - s * 2.6 + 1);
      ctx.fillStyle = KNIGHTS[h.slot].css;
      ctx.fillText(h.name, X, Y - s * 2.6);
    }
  }

  private drawMoon(adv: Adventure, time: number): void {
    const { ctx } = this;
    const r = 24;
    const X = this.w - r * 1.6, Y = 30 + r;
    const blood = adv.bloodMoon;
    ctx.save();
    ctx.shadowColor = blood ? 'rgba(255,40,20,0.9)' : 'rgba(220,220,255,0.35)';
    ctx.shadowBlur = r * (blood ? 1.2 + 0.3 * Math.sin(time * 3) : 0.6);
    ctx.fillStyle = '#1a1418';
    ctx.beginPath();
    ctx.arc(X, Y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const lit = [0.15, 0.5, 1, 1][adv.moon];
    ctx.fillStyle = blood ? '#c8321e' : '#d9d0c0';
    ctx.beginPath();
    if (lit >= 1) ctx.arc(X, Y, r, 0, Math.PI * 2);
    else {
      ctx.arc(X, Y, r, -Math.PI / 2, Math.PI / 2);
      const k = 1 - lit * 2;
      ctx.ellipse(X, Y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
    }
    ctx.fill();
  }
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
}

function tree(g: CanvasRenderingContext2D, x: number, y: number, s: number, dead: boolean): void {
  if (dead) {
    g.strokeStyle = '#1a120c';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - s * 1.3);
    g.moveTo(x, y - s * 0.7);
    g.lineTo(x - s * 0.4, y - s * 1.1);
    g.moveTo(x, y - s * 0.9);
    g.lineTo(x + s * 0.35, y - s * 1.25);
    g.stroke();
    return;
  }
  // Tæt nåletræ set skråt oppefra: mørk skygge, krone og lys kant.
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(x + s * 0.15, y, s * 0.5, s * 0.2, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#0f2a12';
  g.beginPath();
  g.moveTo(x - s * 0.55, y);
  g.lineTo(x - s * 0.1, y - s * 1.4);
  g.lineTo(x + s * 0.5, y);
  g.closePath();
  g.fill();
  g.fillStyle = '#245a26';
  g.beginPath();
  g.moveTo(x - s * 0.35, y - s * 0.25);
  g.lineTo(x - s * 0.1, y - s * 1.3);
  g.lineTo(x + s * 0.05, y - s * 0.2);
  g.closePath();
  g.fill();
  g.fillStyle = '#3d8a3a';
  g.fillRect(x - s * 0.2, y - s * 1.0, s * 0.12, s * 0.35);
}

function peak(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  // Bjergtop som i originalen: lys, varm side mod månen og mørk, kold skyggeside.
  g.strokeStyle = 'rgba(30,15,20,0.8)';
  g.lineWidth = 1.2;
  g.fillStyle = '#c08a5a';
  g.beginPath();
  g.moveTo(x - s * 0.8, y);
  g.lineTo(x - s * 0.05, y - s * 1.0);
  g.lineTo(x + s * 0.1, y);
  g.closePath();
  g.fill();
  g.fillStyle = '#4a2f44';
  g.beginPath();
  g.moveTo(x - s * 0.05, y - s * 1.0);
  g.lineTo(x + s * 0.85, y);
  g.lineTo(x + s * 0.1, y);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(x - s * 0.8, y);
  g.lineTo(x - s * 0.05, y - s * 1.0);
  g.lineTo(x + s * 0.85, y);
  g.stroke();
  g.fillStyle = '#e8d6c0';
  g.beginPath();
  g.moveTo(x - s * 0.22, y - s * 0.78);
  g.lineTo(x - s * 0.05, y - s * 1.0);
  g.lineTo(x + s * 0.1, y - s * 0.82);
  g.closePath();
  g.fill();
}

function reeds(g: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: () => number): void {
  if (rnd() < 0.45) {
    g.fillStyle = 'rgba(70,130,150,0.55)';
    g.beginPath();
    g.ellipse(x, y, s * (0.8 + rnd()), s * 0.35, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = '#6a7a3a';
  g.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    const bx = x + (rnd() - 0.5) * s * 1.4;
    g.beginPath();
    g.moveTo(bx, y);
    g.lineTo(bx + (rnd() - 0.5) * 3, y - s * (0.6 + rnd() * 0.6));
    g.stroke();
  }
}

function coins(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1;
  ctx.fillStyle = '#e6b83e';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(x + (i % 2) * s * 0.7 - s * 0.3, y - i * s * 0.25, s * 0.5, s * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/** Månehjertet: en pulserende, rød sten. dim = sovende (uden for Blodmånen). */
function heartGem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, dim = false): void {
  const beat = 1 + (dim ? 0 : 0.12 * Math.max(0, Math.sin(time * 5)) ** 4);
  ctx.save();
  ctx.shadowColor = dim ? 'rgba(160,60,60,0.5)' : 'rgba(255,40,20,0.95)';
  ctx.shadowBlur = r * (dim ? 1 : 2.5);
  ctx.fillStyle = dim ? '#6a2a2a' : '#e0281a';
  ctx.strokeStyle = '#1a0606';
  ctx.lineWidth = Math.max(1.5, r * 0.15);
  const R = r * beat;
  ctx.beginPath();
  ctx.moveTo(x, y + R);
  ctx.bezierCurveTo(x - R * 1.4, y - R * 0.1, x - R * 0.8, y - R * 1.2, x, y - R * 0.45);
  ctx.bezierCurveTo(x + R * 0.8, y - R * 1.2, x + R * 1.4, y - R * 0.1, x, y + R);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,220,200,0.6)';
  ctx.beginPath();
  ctx.ellipse(x - R * 0.35, y - R * 0.35, R * 0.18, R * 0.1, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Glat værdistøj i [0,1] (til malet struktur og bløde grænser). */
function valueNoise(seed: number): (x: number, y: number) => number {
  const N = 256;
  const r = makeRng(seed * 7 + 3);
  const tab = new Float32Array(N * N);
  for (let i = 0; i < tab.length; i++) tab[i] = r();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = x - xi, v = y - yi;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const a = tab[((yi & 255) * N) + (xi & 255)], b = tab[((yi & 255) * N) + ((xi + 1) & 255)];
    const c = tab[(((yi + 1) & 255) * N) + (xi & 255)], d = tab[(((yi + 1) & 255) * N) + ((xi + 1) & 255)];
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  };
}
