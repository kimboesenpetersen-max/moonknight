// Kortet over Askeriget, set oppefra som et gammelt, mørkt landkort. Alt tegnet i kode.
import { makeRng } from '../core/rng';
import { KNIGHTS } from '../data/knights';
import type { Adventure } from '../world/adventure';
import type { MapNode, WorldMap } from '../world/mapgen';

export interface TokenPos {
  slot: number;
  x: number;
  y: number;
}

const OUT = '#0c0709';

export class MapView {
  private bg: HTMLCanvasElement | null = null;
  private bgKey = '';
  /** Kortets placering på skærmen. */
  ox = 0;
  oy = 0;
  s = 10;

  constructor(private ctx: CanvasRenderingContext2D) {}

  layout(w: number, h: number, map: WorldMap, top: number, bottom: number): void {
    const availH = h - top - bottom;
    this.s = Math.min((w - 32) / map.width, availH / map.height);
    this.ox = (w - map.width * this.s) / 2;
    this.oy = top + (availH - map.height * this.s) / 2;
  }

  px(x: number): number {
    return this.ox + x * this.s;
  }

  py(y: number): number {
    return this.oy + y * this.s;
  }

  /** Terræn, regioner og veje tegnes én gang og genbruges. */
  private background(map: WorldMap, w: number, h: number, dpr: number): HTMLCanvasElement {
    const key = `${map.seed}|${w}|${h}|${dpr}|${this.s}`;
    if (this.bg && this.bgKey === key) return this.bg;
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const rnd = makeRng(map.seed);
    // Mørk ramme
    g.fillStyle = '#0d070b';
    g.fillRect(0, 0, w, h);
    // Regioner som kantede flader (grove celler farvet efter nærmeste region).
    const cell = 2;
    for (let y = 0; y < map.height; y += cell) {
      for (let x = 0; x < map.width; x += cell) {
        const cx = x + cell / 2 + (rnd() - 0.5) * 1.6, cy = y + cell / 2 + (rnd() - 0.5) * 1.6;
        let best = 0, bd = Infinity;
        map.regions.forEach((r, i) => {
          const d = Math.hypot((cx - r.x) * 0.9, cy - r.y);
          if (d < bd) { bd = d; best = i; }
        });
        const base = map.regions[best].color;
        g.fillStyle = shade(base, 0.85 + rnd() * 0.3);
        g.fillRect(this.px(x), this.py(y), cell * this.s + 0.6, cell * this.s + 0.6);
      }
    }
    // Strukturer pr. region: træer, sten, mose, aske.
    for (let i = 0; i < 520; i++) {
      const x = rnd() * map.width, y = rnd() * map.height;
      let best = 0, bd = Infinity;
      map.regions.forEach((r, k) => {
        const d = Math.hypot((x - r.x) * 0.9, y - r.y);
        if (d < bd) { bd = d; best = k; }
      });
      const id = map.regions[best].id;
      const X = this.px(x), Y = this.py(y), s = this.s;
      g.globalAlpha = 0.55;
      if (id === 'grenskov') { g.fillStyle = '#121a10'; tri(g, X, Y, s * 0.6, s * 1.4); }
      else if (id === 'knogle') { g.fillStyle = '#4a4448'; tri(g, X, Y, s * 0.9, s * 0.9); }
      else if (id === 'sortmose') { g.fillStyle = '#0e1614'; g.beginPath(); g.ellipse(X, Y, s * 0.8, s * 0.3, 0, 0, Math.PI * 2); g.fill(); }
      else if (id === 'ruin') { g.fillStyle = '#4a423a'; g.fillRect(X, Y - s * 0.6, s * 0.3, s * 0.6); }
      else if (id === 'braendte') { g.strokeStyle = '#5a4320'; g.lineWidth = 1; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + s * 0.2, Y - s * 0.5); g.stroke(); }
      else { g.fillStyle = '#3e3448'; g.fillRect(X, Y, s * 0.25, s * 0.25); }
      g.globalAlpha = 1;
    }
    // Veje
    g.strokeStyle = '#7a5a36';
    g.lineWidth = Math.max(1.5, this.s * 0.28);
    g.setLineDash([this.s * 0.7, this.s * 0.45]);
    g.lineCap = 'round';
    for (const [a, b] of map.edges) {
      const A = map.nodes[a], B = map.nodes[b];
      g.beginPath();
      g.moveTo(this.px(A.x), this.py(A.y));
      g.lineTo(this.px(B.x), this.py(B.y));
      g.stroke();
    }
    g.setLineDash([]);
    // Regionernes navne
    g.textAlign = 'center';
    g.font = `700 ${Math.max(10, this.s * 1.5)}px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif`;
    for (const r of map.regions) {
      g.fillStyle = 'rgba(233,220,198,0.22)';
      g.fillText(r.name.toUpperCase(), this.px(r.x), this.py(r.y + (r.id === 'dal' ? 6 : 0)));
      g.font = `600 ${Math.max(8, this.s * 0.95)}px system-ui, sans-serif`;
      g.fillStyle = r.danger === 3 ? 'rgba(220,70,50,0.45)' : r.danger === 2 ? 'rgba(220,160,70,0.4)' : 'rgba(160,200,140,0.35)';
      g.fillText('☠'.repeat(r.danger), this.px(r.x), this.py(r.y + (r.id === 'dal' ? 6 : 0)) + this.s * 1.3);
      g.font = `700 ${Math.max(10, this.s * 1.5)}px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif`;
    }
    // Vignet og kant
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#5a4320';
    g.lineWidth = 2;
    g.strokeRect(this.px(0), this.py(0), map.width * this.s, map.height * this.s);
    this.bg = c;
    this.bgKey = key;
    return c;
  }

  draw(adv: Adventure, w: number, h: number, dpr: number, time: number, tokens: TokenPos[]): void {
    const { ctx } = this;
    const map = adv.map;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(this.background(map, w, h, dpr), 0, 0, w, h);
    const s = this.s;

    // Valgt rute
    if (adv.phase === 'choose' && adv.options.has(adv.selected)) {
      const path = adv.options.get(adv.selected)!;
      ctx.strokeStyle = 'rgba(255,210,120,0.85)';
      ctx.lineWidth = Math.max(2, s * 0.35);
      ctx.lineCap = 'round';
      ctx.beginPath();
      path.forEach((id, i) => {
        const n = map.nodes[id];
        if (i === 0) ctx.moveTo(this.px(n.x), this.py(n.y));
        else ctx.lineTo(this.px(n.x), this.py(n.y));
      });
      ctx.stroke();
    }

    for (const n of map.nodes) this.drawNode(n, adv, time);

    // Mulige felter og det markerede
    if (adv.phase === 'choose') {
      for (const id of adv.options.keys()) {
        const n = map.nodes[id];
        const sel = id === adv.selected;
        ctx.strokeStyle = sel ? '#ffd27a' : 'rgba(255,210,120,0.45)';
        ctx.lineWidth = sel ? Math.max(2.5, s * 0.35) : Math.max(1.5, s * 0.18);
        ctx.beginPath();
        ctx.arc(this.px(n.x), this.py(n.y), s * (sel ? 2.1 + Math.sin(time * 6) * 0.2 : 1.7), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Riddernes brikker
    const byNode = new Map<string, number>();
    for (const t of tokens) {
      const key = `${Math.round(t.x * 2)}|${Math.round(t.y * 2)}`;
      const k = byNode.get(key) ?? 0;
      byNode.set(key, k + 1);
      this.drawToken(t, k, adv.current.slot === t.slot, time);
    }
    this.drawMoon(adv, w, time);
    this.drawLegend(adv, w);
  }

  /** Forklaring: hvad terrænet koster. */
  private drawLegend(adv: Adventure, w: number): void {
    const { ctx } = this;
    const items: [string, string][] = [['Åbent land', '1'], ['Skov', '2'], ['Sump', '2'], ['Vadested', '2'], ['Bjerge', '3']];
    const fs = Math.max(10, this.s * 0.95);
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    const x = w - Math.max(130, fs * 10), y0 = this.oy + this.s * 7;
    ctx.fillStyle = 'rgba(13,7,11,0.7)';
    ctx.fillRect(x - 8, y0 - fs * 1.4, Math.max(125, fs * 9.5), fs * 1.5 * (items.length + 1) + 6);
    ctx.fillStyle = 'rgba(233,220,198,0.9)';
    ctx.fillText(`Bevægelse: ${adv.points} point`, x, y0);
    items.forEach(([name, c], i) => {
      ctx.fillStyle = 'rgba(233,220,198,0.7)';
      ctx.fillText(`${name}: ${c}`, x, y0 + fs * 1.5 * (i + 1));
    });
  }

  private drawNode(n: MapNode, adv: Adventure, time: number): void {
    const { ctx } = this;
    const X = this.px(n.x), Y = this.py(n.y), s = this.s;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUT;
    ctx.lineWidth = Math.max(1, s * 0.12);
    // Fundament
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(X, Y + s * 0.6, s * 1.3, s * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    if (n.kind === 'cave' && n.terrain !== 'plain') this.drawTerrain(n, time, 0.55);
    switch (n.kind) {
      case 'castle': {
        const col = KNIGHTS[n.owner!].css;
        ctx.fillStyle = '#4a4448';
        rect(ctx, X - s * 1.1, Y - s * 1.2, s * 2.2, s * 1.8);
        rect(ctx, X - s * 1.4, Y - s * 2.0, s * 0.7, s * 2.6);
        rect(ctx, X + s * 0.7, Y - s * 2.0, s * 0.7, s * 2.6);
        ctx.fillStyle = '#1a0f10';
        rect(ctx, X - s * 0.35, Y - s * 0.2, s * 0.7, s * 0.8);
        // Fane i ridderens farve
        ctx.strokeStyle = OUT;
        ctx.beginPath();
        ctx.moveTo(X, Y - s * 1.2);
        ctx.lineTo(X, Y - s * 3.0);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(X, Y - s * 3.0);
        ctx.lineTo(X + s * 1.3 + Math.sin(time * 3 + n.id) * s * 0.15, Y - s * 2.6);
        ctx.lineTo(X, Y - s * 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'town': {
        for (const [dx, dy, k] of [[-0.9, 0.1, 0.9], [0.5, 0.2, 1], [-0.1, -0.5, 1.1]] as const) {
          const x = X + dx * s, y = Y + dy * s, z = k * s;
          ctx.fillStyle = '#5a4a3a';
          rect(ctx, x - z * 0.55, y - z * 0.5, z * 1.1, z * 0.8);
          ctx.fillStyle = '#6a2a1e';
          ctx.beginPath();
          ctx.moveTo(x - z * 0.7, y - z * 0.45);
          ctx.lineTo(x, y - z * 1.15);
          ctx.lineTo(x + z * 0.7, y - z * 0.45);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,190,90,0.85)';
          ctx.fillRect(x - z * 0.12, y - z * 0.25, z * 0.22, z * 0.25);
        }
        break;
      }
      case 'cave': {
        ctx.fillStyle = n.looted ? '#3a3438' : '#4a4448';
        ctx.beginPath();
        ctx.moveTo(X - s * 1.5, Y + s * 0.5);
        ctx.lineTo(X - s * 1.0, Y - s * 1.0);
        ctx.lineTo(X - s * 0.1, Y - s * 1.5);
        ctx.lineTo(X + s * 1.0, Y - s * 1.1);
        ctx.lineTo(X + s * 1.5, Y + s * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#050304';
        ctx.beginPath();
        ctx.moveTo(X - s * 0.6, Y + s * 0.5);
        ctx.quadraticCurveTo(X, Y - s * 1.2, X + s * 0.6, Y + s * 0.5);
        ctx.closePath();
        ctx.fill();
        if (n.looted) {
          ctx.strokeStyle = 'rgba(200,180,150,0.6)';
          ctx.lineWidth = Math.max(1.5, s * 0.2);
          ctx.beginPath();
          ctx.moveTo(X - s * 0.5, Y - s * 0.6); ctx.lineTo(X + s * 0.5, Y + s * 0.3);
          ctx.moveTo(X + s * 0.5, Y - s * 0.6); ctx.lineTo(X - s * 0.5, Y + s * 0.3);
          ctx.stroke();
        } else {
          // To glødende øjne i mørket.
          ctx.fillStyle = `rgba(255,60,30,${0.5 + 0.4 * Math.sin(time * 2 + n.id)})`;
          ctx.fillRect(X - s * 0.2, Y - s * 0.1, s * 0.12, s * 0.08);
          ctx.fillRect(X + s * 0.08, Y - s * 0.1, s * 0.12, s * 0.08);
        }
        break;
      }
      case 'shrine': {
        ctx.save();
        ctx.shadowColor = 'rgba(140,170,255,0.8)';
        ctx.shadowBlur = s * (0.8 + 0.4 * Math.sin(time * 2 + n.id));
        ctx.fillStyle = '#6a6470';
        ctx.beginPath();
        ctx.moveTo(X - s * 0.45, Y + s * 0.5);
        ctx.lineTo(X - s * 0.35, Y - s * 1.6);
        ctx.lineTo(X, Y - s * 1.9);
        ctx.lineTo(X + s * 0.35, Y - s * 1.6);
        ctx.lineTo(X + s * 0.45, Y + s * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(170,200,255,0.8)';
        ctx.lineWidth = Math.max(1, s * 0.12);
        ctx.beginPath();
        ctx.moveTo(X, Y - s * 1.3); ctx.lineTo(X, Y - s * 0.3);
        ctx.moveTo(X - s * 0.25, Y - s * 1.0); ctx.lineTo(X + s * 0.25, Y - s * 1.0);
        ctx.stroke();
        break;
      }
      case 'altar': {
        const blood = adv.bloodMoon;
        ctx.save();
        ctx.shadowColor = blood ? 'rgba(255,40,20,0.95)' : 'rgba(200,200,230,0.4)';
        ctx.shadowBlur = s * (blood ? 3 + Math.sin(time * 3) : 1.2);
        ctx.fillStyle = blood ? '#7a1a12' : '#4a4452';
        ctx.beginPath();
        ctx.ellipse(X, Y, s * 2.2, s * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.fillStyle = '#6a6470';
          rect(ctx, X + Math.cos(a) * s * 2.6 - s * 0.2, Y + Math.sin(a) * s * 1.5 - s * 0.9, s * 0.4, s * 1.0);
        }
        ctx.fillStyle = blood ? '#e2492c' : '#d9d0c0';
        ctx.beginPath();
        ctx.arc(X, Y - s * 0.1, s * 0.6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default:
        this.drawTerrain(n, time);
    }
    if (n.gold > 0) {
      ctx.fillStyle = '#e6b83e';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(X + s * (0.9 + i * 0.25), Y + s * (0.4 - i * 0.18), s * 0.35, s * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    if (n.kind === 'town' || n.kind === 'cave' || n.kind === 'shrine') {
      ctx.font = `600 ${Math.max(9, s * 0.85)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,220,198,0.75)';
      ctx.fillText(n.name, X, Y + s * 1.9);
    }
  }

  /** Terrænmærke: skov, sump, vadested, bjerge eller åbent land. */
  private drawTerrain(n: MapNode, time: number, scale = 1): void {
    const { ctx } = this;
    const X = this.px(n.x), Y = this.py(n.y), s = this.s * scale;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = Math.max(1, this.s * 0.12);
    switch (n.terrain) {
      case 'forest':
        for (const [dx, dy, k] of [[-0.8, 0.2, 1], [0.7, 0.3, 0.9], [0, -0.3, 1.2]] as const) {
          ctx.fillStyle = '#18301a';
          ctx.beginPath();
          ctx.moveTo(X + dx * s - 0.55 * k * s, Y + dy * s + 0.5 * s);
          ctx.lineTo(X + dx * s, Y + dy * s - 1.3 * k * s);
          ctx.lineTo(X + dx * s + 0.55 * k * s, Y + dy * s + 0.5 * s);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        break;
      case 'mountain':
        ctx.fillStyle = '#5a5258';
        ctx.beginPath();
        ctx.moveTo(X - 1.5 * s, Y + 0.6 * s);
        ctx.lineTo(X - 0.4 * s, Y - 1.4 * s);
        ctx.lineTo(X + 0.2 * s, Y - 0.5 * s);
        ctx.lineTo(X + 0.7 * s, Y - 1.0 * s);
        ctx.lineTo(X + 1.5 * s, Y + 0.6 * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#c9c4c8';
        ctx.beginPath();
        ctx.moveTo(X - 0.75 * s, Y - 0.75 * s);
        ctx.lineTo(X - 0.4 * s, Y - 1.4 * s);
        ctx.lineTo(X - 0.1 * s, Y - 0.9 * s);
        ctx.closePath();
        ctx.fill();
        break;
      case 'swamp':
        ctx.fillStyle = '#243228';
        ctx.beginPath();
        ctx.ellipse(X, Y + 0.2 * s, 1.4 * s, 0.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#6a7a4a';
        for (const dx of [-0.6, -0.2, 0.3, 0.7]) {
          ctx.beginPath();
          ctx.moveTo(X + dx * s, Y + 0.2 * s);
          ctx.lineTo(X + dx * s + 0.1 * s, Y - 0.9 * s);
          ctx.stroke();
        }
        break;
      case 'water':
        ctx.fillStyle = '#1e3a52';
        ctx.beginPath();
        ctx.ellipse(X, Y + 0.1 * s, 1.5 * s, 0.75 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = `rgba(170,200,230,${0.5 + 0.3 * Math.sin(time * 2 + n.id)})`;
        ctx.beginPath();
        ctx.moveTo(X - 0.8 * s, Y); ctx.quadraticCurveTo(X - 0.4 * s, Y - 0.25 * s, X, Y);
        ctx.quadraticCurveTo(X + 0.4 * s, Y + 0.25 * s, X + 0.8 * s, Y);
        ctx.stroke();
        break;
      default:
        ctx.fillStyle = '#2a1e16';
        ctx.beginPath();
        ctx.arc(X, Y, 0.55 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
  }

  private drawToken(t: TokenPos, stackIndex: number, active: boolean, time: number): void {
    const { ctx } = this;
    const s = this.s, def = KNIGHTS[t.slot];
    const X = this.px(t.x) + stackIndex * s * 1.3 - (stackIndex ? s * 0.6 : 0);
    const Y = this.py(t.y) - s * 1.4 - (active ? Math.abs(Math.sin(time * 4)) * s * 0.5 : 0);
    ctx.lineWidth = Math.max(1.5, s * 0.15);
    ctx.strokeStyle = OUT;
    if (active) {
      ctx.save();
      ctx.shadowColor = def.css;
      ctx.shadowBlur = s * 2;
    }
    // Skjoldformet brik med hjelm
    ctx.fillStyle = def.css;
    ctx.beginPath();
    ctx.moveTo(X - s * 0.9, Y - s * 0.9);
    ctx.lineTo(X + s * 0.9, Y - s * 0.9);
    ctx.lineTo(X + s * 0.9, Y + s * 0.1);
    ctx.quadraticCurveTo(X + s * 0.8, Y + s * 0.9, X, Y + s * 1.2);
    ctx.quadraticCurveTo(X - s * 0.8, Y + s * 0.9, X - s * 0.9, Y + s * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (active) ctx.restore();
    ctx.fillStyle = '#c9ccd2';
    rect(ctx, X - s * 0.45, Y - s * 0.6, s * 0.9, s * 0.9);
    ctx.fillStyle = OUT;
    ctx.fillRect(X - s * 0.35, Y - s * 0.25, s * 0.7, s * 0.12);
  }

  private drawMoon(adv: Adventure, w: number, time: number): void {
    const { ctx } = this;
    const r = Math.max(16, this.s * 2.6);
    const X = w - r * 1.8, Y = this.oy + r * 1.4;
    const blood = adv.bloodMoon;
    ctx.save();
    ctx.shadowColor = blood ? 'rgba(255,40,20,0.9)' : 'rgba(220,220,255,0.35)';
    ctx.shadowBlur = r * (blood ? 1.2 + 0.3 * Math.sin(time * 3) : 0.6);
    ctx.fillStyle = '#1a1418';
    ctx.beginPath();
    ctx.arc(X, Y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Lyst område efter fase: 0 ny (tynd segl), 1 halv, 2 fuld, 3 blod (fuld, rød).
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

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
}

function tri(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x, y - h);
  g.lineTo(x + w / 2, y);
  g.closePath();
  g.fill();
}

function shade(hexColor: string, k: number): string {
  const n = parseInt(hexColor.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * k), g = Math.min(255, ((n >> 8) & 255) * k), b = Math.min(255, (n & 255) * k);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
