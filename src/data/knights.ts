// De fire riddere. Farverne er signalfarver, så man altid kan se, hvem der er hvem.
export interface KnightMods {
  damage: number;
  stamina: number;
  hp: number;
  speed: number;
  /** Ekstra rustning (andel af skaden, der tages af), oven i den grundlæggende. */
  armor?: number;
  /** Rækkevidde-faktor (store monstre når længere). */
  reach?: number;
  /** Kropsstørrelse (bredde i kampen). */
  size?: number;
}

/** Hvordan en figur tegnes. Ridderne er 'knight'; monstrene har egne kroppe. */
export type BodyKind = 'knight' | 'gnaver' | 'trold' | 'ravnemand' | 'knoglehund' | 'faldne' | 'vogter';

/** Computerens kampstil (andele og tempo). */
export interface AiStyle {
  thrust?: number;
  aggression?: number;
  dodge?: number;
  block?: number;
}

export interface KnightDef {
  id: 'ravnen' | 'ulven' | 'tyren' | 'slangen' | 'sort';
  name: string;
  tabard: number;
  plume: number;
  armor: number;
  css: string;
  perk: string;
  mods: KnightMods;
  eyes?: number;
  body?: BodyKind;
  /** Tegnestørrelse (1 = en ridder). */
  scale?: number;
  ai?: AiStyle;
  skin?: number;
}

const base: KnightMods = { damage: 1, stamina: 1, hp: 1, speed: 1 };

export const KNIGHTS: readonly KnightDef[] = [
  { id: 'ravnen', name: 'Ravnen', tabard: 0x9a1a12, plume: 0xd8402a, armor: 0x8d8a86, css: '#d8402a', perk: 'Ekstra skade', mods: { ...base, damage: 1.15 } },
  { id: 'ulven', name: 'Ulven', tabard: 0x1d3f8f, plume: 0x4f7fe0, armor: 0x8a8e96, css: '#5b8cf0', perk: 'Ekstra udholdenhed', mods: { ...base, stamina: 1.25 } },
  { id: 'tyren', name: 'Tyren', tabard: 0x9a7414, plume: 0xe0b23a, armor: 0x928a78, css: '#e6b83e', perk: 'Ekstra liv', mods: { ...base, hp: 1.25 } },
  { id: 'slangen', name: 'Slangen', tabard: 0x1e6b2c, plume: 0x45b85a, armor: 0x868c84, css: '#4fc464', perk: 'Hurtigere angreb', mods: { ...base, speed: 1.12 } },
];

/** Computer-riddere er altid sorte. */
export const AI_KNIGHT: KnightDef = {
  id: 'sort', name: 'Den Sorte', tabard: 0x1a1719, plume: 0x3a3438, armor: 0x47434c, css: '#8a8590', perk: 'Computer', mods: base, eyes: 0xff2a10,
};
