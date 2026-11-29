// Tastaturlayout for to spillere på ét tastatur. Vi bruger KeyboardEvent.code,
// så tasterne sidder samme fysiske sted på dansk, engelsk og tysk tastatur.

export type Action = 'attack' | 'thrust' | 'block' | 'special' | 'dodge' | 'join' | 'leave';

export interface KeyLayout {
  label: string;
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  high: string[];
  low: string[];
  actions: Record<Action, string[]>;
}

// Som originalen: én fire-knap. Uden den går man; med den inde er retningen en
// kampbevægelse (se classicMove i fighter.ts).
export const KEY_LAYOUTS: Record<'kb-left' | 'kb-right', KeyLayout> = {
  'kb-left': {
    label: 'Tastatur venstre',
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    high: [],
    low: [],
    actions: { attack: ['ShiftLeft'], thrust: [], block: [], special: [], dodge: [], join: ['Space', 'ShiftLeft'], leave: ['Backquote'] },
  },
  'kb-right': {
    label: 'Tastatur højre',
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    high: [],
    low: [],
    actions: { attack: ['ShiftRight', 'Numpad0'], thrust: [], block: [], special: [], dodge: [], join: ['Enter', 'NumpadEnter', 'ShiftRight'], leave: ['Backspace'] },
  },
};

/** Standard-mapping i Gamepad API (Xbox-navne; PlayStation har samme placering). */
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
} as const;

/** Hjælpetekster, som de vises i spillet. */
export const HELP = {
  pad: { move: 'Venstre stick', fire: 'X', join: 'A', leave: 'Back' },
  'kb-left': { move: 'WASD', fire: 'V.Shift', join: 'Mellemrum', leave: '½' },
  'kb-right': { move: 'Pile', fire: 'H.Shift', join: 'Enter', leave: 'Backspace' },
} as const;
