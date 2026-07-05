// Stage-1 reproduction target: Mizuta & Izumi, "人工市場シミュレーションを用いた
// バッチオークションの分析", SIG-FIN-018 (2017).
// Faithful source: claytablets KB, prior-art/mizuta_sigfin-018 (visual transcription
// of §2–§4, 2026-07-05). Every rule below cites that transcription; nothing is guessed.
// Unread parts of the paper (Table 3 body, appendix) are NOT implemented.
//
// Model summary (KB transcription):
//   - one instrument; n normal agents (NA) + 1 market maker (MM); time t advances by 1
//     per NA order; NA j submits in round-robin; qty always 1; no asset limits.
//   - eq(1): r_e = (w1·log(Pf/P) + w2·r_h + u·ε) / (w1+w2+u),  r_h = log(P^t / P^{t−τ}),
//     r_h = 0 for t < τ;  w1~U(0,w1max), w2~U(0,w2max), u~U(0,umax), τ~U{1..τmax},
//     ε~N(0,σε) fresh per order.
//   - eq(2): P_e = P^t·exp(r_e); order price P_o ~ N(P_e, Pσ); tick δP: buy prices
//     rounded down, sell prices rounded up.
//   - eq(3): buy 1 if P_e > P_o, sell 1 if P_e < P_o.  Bootstrap (t < tc): decide by
//     Pf vs P_o and use P^t = Pf.
//   - NA orders cancel tc after submission. MM posts sell at P_fair+P_spread and buy at
//     P_fair−P_spread (qty 1) every tick just BEFORE the NA order, and cancels all its
//     orders right after each 板寄せ. SMM: P_fair = P^t; PMM eq(4): P_fair = (1−k·S³)·P^t;
//     PMM3/PMM4 modify behavior in the last ΔTend of each ΔT-long day.
//   - Every δt ticks: 板寄せ (uncross): repeatedly match highest buy vs lowest sell while
//     they cross; all matches execute at the post-uncross mid of remaining best quotes,
//     which becomes the trade price P^t. On non-uncross ticks P^t is the price a
//     hypothetical uncross would produce now (取引見込み価格).

import { mulberry32, normal, randInt } from '../core/rng.js';
import { plog, pexp, pnormal } from '../core/pmath.js';

/** @typedef {{id:number, side:'buy'|'sell', price:number, qty:number, tSub:number, owner:'na'|'mm', dead:boolean}} SimOrder */

export const PAPER_PARAMS = Object.freeze({
  n: 1000, w1max: 1, w2max: 10, umax: 1, tauMax: 10000, sigmaEps: 0.06,
  Psigma: 30, tc: 20000, deltaP: 0.02, Pf: 10000, k: 5e-8,
  dayT: 20000, dayTend: 2000,
});

/**
 * @param {Object} cfg
 * @param {number} cfg.seed
 * @param {number} cfg.te   total ticks
 * @param {number} cfg.dt   板寄せ間隔 δt
 * @param {number} cfg.spreadRatio  P_spread / P_f (e.g. 0.0003)
 * @param {'SMM'|'PMM'|'PMM3'|'PMM4'} cfg.mmType
 * @param {Partial<typeof PAPER_PARAMS>} [cfg.params] scale-down overrides for smoke runs
 * @param {boolean} [cfg.portable] use the portable math layer (pmath.js) — cross-language
 *   bit-exact mode. Different variates from native mode; results are NOT comparable
 *   across modes, only across languages within the same mode.
 */
export function runMizuta(cfg) {
  const P = { ...PAPER_PARAMS, ...(cfg.params ?? {}) };
  const rand = mulberry32(cfg.seed);
  const logf = cfg.portable ? plog : Math.log;
  const expf = cfg.portable ? pexp : Math.exp;
  const normf = cfg.portable ? pnormal : normal;
  const Pspread = cfg.spreadRatio * P.Pf;

  // agents (weights fixed at simulation start — KB §2.2)
  const agents = [];
  for (let j = 0; j < P.n; j++) {
    agents.push({
      w1: rand() * P.w1max, w2: rand() * P.w2max, u: rand() * P.umax,
      tau: randInt(rand, 1, P.tauMax),
    });
  }

  // Books: sorted arrays (buy desc / sell asc, FIFO within price) with tombstones.
  // Cancellation (MM after each 板寄せ; NA after tc) marks orders dead; walks skip the
  // dead; periodic compaction keeps arrays small. Semantics identical, cost amortized.
  /** @type {SimOrder[]} */ let buys = [];
  /** @type {SimOrder[]} */ let sells = [];
  /** @type {SimOrder[]} */ let mmLive = [];
  /** @type {SimOrder[]} */ const naByTime = []; // FIFO for proactive tc-expiry
  let naHead = 0;
  let deadCount = 0;
  let nextId = 1;

  const priceHist = new Float64Array(cfg.te + 1); // P^t per tick (index by t)
  let Pt = P.Pf;

  // stats
  let mmPosted = 0, mmFilled = 0, mmCash = 0, mmS = 0, mmSelfPairs = 0;
  let sAbsSum = 0, sAbsDayEndSum = 0, dayEnds = 0;
  let naPosted = 0, naFilled = 0, trades = 0;

  /** @param {SimOrder} o insert keeping price priority (FIFO within price), binary search */
  function insert(o) {
    const arr = o.side === 'buy' ? buys : sells;
    // find first index whose price is strictly worse than o.price
    let lo = 0, hi = arr.length;
    if (o.side === 'buy') {
      while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].price >= o.price) lo = m + 1; else hi = m; }
    } else {
      while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].price <= o.price) lo = m + 1; else hi = m; }
    }
    arr.splice(lo, 0, o);
  }

  /** @param {SimOrder[]} arr @param {number} i @param {number} t skip dead / expired-NA */
  function alive(arr, i, t) {
    while (i < arr.length) {
      const o = arr[i];
      if (o.dead || (o.owner === 'na' && t - o.tSub >= P.tc)) { o.dead = true; deadCount++; i++; continue; }
      return i;
    }
    return -1;
  }

  function compact() {
    buys = buys.filter((o) => !o.dead);
    sells = sells.filter((o) => !o.dead);
    deadCount = 0;
  }

  /** mid price a hypothetical uncross would leave, without mutating (取引見込み価格) */
  function hypotheticalMid(t) {
    let bi = alive(buys, 0, t), si = alive(sells, 0, t);
    while (bi >= 0 && si >= 0 && buys[bi].price >= sells[si].price) {
      bi = alive(buys, bi + 1, t);
      si = alive(sells, si + 1, t);
    }
    if (bi < 0 || si < 0) return null;
    return (buys[bi].price + sells[si].price) / 2;
  }

  /** 板寄せ: match best buy vs best sell while crossing; execute at post-uncross mid */
  function uncross(t) {
    /** @type {SimOrder[]} */ const mb = [];
    /** @type {SimOrder[]} */ const ms = [];
    let bi = alive(buys, 0, t), si = alive(sells, 0, t);
    while (bi >= 0 && si >= 0 && buys[bi].price >= sells[si].price) {
      mb.push(buys[bi]); ms.push(sells[si]);
      buys[bi].dead = true; sells[si].dead = true; deadCount += 2;
      bi = alive(buys, bi + 1, t);
      si = alive(sells, si + 1, t);
    }
    if (mb.length === 0) return;
    const px = bi >= 0 && si >= 0 ? (buys[bi].price + sells[si].price) / 2 : Pt;
    Pt = px;
    for (let idx = 0; idx < mb.length; idx++) {
      trades += 1; // qty is always 1 in this model
      if (mb[idx].owner === 'mm' && ms[idx].owner === 'mm') mmSelfPairs += 1;
      if (mb[idx].owner === 'mm') { mmFilled += 1; mmS += 1; mmCash -= px; } else naFilled += 1;
      if (ms[idx].owner === 'mm') { mmFilled += 1; mmS -= 1; mmCash += px; } else naFilled += 1;
    }
  }

  const roundBuy = (/** @type {number} */ p) => Math.floor(p / P.deltaP) * P.deltaP;
  const roundSell = (/** @type {number} */ p) => Math.ceil(p / P.deltaP) * P.deltaP;

  for (let t = 1; t <= cfg.te; t++) {
    // proactive NA expiry: orders die exactly tc after submission (KB §2.2)
    while (naHead < naByTime.length && t - naByTime[naHead].tSub >= P.tc) {
      const o = naByTime[naHead++];
      if (!o.dead) { o.dead = true; deadCount++; }
    }
    if (deadCount > 8192) compact();
    if (naHead > 65536) { naByTime.splice(0, naHead); naHead = 0; }

    const bootstrap = t < P.tc;
    const Pnow = bootstrap ? P.Pf : Pt;

    // --- MM posts just before the NA order (KB §2.2.2) ---
    const tDay = t % P.dayT;
    const inEnd = tDay >= P.dayT - P.dayTend;
    let pf = Pnow;
    if (cfg.mmType !== 'SMM') pf = (1 - P.k * mmS ** 3) * Pnow;
    let postBuy = true, postSell = true;
    let buyPx = roundBuy(pf - Pspread), sellPx = roundSell(pf + Pspread);
    if (inEnd && (cfg.mmType === 'PMM3' || cfg.mmType === 'PMM4')) {
      // INTERPRETATION (not specified in the paper text; Fig.4 shows a single reducing
      // order): outstanding reduce-side quantity is capped at |S|, otherwise at δt≫1 the
      // accumulated reducing orders overshoot S past zero and oscillate. Recorded as an
      // implementation choice to be verified against the authors' code/appendix.
      let liveReduce = 0;
      for (const o of mmLive) if (!o.dead && ((mmS > 0 && o.side === 'sell') || (mmS < 0 && o.side === 'buy'))) liveReduce++;
      if (mmS > 0) {
        postBuy = false;
        postSell = liveReduce < mmS;
        if (cfg.mmType === 'PMM4') sellPx = roundSell(pf - Pspread);
      }
      if (mmS < 0) {
        postSell = false;
        postBuy = liveReduce < -mmS;
        if (cfg.mmType === 'PMM4') buyPx = roundBuy(pf + Pspread);
      }
    }
    if (postBuy) { const o = { id: nextId++, side: /** @type {'buy'} */ ('buy'), price: buyPx, qty: 1, tSub: t, owner: /** @type {'mm'} */ ('mm'), dead: false }; insert(o); mmLive.push(o); mmPosted++; }
    if (postSell) { const o = { id: nextId++, side: /** @type {'sell'} */ ('sell'), price: sellPx, qty: 1, tSub: t, owner: /** @type {'mm'} */ ('mm'), dead: false }; insert(o); mmLive.push(o); mmPosted++; }

    // --- NA order (KB eq 1–3) ---
    const a = agents[(t - 1) % P.n];
    const rh = !bootstrap && t - a.tau >= 1 && priceHist[t - a.tau] > 0 ? logf(Pt / priceHist[t - a.tau]) : 0;
    const eps = normf(rand) * P.sigmaEps;
    const re = (a.w1 * logf(P.Pf / Pnow) + a.w2 * rh + a.u * eps) / (a.w1 + a.w2 + a.u);
    const Pe = Pnow * expf(re);
    const Po = Pe + normf(rand) * P.Psigma;
    const ref = bootstrap ? P.Pf : Pe;
    if (ref > Po) { const o = /** @type {SimOrder} */ ({ id: nextId++, side: 'buy', price: roundBuy(Po), qty: 1, tSub: t, owner: 'na', dead: false }); insert(o); naByTime.push(o); naPosted++; }
    else if (ref < Po) { const o = /** @type {SimOrder} */ ({ id: nextId++, side: 'sell', price: roundSell(Po), qty: 1, tSub: t, owner: 'na', dead: false }); insert(o); naByTime.push(o); naPosted++; }

    // --- 板寄せ or 取引見込み価格 (KB §2.1) ---
    if (t % cfg.dt === 0) {
      uncross(t);
      // MM cancels all remaining orders right after 板寄せ
      for (const o of mmLive) { if (!o.dead) { o.dead = true; deadCount++; } }
      mmLive = [];
    } else {
      const mid = hypotheticalMid(t);
      if (mid !== null) Pt = mid;
    }
    if (bootstrap) Pt = P.Pf; // KB footnote 7: P^t = P_f while t < tc
    priceHist[t] = Pt;

    sAbsSum += Math.abs(mmS);
    if (tDay === P.dayT - 1) { sAbsDayEndSum += Math.abs(mmS); dayEnds++; }
  }

  return {
    params: { ...P, dt: cfg.dt, spreadRatio: cfg.spreadRatio, mmType: cfg.mmType, seed: cfg.seed, te: cfg.te, portable: !!cfg.portable },
    mm: {
      posted: mmPosted, filled: mmFilled, selfPairs: mmSelfPairs,
      fillRate: mmPosted ? mmFilled / mmPosted : 0,
      meanAbsS: sAbsSum / cfg.te,
      meanAbsSDayEnd: dayEnds ? sAbsDayEndSum / dayEnds : null,
      finalPnLOverPf: (mmCash + mmS * Pt) / P.Pf,
    },
    na: { posted: naPosted, filled: naFilled },
    trades,
    finalPrice: Pt,
  };
}
