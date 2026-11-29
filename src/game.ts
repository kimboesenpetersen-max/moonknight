// Kamp-laboratoriet i 2D: kampen ses fra siden som i originalen, men pladsen har dybde,
// så man kan gå op og ned. Altid én mod én; flere spillere står i kø.
import { Sound } from './core/audio';
import { InputManager, deviceLabel, type Controls, type DeviceId } from './core/input';
import { makeRng } from './core/rng';
import { Roster } from './core/roster';
import type { CombatEvent, FState, Fighter, Part } from './combat/fighter';
import { AI_SLOT, Match, type Combatant, type DuelSide } from './combat/match';
import { KNIGHTS } from './data/knights';
import { scaledMonster } from './data/monsters';
import { RELICS } from './data/items';
import type { ThemeName } from './render/stage';
import { MapView } from './render/map2d';
import { Adventure } from './world/adventure';
import { regionAt } from './world/mapgen';
import { tuning } from './data/tuning';
import { Effects, Trail } from './render/effects2d';
import { dampPose, drawKnife, limbAnchor, palette, poseRate, restPose, solve, targetPose, type Joints, type Rig } from './render/knight2d';
import { Stage } from './render/stage';
import { adjustPose, drawFigure } from './render/monsters2d';
import { Floaters, type WorldPos } from './ui/floaters';

interface View {
  c: Combatant;
  joints: Joints;
  rig: Rig;
  trail: Trail;
  walkPhase: number;
  stepCount: number;
  lastState: FState;
  flash: number;
}

/** En menu oven på kortet (by, skattekiste, lejr, sejr). Styres med op/ned og knappen. */
export interface Panel {
  kind: 'town' | 'loot' | 'camp' | 'won';
  title: string;
  text: string;
  options: { id: string; group: string; label: string; price: string; enabled: boolean }[];
  index: number;
}

/** Kampplads efter region. */
const REGION_THEME: Record<string, ThemeName> = { grenskov: 'forest', sortmose: 'swamp', knogle: 'bones', ruin: 'ruin', braendte: 'field', dal: 'dal' };

export interface GameEvents {
  onChange?(): void;
  onDevice?(id: DeviceId, connected: boolean): void;
  onCombat?(e: CombatEvent, game: Game): void;
  onToast?(text: string): void;
}

const MAX_DT = 1 / 20;
const PART_Y: Record<Part, number> = { head: 1.78, torso: 1.3, swordArm: 1.35, offArm: 1.35, legL: 0.5, legR: 0.5 };
const SEVER_TEXT: Partial<Record<Part, string>> = { head: 'HALSHUGGET!', swordArm: 'SVÆRDARMEN AF!', offArm: 'ARMEN AF!', legL: 'BENET AF!', legR: 'BENET AF!' };
const LINE = 0.022;

export class Game {
  readonly stage: Stage;
  readonly input = new InputManager();
  readonly roster = new Roster();
  readonly sound = new Sound();
  readonly match: Match;
  readonly fx = new Effects();
  readonly floaters: Floaters;
  private views = new Map<number, View>();
  private time = 0;
  private freeze = 0;
  private shake = 0;
  private knownDevices = new Set<DeviceId>();
  private raf = 0;
  private last = 0;
  private lastControls = new Map<DeviceId, Controls>();
  frames = 0;
  events: GameEvents = {};
  /** title = titel og menu, lab = kamp-laboratoriet, map = kortet, fight = kamp fra kortet. */
  mode: 'title' | 'lab' | 'map' | 'fight' = 'title';
  menuIndex = 0;
  adventure: Adventure | null = null;
  readonly mapView: MapView;
  /** Nedtælling fra "X møder Y" til kampen starter. */
  fightIntro = 0;
  private stepTimer = 0;
  private lastLeft = -1;
  private navPrev = new Map<DeviceId, number>();
  private quitAsked = 0;
  /** Menuen oven på kortet, hvis nogen. */
  panel: Panel | null = null;
  private campOpen = false;
  private panelKey = '';

  constructor(canvas: HTMLCanvasElement, overlay: HTMLElement) {
    this.stage = new Stage(canvas);
    this.mapView = new MapView(this.stage.ctx);
    this.floaters = new Floaters(overlay);
    this.match = new Match(tuning, makeRng(Date.now() % 100000));
  }

  start(): void {
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(MAX_DT, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.tick(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
  }

  resize(): void {
    this.stage.resize();
  }

  private entrants() {
    return this.roster.slots.flatMap((d, slot) => (d ? [{ slot, device: d }] : []));
  }

  join(device: DeviceId): boolean {
    if (this.mode === 'map' || this.mode === 'fight') return false; // eventyret er i gang
    const slot = this.roster.join(device);
    if (slot === -1) return false;
    this.sound.join();
    if (this.mode === 'lab') this.match.setEntrants(this.entrants());
    this.events.onChange?.();
    return true;
  }

  leave(device: DeviceId): boolean {
    const slot = this.roster.leave(device);
    if (slot === -1) return false;
    if (this.mode === 'lab') this.match.setEntrants(this.entrants());
    this.events.onChange?.();
    return true;
  }

  /** Titelmenuen: vælg eventyr eller kamp-laboratoriet. */
  menuSelect(index: number): void {
    if (this.roster.count === 0) return;
    this.menuIndex = index;
    if (index === 0) this.startAdventure();
    else this.startLab();
  }

  startLab(): void {
    this.mode = 'lab';
    this.match.reset();
    this.match.setEntrants(this.entrants());
    this.events.onChange?.();
  }

  startAdventure(seed?: number): void {
    const slots = this.entrants().map((e) => e.slot);
    if (!slots.length) return;
    this.adventure = new Adventure(slots, tuning.hpMax, Math.random, seed, tuning.moveRange);
    this.adventure.ambushRate = tuning.ambushRate;
    this.panel = null;
    this.campOpen = false;
    this.match.reset();
    this.fightIntro = 0;
    this.mode = 'map';
    this.sound.victory();
    this.events.onChange?.();
  }

  /** Afbryd eventyret: kræver to tryk inden for 1,5 s, så det ikke sker ved et uheld. */
  requestTitle(): void {
    const now = performance.now();
    if (this.mode === 'lab' || now - this.quitAsked < 1500) {
      this.quitAsked = 0;
      this.toTitle();
    } else {
      this.quitAsked = now;
      this.events.onToast?.('Tryk igen for at afslutte eventyret');
    }
  }

  toTitle(): void {
    this.mode = 'title';
    this.adventure = null;
    this.panel = null;
    this.campOpen = false;
    this.match.reset();
    this.views.clear();
    this.fx.clear(0);
    this.floaters.clear();
    this.events.onChange?.();
  }

  /** Én frame: læs input, og kør titel, kort eller kamp. */
  tick(dt: number): void {
    this.input.deadzone = tuning.stickDeadzone;
    const state = this.input.poll();
    this.lastControls = state;
    this.trackDevices(state);

    for (const [id, c] of state) {
      if (c.pressed.join || c.pressed.attack || c.pressed.block) this.sound.unlock();
      const slot = this.roster.indexOf(id);
      if (slot === -1 && c.pressed.join) {
        // Tasten, man trådte ind med, må ikke også svinge sværdet eller vælge i menuen.
        if (this.join(id)) for (const k of Object.keys(c.pressed) as (keyof Controls['pressed'])[]) c.pressed[k] = false;
      } else if (slot !== -1 && c.pressed.leave) {
        if (this.mode === 'title' || this.mode === 'lab') this.leave(id);
        else this.requestTitle();
      }
    }

    const modeBefore = this.mode;
    if (this.mode === 'title') this.tickTitle(state);
    // Det tryk, der valgte i menuen, må ikke også bruges i det næste (fx "bliv stående" på kortet).
    if (this.mode !== modeBefore) for (const c of state.values()) for (const k of Object.keys(c.pressed) as (keyof Controls['pressed'])[]) c.pressed[k] = false;
    if (this.mode === 'map') this.tickMap(dt, state);
    if (this.mode === 'lab' || this.mode === 'fight') this.tickFight(dt, state);
    else {
      this.time += dt;
      if (this.mode === 'title') {
        this.updateCamera(dt);
        this.render();
      }
    }
    this.frames++;
  }

  private tickTitle(state: Map<DeviceId, Controls>): void {
    for (const [id, c] of state) {
      if (this.roster.indexOf(id) === -1) continue;
      const dirY = c.moveY > 0.5 ? 1 : c.moveY < -0.5 ? -1 : 0;
      const prev = this.navPrev.get(id) ?? 0;
      if (dirY !== prev && dirY !== 0) {
        this.menuIndex = dirY > 0 ? 0 : 1;
        this.events.onChange?.();
      }
      this.navPrev.set(id, dirY);
      if (c.pressed.attack || c.pressed.join) {
        this.menuSelect(this.menuIndex);
        return;
      }
    }
  }

  /** Kortet: den ridder, der har tur, går frit; enhver controller kan styre ham. */
  private tickMap(dt: number, state: Map<DeviceId, Controls>): void {
    const adv = this.adventure!;
    this.syncPanel();
    if (this.panel) this.tickPanel(state);
    else if (adv.phase === 'walk') {
      // Brug den kraftigste retning fra alle enheder (den, der har tur, sidder med en af dem).
      let mx = 0, my = 0, best = 0, camp = false;
      for (const c of state.values()) {
        const l = Math.hypot(c.moveX, c.moveY);
        if (l > best) { best = l; mx = c.moveX; my = c.moveY; }
        if (c.pressed.attack || c.pressed.join) camp = true;
      }
      const before = { turn: adv.turn, round: adv.round, log: adv.log.length };
      if (best > 0.2) {
        adv.walk(mx, my, dt, tuning.walkMapSpeed);
        this.stepTimer += dt * Math.min(1, best);
        if (this.stepTimer > 0.32) { this.stepTimer = 0; this.sound.step(0.35, 0); }
      } else if (camp) {
        this.campOpen = true;
        this.sound.join();
        for (const c of state.values()) this.navPrev.set(this.deviceOf(c, state), 0);
      }
      if ((adv.phase as string) === 'fight') {
        this.fightIntro = 1.8;
        this.sound.join();
      }
      if ((adv.phase as string) === 'won') this.sound.victory();
      if (adv.turn !== before.turn || adv.round !== before.round || adv.log.length !== before.log) this.events.onChange?.();
      else if (best > 0.2 && Math.floor(adv.left * 2) !== this.lastLeft) { this.lastLeft = Math.floor(adv.left * 2); this.events.onChange?.(); }
    } else if (adv.phase === 'fight' && this.fightIntro > 0) {
      this.fightIntro -= dt;
      if (this.fightIntro <= 0) this.beginMapFight();
    }
    this.syncPanel();
    this.time += dt;
    this.mapView.layout(adv.map, this.stage.w, this.stage.h, 58, this.mapBottom());
    this.mapView.draw(adv, this.stage.dpr, this.time, dt);
  }

  /** Plads til spillerkortene under kortet (de er små på kortet). */
  private mapBottom(): number {
    const el = typeof document !== 'undefined' ? document.getElementById('cards') : null;
    const h = el ? el.getBoundingClientRect().height : 90;
    return Math.min(this.stage.h * 0.22, h + 16);
  }

  private deviceOf(c: Controls, state: Map<DeviceId, Controls>): DeviceId {
    for (const [id, x] of state) if (x === c) return id;
    return 'kb-left';
  }

  /** Byg menuen ud fra eventyrets tilstand (by, kiste, lejr eller sejr). */
  private syncPanel(): void {
    const adv = this.adventure!;
    const h = adv.current;
    let p: Omit<Panel, 'index'> | null = null;
    if (adv.phase === 'town' && adv.town !== null) {
      const town = adv.place(adv.town);
      p = { kind: 'town', title: town.name, text: adv.townNote, options: adv.townOptions() };
    } else if (adv.phase === 'loot' && adv.loot) {
      const l = adv.loot;
      const lines = [`${l.gold} guld`];
      if (l.potions) lines.push('en helende eliksir');
      if (l.knives) lines.push(l.knives > 1 ? `${l.knives} kastknive` : 'en kastekniv');
      if (l.relic) lines.push(`${RELICS[l.relic].name}: ${RELICS[l.relic].what}`);
      p = { kind: 'loot', title: 'Skattekisten', text: `${h.name} bryder låget op. I kisten ligger: ${lines.join(' · ')}. Og ${l.xp} erfaring fra kampen.`, options: [{ id: 'take', group: '', label: 'Tag det hele', price: '', enabled: true }] };
    } else if (adv.phase === 'won' && adv.winner !== null) {
      const w = adv.hero(adv.winner);
      p = { kind: 'won', title: `${w.name} er konge`, text: `Månehjertet hviler i ${w.name}s borg. Riget bøjer sig. Efter ${adv.round} runder, ${w.kills} fældede fjender og ${w.deaths} dødsfald.`, options: [{ id: 'again', group: '', label: 'Nyt eventyr', price: '', enabled: true }, { id: 'title', group: '', label: 'Til titlen', price: '', enabled: true }] };
    } else if (this.campOpen && adv.phase === 'walk') {
      p = {
        kind: 'camp', title: `${h.name} gør holdt`, text: `Liv ${Math.round(h.hp)}/${Math.round(h.maxHp)} · Eliksirer ${h.potions} · Knive ${h.knives}${h.heart ? ' · BÆRER MÅNEHJERTET' : ''}`,
        options: [
          { id: 'go', group: '', label: 'Rejs videre', price: '', enabled: true },
          { id: 'potion', group: '', label: `Drik en eliksir (+50 % liv)`, price: `${h.potions} tilbage`, enabled: h.potions > 0 && h.hp < h.maxHp },
          { id: 'camp', group: '', label: adv.left > adv.budgetOf(h) * 0.7 ? 'Slå lejr og hvil (+15 % liv, turen slutter)' : 'Slå lejr for natten (turen slutter)', price: '', enabled: true },
        ],
      };
    } else this.campOpen = false;
    const key = p ? `${p.kind}|${p.title}|${p.text}|${p.options.map((o) => o.label + o.enabled).join()}` : '';
    if (key === this.panelKey) return;
    const keepIndex = this.panel && p && this.panel.kind === p.kind ? this.panel.index : -1;
    this.panelKey = key;
    if (!p) this.panel = null;
    else {
      let index = keepIndex >= 0 ? Math.min(keepIndex, p.options.length - 1) : p.options.findIndex((o) => o.enabled);
      if (index < 0) index = p.options.length - 1;
      this.panel = { ...p, index };
    }
    this.events.onChange?.();
  }

  /** Op/ned vælger, knappen gør det. Alle controllere kan styre (man sidder sammen). */
  private tickPanel(state: Map<DeviceId, Controls>): void {
    const panel = this.panel!;
    for (const [id, c] of state) {
      const dirY = c.moveY > 0.5 ? 1 : c.moveY < -0.5 ? -1 : 0;
      const prev = this.navPrev.get(id) ?? 0;
      if (dirY !== prev && dirY !== 0) {
        panel.index = (panel.index - dirY + panel.options.length) % panel.options.length;
        this.sound.step(0.25, 0);
        this.events.onChange?.();
      }
      this.navPrev.set(id, dirY);
      if (c.pressed.attack || c.pressed.join) {
        this.panelChoose(panel.index);
        return;
      }
    }
  }

  /** Vælg et punkt i menuen (også med musen). */
  panelChoose(index: number): void {
    const panel = this.panel, adv = this.adventure;
    if (!panel || !adv) return;
    const opt = panel.options[index];
    if (!opt) return;
    panel.index = index;
    if (!opt.enabled) { this.sound.deny(0); this.events.onChange?.(); return; }
    switch (panel.kind) {
      case 'town':
        if (adv.townAction(opt.id)) this.sound.clang(0);
        break;
      case 'loot':
        adv.closeLoot();
        this.sound.join();
        break;
      case 'camp':
        this.campOpen = false;
        if (opt.id === 'potion') { adv.drinkPotion(); this.sound.join(); }
        else if (opt.id === 'camp') adv.camp();
        break;
      case 'won':
        if (opt.id === 'again') this.startAdventure();
        else this.toTitle();
        return;
    }
    this.syncPanel();
    this.events.onChange?.();
  }

  /** Start kampen fra kortet med ridderens nuværende liv, udstyr og knive. */
  private beginMapFight(): void {
    const adv = this.adventure!;
    const f = adv.fight!;
    const heroSide = (slot: number): DuelSide => {
      const h = adv.hero(slot);
      return { def: { ...KNIGHTS[slot], mods: adv.modsOf(h) }, slot, device: this.roster.slots[slot] ?? null, hp: h.hp, knives: h.knives };
    };
    const sides: DuelSide[] = [heroSide(f.hero)];
    if (f.foe.kind === 'hero') sides.push({ ...heroSide(f.foe.slot), team: 1 });
    else {
      const def = scaledMonster(f.foe.monster, f.foe.danger);
      for (let i = 0; i < f.foe.count; i++) sides.push({ def, slot: AI_SLOT, device: null, team: 1 });
    }
    // Kamppladsen: hule, alter eller regionens landskab.
    const place = f.place !== null ? adv.place(f.place) : null;
    const theme: ThemeName = place?.kind === 'cave' ? 'cave' : place?.kind === 'altar' ? 'altar' : REGION_THEME[regionAt(adv.map, f.x, f.y).id] ?? 'field';
    this.stage.setTheme(theme, Math.floor(f.x * 131 + f.y * 17), adv.bloodMoon);
    this.match.startDuel(sides);
    this.mode = 'fight';
    this.events.onChange?.();
  }

  private endMapFight(): void {
    const adv = this.adventure!;
    const w = this.match.winner;
    const winner = w && w.slot !== AI_SLOT ? w.slot : null;
    const knives: Record<number, number> = {};
    for (const c of this.match.combatants) if (c.slot !== AI_SLOT) knives[c.slot] = c.fighter.knives;
    adv.fightResult(winner, w ? w.fighter.hp : 0, knives);
    this.match.reset();
    this.views.clear();
    this.fx.clear(0);
    this.floaters.clear();
    this.stage.setTheme('field');
    this.mode = 'map';
    this.events.onChange?.();
  }

  /** Kamp: både kamp-laboratoriet og kampe fra kortet. */
  private tickFight(dt: number, state: Map<DeviceId, Controls>): void {
    const events: CombatEvent[] = [];
    const frozen = this.freeze > 0;
    if (frozen) this.freeze = Math.max(0, this.freeze - dt);
    const phaseBefore = this.match.phase;
    this.match.step(frozen ? 0 : dt, state, events);
    if (this.match.roundStarted) this.newRound();
    this.syncViews();
    for (const v of this.views.values()) this.updateView(v, frozen ? 0 : dt);
    for (const e of events) this.handle(e);
    if (phaseBefore === 'fight' && this.match.phase === 'finish') {
      this.sound.victory();
      this.events.onChange?.();
    }
    if (!frozen) {
      this.time += dt;
      this.fx.update(dt);
    }
    this.updateCamera(dt);
    this.render();
    this.floaters.update(dt, (p) => this.project(p));
    if (this.mode === 'fight' && this.match.phase === 'over') this.endMapFight();
  }

  project(p: WorldPos): { x: number; y: number } {
    return { x: this.stage.sx(p.x, p.z), y: this.stage.sy(p.y, p.z) };
  }

  private newRound(): void {
    this.match.roundStarted = false;
    this.fx.clear();
    this.floaters.clear();
    this.views.clear();
    this.events.onChange?.();
  }

  private syncViews(): void {
    const ids = new Set(this.match.combatants.map((c) => c.fighter.id));
    for (const id of this.views.keys()) if (!ids.has(id)) this.views.delete(id);
    for (const c of this.match.combatants) {
      if (this.views.has(c.fighter.id)) continue;
      const joints = restPose();
      this.views.set(c.fighter.id, { c, joints, rig: solve(joints), trail: new Trail(), walkPhase: 0, stepCount: 0, lastState: 'ready', flash: 0 });
      this.fx.puff(c.fighter.body.x, c.fighter.body.z, 12, 1.5);
    }
  }

  private pan(f: Fighter): number {
    return Math.max(-1, Math.min(1, (f.body.x - this.stage.cam.x) / 6));
  }

  /** Et punkt på ridderens krop i verden. */
  private scaleOf(f: Fighter): number {
    return this.match.combatants.find((c) => c.fighter === f)?.def.scale ?? 1;
  }

  private worldOf(f: Fighter, p: { x: number; y: number }): WorldPos {
    const k = this.scaleOf(f);
    return { x: f.body.x + p.x * f.body.dir * k, y: p.y * k, z: f.body.z };
  }

  private hitPoint(target: Fighter, attacker: Fighter | undefined, part: Part): WorldPos {
    const dx = attacker ? Math.sign(attacker.body.x - target.body.x) : 0;
    return { x: target.body.x + dx * 0.22, y: PART_Y[part] * this.scaleOf(target), z: target.body.z + 0.01 };
  }

  private addShake(a: number): void {
    this.shake = Math.min(1.2, this.shake + a * tuning.shake);
  }

  private handle(e: CombatEvent): void {
    const m = this.match;
    const fOf = (id: number) => m.byId(id)?.fighter;
    this.events.onCombat?.(e, this);
    switch (e.type) {
      case 'swing': {
        const f = fOf(e.f);
        if (f) this.sound.whoosh((e.kind === 'hug' && e.height !== 0) || e.kind === 'lunge', this.pan(f));
        break;
      }
      case 'hit': {
        const a = fOf(e.f), g = fOf(e.target);
        if (!g) break;
        const p = this.hitPoint(g, a, e.part);
        const dirX = a ? Math.sign(g.body.x - a.body.x) : 0;
        this.fx.bleed(p.x, p.y, p.z, dirX, Math.round((8 + e.damage * 0.9) * tuning.bloodAmount), 1 + e.damage / 40);
        const v = this.views.get(e.target);
        if (v) v.flash = 1;
        this.freeze = Math.max(this.freeze, tuning.hitstop * (e.damage > 25 ? 1.5 : 1));
        this.addShake(0.5 + e.damage / 40);
        this.sound.flesh(e.damage > 25, this.pan(g));
        if (e.kind === 'riposte') this.floaters.add('MODSTØD!', p, 'gold');
        else if (e.kind === 'backstab') this.floaters.add('BAGUDSTIK!', p, 'gold');
        else if (e.open) this.floaters.add('ÅBEN!', p, 'red');
        break;
      }
      case 'block': {
        const g = fOf(e.target), a = fOf(e.f);
        if (!g) break;
        const p = this.hitPoint(g, a, 'swordArm');
        this.fx.sparksAt(p.x, p.y, p.z, 12, false);
        this.freeze = Math.max(this.freeze, tuning.hitstopBlock);
        this.addShake(0.25);
        this.sound.clang(this.pan(g));
        break;
      }
      case 'parry': {
        const g = fOf(e.f), a = fOf(e.target);
        if (!g) break;
        const p = this.hitPoint(g, a, 'swordArm');
        this.fx.sparksAt(p.x, p.y, p.z, 30, true);
        this.freeze = Math.max(this.freeze, tuning.hitstop * 1.6);
        this.addShake(0.4);
        this.sound.parry(this.pan(g));
        this.floaters.add('PARADE!', { ...p, y: 2.3 }, 'gold');
        break;
      }
      case 'guardbreak': {
        const g = fOf(e.target), a = fOf(e.f);
        if (!g) break;
        const p = this.hitPoint(g, a, 'swordArm');
        this.fx.sparksAt(p.x, p.y, p.z, 18, true);
        this.sound.clang(this.pan(g));
        this.addShake(0.5);
        this.floaters.add('BLOKKEN BRUDT!', { ...p, y: 2.3 }, 'red');
        break;
      }
      case 'sever': {
        const g = fOf(e.target), a = fOf(e.f), v = this.views.get(e.target);
        if (!g || !v) break;
        const part = e.part as Exclude<Part, 'torso'>;
        const dirX = a ? Math.sign(g.body.x - a.body.x) || 1 : 1;
        const at = this.worldOf(g, limbAnchor(v.rig, part));
        const pal = palette(v.c.def);
        this.fx.sever(part, pal, at.x, at.y, at.z, dirX, g.body.dir);
        // Blod pumper ud af stumpen, så længe ridderen er her.
        const id = e.target;
        this.fx.spurt(() => {
          const vv = this.views.get(id);
          if (!vv) return null;
          const w = this.worldOf(vv.c.fighter, part === 'legL' || part === 'legR' ? vv.rig.hip : part === 'head' ? vv.rig.neck : part === 'swordArm' ? vv.rig.shS : vv.rig.shH);
          return { ...w, dir: vv.c.fighter.body.dir };
        }, part === 'head' ? 4 : 3, part === 'legL' || part === 'legR' ? 0.3 : 1);
        this.fx.bleed(at.x, at.y, at.z, dirX, Math.round(40 * tuning.bloodAmount), 1.6);
        this.sound.sever(this.pan(g));
        this.freeze = Math.max(this.freeze, tuning.hitstop * 2.2);
        this.addShake(1.2);
        this.floaters.add(SEVER_TEXT[e.part] ?? '', { x: g.body.x, y: 2.4, z: g.body.z }, 'red');
        break;
      }
      case 'knifeBlocked': {
        const g = fOf(e.target);
        if (!g) break;
        this.fx.sparksAt(g.body.x, 1.35, g.body.z, 10, false);
        this.sound.clang(this.pan(g));
        this.floaters.add('AFVÆRGET', { x: g.body.x, y: 2.3, z: g.body.z }, 'small');
        break;
      }
      case 'noKnife': {
        const f = fOf(e.f), c = m.byId(e.f);
        if (!f || c?.slot === AI_SLOT) break;
        this.sound.deny(this.pan(f));
        this.floaters.add('Ingen knive tilbage', { x: f.body.x, y: 2.35, z: f.body.z }, 'small');
        break;
      }
      case 'dodge': {
        const f = fOf(e.f);
        if (!f) break;
        this.sound.whoosh(false, this.pan(f));
        this.fx.puff(f.body.x, f.body.z, 6, 1.2);
        break;
      }
      case 'evade': {
        const f = fOf(e.f);
        if (f) this.floaters.add('UNDVEG!', { x: f.body.x, y: 2.3, z: f.body.z }, 'gold');
        break;
      }
      case 'down': {
        const g = fOf(e.target);
        if (g) this.sound.fall(this.pan(g), 0.15);
        break;
      }
      case 'death': {
        const g = fOf(e.target);
        if (!g) break;
        this.sound.death(this.pan(g));
        if (e.reason === 'fik nådesstødet') this.floaters.add('NÅDESSTØD', { x: g.body.x, y: 1.2, z: g.body.z }, 'red');
        if (e.reason.startsWith('fik en kniv')) this.floaters.add('KNIV!', { x: g.body.x, y: 2.0, z: g.body.z }, 'red');
        if (e.reason === 'forblødte') this.floaters.add('FORBLØDTE', { x: g.body.x, y: 1.0, z: g.body.z }, 'small');
        this.events.onChange?.();
        break;
      }
      case 'exhausted': {
        const f = fOf(e.f);
        if (!f) break;
        this.sound.pant(this.pan(f));
        this.floaters.add('UDMATTET', { x: f.body.x, y: 2.35, z: f.body.z }, 'small');
        break;
      }
      case 'noRiposte': {
        const f = fOf(e.f), c = m.byId(e.f);
        if (!f || c?.slot === AI_SLOT) break;
        this.sound.deny(this.pan(f));
        this.floaters.add('For træt til at undvige', { x: f.body.x, y: 2.35, z: f.body.z }, 'small');
        break;
      }
    }
  }

  private updateView(v: View, dt: number): void {
    const f = v.c.fighter, b = f.body;
    const speed = f.state === 'ready' ? Math.hypot(b.vx, b.vz) : 0;
    const signed = speed > 0.05 ? (Math.abs(b.vx) > Math.abs(b.vz) * 0.5 ? Math.sign(b.vx * b.dir) : 1) : 1;
    v.walkPhase += (speed / Math.max(0.1, tuning.stepLength)) * Math.PI * dt * signed;
    const steps = Math.floor(v.walkPhase / Math.PI + 0.5);
    if (steps !== v.stepCount) {
      v.stepCount = steps;
      if (speed > 0.4) {
        this.fx.puff(b.x, b.z, 2, 0.6);
        this.sound.step(Math.min(1, speed / tuning.walkSpeed), this.pan(f));
      }
    }
    if (v.lastState !== f.state && (f.state === 'dead' || f.state === 'down')) this.fx.puff(b.x, b.z, 16, 1.6);
    v.lastState = f.state;
    if (v.flash > 0) v.flash = Math.max(0, v.flash - dt * 5);

    const pose = {
      state: f.state,
      attackKind: f.attack?.kind ?? null,
      attackHeight: f.attack?.height ?? 0,
      progress: f.stateDur > 0 ? Math.min(1, f.stateTime / f.stateDur) : 0,
      blocking: f.blocking,
      height: f.height,
      walkPhase: v.walkPhase,
      walk: Math.min(1, speed / Math.max(0.1, tuning.walkSpeed)) * signed,
      exhausted: f.exhausted,
      lost: f.lost,
      time: this.time + f.id * 1.7,
    };
    const target = targetPose(pose);
    adjustPose(v.c.def.body, target);
    dampPose(v.joints, target, poseRate(pose), dt);
    // Begge hænder på tohåndssværdet, undtagen når han vakler, ligger ned eller mangler en arm.
    const twoHanded = !v.c.def.body || v.c.def.body === 'knight' || v.c.def.body === 'faldne' || v.c.def.body === 'vogter';
    const grip = twoHanded && !f.lost.swordArm && !f.lost.offArm && !['stagger', 'down', 'dead', 'hitstun'].includes(f.state) && f.attack?.kind !== 'knife';
    v.rig = solve(v.joints, grip);
    const active = !f.lost.swordArm && (f.state === 'strike' || (f.state === 'windup' && f.stateDur > 0 && f.stateTime / f.stateDur > 0.85));
    const tip = this.worldOf(f, v.rig.tip);
    const mid = this.worldOf(f, { x: (v.rig.tip.x + v.rig.hand.x) / 2, y: (v.rig.tip.y + v.rig.hand.y) / 2 });
    v.trail.update(active, tip.x, tip.y, mid.x, mid.y, dt);
  }

  private trackDevices(state: Map<DeviceId, Controls>): void {
    for (const id of state.keys()) {
      if (id.startsWith('pad-') && !this.knownDevices.has(id)) {
        this.knownDevices.add(id);
        this.events.onDevice?.(id, true);
      }
    }
    for (const id of [...this.knownDevices]) {
      if (!state.has(id)) {
        this.knownDevices.delete(id);
        this.events.onDevice?.(id, false);
      }
    }
  }

  private updateCamera(dt: number): void {
    const st = this.stage, cam = st.cam;
    const fs = this.match.fighters;
    const k = 1 - Math.exp(-tuning.camFollow * dt);
    let cx = Math.sin(this.time * 0.05 + performance.now() / 20000) * 4, width = tuning.camMinWidth + 2;
    if (fs.length) {
      const xs = fs.map((f) => f.body.x);
      const lo = Math.min(...xs), hi = Math.max(...xs);
      cx = (lo + hi) / 2;
      width = Math.max(tuning.camMinWidth, hi - lo + 4);
    }
    // En ridder (ca. 2,1 m med fjerbusk) fylder godt en tredjedel af skærmhøjden.
    const scale = Math.min(st.w / width, (st.h * 0.36) / 2.1);
    const maxX = Math.max(0, tuning.arenaHalfWidth + 1 - st.w / scale / 2);
    cx = Math.max(-maxX, Math.min(maxX, cx));
    cam.x += (cx - cam.x) * k;
    cam.scale += (scale - cam.scale) * k;
    this.shake *= Math.pow(0.004, dt);
    const s = this.shake * cam.scale * 0.06;
    cam.shakeX = (Math.random() - 0.5) * s;
    cam.shakeY = (Math.random() - 0.5) * s;
  }

  private render(): void {
    const st = this.stage, ctx = st.ctx;
    st.drawBack(this.time, tuning.arenaHalfWidth, tuning.arenaHalfDepth);
    this.fx.drawGround(st);

    const items: { z: number; draw: (s: Stage) => void }[] = this.fx.limbDrawables();
    for (const v of this.views.values()) {
      const f = v.c.fighter;
      items.push({
        z: f.body.z,
        draw: () => {
          const k = st.scaleAt(f.body.z);
          const x = st.sx(f.body.x, f.body.z), y = st.sy(0, f.body.z);
          st.screen();
          // Skygge og farvet ring, så man altid kan se, hvem der er hvem.
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.ellipse(x, y, 0.55 * k, 0.15 * k, 0, 0, Math.PI * 2);
          ctx.fill();
          if (f.state !== 'dead') {
            const connected = v.c.slot === AI_SLOT || (!!v.c.device && this.lastControls.has(v.c.device));
            ctx.strokeStyle = v.c.def.css;
            ctx.globalAlpha = f.state === 'down' ? 0.25 : connected ? 0.7 : 0.25 + 0.25 * Math.sin(this.time * 6);
            ctx.lineWidth = Math.max(2, 0.05 * k);
            ctx.beginPath();
            ctx.ellipse(x, y, 0.5 * k, 0.14 * k, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          st.enter(f.body.x, f.body.z, f.body.dir);
          const sc = v.c.def.scale ?? 1;
          ctx.scale(sc, sc);
          drawFigure(ctx, v.c.def.body, v.rig, palette(v.c.def, v.flash), f.lost, LINE / sc * 1.15, this.time);
          v.trail.draw(st, f.body.z, '#ffe6c8');
        },
      });
    }
    for (const k of this.match.knives) {
      items.push({
        z: k.z,
        draw: () => {
          st.enter(k.x, k.z, k.vx > 0 ? 1 : -1);
          ctx.translate(0, 1.35);
          ctx.rotate(-k.spin);
          drawKnife(ctx, LINE);
        },
      });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.draw(st);
    this.fx.drawAir(st);
    st.drawFront();
  }

  snapshotConnected(c: Combatant): boolean {
    return c.slot === AI_SLOT || (!!c.device && this.lastControls.has(c.device));
  }

  /** Lille, stabil snapshot til tests og fejlsøgning. */
  snapshot() {
    const m = this.match;
    const fighter = (c: Combatant) => {
      const f = c.fighter;
      return {
        id: f.id,
        name: c.def.name,
        slot: c.slot,
        ai: c.slot === AI_SLOT,
        device: c.device,
        deviceLabel: c.device ? deviceLabel(c.device) : 'Computer',
        x: f.body.x,
        z: f.body.z,
        dir: f.body.dir,
        hp: f.hp,
        maxHp: f.maxHp,
        stamina: f.stamina,
        state: f.state,
        blocking: f.blocking,
        height: f.height,
        lost: Object.entries(f.lost).filter(([, v]) => v).map(([k]) => k),
        knives: f.knives,
        connected: this.snapshotConnected(c),
      };
    };
    const adv = this.adventure;
    return {
      frames: this.frames,
      mode: this.mode,
      menuIndex: this.menuIndex,
      adventure: adv ? {
        turn: adv.current.slot,
        round: adv.round,
        moon: adv.moon,
        phase: adv.phase,
        left: adv.left,
        budget: adv.budget,
        piles: adv.piles.map((p) => ({ ...p })),
        heroes: adv.heroes.map((h) => ({ ...h })),
        log: [...adv.log],
        fight: adv.fight ? { ...adv.fight } : null,
        town: adv.town,
        winner: adv.winner,
        heartTaken: adv.heartTaken,
      } : null,
      panel: this.panel ? { kind: this.panel.kind, title: this.panel.title, index: this.panel.index, options: this.panel.options.map((o) => ({ id: o.id, enabled: o.enabled })) } : null,
      phase: m.phase,
      round: m.round,
      wins: [...m.wins],
      winner: m.winner?.def.name ?? null,
      limbs: this.fx.limbs.length,
      queue: [...m.queue],
      fighters: m.combatants.map(fighter),
      players: m.combatants.filter((c) => c.slot !== AI_SLOT).map(fighter),
      waiting: this.roster.slots.flatMap((d, slot) => (d && !m.inRound(slot) ? [slot] : [])),
    };
  }

  dispose(): void {
    this.stop();
    this.sound.dispose();
  }
}
