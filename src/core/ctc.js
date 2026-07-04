// Paper §1/§2: the Claytablets Clock.
//   τ(e) = T — every point touched by the wavefront of e reads the event's
//   origination time, regardless of local wall-clock arrival.
//   Λ (coverage) — the time for the front to cover all admitted regions; the
//   natural lower bound of the batch cycle Δ for a market of that extent.

/** @typedef {import('./event.js').InfoEvent} InfoEvent */
/** @typedef {import('./latency.js').LatencyMap} LatencyMap */

/**
 * The CTC reading of an event: the same everywhere on the front.
 * @param {InfoEvent} e
 * @returns {number} integer ns
 */
export function tau(e) {
  return e.T;
}

/**
 * Λ: wavefront full-coverage time over the admitted regions (using adopted L̂).
 * @param {LatencyMap} latencies
 * @returns {number} integer ns
 */
export function coverageNs(latencies) {
  let max = 0;
  for (const l of latencies.values()) if (l.hatNs > max) max = l.hatNs;
  return max;
}
