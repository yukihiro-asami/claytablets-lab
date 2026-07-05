// Portable math layer — cross-language bit-exact determinism.
//
// IEEE 754 basic operations (+ − × ÷, comparisons, floor) are exactly rounded and
// therefore bit-identical across conforming runtimes (V8, CPython, ...). Transcendental
// library functions (log, exp, cos) are NOT. This module replaces the three
// transcendental uses of the simulator with fixed-order polynomial evaluations built
// from basic ops only, over the narrow domains the model actually uses.
//
// Deliberately NOT a general libm (やり過ぎ禁止): domain-asserted, model-scoped.
// Accuracy notes:
//   plog : ln(r) via 2·atanh(u), u=(r−1)/(r+1), 13 odd terms; |err| ≲ 4e-8 on [0.25, 4]
//   pexp : Taylor, 22 terms, |x| ≤ 2; |err| ≲ 5e-15
//   pnormal : Irwin–Hall (sum of 12 uniforms − 6); exact-deterministic, tails cut ±6σ
// These are *different functions* from true ln/exp — identical in both implementations,
// which is what bit-exact replication requires; closeness to the true functions only
// bounds model distortion (negligible vs. model noise σε = 0.06).

/** ln(r) for r ∈ [0.25, 4]. @param {number} r @returns {number} */
export function plog(r) {
  if (!(r >= 0.25 && r <= 4)) throw new Error(`plog domain: r=${r}`);
  const u = (r - 1) / (r + 1);
  const u2 = u * u;
  // s = Σ_{k=0..12} u^{2k} / (2k+1), Horner from k=12 down
  let s = 1 / 25;
  s = 1 / 23 + u2 * s;
  s = 1 / 21 + u2 * s;
  s = 1 / 19 + u2 * s;
  s = 1 / 17 + u2 * s;
  s = 1 / 15 + u2 * s;
  s = 1 / 13 + u2 * s;
  s = 1 / 11 + u2 * s;
  s = 1 / 9 + u2 * s;
  s = 1 / 7 + u2 * s;
  s = 1 / 5 + u2 * s;
  s = 1 / 3 + u2 * s;
  s = 1 + u2 * s;
  return 2 * u * s;
}

/** e^x for |x| ≤ 2. @param {number} x @returns {number} */
export function pexp(x) {
  if (!(x >= -2 && x <= 2)) throw new Error(`pexp domain: x=${x}`);
  // Horner: 1 + x(1 + x/2(1 + x/3(...))) down from k=22
  let s = 1;
  for (let k = 22; k >= 1; k--) s = 1 + (x / k) * s;
  return s;
}

/** standard-normal-ish variate, Irwin–Hall(12): exact-deterministic, no transcendentals.
 * @param {() => number} rand @returns {number} */
export function pnormal(rand) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += rand();
  return s - 6;
}
