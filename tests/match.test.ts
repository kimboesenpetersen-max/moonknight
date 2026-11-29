import { describe, expect, it } from 'vitest';
import { AI_SLOT, Match } from '../src/combat/match';
import { AI_KNIGHT, KNIGHTS } from '../src/data/knights';
import { aiControls, makeBrain } from '../src/combat/ai';
import { applyControls, isStanding, makeFighter, type CombatEvent } from '../src/combat/fighter';
import { makeRng } from '../src/core/rng';
import { DEFAULT_TUNING } from '../src/data/tuning';
import type { Controls, DeviceId } from '../src/core/input';

const none = new Map<DeviceId, Controls>();
const mk = (seed = 1, t = { ...DEFAULT_TUNING }) => new Match(t, makeRng(seed));

describe('Match', () => {
  it('én spiller møder Den Sorte', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }]);
    expect(m.phase).toBe('fight');
    expect(m.combatants.map((c) => c.def.name)).toEqual(['Ravnen', 'Den Sorte']);
    expect(m.hasAi).toBe(true);
  });

  it('kommer en ven til, forsvinder computeren og de to kæmper', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }]);
    const r = m.round;
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'kb-left' }]);
    expect(m.round).toBe(r + 1);
    expect(m.hasAi).toBe(false);
    expect(m.combatants.map((c) => c.slot)).toEqual([0, 1]);
  });

  it('altid én mod én: en tredje spiller står i kø', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }]);
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }, { slot: 2, device: 'kb-left' }]);
    expect(m.combatants).toHaveLength(2);
    expect(m.queue).toEqual([2]);
  });

  it('vinderen bliver på banen, taberen går bagerst i køen', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }, { slot: 2, device: 'kb-left' }]);
    const loser = m.combatants.find((c) => c.slot === 1)!;
    loser.fighter.state = 'dead';
    m.step(1 / 60, none, []);
    expect(m.winner?.slot).toBe(0);
    for (let i = 0; i < 60 * 5 && m.phase !== 'fight'; i++) m.step(1 / 60, none, []);
    expect(m.combatants.map((c) => c.slot)).toEqual([0, 2]);
    expect(m.queue).toEqual([1]);
  });

  it('den der går midt i en kamp, erstattes af den næste', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }, { slot: 2, device: 'kb-left' }]);
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 2, device: 'kb-left' }]);
    expect(m.combatants.map((c) => c.slot)).toEqual([0, 2]);
  });

  it('den der går, forsvinder, og alene igen betyder computeren', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }]);
    m.setEntrants([{ slot: 1, device: 'pad-1' }]);
    expect(m.combatants.map((c) => c.def.name)).toEqual(['Ulven', 'Den Sorte']);
    m.setEntrants([]);
    expect(m.phase).toBe('lobby');
    expect(m.combatants).toHaveLength(0);
  });

  it('runden slutter, vinderen får et point, og en ny runde starter', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }]);
    m.combatants[1].fighter.state = 'dead';
    m.step(1 / 60, none, []);
    expect(m.phase).toBe('finish');
    expect(m.winner?.slot).toBe(0);
    expect(m.wins[0]).toBe(1);
    for (let i = 0; i < 60 * 5; i++) m.step(1 / 60, none, []);
    expect(m.phase).toBe('fight');
    expect(m.round).toBe(2);
    expect(m.combatants.every((c) => isStanding(c.fighter))).toBe(true);
  });

  it('vinderen får tid til nådesstødet', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }]);
    const b = m.combatants[1].fighter;
    b.state = 'down';
    m.step(1 / 60, none, []);
    expect(m.phase).toBe('finish');
    for (let i = 0; i < 60 * 4; i++) m.step(1 / 60, none, []);
    expect(m.phase).toBe('finish');
  });

  it('frys (dt = 0) flytter intet, men husker knaptryk', () => {
    const m = mk();
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }]);
    const a = m.combatants[0].fighter;
    const x = a.body.x;
    const c: Controls = { moveX: 1, moveY: 0, height: 0, classic: false, held: { attack: false, thrust: false, block: false, special: false, dodge: false, join: false, leave: false }, pressed: { attack: true, thrust: false, block: false, special: false, dodge: false, join: false, leave: false } };
    m.step(0, new Map([['pad-0' as DeviceId, c]]), []);
    expect(a.body.x).toBe(x);
    expect(a.state).toBe('windup');
  });
});

describe('duel fra kortet', () => {
  it('starter med ridderens nuværende liv og slutter med "over" og en vinder', () => {
    const m = mk();
    m.startDuel([
      { def: KNIGHTS[0], slot: 0, device: 'pad-0', hp: 40 },
      { def: { ...AI_KNIGHT, name: 'Gravridderen' }, slot: AI_SLOT, device: null },
    ]);
    expect(m.mode).toBe('duel');
    expect(m.combatants[0].fighter.hp).toBe(40);
    expect(m.combatants[1].brain).not.toBeNull();
    m.combatants[1].fighter.state = 'dead';
    for (let i = 0; i < 60 * 6 && m.phase !== 'over'; i++) m.step(1 / 60, none, []);
    expect(m.phase).toBe('over');
    expect(m.winner?.slot).toBe(0);
    expect(m.wins).toEqual([0, 0, 0, 0, 0]); // dueller tæller ikke i laboratoriet
  });
  it('to menneskers duel har ingen computer', () => {
    const m = mk();
    m.startDuel([
      { def: KNIGHTS[0], slot: 0, device: 'pad-0' },
      { def: KNIGHTS[1], slot: 1, device: 'kb-left' },
    ]);
    expect(m.combatants.every((c) => c.brain === null)).toBe(true);
  });
  it('spillere, der kommer og går, rører ikke en duel', () => {
    const m = mk();
    m.startDuel([{ def: KNIGHTS[0], slot: 0, device: 'pad-0' }, { def: AI_KNIGHT, slot: AI_SLOT, device: null }]);
    m.setEntrants([{ slot: 2, device: 'kb-right' }]);
    expect(m.combatants.map((c) => c.slot)).toEqual([0, AI_SLOT]);
    m.reset();
    expect(m.mode).toBe('lab');
    expect(m.phase).toBe('lobby');
  });
});

describe('Den Sorte (computer)', () => {
  it('40 dueller mellem to computere ender alle, uden fejl i tallene', () => {
    const t = { ...DEFAULT_TUNING };
    let total = 0;
    const causes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const m = mk(seed, t);
      // Lad computeren styre begge: en "spiller" med en AI-hjerne.
      m.setEntrants([{ slot: 0, device: 'pad-0' }]);
      const human = m.combatants[0];
      human.brain = makeBrain(makeRng(seed + 1000));
      let time = 0;
      while (m.phase === 'fight' && time < 120) {
        m.step(1 / 60, none, []);
        time += 1 / 60;
      }
      expect(m.phase).not.toBe('fight');
      for (const c of m.combatants) {
        expect(Number.isFinite(c.fighter.body.x)).toBe(true);
        expect(Number.isFinite(c.fighter.hp)).toBe(true);
        expect(Math.abs(c.fighter.body.x)).toBeLessThanOrEqual(t.arenaHalfWidth);
        if (c.fighter.causeOfDeath) causes.add(c.fighter.causeOfDeath);
      }
      total += time;
    }
    const avg = total / 40;
    // En duel skal være kort og brutal, men ikke ét slag.
    expect(avg).toBeGreaterThan(4);
    expect(avg).toBeLessThan(40);
    expect(causes.size).toBeGreaterThanOrEqual(2);
  });

  it('med perfekt blok og lynreaktion blokerer den et mellemhug', () => {
    const t = { ...DEFAULT_TUNING, aiBlockSkill: 1, aiParrySkill: 0, aiReaction: 0.05, aiAggression: 0, aiDodge: 0 };
    const a = makeFighter(1, 'A', { damage: 1, stamina: 1, hp: 1, speed: 1 }, 0, 0, 1, t);
    const b = makeFighter(2, 'B', { damage: 1, stamina: 1, hp: 1, speed: 1 }, 1.6, 0, -1, t);
    const brain = makeBrain(makeRng(3));
    const ev: CombatEvent[] = [];
    const c: Controls = { moveX: 0, moveY: 0, height: 0, classic: false, held: { attack: false, thrust: false, block: false, special: false, dodge: false, join: false, leave: false }, pressed: { attack: true, thrust: false, block: false, special: false, dodge: false, join: false, leave: false } };
    applyControls(a, c, t, ev);
    for (let i = 0; i < 20; i++) {
      const bc = aiControls(b, [a, b], brain, t, () => 0.01, 1 / 60);
      applyControls(b, bc, t, ev);
      a.stateTime += 1 / 60;
    }
    expect(b.blocking).toBe(true);
  });

  it('mod et slag oppefra undviger den i stedet', () => {
    const t = { ...DEFAULT_TUNING, aiBlockSkill: 1, aiReaction: 0.05, aiAggression: 0 };
    const a = makeFighter(1, 'A', { damage: 1, stamina: 1, hp: 1, speed: 1 }, 0, 0, 1, t);
    const b = makeFighter(2, 'B', { damage: 1, stamina: 1, hp: 1, speed: 1 }, 1.6, 0, -1, t);
    const brain = makeBrain(makeRng(3));
    const ev: CombatEvent[] = [];
    const c: Controls = { moveX: 0, moveY: 0, height: 1, classic: false, held: { attack: false, thrust: false, block: false, special: false, dodge: false, join: false, leave: false }, pressed: { attack: true, thrust: false, block: false, special: false, dodge: false, join: false, leave: false } };
    applyControls(a, c, t, ev);
    for (let i = 0; i < 20; i++) {
      applyControls(b, aiControls(b, [a, b], brain, t, () => 0.01, 1 / 60), t, ev);
      a.stateTime += 1 / 60;
    }
    expect(ev.some((e) => e.type === 'dodge' && e.f === 2)).toBe(true);
  });

  it('går efter den nedlagte for at give nådesstødet', () => {
    const t = { ...DEFAULT_TUNING };
    const a = makeFighter(1, 'A', { damage: 1, stamina: 1, hp: 1, speed: 1 }, 0, 0, 1, t);
    const b = makeFighter(2, 'B', { damage: 1, stamina: 1, hp: 1, speed: 1 }, 5, 1, -1, t);
    a.state = 'down';
    const c = aiControls(b, [a, b], makeBrain(makeRng(1)), t, () => 0.5, 1 / 60);
    expect(c.moveX).toBeLessThan(-0.5); // mod A
    expect(c.moveY).toBeGreaterThan(0); // op mod A's dybde
  });

  it('ved AI_SLOT er computeren altid sidst', () => {
    const m = mk();
    m.setEntrants([{ slot: 3, device: 'kb-right' }]);
    expect(m.combatants[1].slot).toBe(AI_SLOT);
  });
});
