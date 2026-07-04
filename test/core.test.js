// Oracle tests: the paper's formulas are the expected values.
import test from 'node:test';
import assert from 'node:assert/strict';

import { mulberry32 } from '../src/core/rng.js';
import { infoEvent } from '../src/core/event.js';
import { link, sampleLatency, assertPhysicalFloor } from '../src/core/latency.js';
import { deadline, effectiveDeadline } from '../src/core/deadline.js';
import { tau, coverageNs } from '../src/core/ctc.js';

const MS = 1_000_000; // ns per ms

test('rng: same seed → identical stream', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 1000; i++) assert.equal(a(), b());
});

test('event: rejects non-integer T', () => {
  assert.throws(() => infoEvent('AUR', 1.5));
});

test('CTC: every point on the front reads τ = T', () => {
  const e = infoEvent('AUR', 123 * MS);
  assert.equal(tau(e), 123 * MS);
});

test('deadline: D(e) = T + max_r L̂ (paper §4)', () => {
  const e = infoEvent('AUR', 1000 * MS);
  const latencies = new Map([
    ['NJ', link(4 * MS, 1 * MS, 7 * MS)],
    ['TKO', link(60 * MS, 3 * MS, 67 * MS)],
  ]);
  assert.equal(deadline(e, latencies), 1000 * MS + 67 * MS);
  assert.equal(coverageNs(latencies), 67 * MS); // Λ
});

test('effective deadline: D_eff = D − δ_r − δ_c (claims 6–7)', () => {
  assert.equal(effectiveDeadline(1067 * MS, 5 * MS, 2 * MS), 1060 * MS);
  assert.throws(() => effectiveDeadline(1067 * MS, -1, 0));
});

test('latency: L̂ ≥ L̲ enforced at construction', () => {
  assert.throws(() => link(10 * MS, 1 * MS, 5 * MS));
});

test('latency: sampled L respects the physical floor; floor breach throws (§5 audit)', () => {
  const l = link(4 * MS, 1 * MS, 7 * MS);
  const rand = mulberry32(7);
  for (let i = 0; i < 1000; i++) assert.ok(sampleLatency(l, rand) >= l.floorNs);
  assert.throws(() => assertPhysicalFloor(3 * MS, 4 * MS), /private-channel alarm/);
});
