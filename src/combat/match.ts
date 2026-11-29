// Kampene: altid én mod én, som originalen. Er man alene, møder man Den Sorte.
// Er man flere, bliver vinderen på banen, og taberen går bag i køen.
// Ren logik uden grafik, så hele dueller kan simuleres i tests.
import type { Controls, DeviceId } from '../core/input';
import { AI_KNIGHT, KNIGHTS, type KnightDef } from '../data/knights';
import type { Tuning } from '../data/tuning';
import { aiControls, aiTarget, makeBrain, type Brain } from './ai';
import { applyControls, isStanding, makeFighter, moveFighter, resolveBodies, resolveStrikes, updateFighter, type CombatEvent, type Fighter } from './fighter';

export type Phase = 'lobby' | 'fight' | 'finish' | 'between';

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

  /** Spillerne har ændret sig. */
  setEntrants(entrants: Entrant[]): void {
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
        f.body.radius = this.t.knightRadius;
        updateFighter(f, h, this.t, events);
        moveFighter(f, aiTarget(f, fs.filter((g) => g.state !== 'dead')), this.t, h);
      }
      resolveBodies(fs, this.t.arenaHalfWidth, this.t.arenaHalfDepth);
      resolveStrikes(fs, this.t, this.rnd, events);
    }
    this.phaseTime += dt;
    this.updatePhase();
  }

  private updatePhase(): void {
    const fs = this.fighters;
    if (this.phase === 'fight') {
      const standing = fs.filter(isStanding);
      if (fs.length >= 2 && standing.length <= 1) {
        this.phase = 'finish';
        this.phaseTime = 0;
        this.winner = standing.length ? this.combatants.find((c) => c.fighter === standing[0]) ?? null : null;
        if (this.winner) this.wins[this.winner.slot]++;
        this.champion = this.winner && this.winner.slot !== AI_SLOT ? this.winner.slot : null;
        // Taberen (et menneske) stilles bagerst i køen.
        for (const c of this.combatants) if (c !== this.winner && c.slot !== AI_SLOT && !this.queue.includes(c.slot)) this.queue.push(c.slot);
      } else if (fs.length < 2) {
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
      this.startRound();
    }
  }
}
