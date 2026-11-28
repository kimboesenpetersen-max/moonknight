// HUD i almindelig HTML oven på 3D-billedet: titel, spillerkort, beskeder og knapper.
import type { Game, KnightState } from '../game';
import { HELP } from '../data/controls';
import { deviceLabel, type DeviceId } from '../core/input';
import { KNIGHTS } from '../data/knights';

const HEIGHT_NAMES = { 1: 'Høj', 0: 'Mellem', '-1': 'Lav' } as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function helpFor(device: DeviceId) {
  return device.startsWith('pad-') ? HELP.pad : HELP[device as 'kb-left' | 'kb-right'];
}

interface CardRefs {
  root: HTMLElement;
  device: HTMLElement;
  guard: HTMLElement;
  shield: HTMLElement;
  help: HTMLElement;
  lastKey: string;
}

export class Hud {
  private title = document.getElementById('title')!;
  private joinbar = document.getElementById('joinbar')!;
  private cardsEl = document.getElementById('cards')!;
  private toasts = document.getElementById('toasts')!;
  private cards: CardRefs[] = [];

  constructor(private game: Game) {
    KNIGHTS.forEach((def, i) => {
      const root = el('div', 'card empty');
      root.style.setProperty('--c', def.css);
      root.dataset.slot = String(i);
      const head = el('div', 'card-head');
      head.append(el('span', 'swatch'), el('b', 'name', def.name));
      const device = el('div', 'device', 'Ledig plads');
      const status = el('div', 'status');
      const guard = el('span', 'guard');
      const shield = el('span', 'shield');
      status.append(guard, shield);
      const help = el('div', 'help', 'A · Mellemrum · Enter');
      root.append(head, device, status, help);
      this.cardsEl.append(root);
      this.cards.push({ root, device, guard, shield, help, lastKey: '' });
    });
    game.events = {
      onChange: () => this.refresh(),
      onJoin: (k) => this.toast(`${k.def.name} træder ind i arenaen`, k.def.css),
      onLeave: (k) => this.toast(`${k.def.name} forlader arenaen`, k.def.css),
      onDevice: (id, connected) => this.toast(`${deviceLabel(id)} ${connected ? 'tilsluttet' : 'frakoblet'}`),
    };
    this.refresh();
  }

  refresh(): void {
    const n = this.game.roster.count;
    this.title.hidden = n > 0;
    this.joinbar.hidden = n === 0 || n >= 4;
    document.body.classList.toggle('playing', n > 0);
    this.game.knights.forEach((k, i) => this.fillCard(this.cards[i], k));
  }

  private fillCard(c: CardRefs, k: KnightState): void {
    c.root.classList.toggle('empty', !k.active);
    c.lastKey = '';
    if (!k.active || !k.device) {
      c.device.textContent = 'Ledig plads';
      c.help.textContent = 'Tryk A · Mellemrum · Enter';
      c.guard.textContent = '';
      c.shield.textContent = '';
      return;
    }
    const h = helpFor(k.device);
    c.device.textContent = deviceLabel(k.device);
    c.help.textContent = `Gå: ${h.move} · Garde: ${h.height} · Skjold: ${h.block} · Forlad: ${h.leave}`;
  }

  /** Kaldes hver frame; rører kun DOM'en, når noget faktisk har ændret sig. */
  update(): void {
    this.game.knights.forEach((k, i) => {
      if (!k.active) return;
      const c = this.cards[i];
      const key = `${k.height}|${k.blocking}|${k.connected}`;
      if (key === c.lastKey) return;
      c.lastKey = key;
      c.guard.textContent = `Garde: ${HEIGHT_NAMES[k.height]}`;
      c.shield.textContent = k.blocking ? (k.height === -1 ? 'Lav blok' : 'Høj blok') : '';
      c.root.classList.toggle('disconnected', !k.connected);
      c.device.textContent = k.device ? deviceLabel(k.device) + (k.connected ? '' : ' (frakoblet, sæt den i igen)') : '';
    });
  }

  toast(text: string, color?: string): void {
    const t = el('div', 'toast', text);
    if (color) t.style.setProperty('--c', color);
    this.toasts.append(t);
    while (this.toasts.children.length > 4) this.toasts.firstElementChild?.remove();
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
  }
}
