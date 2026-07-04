// Paper §2/§5: the three-layer latency structure  L̲ ≤ L ≤ L̂
//   floorNs  = L̲ : physical floor (great-circle distance / c) — what nature permits
//   realized = L  : what actually happened (sampled per delivery)
//   hatNs    = L̂ : calibrated upper estimate adopted by the institution for deadlines
//
// The audit criterion of §5 is an invariant here: a realized latency below the
// physical floor is impossible on the public path — it is statistical evidence of a
// private channel, and the lab treats it as a hard error.

import { exponential } from './rng.js';

/**
 * @typedef {Object} Link  propagation s → r
 * @property {number} floorNs  L̲, physical lower bound (integer ns)
 * @property {number} meanExcessNs  mean of jitter above floor (route + queuing)
 * @property {number} hatNs   L̂, adopted upper estimate (integer ns)
 */

/**
 * @typedef {Map<string, Link>} LatencyMap  region id → link from the (fixed) source
 */

/**
 * @param {number} floorNs
 * @param {number} meanExcessNs
 * @param {number} hatNs
 * @returns {Link}
 */
export function link(floorNs, meanExcessNs, hatNs) {
  if (hatNs < floorNs) throw new Error(`L̂ (${hatNs}) must be ≥ L̲ (${floorNs})`);
  return { floorNs, meanExcessNs, hatNs };
}

/**
 * Sample a realized one-way latency L for one delivery over a link.
 * @param {Link} l
 * @param {() => number} rand
 * @returns {number} integer ns, ≥ floor
 */
export function sampleLatency(l, rand) {
  const realized = Math.round(l.floorNs + exponential(rand, l.meanExcessNs));
  assertPhysicalFloor(realized, l.floorNs);
  return realized;
}

/**
 * §5 audit invariant: nothing travels faster than physics on the public path.
 * @param {number} realizedNs
 * @param {number} floorNs
 */
export function assertPhysicalFloor(realizedNs, floorNs) {
  if (realizedNs < floorNs) {
    throw new Error(
      `private-channel alarm: realized latency ${realizedNs}ns < physical floor ${floorNs}ns`,
    );
  }
}
