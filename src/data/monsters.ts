// Askerigets bestiarium (eget indhold). Hver region har sit uhyre; Den Blege Vogter vogter alteret.
import type { KnightDef } from './knights';

export type MonsterKind = 'gnaver' | 'trold' | 'ravnemand' | 'knoglehund' | 'faldne' | 'vogter';

export interface MonsterInfo {
  kind: MonsterKind;
  name: string;
  plural: string;
  /** Hvor mange der kommer ad gangen. */
  pack: [number, number];
  /** Erfaring pr. dræbt. */
  xp: number;
  def: KnightDef;
  /** Hvad der står i logbogen, når de dukker op. */
  intro: string;
}

const base = { damage: 1, stamina: 1, hp: 1, speed: 1 };

export const MONSTERS: Record<MonsterKind, MonsterInfo> = {
  gnaver: {
    kind: 'gnaver', name: 'Gravgnaver', plural: 'Gravgnavere', pack: [3, 4], xp: 14,
    intro: 'Noget kradser i mørket. Gravgnavere, sultne og mange.',
    def: { id: 'sort', name: 'Gravgnaver', tabard: 0x3a3226, plume: 0x6a6040, armor: 0x6f7a62, skin: 0x7d8a6a, css: '#9aa67e', perk: '', eyes: 0xffd23a, body: 'gnaver', scale: 0.78,
      mods: { ...base, hp: 0.42, damage: 0.55, stamina: 0.8, speed: 1.3, reach: 0.75, size: 0.8 }, ai: { aggression: 1.8, thrust: 0, dodge: 0.05, block: 0.2 } },
  },
  trold: {
    kind: 'trold', name: 'Mosetrold', plural: 'Mosetrolde', pack: [1, 1], xp: 70,
    intro: 'Vandet bobler. En mosetrold rejser sig med en kølle af rødder.',
    def: { id: 'sort', name: 'Mosetrold', tabard: 0x2e3a24, plume: 0x3a4a2a, armor: 0x5a6a48, skin: 0x5f7a4e, css: '#7fa060', perk: '', eyes: 0xff8a2a, body: 'trold', scale: 1.35,
      mods: { ...base, hp: 1.8, damage: 1.4, stamina: 1.6, speed: 0.72, armor: 0.1, reach: 1.3, size: 1.35 }, ai: { aggression: 0.6, thrust: 0, dodge: 0, block: 0.35 } },
  },
  ravnemand: {
    kind: 'ravnemand', name: 'Ravnemand', plural: 'Ravnemænd', pack: [2, 2], xp: 32,
    intro: 'Kragerne tier. To ravnemænd træder frem med spyd.',
    def: { id: 'sort', name: 'Ravnemand', tabard: 0x1a1824, plume: 0x2a2836, armor: 0x2a2a34, skin: 0x22222c, css: '#8a86a8', perk: '', eyes: 0xd0e0ff, body: 'ravnemand', scale: 1.02,
      mods: { ...base, hp: 0.8, damage: 0.9, speed: 1.12, reach: 1.25 }, ai: { aggression: 1.1, thrust: 0.75, dodge: 0.45, block: 0.4 } },
  },
  knoglehund: {
    kind: 'knoglehund', name: 'Knoglehund', plural: 'Knoglehunde', pack: [2, 3], xp: 18,
    intro: 'Knogler klaprer mod sten. Knoglehundene har fået færten.',
    def: { id: 'sort', name: 'Knoglehund', tabard: 0xd8cfb8, plume: 0xd8cfb8, armor: 0xd8cfb8, skin: 0xd8cfb8, css: '#e2d3b4', perk: '', eyes: 0x6af0ff, body: 'knoglehund', scale: 0.9,
      mods: { ...base, hp: 0.55, damage: 0.75, stamina: 1.2, speed: 1.35, reach: 0.85, size: 0.9 }, ai: { aggression: 1.6, thrust: 0.2, dodge: 0.25, block: 0 } },
  },
  faldne: {
    kind: 'faldne', name: 'Faldne ridder', plural: 'Faldne riddere', pack: [1, 2], xp: 40,
    intro: 'En ridder i rusten rustning spærrer vejen. Øjnene er døde.',
    def: { id: 'sort', name: 'Faldne ridder', tabard: 0x3a2a22, plume: 0x5a4030, armor: 0x5e5248, css: '#a88a70', perk: '', eyes: 0xff4a20, body: 'faldne',
      mods: { ...base }, ai: { aggression: 1, thrust: 0.25, dodge: 0.15, block: 0.6 } },
  },
  vogter: {
    kind: 'vogter', name: 'Den Blege Vogter', plural: 'Den Blege Vogter', pack: [1, 1], xp: 400,
    intro: 'Alteret flammer. Den Blege Vogter rejser sig, højere end to mænd.',
    def: { id: 'sort', name: 'Den Blege Vogter', tabard: 0xbab4c8, plume: 0xe8e4f0, armor: 0xcfcad8, css: '#e8e4f0', perk: '', eyes: 0xff2a10, body: 'vogter', scale: 1.6,
      mods: { ...base, hp: 3, damage: 1.3, stamina: 2.2, speed: 0.92, armor: 0.12, reach: 1.3, size: 1.5 }, ai: { aggression: 1, thrust: 0.3, dodge: 0.1, block: 0.45 } },
  },
};

/** Hvilket uhyre hører til hvilken region. */
export const REGION_MONSTER: Record<string, MonsterKind[]> = {
  ruin: ['gnaver', 'gnaver', 'faldne'],
  sortmose: ['trold', 'trold', 'gnaver'],
  grenskov: ['ravnemand', 'ravnemand', 'faldne'],
  knogle: ['knoglehund', 'knoglehund', 'faldne'],
  braendte: ['faldne', 'gnaver', 'knoglehund'],
  dal: ['faldne', 'ravnemand', 'trold'],
};

/** Et uhyre gjort stærkere i farlige regioner. */
export function scaledMonster(kind: MonsterKind, danger: number): KnightDef {
  const m = MONSTERS[kind];
  const k = 0.8 + 0.15 * danger;
  return { ...m.def, mods: { ...m.def.mods, hp: m.def.mods.hp * k, damage: m.def.mods.damage * (0.9 + 0.08 * danger) } };
}
