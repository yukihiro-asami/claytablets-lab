// The shotgun design space (paper §6): a market design is a *profile* — one choice
// per decision axis. The axes below are the current major five; finer axes are added
// as the sweep demands. Invariants (never variable): pre-transmission timestamping,
// propagation-conditioned batch adjudication, full auditability.

/**
 * @typedef {Object} Profile
 * @property {'fba'|'continuous-within-batch'} matching
 *   Axis 1 — whether orders inside a cycle meet in a uniform-price call auction (fba)
 *   or are matched sequentially by application time once the deadline passes.
 * @property {number} cycleNs
 *   Axis 2 — batch cycle length Δ (ns). Physical lower bound: Λ (ctc.coverageNs).
 * @property {'uniform-price'|'mm-quote'} priceFormation
 *   Axis 3 — price discovered inside the batch (uniform price) or quoted by market
 *   makers and hit by takers (dealer style).
 * @property {'application-time'|'price-time'|'pro-rata'} allocation
 *   Axis 4 — priority rule among executable orders at the clearing price.
 * @property {boolean} handicapsEnabled
 *   Axis 5 — whether δ_r / δ_c deadline handicaps are active (claims 6–7 machinery).
 * @property {'persist'|'cycle-expire'|'ttl-expire'} persistence
 *   Axis 6 — unexecuted orders carry into the next cycle unchanged (persist — standard
 *   FBA behavior), expire at each uncross, or expire after a TTL (Mizuta's tc style).
 */

/** @type {Profile} default walking-skeleton profile */
export const DEFAULT_PROFILE = {
  matching: 'fba',
  cycleNs: 200_000_000, // 200 ms — comfortably above planetary Λ
  priceFormation: 'uniform-price',
  allocation: 'application-time',
  handicapsEnabled: true,
  persistence: 'persist', // unexecuted orders carry over (standard FBA behavior)
};

/**
 * @param {Partial<Profile>} overrides
 * @returns {Profile}
 */
export function profile(overrides = {}) {
  const p = { ...DEFAULT_PROFILE, ...overrides };
  if (p.cycleNs <= 0) throw new Error('cycleNs must be positive');
  return p;
}
