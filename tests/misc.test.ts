import { describe, expect, it } from 'vitest';
import { Roster } from '../src/core/roster';
import { applyTuning, DEFAULT_TUNING, loadTuning, saveTuning, resetTuning, tuning, TUNE_DEFS } from '../src/data/tuning';
import { makeArenaLayout } from '../src/combat/arenaLayout';
import { frameTargets } from '../src/core/cameraRig';
import { KNIGHTS } from '../src/data/knights';

describe('Roster', () => {
  it('fordeler riddere i rækkefølge og maks fire', () => {
    const r = new Roster();
    expect(r.join('pad-0')).toBe(0);
    expect(r.join('kb-left')).toBe(1);
    expect(r.join('pad-0')).toBe(-1);
    expect(r.join('kb-right')).toBe(2);
    expect(r.join('pad-3')).toBe(3);
    expect(r.full).toBe(true);
    expect(r.join('pad-2')).toBe(-1);
  });
  it('en ledig plads genbruges', () => {
    const r = new Roster();
    r.join('pad-0');
    r.join('pad-1');
    expect(r.leave('pad-0')).toBe(0);
    expect(r.leave('pad-0')).toBe(-1);
    expect(r.join('kb-left')).toBe(0);
    expect(r.count).toBe(2);
  });
});

describe('tuning', () => {
  it('standardværdier ligger inden for skyderne', () => {
    for (const d of TUNE_DEFS) {
      expect(d.value).toBeGreaterThanOrEqual(d.min);
      expect(d.value).toBeLessThanOrEqual(d.max);
    }
  });
  it('klemmer og ignorerer skrald', () => {
    const t = { ...DEFAULT_TUNING };
    applyTuning(t, { walkSpeed: 999, accel: 'hurtig', nope: 1, turnRate: NaN });
    expect(t.walkSpeed).toBe(6);
    expect(t.accel).toBe(DEFAULT_TUNING.accel);
    expect(t.turnRate).toBe(DEFAULT_TUNING.turnRate);
    applyTuning(t, null);
    applyTuning(t, 'x');
  });
  it('gemmer og indlæser, og tåler ødelagt lager', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    tuning.walkSpeed = 3.3;
    expect(saveTuning(store)).toBe(true);
    resetTuning();
    expect(tuning.walkSpeed).toBe(DEFAULT_TUNING.walkSpeed);
    loadTuning(store);
    expect(tuning.walkSpeed).toBe(3.3);
    mem.set([...mem.keys()][0], '{ikke json');
    expect(() => loadTuning(store)).not.toThrow();
    expect(saveTuning({ setItem: () => { throw new Error('fuld'); } })).toBe(false);
    resetTuning();
  });
});

describe('arena', () => {
  const a = makeArenaLayout(7);
  it('er ens hver gang med samme frø', () => expect(makeArenaLayout(7)).toEqual(a));
  it('har fire startpladser inde i arenaen, vendt mod midten', () => {
    expect(a.spawns).toHaveLength(KNIGHTS.length);
    for (const s of a.spawns) {
      expect(Math.hypot(s.x, s.z)).toBeLessThan(a.radius - 1);
      // fremad = (sin f, cos f) skal pege mod origo
      expect(Math.sin(s.facing) * -s.x + Math.cos(s.facing) * -s.z).toBeGreaterThan(0);
    }
  });
  it('ingen forhindring står på en startplads eller midt i arenaen', () => {
    for (const o of a.obstacles) {
      expect(Math.hypot(o.x, o.z)).toBeGreaterThan(3);
      for (const s of a.spawns) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThan(o.r + 1);
    }
  });
  it('virker med mange forskellige frø', () => {
    for (let seed = 1; seed < 40; seed++) expect(makeArenaLayout(seed).obstacles.length).toBeGreaterThan(7);
  });
});

describe('kamera', () => {
  it('kigger på midten, når ingen spiller', () => {
    expect(frameTargets([], 6, 7, 16 / 9).look).toEqual({ x: 0, y: 1, z: 0 });
  });
  it('centrerer på spillerne og zoomer ud, når de spredes', () => {
    const near = frameTargets([{ x: 1, z: 1 }, { x: 2, z: 1 }], 6, 7, 16 / 9);
    const far = frameTargets([{ x: -8, z: -8 }, { x: 8, z: 8 }], 6, 7, 16 / 9);
    expect(near.look.x).toBeCloseTo(1.5);
    expect(far.pos.y).toBeGreaterThan(near.pos.y);
  });
});
