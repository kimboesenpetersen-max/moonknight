import { KEY_LAYOUTS, PAD, type Action, type KeyLayout } from '../data/controls';

export type DeviceId = 'kb-left' | 'kb-right' | `pad-${number}`;
/** -1 = lav, 0 = mellem, 1 = høj. */
export type Height = -1 | 0 | 1;

export interface Controls {
  /** Bevægelse i skærmretning: x højre, y frem (væk fra kameraet). Længde 0..1. */
  moveX: number;
  moveY: number;
  height: Height;
  /**
   * Klassisk styring (tastatur, som originalen): retningen, man holder, bestemmer
   * handlingen, når man slår eller holder forsvarstasten.
   */
  classic: boolean;
  held: Record<Action, boolean>;
  pressed: Record<Action, boolean>;
}

const ACTIONS: Action[] = ['attack', 'thrust', 'block', 'special', 'dodge', 'join', 'leave'];

export function emptyControls(): Controls {
  const f = () => Object.fromEntries(ACTIONS.map((a) => [a, false])) as Record<Action, boolean>;
  return { moveX: 0, moveY: 0, height: 0, classic: false, held: f(), pressed: f() };
}

/** Radial dødzone med genskalering, så små bevægelser stadig er bløde. */
export function applyDeadzone(x: number, y: number, dz: number): [number, number] {
  const len = Math.hypot(x, y);
  if (len <= dz || len === 0) return [0, 0];
  const scaled = Math.min(1, (len - dz) / (1 - dz));
  return [(x / len) * scaled, (y / len) * scaled];
}

export function heightFromAxis(y: number): Height {
  if (y < -0.5) return 1;
  if (y > 0.5) return -1;
  return 0;
}

export interface PadLike {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

const btn = (p: PadLike, i: number) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5);

/** Læser en controller til rå "held"-tilstand. pressed udfyldes af InputManager. */
export function readPad(p: PadLike, deadzone: number): Controls {
  const c = emptyControls();
  let [x, y] = applyDeadzone(p.axes[0] ?? 0, p.axes[1] ?? 0, deadzone);
  // D-pad som reserve til bevægelse
  const dx = (btn(p, PAD.DPAD_RIGHT) ? 1 : 0) - (btn(p, PAD.DPAD_LEFT) ? 1 : 0);
  const dy = (btn(p, PAD.DPAD_DOWN) ? 1 : 0) - (btn(p, PAD.DPAD_UP) ? 1 : 0);
  if (dx || dy) [x, y] = normalize(dx, dy);
  c.moveX = x;
  c.moveY = -y;
  c.height = heightFromAxis(p.axes[3] ?? 0);
  c.held.attack = btn(p, PAD.X);
  c.held.thrust = btn(p, PAD.Y);
  c.held.block = btn(p, PAD.RB) || btn(p, PAD.RT);
  c.held.special = btn(p, PAD.B);
  c.held.dodge = btn(p, PAD.A);
  c.held.join = btn(p, PAD.A) || btn(p, PAD.START);
  c.held.leave = btn(p, PAD.BACK);
  return c;
}

export function readKeyboard(layout: KeyLayout, down: ReadonlySet<string>): Controls {
  const c = emptyControls();
  const any = (codes: string[]) => codes.some((k) => down.has(k));
  const x = (any(layout.right) ? 1 : 0) - (any(layout.left) ? 1 : 0);
  const y = (any(layout.up) ? 1 : 0) - (any(layout.down) ? 1 : 0);
  [c.moveX, c.moveY] = normalize(x, y);
  c.classic = true;
  c.height = y > 0 ? 1 : y < 0 ? -1 : 0;
  for (const a of ACTIONS) c.held[a] = any(layout.actions[a]);
  return c;
}

function normalize(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y);
  return l > 1 ? [x / l, y / l] : [x, y];
}

/** Alle taster, som spillet bruger. Dem forhindrer vi browseren i at scrolle med. */
const GAME_KEYS = new Set(
  Object.values(KEY_LAYOUTS).flatMap((l) => [
    ...l.up, ...l.down, ...l.left, ...l.right, ...l.high, ...l.low, ...Object.values(l.actions).flat(),
  ]),
);

/**
 * Samler tastatur og op til 4 controllere. Kaldes én gang pr. frame med poll().
 * Hver enhed giver sin egen Controls, og "pressed" er kun sand i den frame, hvor knappen går ned.
 */
export class InputManager {
  private down = new Set<string>();
  /** Taster trykket ned siden sidste poll. Så et hurtigt tryk mellem to frames ikke går tabt. */
  private fresh = new Set<string>();
  private prev = new Map<DeviceId, Record<Action, boolean>>();
  readonly state = new Map<DeviceId, Controls>();
  deadzone = 0.18;
  /** Bruges af tests og af andre kilder (fx Playwright) til at injicere controllere. */
  getPads: () => readonly (PadLike & { index: number; connected?: boolean } | null)[] = () =>
    typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];

  attach(target: Window): () => void {
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      this.down.add(e.code);
      if (!e.repeat) this.fresh.add(e.code);
    };
    const ku = (e: KeyboardEvent) => this.down.delete(e.code);
    const clear = () => {
      this.down.clear();
      this.fresh.clear();
    };
    target.addEventListener('keydown', kd);
    target.addEventListener('keyup', ku);
    target.addEventListener('blur', clear);
    return () => {
      target.removeEventListener('keydown', kd);
      target.removeEventListener('keyup', ku);
      target.removeEventListener('blur', clear);
    };
  }

  /** Til tests: sæt en tast direkte. */
  setKey(code: string, isDown: boolean): void {
    if (isDown) {
      this.down.add(code);
      this.fresh.add(code);
    } else this.down.delete(code);
  }

  poll(): Map<DeviceId, Controls> {
    this.state.clear();
    const keys = this.fresh.size ? new Set([...this.down, ...this.fresh]) : this.down;
    this.fresh.clear();
    this.update('kb-left', readKeyboard(KEY_LAYOUTS['kb-left'], keys));
    this.update('kb-right', readKeyboard(KEY_LAYOUTS['kb-right'], keys));
    let pads: ReturnType<typeof this.getPads> = [];
    try {
      pads = this.getPads() ?? [];
    } catch {
      pads = [];
    }
    for (const p of pads) {
      if (!p || p.connected === false) continue;
      this.update(`pad-${p.index}`, readPad(p, this.deadzone));
    }
    for (const id of [...this.prev.keys()]) if (!this.state.has(id)) this.prev.delete(id);
    return this.state;
  }

  private update(id: DeviceId, c: Controls) {
    const before = this.prev.get(id);
    for (const a of ACTIONS) c.pressed[a] = c.held[a] && !(before?.[a] ?? false);
    this.prev.set(id, { ...c.held });
    this.state.set(id, c);
  }
}

export function deviceLabel(id: DeviceId): string {
  if (id === 'kb-left') return KEY_LAYOUTS['kb-left'].label;
  if (id === 'kb-right') return KEY_LAYOUTS['kb-right'].label;
  return `Controller ${Number(id.slice(4)) + 1}`;
}
