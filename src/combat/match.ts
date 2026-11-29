// En kamp i arenaen: hvem er med, runder, sejre og computer-ridderen.
// Ren logik uden grafik, så hele dueller kan simuleres i tests.
import type { Controls, DeviceId } from '../core/input';
import { AI_KNIGHT, KNIGHTS, type KnightDef } from '../data/knights';
import type { Tuning } from '../data/tuning';
import { aiControls, aiTarget, makeBrain, type Brain } from './ai';
import type { ArenaLayout } from './arenaLayout';
import { applyControls, isStanding, makeFighter, moveFighter, resolveStrikes, updateFighter, type CombatEvent, type Fighter } from './fighter';
import { resolveCollisions } from './movement';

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
  private entrants: Entrant[] = [];

  constructor(private layout: ArenaLayout, private t: Tuning, private rnd: () => number) {}

  get hasAi(): boolean {
    return this.combatants.some((c) => c.slot === AI_SLOT);
  }

  inRound(slot: number): boolean {
    return this.combatants.some((c) => c.slot === slot);
  }

  byId(id: number): Combatant | undefined {
    return this.combatants.find((c) => c.fighter.id === id);
  }

  /** Spillerne har ændret sig. Starter en ny runde, når det giver mening. */
  setEntrants(entrants: Entrant[]): void {
    this.entrants = [...entrants].sort((a, b) => a.slot - b.slot);
    if (this.entrants.length === 0) {
      this.combatants = [];
      this.phase = 'lobby';
      this.phaseTime = 0;
      this.wins = [0, 0, 0, 0, 0];
      return;
    }
    // Opdatér enheder for dem, der allerede kæmper.
    for (const c of this.combatants) {
      const e = this.entrants.find((x) => x.slot === c.slot);
      if (c.slot !== AI_SLOT) c.device = e?.device ?? null;
    }
    // Den, der går, forsvinder med det samme.
    const gone = this.combatants.filter((c) => c.slot !== AI_SLOT && !this.entrants.some((e) => e.slot === c.slot));
    if (gone.length) this.combatants = this.combatants.filter((c) => !gone.includes(c));

    const newcomer = this.entrants.some((e) => !this.inRound(e.slot));
    const humansInRound = this.combatants.filter((c) => c.slot !== AI_SLOT).length;
    // Ny runde: første spiller, en ny spiller mod computeren, eller kun computeren tilbage.
    // En runde, hvor ingen er ramt endnu, startes bare forfra med de nye.
    const fresh = this.phase === 'fight' && this.fighters.every((f) => f.hp === f.maxHp && f.state !== 'dead');
    if (this.phase === 'lobby' || (newcomer && (this.hasAi || fresh)) || humansInRound === 0 || (this.hasAi && this.entrants.length > 1) || this.combatants.length < 2) {
      this.startRound();
    }
  }

  startRound(): void {
    this.round++;
    this.phase = 'fight';
    this.phaseTime = 0;
    this.winner = null;
    this.roundStarted = true;
    const people = this.entrants.map((e) => ({ def: KNIGHTS[e.slot], slot: e.slot, device: e.device as DeviceId | null }));
    const list = people.length === 1 ? [...people, { def: AI_KNIGHT, slot: AI_SLOT, device: null }] : people;
    const spots = list.length === 2
      ? [{ x: -2.6, z: 0.4, facing: Math.PI / 2 }, { x: 2.6, z: 0.4, facing: -Math.PI / 2 }]
      : this.layout.spawns;
    this.combatants = list.map((p, i) => {
      const s = spots[i % spots.length];
      return {
        fighter: makeFighter(i + 1 + this.round * 10, p.def.name, p.def.mods, s.x, s.z, s.facing, this.t),
        def: p.def,
        slot: p.slot,
        device: p.device,
        brain: p.slot === AI_SLOT ? makeBrain(this.rnd) : null,
      };
    });
  }

  get fighters(): Fighter[] {
    return this.combatants.map((c) => c.fighter);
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
      resolveCollisions(fs.filter((f) => f.state !== 'dead').map((f) => f.body), this.layout.obstacles, this.layout.radius);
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
      } else if (fs.length < 2) {
        this.startRound();
      }
    } else if (this.phase === 'finish') {
      const anyDown = fs.some((f) => f.state === 'down');
      // Vinderen får tid til nådesstødet, ellers går vi videre.
      if ((!anyDown && this.phaseTime > 2.2) || this.phaseTime > 7) {
        this.phase = 'between';
        this.phaseTime = 0;
      }
    } else if (this.phase === 'between' && this.phaseTime > 1.1) {
      this.startRound();
    }
  }
}
