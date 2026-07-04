// Paper §2: an information event e = (s, T).
// T is the origination time at the source (real-world analogue: CME tag 60-TransactTime).
// All simulation times are integer nanoseconds since simulation epoch 0.

/**
 * @typedef {Object} InfoEvent
 * @property {string} source  source id (e.g. "AUR" for a matching engine in Aurora, IL)
 * @property {number} T       origination time, ns since sim epoch (integer)
 * @property {Object} [payload] what the news says (e.g. a price move); opaque to timing logic
 */

/**
 * @param {string} source
 * @param {number} T integer ns
 * @param {Object} [payload]
 * @returns {InfoEvent}
 */
export function infoEvent(source, T, payload) {
  if (!Number.isInteger(T) || T < 0) throw new Error(`T must be a non-negative integer ns, got ${T}`);
  return { source, T, payload };
}
