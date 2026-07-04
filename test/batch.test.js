// Batch engine tests: hand-computed scenarios as oracles.
import test from 'node:test';
import assert from 'node:assert/strict';

import { admit, uncross } from '../src/engine/batch.js';

const MS = 1_000_000;

/** @returns {import('../src/engine/batch.js').Order} */
function order(id, side, priceTicks, qty, ANs, region = 'NJ', client = `c-${id}`) {
  return { id, side, priceTicks, qty, ANs, region, client };
}

test('admit: A ≤ D_eff gates entry; handicaps tighten per region/client', () => {
  const D = 1067 * MS;
  const orders = [
    order('a', 'buy', 100, 1, 1066 * MS),
    order('b', 'buy', 100, 1, 1068 * MS), // late
    order('c', 'sell', 99, 1, 1066 * MS, 'NJ', 'sniper'),
  ];
  const { admitted, rejected } = admit(orders, D, new Map(), new Map([['sniper', 5 * MS]]));
  assert.deepEqual(admitted.map((o) => o.id), ['a']);
  assert.deepEqual(rejected.map((r) => r.order.id).sort(), ['b', 'c']);
});

test('uncross: uniform price maximizes volume', () => {
  // buys: 102×2, 101×1 ; sells: 100×1, 101×2
  // p=100: demand 3, supply 1 → vol 1 ; p=101: demand 3, supply 3 → vol 3 ; p=102: demand 2, supply 3 → vol 2
  const r = uncross([
    order('b1', 'buy', 102, 2, 1),
    order('b2', 'buy', 101, 1, 2),
    order('s1', 'sell', 100, 1, 3),
    order('s2', 'sell', 101, 2, 4),
  ]);
  assert.equal(r.clearingPriceTicks, 101);
  assert.equal(r.volume, 3);
});

test('uncross: allocation priority is application time, region-blind (latency invariance)', () => {
  // Two buyers compete for scarce supply (1 unit). Tokyo's order has the earlier A;
  // it must win even though (in an arrival-order world) NJ would have "arrived" first.
  const r = uncross([
    order('tokyo', 'buy', 100, 1, 5 * MS, 'TKO'),
    order('nj', 'buy', 100, 1, 6 * MS, 'NJ'),
    order('s', 'sell', 100, 1, 1 * MS),
  ]);
  const buyFills = r.fills.filter((f) => f.orderId !== 's');
  assert.deepEqual(buyFills, [{ orderId: 'tokyo', qty: 1 }]);
});

test('uncross: one-sided book → no trade, audited reason', () => {
  const r = uncross([order('b1', 'buy', 100, 1, 1)]);
  assert.equal(r.volume, 0);
  assert.equal(r.audit.reason, 'one-sided');
});
