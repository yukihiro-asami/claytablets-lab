// Paper §4: the propagation-conditioned deadline.
//   D(e)      = T + max_r L̂_r        — the CTC tick closes only when the wavefront
//                                       has covered every admitted region.
//   D_eff(c)  = D(e) − δ_r − δ_c      — fairness enforcement is subtraction on CTC
//                                       (region handicap: claim 6; client handicap: claim 7).

/** @typedef {import('./event.js').InfoEvent} InfoEvent */
/** @typedef {import('./latency.js').LatencyMap} LatencyMap */

/**
 * Baseline deadline for the information event over the admitted regions.
 * @param {InfoEvent} e
 * @param {LatencyMap} latencies region id → link (uses L̂ = hatNs)
 * @returns {number} integer ns
 */
export function deadline(e, latencies) {
  if (latencies.size === 0) throw new Error('deadline requires at least one region');
  let maxHat = -Infinity;
  for (const l of latencies.values()) if (l.hatNs > maxHat) maxHat = l.hatNs;
  return e.T + maxHat;
}

/**
 * Effective deadline for a client after handicaps.
 * @param {number} D baseline deadline (ns)
 * @param {number} deltaRegion δ_r ≥ 0 (ns)
 * @param {number} deltaClient δ_c ≥ 0 (ns)
 * @returns {number} integer ns
 */
export function effectiveDeadline(D, deltaRegion = 0, deltaClient = 0) {
  if (deltaRegion < 0 || deltaClient < 0) throw new Error('handicaps must be ≥ 0');
  return D - deltaRegion - deltaClient;
}
