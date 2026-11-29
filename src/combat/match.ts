// Kampene: altid én mod én, som originalen. Er man alene, møder man Den Sorte.
// Er man flere, bliver vinderen på banen, og taberen går bag i køen.
// Ren logik uden grafik, så hele dueller kan simuleres i tests.
import type { Controls, DeviceId } from '../core/input';
import { AI_KNIGHT, KNIGHTS, type KnightDef } from '../data/knights';
import type { Tuning } from '../data/tuning';
import { aiControls, aiTarget, makeBrain, type Brain } from './ai';
import { applyControls, isStanding, knifeHit, makeFighter, moveFighter, resolveBodies, resolveStrikes, updateFighter, type CombatEvent, type Fighter } from './fighter';

/** En kastet kniv i luften. */
export interface Knife {
  owner: number;
  x: number;
  z: number;
  vx: number;
  age: number;
  spin: number;
}

export type Phase = 'lobby' | 'fight' | 'finish' | 'between' | 'over';

/** En side i en duel fra kortet: en ridder (med sit nuværende liv) eller et monster. */
export interface DuelSide {
  def: KnightDef;
  slot: number;
  device: DeviceId | null;
  hp?: number;
  /** 0 = ridderne, 1 = monstrene. Standard: første side 0, resten 1. */
  team?: number;
  /** Kastevåben med i kampen (ellers standard). */
  knives?: number;
}

export interface Combatant {
  fighter: Fighter;
  def: KnightDef;
  /** 0-3 = menneskets ridder, 4 = computer-ridder. */
  slot: number;
  device: DeviceId | null;
  brain: Brain | null;
}

export interface Entrant {
  slot: number;
  device: DeviceId;
}

export const AI_SLOT = 4;
const SUB_DT = 1 / 120;
const START_GAP = 2.6;

export class Match {
  phase: Phase = 'lobby';
  phaseTime = 0;
  round = 0;
  combatants: Combatant[] = [];
  /** Sejre pr. plads (0-3 mennesker, 4 computer). */
  wins = [0, 0, 0, 0, 0];
  winner: Combatant | null = null;
  /** Sættes, når en ny runde er startet, så grafikken kan bygges forfra. */
  roundStarted = false;
  /** Pladser, der venter på deres tur, i rækkefølge. */
  queue: number[] = [];
  /** Knive i luften. */
  knives: Knife[] = [];
  /** 'lab' = kamp-laboratoriet med kø; 'duel' = én kamp fra kortet, der slutter med fasen 'over'. */
  mode: 'lab' | 'duel' = 'lab';
  private entrants: Entrant[] = [];
  private champion: number | null = null;

  constructor(private t: Tuning, private rnd: () => number) {}

  get hasAi(): boolean {
    return this.combatants.some((c) => c.slot === AI_SLOT);
  }

  inRound(slot: number): boolean {
    return this.combatants.some((c) => c.slot === slot);
  }

  byId(id: number): Combatant | undefined {
    return this.combatants.find((c) => c.fighter.id === id);
  }

  get fighters(): Fighter[] {
    return this.combatants.map((c) => c.fighter);
  }

  /** Én kamp fra kortet. Slutter med fasen 'over'; winner fortæller, hvem der vandt. */
  startDuel(sides: DuelSide[]): void {
    this.mode = 'duel';
    this.round++;
    this.phase = 'fight';
    this.phaseTime = 0;
    this.winner = null;
    this.roundStarted = true;
    this.knives = [];
    this.queue = [];
    // Ridderne til venstre, monstrene til højre; flere på samme side spredes i dybden.
    const count = [0, 0];
    this.combatants = sides.map((p, i) => {
      const team = p.team ?? (i === 0 ? 0 : 1);
      const k = count[team]++;
      const x = (team === 0 ? -START_GAP : START_GAP) + (team === 0 ? -1 : 1) * k * 0.9;
      const z = k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 1.1;
      const f = makeFighter(this.round * 10 + i + 1, p.def.name, p.def.mods, x, z, team === 0 ? 1 : -1, this.t);
      f.team = team;
      if (p.hp !== undefined) f.hp = Math.max(1, Math.min(f.maxHp, p.hp));
      if (p.knives !== undefined) f.knives = p.knives;
      else if (p.def.body && p.def.body !== 'knight' && p.def.body !== 'faldne') f.knives = 0; // uhyrer kaster ikke
      return { fighter: f, def: p.def, slot: p.slot, device: p.device, brain: p.device ? null : makeBrain(this.rnd, p.def.ai) };
    });
  }

  /** Tilbage til kamp-laboratoriet (eller tomt, hvis ingen spillere). */
  reset(): void {
    this.mode = 'lab';
    this.combatants = [];
    this.knives = [];
    this.queue = [];
    this.entrants = [];
    this.champion = null;
    this.phase = 'lobby';
    this.phaseTime = 0;
    this.wins = [0, 0, 0, 0, 0];
  }

  /** Spillerne har ændret sig. */
  setEntrants(entrants: Entrant[]): void {
    if (this.mode === 'duel') return;
    const before = new Set(this.entrants.map((e) => e.slot));
    this.entrants = [...entrants].sort((a, b) => a.slot - b.slot);
    const now = new Set(this.entrants.map((e) => e.slot));
    // Køen: fjern dem, der er gået, og stil nye bagerst.
    this.queue = this.queue.filter((s) => now.has(s));
    for (const e of this.entrants) if (!before.has(e.slot) && !this.inRound(e.slot) && !this.queue.includes(e.slot)) this.queue.push(e.slot);
    if (this.champion !== null && !now.has(this.champion)) this.champion = null;

    if (this.entrants.length === 0) {
      this.combatants = [];
      this.queue = [];
      this.phase = 'lobby';
      this.phaseTime = 0;
      this.wins = [0, 0, 0, 0, 0];
      return;
    }
    for (const c of this.combatants) {
      if (c.slot !== AI_SLOT) c.device = this.entrants.find((x) => x.slot === c.slot)?.device ?? null;
    }
    const gone = this.combatants.some((c) => c.slot !== AI_SLOT && !now.has(c.slot));
    const fresh = this.phase === 'fight' && this.fighters.every((f) => f.hp === f.maxHp && f.state !== 'dead');
    // Ny kamp: første spiller, en der gik, en ny spiller mod computeren, eller ingen er ramt endnu.
    if (this.phase === 'lobby' || gone || (this.hasAi && this.queue.length > 0) || (fresh && this.combatants.length < 2)) {
      this.startRound();
    }
  }

  /** Hvem kæmper næste gang: mesteren (hvis han stadig er her) mod den første i køen. */
  private pickPair(): number[] {
    const here = this.entrants.map((e) => e.slot);
    const champ = this.champion !== null && here.includes(this.champion) ? this.champion : null;
    // Folk, der ikke står i kø og ikke er mester, stilles bagerst (fx dem fra sidste runde).
    for (const s of here) if (s !== champ && !this.queue.includes(s)) this.queue.push(s);
    const pair: number[] = [];
    if (champ !== null) pair.push(champ);
    while (pair.length < 2 && this.queue.length) {
      const s = this.queue.shift()!;
      if (!pair.includes(s)) pair.push(s);
    }
    return pair.sort((a, b) => a - b);
  }

  startRound(): void {
    this.round++;
    this.phase = 'fight';
    this.phaseTime = 0;
    this.winner = null;
    this.roundStarted = true;
    this.knives = [];
    const pair = this.pickPair();
    const list = pair.map((slot) => ({ def: KNIGHTS[slot], slot, device: this.entrants.find((e) => e.slot === slot)!.device as DeviceId | null }));
    if (list.length === 1) list.push({ def: AI_KNIGHT, slot: AI_SLOT, device: null });
    this.combatants = list.map((p, i) => ({
      fighter: makeFighter(this.round * 10 + i + 1, p.def.name, p.def.mods, i === 0 ? -START_GAP : START_GAP, 0, i === 0 ? 1 : -1, this.t),
      def: p.def,
      slot: p.slot,
      device: p.device,
      brain: p.slot === AI_SLOT ? makeBrain(this.rnd) : null,
    }));
  }

  /** Ét skridt. dt = 0 under "frys ved træf": knapper huskes, men intet bevæger sig. */
  step(dt: number, controls: ReadonlyMap<DeviceId, Controls>, events: CombatEvent[]): void {
    if (this.phase === 'lobby') return;
    const fs = this.fighters;
    for (const c of this.combatants) {
      const ctrl = c.brain ? aiControls(c.fighter, fs, c.brain, this.t, this.rnd, dt) : c.device ? controls.get(c.device) : undefined;
      applyControls(c.fighter, ctrl, this.t, events);
    }
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(SUB_DT, left);
      left -= h;
      for (const f of fs) {
        f.body.radius = this.t.knightRadius * (f.mods.size ?? 1);
        updateFighter(f, h, this.t, events);
        moveFighter(f, aiTarget(f, fs.filter((g) => g.state !== 'dead')), this.t, h);
      }
      resolveBodies(fs, this.t.arenaHalfWidth, this.t.arenaHalfDepth);
      resolveStrikes(fs, this.t, this.rnd, events);
      this.spawnKnives();
      this.flyKnives(h, events);
    }
    this.phaseTime += dt;
    this.updatePhase();
  }

  /** Et knivkast slippes, når kastet når sit rammeøjeblik. */
  private spawnKnives(): void {
    for (const f of this.fighters) {
      const a = f.attack;
      if (f.state !== 'strike' || !a || a.kind !== 'knife' || a.thrown) continue;
      a.thrown = true;
      this.knives.push({ owner: f.id, x: f.body.x + f.body.dir * 0.4, z: f.body.z, vx: f.body.dir * this.t.knifeSpeed, age: 0, spin: 0 });
    }
  }

  private flyKnives(h: number, events: CombatEvent[]): void {
    for (const k of this.knives) {
      const x0 = k.x;
      k.x += k.vx * h;
      k.age += h;
      k.spin += h * 25;
      for (const c of this.combatants) {
        const g = c.fighter;
        const ownerTeam = this.byId(k.owner)?.fighter.team;
        if (g.id === k.owner || g.state === 'dead' || g.team === ownerTeam) continue;
        if (Math.abs(g.body.z - k.z) > this.t.depthReach) continue;
        const lo = Math.min(x0, k.x) - g.body.radius * 0.5, hi = Math.max(x0, k.x) + g.body.radius * 0.5;
        if (g.body.x < lo || g.body.x > hi) continue;
        const owner = this.byId(k.owner);
        const r = knifeHit(g, k.owner, owner?.def.mods ?? { damage: 1, stamina: 1, hp: 1, speed: 1 }, k.vx, this.t, this.rnd, events);
        if (r !== 'pass') { k.age = 99; break; }
      }
    }
    this.knives = this.knives.filter((k) => k.age < 2 && Math.abs(k.x) < this.t.arenaHalfWidth + 3);
  }

  private updatePhase(): void {
    const fs = this.fighters;
    if (this.phase === 'fight') {
      const standing = fs.filter(isStanding);
      const teams = new Set(standing.map((f) => f.team));
      if (fs.length >= 2 && teams.size <= 1) {
        this.phase = 'finish';
        this.phaseTime = 0;
        // Vinderen: den første stående på det sidste hold (ridderne før monstre).
        const w = [...standing].sort((a, b) => a.team - b.team)[0];
        this.winner = w ? this.combatants.find((c) => c.fighter === w) ?? null : null;
        if (this.winner && this.mode === 'lab') this.wins[this.winner.slot]++;
        this.champion = this.winner && this.winner.slot !== AI_SLOT ? this.winner.slot : null;
        // Taberen (et menneske) stilles bagerst i køen.
        for (const c of this.combatants) if (c !== this.winner && c.slot !== AI_SLOT && !this.queue.includes(c.slot)) this.queue.push(c.slot);
      } else if (fs.length < 2 && this.mode === 'lab') {
        this.startRound();
      }
    } else if (this.phase === 'finish') {
      const anyDown = fs.some((f) => f.state === 'down');
      // Vinderen får tid til nådesstødet, ellers går vi videre.
      if ((!anyDown && this.phaseTime > 2.4) || this.phaseTime > 7) {
        this.phase = 'between';
        this.phaseTime = 0;
      }
    } else if (this.phase === 'between' && this.phaseTime > 1.1) {
      if (this.mode === 'duel') this.phase = 'over';
      else this.startRound();
    }
  }
}
