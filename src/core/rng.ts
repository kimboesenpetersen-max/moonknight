/** Lille deterministisk tilfældighedsgenerator (Park-Miller), så arenaer kan genskabes ud fra et frø. */
export function makeRng(seed: number): () => number {
  let s = Math.floor(Math.abs(seed)) % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
