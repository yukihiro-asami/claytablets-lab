// Batch adjudication engine (paper §4, element iii).
// v0: single instrument, one cycle. Uniform-price call auction with allocation
// priority by application time A — priority is a function of (A, price), never of
// where the order came from. That property IS latency invariance, in code.

import { effectiveDeadline } from '../core/deadline.js';

/**
 * @typedef {Object} Order
 * @property {string} id
 * @property {'buy'|'sell'} side
 * @property {number} priceTicks  limit price in integer ticks
 * @property {number} qty         integer quantity > 0
 * @property {number} ANs         application time A(o), stamped at the regional server
 *                                BEFORE network transmission (integer ns)
 * @property {string} region
 * @property {string} client
 */

/**
 * @typedef {Object} BatchResult
 * @property {number|null} clearingPriceTicks
 * @property {number} volume
 * @property {Array<{orderId: string, qty: number}>} fills
 * @property {Object} audit  everything needed to recompute the outcome
 */

/**
 * Admit orders whose application time meets the client's effective deadline.
 * @param {Order[]} orders
 * @param {number} D baseline deadline (ns)
 * @param {Map<string, number>} deltaRegion δ_r by region id (ns)
 * @param {Map<string, number>} deltaClient δ_c by client id (ns)
 * @returns {{admitted: Order[], rejected: Array<{order: Order, deff: number}>}}
 */
export function admit(orders, D, deltaRegion = new Map(), deltaClient = new Map()) {
  /** @type {Order[]} */ const admitted = [];
  /** @type {Array<{order: Order, deff: number}>} */ const rejected = [];
  for (const o of orders) {
    const deff = effectiveDeadline(D, deltaRegion.get(o.region) ?? 0, deltaClient.get(o.client) ?? 0);
    if (o.ANs <= deff) admitted.push(o);
    else rejected.push({ order: o, deff });
  }
  return { admitted, rejected };
}

/**
 * Uniform-price uncross: choose the price maximizing executable volume
 * (tie-break: smaller imbalance, then lower price). Allocation at the clearing
 * price is by application time A (earlier A first), independent of region.
 * @param {Order[]} orders admitted orders
 * @returns {BatchResult}
 */
export function uncross(orders) {
  const buys = orders.filter((o) => o.side === 'buy');
  const sells = orders.filter((o) => o.side === 'sell');
  if (buys.length === 0 || sells.length === 0) {
    return { clearingPriceTicks: null, volume: 0, fills: [], audit: { reason: 'one-sided' } };
  }

  const prices = [...new Set(orders.map((o) => o.priceTicks))].sort((a, b) => a - b);
  let best = { price: /** @type {number|null} */ (null), volume: 0, imbalance: Infinity };
  for (const p of prices) {
    const demand = sum(buys.filter((o) => o.priceTicks >= p));
    const supply = sum(sells.filter((o) => o.priceTicks <= p));
    const volume = Math.min(demand, supply);
    const imbalance = Math.abs(demand - supply);
    if (volume > best.volume || (volume === best.volume && volume > 0 && imbalance < best.imbalance)) {
      best = { price: p, volume, imbalance };
    }
  }
  if (best.price === null || best.volume === 0) {
    return { clearingPriceTicks: null, volume: 0, fills: [], audit: { reason: 'no-cross', prices } };
  }

  const fills = allocate(buys.filter((o) => o.priceTicks >= best.price), best.volume)
    .concat(allocate(sells.filter((o) => o.priceTicks <= best.price), best.volume));

  return {
    clearingPriceTicks: best.price,
    volume: best.volume,
    fills,
    audit: { candidatePrices: prices, imbalance: best.imbalance, allocation: 'application-time' },
  };
}

/**
 * Allocate `volume` across executable orders by application time (earlier A first).
 * @param {Order[]} side executable orders on one side
 * @param {number} volume
 * @returns {Array<{orderId: string, qty: number}>}
 */
function allocate(side, volume) {
  const byA = [...side].sort((a, b) => a.ANs - b.ANs || a.id.localeCompare(b.id));
  /** @type {Array<{orderId: string, qty: number}>} */ const fills = [];
  let remaining = volume;
  for (const o of byA) {
    if (remaining <= 0) break;
    const qty = Math.min(o.qty, remaining);
    fills.push({ orderId: o.id, qty });
    remaining -= qty;
  }
  return fills;
}

/** @param {Order[]} os */
function sum(os) {
  return os.reduce((s, o) => s + o.qty, 0);
}
