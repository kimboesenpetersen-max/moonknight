// Tastaturlayout for to spillere på ét tastatur. Vi bruger KeyboardEvent.code,
// så tasterne sidder samme fysiske sted på dansk, engelsk og tysk tastatur.

export type Action = 'attack' | 'thrust' | 'block' | 'special' | 'roll' | 'join' | 'leave';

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

export const KEY_LAYOUTS: Record<'kb-left' | 'kb-right', KeyLayout> = {
  'kb-left': {
    label: 'Tastatur venstre',
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    high: ['KeyR'],
    low: ['KeyF'],
    actions: {
      attack: ['Space'],
      thrust: ['KeyE'],
      block: ['ShiftLeft'],
      special: ['KeyQ'],
      roll: ['KeyC'],
      join: ['Space'],
      leave: ['Backquote'],
    },
  },
  'kb-right': {
    label: 'Tastatur højre',
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    high: ['PageUp', 'Numpad8'],
    low: ['PageDown', 'Numpad2'],
    actions: {
      attack: ['Enter', 'NumpadEnter', 'Numpad0'],
      thrust: ['Quote', 'Numpad5'],
      block: ['ShiftRight', 'Numpad1'],
      special: ['Slash', 'Numpad3'],
      roll: ['Period', 'NumpadDecimal'],
      join: ['Enter', 'NumpadEnter', 'Numpad0'],
      leave: ['Backspace'],
    },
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
  pad: { move: 'Venstre stick', height: 'Højre stick', block: 'RB', join: 'A', leave: 'Back' },
  'kb-left': { move: 'WASD', height: 'R / F', block: 'Venstre Shift', join: 'Mellemrum', leave: '½' },
  'kb-right': { move: 'Piletaster', height: 'PgUp / PgDn', block: 'Højre Shift', join: 'Enter', leave: 'Backspace' },
} as const;
