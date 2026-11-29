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

// Tastaturet bruger "klassisk" styring som originalen: én slå-tast og én forsvars-tast,
// og retningen, man holder, bestemmer handlingen (se fighter.applyControls).
export const KEY_LAYOUTS: Record<'kb-left' | 'kb-right', KeyLayout> = {
  'kb-left': {
    label: 'Tastatur venstre',
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    high: [],
    low: [],
    actions: {
      attack: ['ControlLeft'],
      thrust: [],
      block: ['ShiftLeft'],
      special: ['KeyQ'],
      dodge: [],
      join: ['Space', 'ControlLeft'],
      leave: ['Backquote'],
    },
  },
  'kb-right': {
    label: 'Tastatur højre',
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    high: [],
    low: [],
    actions: {
      attack: ['ControlRight', 'Enter', 'NumpadEnter', 'Numpad0'],
      thrust: [],
      block: ['ShiftRight', 'Numpad1'],
      special: ['Slash', 'Numpad3'],
      dodge: [],
      join: ['Enter', 'NumpadEnter', 'Numpad0', 'ControlRight'],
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
  pad: { move: 'Venstre stick', attack: '<b>X</b> hug · <b>Y</b> stik · <b>Højre stick</b> højde', block: '<b>RB</b> blok/parade (ikke højt hug)', dodge: '<b>A</b> undvig', special: '<b>B</b> modstød', join: 'A', leave: 'Back' },
  'kb-left': { move: 'WASD', attack: '<b>V.Ctrl</b> slå (+W højt, +S lavt, +frem stik)', block: '<b>V.Shift</b>+tilbage/ned blok/parér', dodge: '<b>V.Shift</b>+op undvig', special: '<b>Q</b> modstød', join: 'Mellemrum', leave: '½' },
  'kb-right': { move: 'Pile', attack: '<b>H.Ctrl/Enter</b> slå (+↑ højt, +↓ lavt, +frem stik)', block: '<b>H.Shift</b>+tilbage/ned blok/parér', dodge: '<b>H.Shift</b>+op undvig', special: '<b>-</b> modstød', join: 'Enter', leave: 'Backspace' },
} as const;
