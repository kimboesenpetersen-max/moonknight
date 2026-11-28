import { describe, expect, it } from 'vitest';
import { makeBody, resolveCollisions, stepBody, turnToward, wrapAngle } from '../src/combat/movement';
import { DEFAULT_TUNING } from '../src/data/tuning';

const t = { ...DEFAULT_TUNING };
const run = (b: ReturnType<typeof makeBody>, intent: { moveX: number; moveY: number; blocking: boolean }, secs: number) => {
  for (let i = 0; i < secs * 120; i++) stepBody(b, intent, t, 1 / 120);
};

describe('vinkler', () => {
  it('wrapAngle holder sig i [-π, π)', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-0.5)).toBeCloseTo(-0.5);
  });
  it('turnToward tager den korte vej hen over ±π', () => {
    const r = turnToward(3, -3, 0.1);
    expect(r).toBeGreaterThan(3);
  });
  it('turnToward når målet uden at skyde over', () => {
    expect(turnToward(0, 0.05, 0.1)).toBeCloseTo(0.05);
  });
});

describe('gang', () => {
  it('når gangfart og ikke mere', () => {
    const b = makeBody(0, 0, Math.PI, 0.45); // vendt frem (mod -z)
    run(b, { moveX: 0, moveY: 1, blocking: false }, 2);
    expect(Math.hypot(b.vx, b.vz)).toBeCloseTo(t.walkSpeed, 2);
    expect(b.z).toBeLessThan(-3);
  });
  it('er tung: kommer ikke op i fuld fart med det samme', () => {
    const b = makeBody(0, 0, Math.PI, 0.45);
    stepBody(b, { moveX: 0, moveY: 1, blocking: false }, t, 1 / 60);
    expect(Math.hypot(b.vx, b.vz)).toBeLessThan(t.walkSpeed * 0.5);
  });
  it('går langsommere med skjoldet oppe', () => {
    const a = makeBody(0, 0, Math.PI, 0.45), b = makeBody(0, 0, Math.PI, 0.45);
    run(a, { moveX: 0, moveY: 1, blocking: false }, 2);
    run(b, { moveX: 0, moveY: 1, blocking: true }, 2);
    expect(Math.hypot(b.vx, b.vz)).toBeCloseTo(t.walkSpeed * t.blockMoveFactor, 2);
    expect(Math.abs(b.z)).toBeLessThan(Math.abs(a.z));
  });
  it('drejer med begrænset fart og vender sig mod retningen', () => {
    const b = makeBody(0, 0, 0, 0.45);
    stepBody(b, { moveX: 1, moveY: 0, blocking: false }, t, 1 / 120);
    expect(b.facing).toBeLessThan(Math.PI / 2);
    run(b, { moveX: 1, moveY: 0, blocking: false }, 1);
    expect(b.facing).toBeCloseTo(Math.PI / 2);
  });
  it('bremser op, når stikket slippes', () => {
    const b = makeBody(0, 0, Math.PI, 0.45);
    run(b, { moveX: 0, moveY: 1, blocking: false }, 1);
    run(b, { moveX: 0, moveY: 0, blocking: false }, 1);
    expect(Math.hypot(b.vx, b.vz)).toBe(0);
  });
});

describe('kollisioner', () => {
  it('to riddere kan ikke stå i hinanden', () => {
    const a = makeBody(0, 0, 0, 0.45), b = makeBody(0.1, 0, 0, 0.45);
    resolveCollisions([a, b], [], 10);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(0.9);
  });
  it('to riddere på præcis samme sted bliver skilt ad', () => {
    const a = makeBody(1, 1, 0, 0.45), b = makeBody(1, 1, 0, 0.45);
    resolveCollisions([a, b], [], 10);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(0.9);
  });
  it('sten skubber ridderen ud', () => {
    const a = makeBody(0.2, 0, 0, 0.45);
    resolveCollisions([a], [{ x: 0, z: 0, r: 0.5 }], 10);
    expect(Math.hypot(a.x, a.z)).toBeCloseTo(0.95);
  });
  it('arenaens kant holder ridderen inde', () => {
    const a = makeBody(20, 0, 0, 0.45);
    a.vx = 3;
    resolveCollisions([a], [], 10);
    expect(a.x).toBeCloseTo(9.55);
    expect(a.vx).toBe(0);
  });
  it('man kan ikke gå igennem kanten selv med fuld fart i lang tid', () => {
    const a = makeBody(0, 0, Math.PI / 2, 0.45);
    for (let i = 0; i < 600; i++) {
      stepBody(a, { moveX: 1, moveY: 0, blocking: false }, t, 1 / 120);
      resolveCollisions([a], [], 10);
    }
    expect(Math.hypot(a.x, a.z)).toBeLessThanOrEqual(9.55 + 1e-9);
  });
});
