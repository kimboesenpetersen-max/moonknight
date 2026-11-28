// De fire riddere. Farverne er signalfarver, så man altid kan se, hvem der er hvem.
export interface KnightDef {
  id: 'ravnen' | 'ulven' | 'tyren' | 'slangen';
  name: string;
  tabard: number;
  plume: number;
  armor: number;
  css: string;
  perk: string;
}

export const KNIGHTS: readonly KnightDef[] = [
  { id: 'ravnen', name: 'Ravnen', tabard: 0x9a1a12, plume: 0xd8402a, armor: 0x8d8a86, css: '#d8402a', perk: 'Ekstra skade' },
  { id: 'ulven', name: 'Ulven', tabard: 0x1d3f8f, plume: 0x4f7fe0, armor: 0x8a8e96, css: '#5b8cf0', perk: 'Ekstra udholdenhed' },
  { id: 'tyren', name: 'Tyren', tabard: 0x9a7414, plume: 0xe0b23a, armor: 0x928a78, css: '#e6b83e', perk: 'Ekstra liv' },
  { id: 'slangen', name: 'Slangen', tabard: 0x1e6b2c, plume: 0x45b85a, armor: 0x868c84, css: '#4fc464', perk: 'Hurtigere angreb' },
];

/** Computer-riddere er altid sorte. */
export const AI_COLORS = { tabard: 0x111111, plume: 0x2a2a2a, armor: 0x2a282b, css: '#777' };
