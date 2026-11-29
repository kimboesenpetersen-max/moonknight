// ALLE tal, der styrer følelsen, samles her. Tune-panelet (F2) læser og skriver dem.

export interface TuneDef {
  key: string;
  label: string;
  group: string;
  min: number;
  max: number;
  step: number;
  value: number;
}

const defs = [
  // Bevægelse
  { key: 'walkSpeed', label: 'Gangfart (m/s)', group: 'Bevægelse', min: 0.5, max: 6, step: 0.1, value: 2.6 },
  { key: 'accel', label: 'Acceleration', group: 'Bevægelse', min: 1, max: 40, step: 0.5, value: 9 },
  { key: 'decel', label: 'Opbremsning', group: 'Bevægelse', min: 1, max: 40, step: 0.5, value: 12 },
  { key: 'turnRate', label: 'Drejefart (rad/s)', group: 'Bevægelse', min: 1, max: 20, step: 0.5, value: 7 },
  { key: 'blockMoveFactor', label: 'Fart med blok oppe', group: 'Bevægelse', min: 0.1, max: 1, step: 0.05, value: 0.4 },
  { key: 'lockRange', label: 'Vend mod fjende inden for (m)', group: 'Bevægelse', min: 0, max: 8, step: 0.25, value: 4 },
  { key: 'lockTurnRate', label: 'Drejefart mod fjende (rad/s)', group: 'Bevægelse', min: 1, max: 20, step: 0.5, value: 9 },

  // Hug (X): højt, mellem, lavt
  { key: 'hugWindup', label: 'Hug: optræk (s)', group: 'Hug', min: 0.05, max: 1.2, step: 0.01, value: 0.5 },
  { key: 'hugMidWindupFactor', label: 'Mellemhug: optræk-faktor', group: 'Hug', min: 0.3, max: 1.5, step: 0.05, value: 0.75 },
  { key: 'hugActive', label: 'Hug: rammevindue (s)', group: 'Hug', min: 0.03, max: 0.4, step: 0.01, value: 0.12 },
  { key: 'hugRecovery', label: 'Hug: komme sig (s)', group: 'Hug', min: 0.05, max: 1.2, step: 0.01, value: 0.42 },
  { key: 'hugHighDamage', label: 'Højt hug: skade', group: 'Hug', min: 1, max: 100, step: 1, value: 30 },
  { key: 'hugMidDamage', label: 'Mellemhug: skade', group: 'Hug', min: 1, max: 100, step: 1, value: 18 },
  { key: 'hugLowDamage', label: 'Lavt hug: skade', group: 'Hug', min: 1, max: 100, step: 1, value: 24 },
  { key: 'hugReach', label: 'Hug: rækkevidde (m)', group: 'Hug', min: 0.8, max: 4, step: 0.05, value: 1.95 },
  { key: 'hugArc', label: 'Hug: bredde (grader)', group: 'Hug', min: 10, max: 220, step: 5, value: 110 },
  { key: 'hugStamina', label: 'Hug: udholdenhed', group: 'Hug', min: 0, max: 60, step: 1, value: 20 },
  { key: 'hugLunge', label: 'Hug: skridt frem (m/s)', group: 'Hug', min: 0, max: 8, step: 0.1, value: 2.2 },

  // Stik (Y)
  { key: 'stikWindup', label: 'Stik: optræk (s)', group: 'Stik', min: 0.05, max: 1.2, step: 0.01, value: 0.42 },
  { key: 'stikActive', label: 'Stik: rammevindue (s)', group: 'Stik', min: 0.03, max: 0.4, step: 0.01, value: 0.1 },
  { key: 'stikRecovery', label: 'Stik: komme sig (s)', group: 'Stik', min: 0.05, max: 1.2, step: 0.01, value: 0.48 },
  { key: 'stikDamage', label: 'Stik: skade', group: 'Stik', min: 1, max: 100, step: 1, value: 22 },
  { key: 'stikReach', label: 'Stik: rækkevidde (m)', group: 'Stik', min: 0.8, max: 4, step: 0.05, value: 2.35 },
  { key: 'stikArc', label: 'Stik: bredde (grader)', group: 'Stik', min: 5, max: 120, step: 5, value: 40 },
  { key: 'stikStamina', label: 'Stik: udholdenhed', group: 'Stik', min: 0, max: 60, step: 1, value: 14 },
  { key: 'stikLunge', label: 'Stik: skridt frem (m/s)', group: 'Stik', min: 0, max: 8, step: 0.1, value: 3 },

  // Blok og parade
  { key: 'parryWindow', label: 'Parade-vindue (s)', group: 'Blok og parade', min: 0, max: 0.5, step: 0.01, value: 0.12 },
  { key: 'parryStagger', label: 'Vaklen efter parade (s)', group: 'Blok og parade', min: 0.1, max: 2, step: 0.05, value: 0.85 },
  { key: 'riposteWindow', label: 'Modstød-vindue (s)', group: 'Blok og parade', min: 0.1, max: 2, step: 0.05, value: 0.85 },
  { key: 'riposteWindup', label: 'Modstød: optræk (s)', group: 'Blok og parade', min: 0.02, max: 0.5, step: 0.01, value: 0.09 },
  { key: 'riposteDamage', label: 'Modstød: skade', group: 'Blok og parade', min: 1, max: 100, step: 1, value: 38 },
  { key: 'blockArc', label: 'Blok dækker (grader)', group: 'Blok og parade', min: 30, max: 360, step: 5, value: 150 },
  { key: 'blockStaminaFactor', label: 'Blokeret hug koster (x skade)', group: 'Blok og parade', min: 0, max: 3, step: 0.05, value: 0.9 },
  { key: 'guardBreakStagger', label: 'Blok brudt: vaklen (s)', group: 'Blok og parade', min: 0.1, max: 2, step: 0.05, value: 0.6 },
  { key: 'wrongBlockBonus', label: 'Forkert blok: ekstra skade (x)', group: 'Blok og parade', min: 1, max: 3, step: 0.05, value: 1.25 },
  { key: 'blockRecoil', label: 'Angriber prelles af (s)', group: 'Blok og parade', min: 0, max: 1, step: 0.05, value: 0.25 },

  // Udholdenhed
  { key: 'staminaMax', label: 'Udholdenhed: maks', group: 'Udholdenhed', min: 20, max: 300, step: 5, value: 100 },
  { key: 'staminaRegen', label: 'Genopladning pr. sek', group: 'Udholdenhed', min: 0, max: 100, step: 1, value: 24 },
  { key: 'staminaRegenDelay', label: 'Pause før genopladning (s)', group: 'Udholdenhed', min: 0, max: 3, step: 0.05, value: 0.7 },
  { key: 'staminaBlockRegen', label: 'Genopladning med blok oppe (x)', group: 'Udholdenhed', min: 0, max: 1, step: 0.05, value: 0.35 },
  { key: 'exhaustedSlow', label: 'Udmattet: langsommere (x)', group: 'Udholdenhed', min: 1, max: 3, step: 0.05, value: 1.4 },
  { key: 'exhaustedRecoverAt', label: 'Udmattet indtil (point)', group: 'Udholdenhed', min: 0, max: 100, step: 1, value: 30 },

  // Skade og krop
  { key: 'hpMax', label: 'Liv: maks', group: 'Skade og krop', min: 10, max: 400, step: 5, value: 100 },
  { key: 'armorReduction', label: 'Rustning tager (andel)', group: 'Skade og krop', min: 0, max: 0.9, step: 0.05, value: 0.15 },
  { key: 'headMultiplier', label: 'Hoved: skade (x)', group: 'Skade og krop', min: 0.5, max: 4, step: 0.05, value: 1.5 },
  { key: 'limbMultiplier', label: 'Arme og ben: skade (x)', group: 'Skade og krop', min: 0.2, max: 2, step: 0.05, value: 0.8 },
  { key: 'severMinDamage', label: 'Mindste skade for at hugge af', group: 'Skade og krop', min: 0, max: 100, step: 1, value: 20 },
  { key: 'severChance', label: 'Chance for at hugge af', group: 'Skade og krop', min: 0, max: 1, step: 0.01, value: 0.3 },
  { key: 'severWoundBonus', label: 'Ekstra chance pr. tidligere sår', group: 'Skade og krop', min: 0, max: 1, step: 0.01, value: 0.15 },
  { key: 'hitstun', label: 'Ramt: lammet (s)', group: 'Skade og krop', min: 0, max: 1.5, step: 0.05, value: 0.38 },
  { key: 'knockback', label: 'Ramt: skubbes (m/s)', group: 'Skade og krop', min: 0, max: 10, step: 0.1, value: 3.2 },
  { key: 'bleedOut', label: 'Forbløder efter (s)', group: 'Skade og krop', min: 1, max: 60, step: 1, value: 12 },

  // Følelse
  { key: 'hitstop', label: 'Frys ved træf (s)', group: 'Følelse', min: 0, max: 0.3, step: 0.005, value: 0.07 },
  { key: 'hitstopBlock', label: 'Frys ved blok (s)', group: 'Følelse', min: 0, max: 0.3, step: 0.005, value: 0.04 },
  { key: 'shake', label: 'Kamerarystelse', group: 'Følelse', min: 0, max: 1, step: 0.01, value: 0.22 },
  { key: 'bloodAmount', label: 'Blodmængde', group: 'Følelse', min: 0, max: 4, step: 0.1, value: 1.4 },
  { key: 'inputBuffer', label: 'Knaptryk huskes i (s)', group: 'Følelse', min: 0, max: 0.5, step: 0.01, value: 0.18 },

  // Computer-ridder
  { key: 'aiReaction', label: 'Reaktionstid (s)', group: 'Computer-ridder', min: 0.05, max: 1.5, step: 0.01, value: 0.26 },
  { key: 'aiBlockSkill', label: 'Blokerer rigtigt (andel)', group: 'Computer-ridder', min: 0, max: 1, step: 0.01, value: 0.6 },
  { key: 'aiParrySkill', label: 'Parerer (andel af blokke)', group: 'Computer-ridder', min: 0, max: 1, step: 0.01, value: 0.15 },
  { key: 'aiAggression', label: 'Angreb pr. sekund', group: 'Computer-ridder', min: 0, max: 4, step: 0.05, value: 0.9 },

  // Styring, krop og kamera
  { key: 'stickDeadzone', label: 'Stick-dødzone', group: 'Styring', min: 0, max: 0.5, step: 0.01, value: 0.18 },
  { key: 'knightRadius', label: 'Ridderens bredde (m)', group: 'Krop', min: 0.2, max: 1, step: 0.05, value: 0.45 },
  { key: 'stepLength', label: 'Skridtlængde (m)', group: 'Krop', min: 0.3, max: 2, step: 0.05, value: 0.85 },
  { key: 'camHeight', label: 'Kamerahøjde', group: 'Kamera', min: 2, max: 20, step: 0.25, value: 4.5 },
  { key: 'camDistance', label: 'Kameraafstand', group: 'Kamera', min: 2, max: 20, step: 0.25, value: 6 },
  { key: 'camFollow', label: 'Kameraets træghed', group: 'Kamera', min: 0.5, max: 15, step: 0.5, value: 3.5 },
] as const satisfies readonly TuneDef[];

export type TuneKey = (typeof defs)[number]['key'];
export type Tuning = Record<TuneKey, number>;

export const TUNE_DEFS: readonly TuneDef[] = defs;
export const DEFAULT_TUNING: Readonly<Tuning> = Object.fromEntries(defs.map((d) => [d.key, d.value])) as Tuning;

/** Den levende værdi-tabel, som spillet læser hver frame. */
export const tuning: Tuning = { ...DEFAULT_TUNING };

const STORAGE_KEY = 'moonknight.tuning.v2';

function clamp(v: number, d: TuneDef) {
  return Math.min(d.max, Math.max(d.min, v));
}

/** Læser gemte værdier ind. Ukendte nøgler og ugyldige tal ignoreres. */
export function applyTuning(target: Tuning, data: unknown): void {
  if (!data || typeof data !== 'object') return;
  for (const d of TUNE_DEFS) {
    const v = (data as Record<string, unknown>)[d.key];
    if (typeof v === 'number' && Number.isFinite(v)) target[d.key as TuneKey] = clamp(v, d);
  }
}

export function loadTuning(storage: Pick<Storage, 'getItem'> | null = safeStorage()): void {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw) applyTuning(tuning, JSON.parse(raw));
  } catch {
    /* ødelagt eller blokeret lager: standardværdier bruges */
  }
}

export function saveTuning(storage: Pick<Storage, 'setItem'> | null = safeStorage()): boolean {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(tuning));
    return !!storage;
  } catch {
    return false;
  }
}

export function resetTuning(): void {
  Object.assign(tuning, DEFAULT_TUNING);
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
