// HUD i almindelig HTML oven på spillet: spillerkort, runde-banner og beskeder.
import type { Game } from '../game';
import { HELP } from '../data/controls';
import { deviceLabel, type DeviceId } from '../core/input';
import { AI_KNIGHT, KNIGHTS, type KnightDef } from '../data/knights';
import { AI_SLOT, type Combatant } from '../combat/match';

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
  wins: HTMLElement;
  hp: HTMLElement;
  st: HTMLElement;
  status: HTMLElement;
  help: HTMLElement;
  key: string;
}

export class Hud {
  private title = document.getElementById('title')!;
  private joinbar = document.getElementById('joinbar')!;
  private cardsEl = document.getElementById('cards')!;
  private toasts = document.getElementById('toasts')!;
  private banner = document.getElementById('banner')!;
  private cards: CardRefs[] = [];
  private bannerKey = '';

  constructor(private game: Game) {
    [...KNIGHTS, AI_KNIGHT].forEach((def, i) => this.cards.push(this.makeCard(def, i)));
    game.events = {
      onChange: () => this.refresh(),
      onDevice: (id, connected) => this.toast(`${deviceLabel(id)} ${connected ? 'tilsluttet' : 'frakoblet'}`),
    };
    this.refresh();
  }

  private makeCard(def: KnightDef, i: number): CardRefs {
    const root = el('div', 'card empty');
    root.style.setProperty('--c', def.css);
    root.dataset.slot = String(i);
    const head = el('div', 'card-head');
    const wins = el('span', 'wins');
    head.append(el('span', 'swatch'), el('b', 'name', def.name), wins);
    const device = el('div', 'device', 'Ledig plads');
    const bars = el('div', 'bars');
    const hpBar = el('div', 'bar hp'), stBar = el('div', 'bar st');
    const hp = el('i'), st = el('i');
    hpBar.append(hp);
    stBar.append(st);
    bars.append(hpBar, stBar);
    const status = el('div', 'status');
    const help = el('div', 'help', 'Tryk A · Mellemrum · Enter');
    root.append(head, device, bars, status, help);
    if (i === AI_SLOT) root.hidden = true;
    this.cardsEl.append(root);
    return { root, device, wins, hp, st, status, help, key: '' };
  }

  refresh(): void {
    const n = this.game.roster.count;
    this.title.hidden = n > 0;
    this.joinbar.hidden = n === 0 || n >= 4;
    document.body.classList.toggle('playing', n > 0);
    const m = this.game.match;
    this.cards[AI_SLOT].root.hidden = !m.hasAi;
    this.cardsEl.classList.toggle('five', m.hasAi);
    this.cards.forEach((c, slot) => {
      c.key = '';
      const device = slot === AI_SLOT ? null : this.game.roster.slots[slot];
      const inRound = m.inRound(slot);
      c.root.classList.toggle('empty', slot === AI_SLOT ? false : !device);
      c.root.classList.toggle('waiting', !!device && !inRound);
      if (slot === AI_SLOT) {
        c.device.textContent = 'Computer-ridder';
        c.help.textContent = 'Øv dig mod ham, eller få en ven til at trykke A';
      } else if (!device) {
        c.device.textContent = 'Ledig plads';
        c.help.textContent = 'Tryk A · Mellemrum · Enter';
      } else {
        const h = helpFor(device);
        c.device.textContent = deviceLabel(device) + (inRound ? '' : ` · i kø${m.queue.includes(slot) ? ` (nr. ${m.queue.indexOf(slot) + 1})` : ''}`);
        c.help.innerHTML = `<b>${h.attack}</b> hug · <b>${h.thrust}</b> stik · <b>${h.block}</b> blok · <b>${h.special}</b> modstød · <b>${h.height}</b> højde`;
      }
    });
  }

  /** Kaldes hver frame; rører kun DOM'en, når noget faktisk har ændret sig. */
  update(): void {
    const m = this.game.match;
    for (const c of m.combatants) this.updateCard(c);
    for (let slot = 0; slot < 5; slot++) {
      if (!m.inRound(slot)) {
        const card = this.cards[slot];
        const w = m.wins[slot];
        const key = `out|${w}`;
        if (card.key === key) continue;
        card.key = key;
        card.wins.textContent = w ? `${w} ✦` : '';
        card.hp.style.width = '0%';
        card.st.style.width = '0%';
        card.status.textContent = '';
      }
    }
    this.updateBanner();
  }

  private updateCard(c: Combatant): void {
    const card = this.cards[c.slot];
    const f = c.fighter;
    const connected = c.slot === AI_SLOT || this.game.snapshotConnected(c);
    const hpPct = Math.max(0, f.hp / f.maxHp) * 100;
    const stPct = Math.max(0, f.stamina / f.maxStamina) * 100;
    const key = `${hpPct.toFixed(0)}|${stPct.toFixed(0)}|${f.state}|${f.blocking}|${f.height}|${f.exhausted}|${connected}|${this.game.match.wins[c.slot]}|${f.riposteTimer > 0}`;
    if (key === card.key) return;
    card.key = key;
    card.hp.style.width = `${hpPct}%`;
    card.st.style.width = `${stPct}%`;
    card.root.classList.toggle('exhausted', f.exhausted);
    card.root.classList.toggle('dead', f.state === 'dead' || f.state === 'down');
    card.root.classList.toggle('disconnected', !connected);
    const w = this.game.match.wins[c.slot];
    card.wins.textContent = w ? `${w} ✦` : '';
    let s: string;
    if (f.state === 'dead') s = `Død · ${f.causeOfDeath}`;
    else if (f.state === 'down') s = `Nedlagt · ${f.causeOfDeath}`;
    else if (f.riposteTimer > 0) s = 'MODSTØD NU!';
    else if (f.state === 'stagger') s = 'Vakler!';
    else if (f.exhausted) s = 'Udmattet';
    else s = `Garde: ${HEIGHT_NAMES[f.height]}${f.blocking ? (f.height === -1 ? ' · lav blok' : ' · høj blok') : ''}`;
    if (!connected) s = 'Controller frakoblet, sæt den i igen';
    card.status.textContent = s;
  }

  private updateBanner(): void {
    const m = this.game.match;
    let title = '', sub = '', cls = '';
    if (m.phase === 'fight' && m.phaseTime < 1.4 && m.combatants.length > 1) {
      title = `Runde ${m.round}`;
      sub = 'Kæmp!';
      cls = 'start';
    } else if (m.phase === 'finish' || m.phase === 'between') {
      const anyDown = m.fighters.some((f) => f.state === 'down');
      title = m.winner ? `${m.winner.def.name} vinder runden` : 'Ingen overlevede';
      sub = m.winner && anyDown && m.phase === 'finish' ? 'Giv nådesstødet!' : 'Ny runde om lidt';
      cls = 'win';
    }
    const key = `${title}|${sub}`;
    if (key === this.bannerKey) return;
    this.bannerKey = key;
    this.banner.hidden = !title;
    this.banner.className = cls;
    this.banner.innerHTML = '';
    if (title) {
      const h = el('div', 'banner-title', title);
      if (m.winner && cls === 'win') h.style.color = m.winner.def.css;
      this.banner.append(h, el('div', 'banner-sub', sub));
    }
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
