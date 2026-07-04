// Deterministic seeded RNG (mulberry32). All randomness in the lab flows from here.
// Same seed → identical run output, byte for byte.

/**
 * @param {number} seed 32-bit integer seed
 * @returns {() => number} uniform float in [0, 1)
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Exponential variate (for latency jitter tails).
 * @param {() => number} rand
 * @param {number} mean
 * @returns {number}
 */
export function exponential(rand, mean) {
  let u = rand();
  if (u === 0) u = Number.MIN_VALUE; // avoid log(0)
  return -Math.log(u) * mean;
}

/**
 * Integer in [min, max] inclusive.
 * @param {() => number} rand
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function randInt(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

/**
 * Standard normal variate (Box–Muller).
 * @param {() => number} rand
 * @returns {number}
 */
export function normal(rand) {
  let u = rand();
  if (u === 0) u = Number.MIN_VALUE;
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
