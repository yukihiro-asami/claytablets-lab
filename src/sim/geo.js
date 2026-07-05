// Stage 2: distributed regions × batch adjudication — the controlled comparison
// (paper §7 core experiment).
//
// One world is generated once (fundamental-value jump events at a source, background
// traders in regions, one fast "sniper", all latencies pre-sampled from one seed), then
// executed under two ordering rules:
//
//   'arrival' — a central venue matches continuously; priority = order arrival time at
//               the venue (decision time + region→venue latency). The incumbent rule.
//   'ctc'     — application time A is stamped at the regional server at decision time
//               (pre-transmission); adjudication in batches of length Δ whose close is
//               deferred to D(e) = T + max_r L̂ when an event falls inside the window
//               (paper §4); uniform price; allocation priority by A (latency-invariant).
//
// Measured: sniper rent, background surplus by region, stale-quote losses — the
// Budish-transfer proposition (inter-regional sniping profit → 0 under CTC) in numbers.
// v1 scope: one instrument, one venue, non-strategic background flow (mechanism
// demonstration, not equilibrium welfare analysis — stated honestly in the paper).

import { mulberry32, exponential, randInt } from '../core/rng.js';
import { link, sampleLatency } from '../core/latency.js';

const MS = 1_000_000;

/** @typedef {Object} GeoOrder
 * @property {string} id
 * @property {'buy'|'sell'} side
 * @property {number} price   integer ticks
 * @property {number} qty
 * @property {number} ANs     decision/application time (stamped at regional server)
 * @property {number} arriveNs arrival time at the central venue (A + region→venue latency)
 * @property {number} expireNs resting TTL end (by A)
 * @property {string} owner   'sniper' | region id
 */

/**
 * Generate one world: events, value path, orders (with both A and arrival times).
 * @param {number} seed
 * @param {Object} [opt]
 */
export function makeWorld(seed, opt = {}) {
  const cfg = {
    TeNs: 60_000 * MS, // 60 s
    V0: 10_000,
    jumpTicks: 30,
    eventRatePerSec: 0.5,
    bgRatePerSecPerRegion: 40,
    shadeMaxTicks: 20,
    ttlNs: 2_000 * MS,
    sniperReactNs: 1 * MS,
    sniperInfoNs: 2 * MS, // private channel: event knowledge latency
    sniperVenueNs: 1 * MS, // private channel: order transmission to venue
    sniperQty: 3,
    regions: null,
    ...opt,
  };
  const rand = mulberry32(seed);
  const regions = cfg.regions ?? new Map([
    ['NJ', link(4 * MS, 1 * MS, 7 * MS)],
    ['TKO', link(60 * MS, 3 * MS, 67 * MS)],
  ]);

  // --- fundamental value path: jump events at the source ---
  /** @type {Array<{T:number, dV:number, V:number, seenAt:Map<string,number>}>} */
  const events = [];
  let V = cfg.V0;
  for (let t = Math.round(exponential(rand, 1e9 / cfg.eventRatePerSec)); t < cfg.TeNs;
       t += Math.round(exponential(rand, 1e9 / cfg.eventRatePerSec))) {
    const dV = (rand() < 0.5 ? -1 : 1) * cfg.jumpTicks;
    V += dV;
    const seenAt = new Map();
    for (const [rid, l] of regions) seenAt.set(rid, t + sampleLatency(l, rand));
    events.push({ T: t, dV, V, seenAt });
  }

  /** value at the source at time t */
  const valueAt = (t) => {
    let v = cfg.V0;
    for (const e of events) { if (e.T <= t) v = e.V; else break; }
    return v;
  };
  /** value as known in region rid at time t (events whose front reached rid) */
  const knownValueAt = (rid, t) => {
    let v = cfg.V0;
    for (const e of events) { if ((e.seenAt.get(rid) ?? Infinity) <= t) v = e.V; else break; }
    return v;
  };

  // --- background order flow per region (Poisson) ---
  /** @type {GeoOrder[]} */
  const orders = [];
  let oid = 0;
  for (const [rid, l] of regions) {
    for (let t = Math.round(exponential(rand, 1e9 / cfg.bgRatePerSecPerRegion)); t < cfg.TeNs;
         t += Math.round(exponential(rand, 1e9 / cfg.bgRatePerSecPerRegion))) {
      const side = rand() < 0.5 ? 'buy' : 'sell';
      const shade = randInt(rand, 1, cfg.shadeMaxTicks);
      const kv = knownValueAt(rid, t);
      orders.push({
        id: `b${++oid}`, side,
        price: side === 'buy' ? kv - shade : kv + shade, // resting, non-marketable vs known V
        qty: 1, ANs: t, arriveNs: t + sampleLatency(l, rand), expireNs: t + cfg.ttlNs,
        owner: rid,
      });
    }
  }

  // --- stale-quote revision: when the wavefront reaches a region, its residents cancel
  // orders priced on the old value (they repost via the ongoing Poisson flow). The
  // cancel is stamped at the regional server (cancelNs) and travels to the venue
  // (cancelArriveNs). Under arrival ordering the sniper usually beats the cancel; under
  // CTC the deadline gate D(e) admits the cancel before the auction executes.
  for (const o of orders) {
    for (const e of events) {
      const seen = e.seenAt.get(o.owner) ?? Infinity;
      if (e.T >= o.ANs && seen > o.ANs) {
        o.cancelNs = seen + cfg.sniperReactNs;
        o.cancelArriveNs = o.cancelNs + sampleLatency(regions.get(o.owner), rand);
        break;
      }
    }
  }

  // --- regional reactors: public-information arbitrage. On each event, each region
  // sends a marketable order once the wavefront reaches it (+ reaction time). Under
  // arrival ordering they lose the race to the sniper; under CTC the deadline gate puts
  // them in the same auction — price competition, not speed competition (Budish logic).
  for (const e of events) {
    for (const [rid] of regions) {
      const t = (e.seenAt.get(rid) ?? 0) + cfg.sniperReactNs;
      orders.push({
        id: `r${++oid}`, side: e.dV > 0 ? 'buy' : 'sell',
        price: e.V, qty: cfg.sniperQty, ANs: t,
        arriveNs: t + sampleLatency(regions.get(rid), rand),
        expireNs: t + 500 * MS, owner: rid,
      });
    }
  }

  // --- sniper: learns each event via a private fast channel, sends marketable order ---
  for (const e of events) {
    const t = e.T + cfg.sniperInfoNs + cfg.sniperReactNs;
    orders.push({
      id: `s${++oid}`, side: e.dV > 0 ? 'buy' : 'sell',
      price: e.V, // marketable against quotes still resting at the pre-jump value
      qty: cfg.sniperQty, ANs: t, arriveNs: t + cfg.sniperVenueNs, expireNs: t + 500 * MS,
      owner: 'sniper',
    });
  }

  return { cfg, regions, events, orders, valueAt };
}

/** @param {ReturnType<typeof makeWorld>} world @param {'arrival'|'ctc'} mode
 * @param {number} [cycleNs] batch length Δ for ctc mode */
export function runGeo(world, mode, cycleNs = 100 * MS) {
  const { events, orders, valueAt, regions } = world;
  const maxHat = Math.max(...[...regions.values()].map((l) => l.hatNs));

  /** surplus accounting: mark to source value at execution time */
  const surplus = new Map([['sniper', 0]]);
  for (const rid of regions.keys()) surplus.set(rid, 0);
  let volume = 0;
  const credit = (owner, side, price, qty, tExec) => {
    const v = valueAt(tExec);
    const s = side === 'buy' ? (v - price) * qty : (price - v) * qty;
    surplus.set(owner, (surplus.get(owner) ?? 0) + s);
  };

  if (mode === 'arrival') {
    // continuous CLOB, priority = arrival at venue, price-time; trade at resting price
    const seq = [...orders].sort((a, b) => a.arriveNs - b.arriveNs || a.id.localeCompare(b.id));
    /** @type {GeoOrder[]} */ const bids = []; /** @type {GeoOrder[]} */ const asks = [];
    const restInsert = (arr, o, cmp) => {
      let lo = 0, hi = arr.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cmp(arr[m], o) <= 0) lo = m + 1; else hi = m; }
      arr.splice(lo, 0, o);
    };
    for (const o of seq) {
      const now = o.arriveNs;
      const book = o.side === 'buy' ? asks : bids;
      let q = o.qty;
      while (q > 0 && book.length) {
        const best = book[0];
        if (best.expireNs <= now || (best.cancelArriveNs !== undefined && best.cancelArriveNs <= now)) { book.shift(); continue; }
        const crosses = o.side === 'buy' ? o.price >= best.price : o.price <= best.price;
        if (!crosses) break;
        const ex = Math.min(q, best.qty);
        credit(o.owner, o.side, best.price, ex, now); // taker at resting price
        credit(best.owner, best.side, best.price, ex, now);
        volume += ex;
        q -= ex; best.qty -= ex;
        if (best.qty === 0) book.shift();
      }
      if (q > 0 && o.owner !== 'sniper') { // sniper orders are immediate-or-cancel
        const rest = { ...o, qty: q };
        if (o.side === 'buy') restInsert(bids, rest, (x, y) => y.price - x.price || x.arriveNs - y.arriveNs);
        else restInsert(asks, rest, (x, y) => x.price - y.price || x.arriveNs - y.arriveNs);
      }
    }
  } else {
    // ctc: batches by application time A; window close deferred to D(e) = T + max L̂
    // for events inside the window; uniform price (max executable volume); allocation by A.
    const byA = [...orders].sort((a, b) => a.ANs - b.ANs || a.id.localeCompare(b.id));
    let oi = 0;
    /** @type {GeoOrder[]} */ let book = []; // persistent unexecuted orders
    let ei = 0;
    const TeNs = world.cfg.TeNs;
    for (let close = cycleNs; close <= TeNs + maxHat + cycleNs; close += cycleNs) {
      let deadlineNs = close;
      while (ei < events.length && events[ei].T <= close) {
        deadlineNs = Math.max(deadlineNs, events[ei].T + maxHat); // §4 gate
        ei++;
      }
      while (oi < byA.length && byA[oi].ANs <= deadlineNs) book.push({ ...byA[oi] }), oi++;
      book = book.filter((o) => o.expireNs > deadlineNs && o.qty > 0
        && !(o.cancelNs !== undefined && o.cancelNs <= deadlineNs));
      // uniform-price uncross, allocation by A (latency-invariant)
      const buys = book.filter((o) => o.side === 'buy');
      const sells = book.filter((o) => o.side === 'sell');
      if (!buys.length || !sells.length) continue;
      const prices = [...new Set(book.map((o) => o.price))].sort((a, b) => a - b);
      let best = { p: NaN, vol: 0, imb: Infinity };
      for (const p of prices) {
        const d = buys.reduce((s, o) => s + (o.price >= p ? o.qty : 0), 0);
        const su = sells.reduce((s, o) => s + (o.price <= p ? o.qty : 0), 0);
        const vol = Math.min(d, su), imb = Math.abs(d - su);
        if (vol > best.vol || (vol === best.vol && vol > 0 && imb < best.imb)) best = { p, vol, imb };
      }
      if (!(best.vol > 0)) continue;
      for (const side of ['buy', 'sell']) {
        const exec = (side === 'buy' ? buys : sells)
          .filter((o) => (side === 'buy' ? o.price >= best.p : o.price <= best.p))
          .sort((a, b) => a.ANs - b.ANs || a.id.localeCompare(b.id));
        let rem = best.vol;
        for (const o of exec) {
          if (rem <= 0) break;
          const ex = Math.min(o.qty, rem);
          credit(o.owner, o.side, best.p, ex, deadlineNs); // everyone at the uniform price
          o.qty -= ex; rem -= ex;
        }
      }
      volume += best.vol;
    }
  }

  const out = { mode, volume, sniperRent: surplus.get('sniper'), surplusByRegion: {} };
  for (const rid of regions.keys()) out.surplusByRegion[rid] = surplus.get(rid);
  return out;
}
