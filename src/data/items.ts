// Udstyr, skatte og byernes tjenester (eget indhold). Alt, hvad en ridder ejer, bliver til
// KnightMods, når han går i kamp: bedre sværd = mere skade, bedre rustning = mindre skade.
import type { KnightMods } from './knights';

export interface Tier {
  name: string;
  price: number;
}

export const SWORDS: readonly (Tier & { damage: number })[] = [
  { name: 'Rustent tohåndssværd', price: 0, damage: 1 },
  { name: 'Smedet stålklinge', price: 45, damage: 1.18 },
  { name: 'Sortstålsklinge', price: 110, damage: 1.36 },
  { name: 'Månestålsklinge', price: 220, damage: 1.55 },
];

export const ARMORS: readonly (Tier & { armor: number; speed: number })[] = [
  { name: 'Lappet brynje', price: 0, armor: 0, speed: 1 },
  { name: 'Nittet ringbrynje', price: 40, armor: 0.08, speed: 1 },
  { name: 'Pladerustning', price: 100, armor: 0.16, speed: 0.98 },
  { name: 'Gravjernspanser', price: 210, armor: 0.25, speed: 0.96 },
];

export type StatKey = 'styrke' | 'udholdenhed' | 'liv' | 'smidighed';

export const STATS: Record<StatKey, { name: string; what: string }> = {
  styrke: { name: 'Styrke', what: '+7 % skade' },
  udholdenhed: { name: 'Udholdenhed', what: '+9 % udholdenhed' },
  liv: { name: 'Liv', what: '+9 % liv' },
  smidighed: { name: 'Smidighed', what: '+3 % fart' },
};

export const STAT_KEYS = Object.keys(STATS) as StatKey[];

/** Erfaring, det koster at træne et trin (stiger for hvert trin, man allerede har). */
export function trainCost(level: number): number {
  return 40 + level * 35;
}

/** Sjældne skatte fra hulerne. Hver findes kun én gang pr. eventyr. */
export type RelicId = 'ravnetand' | 'ulvepels' | 'benamulet' | 'vandrestoevler' | 'skyggekappe' | 'blodring' | 'jernhjerte';

export const RELICS: Record<RelicId, { name: string; what: string }> = {
  ravnetand: { name: 'Ravnetanden', what: '+12 % skade' },
  ulvepels: { name: 'Ulvepelsen', what: '+20 % udholdenhed' },
  benamulet: { name: 'Benamuletten', what: '+15 % liv' },
  vandrestoevler: { name: 'Vandrestøvlerne', what: 'rejser 25 % længere' },
  skyggekappe: { name: 'Skyggekappen', what: 'halvt så mange overfald' },
  blodring: { name: 'Blodringen', what: 'heler 15 % efter hver sejr' },
  jernhjerte: { name: 'Jernhjertet', what: '+6 % rustning' },
};

export const RELIC_IDS = Object.keys(RELICS) as RelicId[];

export const PRICES = {
  potion: 15,
  knife: 6,
  bed: 10,
  ale: 2,
  blessing: 30,
  heal: 20,
};

export const MAX_KNIVES = 4;
export const MAX_POTIONS = 3;

/** Det, en ridder bærer, som kampsystemet skal kende. */
export interface Gear {
  sword: number;
  armor: number;
  stats: Record<StatKey, number>;
  relics: RelicId[];
}

/** Ridderens kampegenskaber ud fra hans grundform, træning og udstyr. */
export function gearMods(base: KnightMods, g: Gear): KnightMods {
  const has = (r: RelicId) => g.relics.includes(r);
  return {
    ...base,
    damage: base.damage * SWORDS[g.sword].damage * (1 + 0.07 * g.stats.styrke) * (has('ravnetand') ? 1.12 : 1),
    stamina: base.stamina * (1 + 0.09 * g.stats.udholdenhed) * (has('ulvepels') ? 1.2 : 1),
    hp: base.hp * (1 + 0.09 * g.stats.liv) * (has('benamulet') ? 1.15 : 1),
    speed: base.speed * ARMORS[g.armor].speed * (1 + 0.03 * g.stats.smidighed),
    armor: (base.armor ?? 0) + ARMORS[g.armor].armor + (has('jernhjerte') ? 0.06 : 0),
  };
}

/** Rygter på kroen: halve sandheder om riget (eget indhold). */
export const RUMORS = [
  'De siger, gnaverne i ruinerne sover på mere guld, end de kan bære.',
  'En smed betalte engang med sin højre hånd. Han smeder stadig, med venstre.',
  'Mosetroldene kan ikke lide at blive stukket nedefra. Ingen ved hvorfor, ingen har overlevet at spørge.',
  'Hug oppefra skal man ikke blokere. Man skal væk. Det lærte min bror for sent.',
  'Under Blodmånen vågner noget på alteret. Det har ventet længe på en ridder som dig.',
  'Ravnemændene holder afstand og stikker. Gå tæt på, eller dø langt væk.',
  'Den, der bærer Månehjertet hjem til sin borg, bliver konge. Den, der taber det, bliver glemt.',
  'Knoglehundene kommer i flok. Står du med ryggen fri, står du ikke længe.',
  'Man siger, en ridder kan købe gudernes nåde i templet. Guderne glemmer, men de glemmer ikke guld.',
  'En kniv i ryggen er også en kniv. Gem altid én til sidst.',
  'Faldne riddere var engang som dig. De er bare blevet bedre til at dø.',
  'Nogen har set lys i de dybeste huler. Skatte, eller øjne. Det er det samme dernede.',
];
