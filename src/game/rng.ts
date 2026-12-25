/** Small deterministic PRNG stored inside campaign state for reproducible saves and simulations. */
export interface RngCarrier {
  rngState: number;
}

export function nextUint32(carrier: RngCarrier): number {
  // Mulberry32: fast, seedable, good enough for card shuffles and tabletop rolls.
  carrier.rngState = (carrier.rngState + 0x6d2b79f5) >>> 0;
  let t = carrier.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

export function nextRandom(carrier: RngCarrier): number {
  return nextUint32(carrier) / 4294967296;
}

export function randomInt(carrier: RngCarrier, maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  return Math.floor(nextRandom(carrier) * maxExclusive);
}

export function shuffle<T>(carrier: RngCarrier, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(carrier, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function pickRandom<T>(carrier: RngCarrier, items: readonly T[]): T | undefined {
  if (!items.length) return undefined;
  return items[randomInt(carrier, items.length)];
}
