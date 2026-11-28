// ALLE tal, der styrer følelsen, samles her. Tune-panelet (F2) læser og skriver dem.
// Milepæl 2 udvider listen med kamptal (skade, parade-vindue, udholdenhed osv.).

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
  { key: 'walkSpeed', label: 'Gangfart (m/s)', group: 'Bevægelse', min: 0.5, max: 6, step: 0.1, value: 2.6 },
  { key: 'accel', label: 'Acceleration', group: 'Bevægelse', min: 1, max: 40, step: 0.5, value: 9 },
  { key: 'decel', label: 'Opbremsning', group: 'Bevægelse', min: 1, max: 40, step: 0.5, value: 12 },
  { key: 'turnRate', label: 'Drejefart (rad/s)', group: 'Bevægelse', min: 1, max: 20, step: 0.5, value: 7 },
  { key: 'blockMoveFactor', label: 'Fart med blok oppe', group: 'Bevægelse', min: 0.1, max: 1, step: 0.05, value: 0.4 },
  { key: 'stickDeadzone', label: 'Stick-dødzone', group: 'Styring', min: 0, max: 0.5, step: 0.01, value: 0.18 },
  { key: 'knightRadius', label: 'Ridderens bredde (m)', group: 'Krop', min: 0.2, max: 1, step: 0.05, value: 0.45 },
  { key: 'stepLength', label: 'Skridtlængde (m)', group: 'Krop', min: 0.3, max: 2, step: 0.05, value: 0.85 },
  { key: 'camHeight', label: 'Kamerahøjde', group: 'Kamera', min: 3, max: 20, step: 0.5, value: 6 },
  { key: 'camDistance', label: 'Kameraafstand', group: 'Kamera', min: 3, max: 20, step: 0.5, value: 7 },
  { key: 'camFollow', label: 'Kameraets træghed', group: 'Kamera', min: 0.5, max: 15, step: 0.5, value: 3.5 },
] as const satisfies readonly TuneDef[];

export type TuneKey = (typeof defs)[number]['key'];
export type Tuning = Record<TuneKey, number>;

export const TUNE_DEFS: readonly TuneDef[] = defs;
export const DEFAULT_TUNING: Readonly<Tuning> = Object.fromEntries(defs.map((d) => [d.key, d.value])) as Tuning;

/** Den levende værdi-tabel, som spillet læser hver frame. */
export const tuning: Tuning = { ...DEFAULT_TUNING };

const STORAGE_KEY = 'moonknight.tuning.v1';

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
