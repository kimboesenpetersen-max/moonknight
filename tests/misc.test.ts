import { describe, expect, it } from 'vitest';
import { Roster } from '../src/core/roster';
import { applyTuning, DEFAULT_TUNING, loadTuning, saveTuning, resetTuning, tuning, TUNE_DEFS } from '../src/data/tuning';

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
    applyTuning(t, { walkSpeed: 999, accel: 'hurtig', nope: 1, decel: NaN });
    expect(t.decel).toBe(DEFAULT_TUNING.decel);
    expect(t.walkSpeed).toBe(6);
    expect(t.accel).toBe(DEFAULT_TUNING.accel);
    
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

