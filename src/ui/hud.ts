// HUD i almindelig HTML oven på spillet: spillerkort, runde-banner og beskeder.
import type { Game } from '../game';
import { HELP } from '../data/controls';
import { deviceLabel, type DeviceId } from '../core/input';
import { AI_KNIGHT, KNIGHTS, type KnightDef } from '../data/knights';
import { MOON_NAMES } from '../world/adventure';
import { pathCost, TERRAIN_NAME } from '../world/mapgen';


import { AI_SLOT, type Combatant } from '../combat/match';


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
  name: HTMLElement;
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
  private menu = document.getElementById('menu')!;
  private menuButtons = [...document.querySelectorAll<HTMLButtonElement>('#menu button')];
  private mapbar = document.getElementById('mapbar')!;
  private log = document.getElementById('log')!;
  private cards: CardRefs[] = [];
  private bannerKey = '';

  constructor(private game: Game) {
    [...KNIGHTS, AI_KNIGHT].forEach((def, i) => this.cards.push(this.makeCard(def, i)));
    game.events = {
      onChange: () => this.refresh(),
      onDevice: (id, connected) => this.toast(`${deviceLabel(id)} ${connected ? 'tilsluttet' : 'frakoblet'}`),
      onToast: (text) => this.toast(text),
    };
    this.menuButtons.forEach((b, i) => b.addEventListener('click', () => { this.game.menuSelect(i); b.blur(); }));
    this.refresh();
  }

  private makeCard(def: KnightDef, i: number): CardRefs {
    const root = el('div', 'card empty');
    root.style.setProperty('--c', def.css);
    root.dataset.slot = String(i);
    const head = el('div', 'card-head');
    const wins = el('span', 'wins');
    const name = el('b', 'name', def.name);
    head.append(el('span', 'swatch'), name, wins);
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
    return { root, name, device, wins, hp, st, status, help, key: '' };
  }

  refresh(): void {
    const n = this.game.roster.count;
    const mode = this.game.mode;
    this.title.hidden = mode !== 'title';
    this.title.classList.toggle('ready', n > 0);
    this.menu.hidden = n === 0;
    this.menuButtons.forEach((b, i) => b.classList.toggle('active', i === this.game.menuIndex));
    this.joinbar.hidden = !(mode === 'lab' && n < 4);
    this.mapbar.hidden = !(mode === 'map' || mode === 'fight');
    this.log.hidden = mode !== 'map';
    document.body.classList.toggle('playing', mode !== 'title');
    document.body.classList.toggle('on-map', mode === 'map');
    this.updateMapbar();
    const m = this.game.match;
    this.cards[AI_SLOT].root.hidden = !m.hasAi;
    this.cardsEl.classList.toggle('five', m.hasAi);
    this.cards.forEach((c, slot) => {
      c.key = '';
      const device = slot === AI_SLOT ? null : this.game.roster.slots[slot];
      const inRound = m.inRound(slot);
      c.root.classList.toggle('empty', slot === AI_SLOT ? false : !device);
      c.root.classList.toggle('waiting', this.game.mode === 'lab' && !!device && !inRound);
      if (slot === AI_SLOT) {
        const foe = m.combatants.find((x) => x.slot === AI_SLOT);
        c.name.textContent = foe?.def.name ?? AI_KNIGHT.name;
        c.device.textContent = m.mode === 'duel' ? 'Fjende' : 'Computer-ridder';
        c.help.textContent = m.mode === 'duel' ? 'Hug oppefra skal undviges. Resten kan blokeres.' : 'Øv dig mod ham, eller få en ven til at trykke A';
      } else if (!device) {
        c.device.textContent = 'Ledig plads';
        c.help.textContent = 'Tryk A · Mellemrum · Enter';
      } else {
        const h = helpFor(device);
        const queued = this.game.mode === 'lab' && !inRound;
        c.device.textContent = deviceLabel(device) + (queued ? ` · i kø${m.queue.includes(slot) ? ` (nr. ${m.queue.indexOf(slot) + 1})` : ''}` : '');
        c.help.innerHTML = this.game.mode === 'map'
          ? `<b>${h.move}</b> vælg felt · <b>${h.fire}</b> gå (alle kan styre den, der har tur)`
          : `<b>${h.move}</b> går · <b>${h.fire}</b> sving · + retning: ↑ hug · ↘ udfald · ↗ stik · ↙ blok · ↓ undvig · ↖ kniv · ← bagud`;
      }
    });
  }

  /** Kaldes hver frame; rører kun DOM'en, når noget faktisk har ændret sig. */
  update(): void {
    const m = this.game.match;
    for (const c of m.combatants) this.updateCard(c);
    const adv = this.game.adventure;
    for (let slot = 0; slot < 5; slot++) {
      const hero = adv?.heroes.find((h) => h.slot === slot);
      if (hero && !m.inRound(slot)) {
        // På kortet: liv og guld.
        const card = this.cards[slot];
        const turn = adv!.current.slot === slot;
        const key = `map|${hero.hp.toFixed(0)}|${hero.gold}|${hero.kills}|${hero.deaths}|${turn}`;
        if (card.key === key) continue;
        card.key = key;
        card.root.classList.toggle('turn', turn);
        card.root.classList.remove('dead', 'exhausted', 'disconnected', 'waiting');
        card.wins.textContent = hero.kills ? `${hero.kills} ✦` : '';
        card.hp.style.width = `${(hero.hp / hero.maxHp) * 100}%`;
        card.st.style.width = '0%';
        card.status.textContent = `Guld: ${hero.gold}${hero.deaths ? ` · død ${hero.deaths}×` : ''}${turn ? ' · HAR TUR' : ''}`;
        continue;
      }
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
    if (card.name.textContent !== c.def.name) card.name.textContent = c.def.name;
    const f = c.fighter;
    const connected = c.slot === AI_SLOT || this.game.snapshotConnected(c);
    const hpPct = Math.max(0, f.hp / f.maxHp) * 100;
    const stPct = Math.max(0, f.stamina / f.maxStamina) * 100;
    const key = `${hpPct.toFixed(0)}|${stPct.toFixed(0)}|${f.state}|${f.blocking}|${f.height}|${f.exhausted}|${connected}|${this.game.match.wins[c.slot]}|${f.riposteTimer > 0}|${f.knives}`;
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
    else if (f.state === 'dodge') s = 'Undviger!';
    else if (f.exhausted) s = 'Udmattet';
    else s = f.blocking ? 'Blokerer (skulder og ned)' : `Knive: ${'🗡'.repeat(Math.max(0, f.knives)) || 'ingen'}`;
    if (!connected) s = 'Controller frakoblet, sæt den i igen';
    card.status.textContent = s;
  }

  private updateBanner(): void {
    const m = this.game.match;
    let title = '', sub = '', cls = '';
    if (m.phase === 'fight' && m.phaseTime < 1.4 && m.combatants.length > 1) {
      title = m.mode === 'duel' ? `${m.combatants[0].def.name} mod ${m.combatants[1].def.name}` : `Runde ${m.round}`;
      sub = 'Kæmp!';
      cls = 'start';
    } else if (m.phase === 'finish' || m.phase === 'between') {
      const anyDown = m.fighters.some((f) => f.state === 'down');
      title = m.winner ? `${m.winner.def.name} ${m.mode === 'duel' ? 'sejrer' : 'vinder runden'}` : 'Ingen overlevede';
      sub = m.winner && anyDown && m.phase === 'finish' ? 'Giv nådesstødet!' : m.mode === 'duel' ? 'Tilbage til kortet' : 'Ny runde om lidt';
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

  private updateMapbar(): void {
    const adv = this.game.adventure;
    if (!adv) return;
    const h = adv.current;
    const moon = MOON_NAMES[adv.moon];
    let hint = '';
    if (adv.phase === 'choose') hint = `Vælg felt med retning (${adv.points} bevægelsespoint), og tryk på knappen`;
    else if (adv.phase === 'moving') hint = 'Drager af sted …';
    else if (adv.phase === 'fight' && adv.fight) {
      const foe = adv.fight.foe.kind === 'hero' ? KNIGHTS[adv.fight.foe.slot].name : adv.fight.foe.name;
      hint = `${h.name} møder ${foe}!`;
    }
    const sel = adv.phase === 'choose' && adv.selected >= 0 ? adv.node(adv.selected) : null;
    let where = '';
    if (sel && sel.id === h.node) where = ' · Bliv her og hvil';
    else if (sel) {
      const cost = pathCost(adv.map, adv.options.get(sel.id) ?? []);
      where = ` · ${sel.kind === 'wild' ? adv.map.regions[sel.region].name : sel.name} (${TERRAIN_NAME[sel.terrain]}, ${cost} point)`;
    }
    this.mapbar.innerHTML = '';
    const top = el('div', 'mapbar-top');
    const who = el('b', undefined, `${h.name}s tur`);
    who.style.color = KNIGHTS[h.slot].css;
    top.append(who, el('span', undefined, ` · Runde ${adv.round} · `), el('span', adv.bloodMoon ? 'blood' : undefined, moon));
    this.mapbar.append(top, el('div', 'mapbar-hint', hint + where));
    this.log.innerHTML = '';
    for (const line of adv.log.slice(-5)) this.log.append(el('div', undefined, line));
    // Logbogen står i margenen til venstre for kortet.
    const mv = this.game.mapView;
    this.log.style.maxWidth = `${Math.max(140, mv.ox - 28)}px`;
    this.log.style.top = `${Math.max(80, mv.oy + 50)}px`;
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
