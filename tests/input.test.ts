import { describe, expect, it } from 'vitest';
import { InputManager, applyDeadzone, heightFromAxis, readKeyboard, readPad, deviceLabel, type PadLike } from '../src/core/input';
import { KEY_LAYOUTS, PAD } from '../src/data/controls';

function pad(axes: number[] = [0, 0, 0, 0], pressed: number[] = []): PadLike {
  return { axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) };
}

describe('dødzone', () => {
  it('fjerner små udsving', () => expect(applyDeadzone(0.1, 0.1, 0.2)).toEqual([0, 0]));
  it('giver fuldt udslag ved kanten', () => {
    const [x, y] = applyDeadzone(1, 0, 0.2);
    expect(x).toBeCloseTo(1);
    expect(y).toBeCloseTo(0);
  });
  it('er blød lige over grænsen', () => {
    const [x] = applyDeadzone(0.3, 0, 0.2);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(0.2);
  });
  it('klipper diagonaler til længde 1', () => {
    const [x, y] = applyDeadzone(1, 1, 0.1);
    expect(Math.hypot(x, y)).toBeCloseTo(1);
  });
});

describe('højde fra højre stick', () => {
  it('op er høj, ned er lav, midt er mellem', () => {
    expect(heightFromAxis(-0.9)).toBe(1);
    expect(heightFromAxis(0.9)).toBe(-1);
    expect(heightFromAxis(0.2)).toBe(0);
  });
});

describe('controller', () => {
  it('stick op betyder frem', () => {
    const c = readPad(pad([0, -1, 0, 0]), 0.15);
    expect(c.moveY).toBeCloseTo(1);
    expect(c.moveX).toBeCloseTo(0);
  });
  it('d-pad kan også gå', () => {
    const c = readPad(pad([0, 0, 0, 0], [PAD.DPAD_RIGHT]), 0.15);
    expect(c.moveX).toBe(1);
  });
  it('én knap som originalen: X er fire, A er tilmeld', () => {
    const c = readPad(pad([1, -1, 0, 0], [PAD.X, PAD.A]), 0.15);
    expect(c.classic).toBe(true);
    expect(c.held.attack).toBe(true);
    expect(c.held.join).toBe(true);
    expect(c.held.block).toBe(false);
  });
  it('tåler en controller med få akser og knapper', () => {
    const c = readPad({ axes: [], buttons: [] }, 0.15);
    expect(c.moveX).toBe(0);
    expect(c.held.block).toBe(false);
  });
});

describe('tastatur', () => {
  it('WASD diagonal har længde 1', () => {
    const c = readKeyboard(KEY_LAYOUTS['kb-left'], new Set(['KeyW', 'KeyD']));
    expect(Math.hypot(c.moveX, c.moveY)).toBeCloseTo(1);
    expect(c.moveY).toBeGreaterThan(0);
  });
  it('modsatte taster ophæver hinanden', () => {
    const c = readKeyboard(KEY_LAYOUTS['kb-right'], new Set(['ArrowLeft', 'ArrowRight']));
    expect(c.moveX).toBe(0);
  });
  it('venstre og højre side blander sig ikke', () => {
    const c = readKeyboard(KEY_LAYOUTS['kb-left'], new Set(['ArrowUp', 'Enter']));
    expect(c.moveY).toBe(0);
    expect(c.held.join).toBe(false);
  });
  it('tastaturet: én knap (Shift) som originalen', () => {
    const c = readKeyboard(KEY_LAYOUTS['kb-left'], new Set(['ShiftLeft', 'KeyW']));
    expect(c.classic).toBe(true);
    expect(c.held.attack).toBe(true);
    expect(c.moveY).toBe(1);
    const r = readKeyboard(KEY_LAYOUTS['kb-right'], new Set(['ShiftRight']));
    expect(r.held.attack).toBe(true);
  });
  it('ingen tast er bundet to steder på tværs af siderne', () => {
    const keys = (l: (typeof KEY_LAYOUTS)['kb-left']) =>
      new Set([...l.up, ...l.down, ...l.left, ...l.right, ...l.high, ...l.low, ...Object.values(l.actions).flat()]);
    const a = keys(KEY_LAYOUTS['kb-left']), b = keys(KEY_LAYOUTS['kb-right']);
    expect([...a].filter((k) => b.has(k))).toEqual([]);
  });
});

describe('InputManager', () => {
  it('pressed er kun sand i den første frame', () => {
    const im = new InputManager();
    im.getPads = () => [];
    im.setKey('Space', true);
    expect(im.poll().get('kb-left')!.pressed.join).toBe(true);
    expect(im.poll().get('kb-left')!.pressed.join).toBe(false);
    im.setKey('Space', false);
    im.poll();
    im.setKey('Space', true);
    expect(im.poll().get('kb-left')!.pressed.join).toBe(true);
  });
  it('et tryk kortere end én frame går ikke tabt', () => {
    const im = new InputManager();
    im.getPads = () => [];
    im.setKey('Enter', true);
    im.setKey('Enter', false);
    expect(im.poll().get('kb-right')!.pressed.join).toBe(true);
    expect(im.poll().get('kb-right')!.held.join).toBe(false);
  });
  it('controllere dukker op og forsvinder', () => {
    const im = new InputManager();
    let pads: ReturnType<InputManager['getPads']> = [null, { ...pad([0, 0, 0, 0], [PAD.A]), index: 1, connected: true }];
    im.getPads = () => pads;
    const s = im.poll();
    expect(s.has('pad-1')).toBe(true);
    expect(s.get('pad-1')!.pressed.join).toBe(true);
    pads = [];
    expect(im.poll().has('pad-1')).toBe(false);
  });
  it('overlever at getGamepads kaster', () => {
    const im = new InputManager();
    im.getPads = () => {
      throw new Error('nej');
    };
    expect(() => im.poll()).not.toThrow();
  });
  it('navngiver enheder på dansk', () => {
    expect(deviceLabel('pad-0')).toBe('Controller 1');
    expect(deviceLabel('kb-right')).toBe('Tastatur højre');
  });
});
