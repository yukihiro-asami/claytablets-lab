// Stage-1 smoke tests. Full quantitative reproduction (paper Tables 1–2) runs at full
// scale offline; here we verify determinism, bootstrap rules, and directional facts
// that must hold at any scale.
import test from 'node:test';
import assert from 'node:assert/strict';

import { runMizuta, PAPER_PARAMS } from '../src/sim/mizuta.js';

const SMOKE = { te: 60_000, spreadRatio: 0.0003, mmType: /** @type {const} */ ('PMM4') };

test('determinism: same seed → identical result object', () => {
  const a = runMizuta({ ...SMOKE, seed: 7, dt: 1 });
  const b = runMizuta({ ...SMOKE, seed: 7, dt: 1 });
  assert.deepEqual(a, b);
});

test('different seeds differ', () => {
  const a = runMizuta({ ...SMOKE, seed: 1, dt: 1 });
  const b = runMizuta({ ...SMOKE, seed: 2, dt: 1 });
  assert.notEqual(a.trades, b.trades);
});

test('paper params are the published ones', () => {
  assert.equal(PAPER_PARAMS.n, 1000);
  assert.equal(PAPER_PARAMS.Pf, 10000);
  assert.equal(PAPER_PARAMS.tc, 20000);
  assert.equal(PAPER_PARAMS.k, 5e-8);
});

test('trading happens and price stays in a sane band around Pf', () => {
  const r = runMizuta({ ...SMOKE, seed: 3, dt: 1 });
  assert.ok(r.trades > 0);
  assert.ok(r.finalPrice > 0.5 * PAPER_PARAMS.Pf && r.finalPrice < 2 * PAPER_PARAMS.Pf);
});

test('directional: MM fill rate declines as δt grows (paper Table 1 direction)', () => {
  const f = (dt) => runMizuta({ ...SMOKE, te: 120_000, seed: 11, dt }).mm.fillRate;
  const f1 = f(1), f10 = f(10), f100 = f(100);
  assert.ok(f1 > f10, `expected fill(δt=1)=${f1} > fill(δt=10)=${f10}`);
  assert.ok(f10 > f100, `expected fill(δt=10)=${f10} > fill(δt=100)=${f100}`);
});

test('PMM4 keeps day-end |S| near zero (paper Table 2 direction)', () => {
  const r = runMizuta({ ...SMOKE, te: 120_000, seed: 5, dt: 10 });
  assert.ok(r.mm.meanAbsSDayEnd !== null && r.mm.meanAbsSDayEnd < 2,
    `day-end mean|S| = ${r.mm.meanAbsSDayEnd}`);
});
