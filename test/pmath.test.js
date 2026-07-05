// Portable math layer: accuracy against native libm, determinism, domain guards.
import test from 'node:test';
import assert from 'node:assert/strict';

import { plog, pexp, pnormal } from '../src/core/pmath.js';
import { mulberry32 } from '../src/core/rng.js';
import { runMizuta } from '../src/sim/mizuta.js';

test('plog: within 1e-7 of Math.log on [0.25, 4]; domain guarded', () => {
  for (let r = 0.25; r <= 4; r += 0.0125) {
    assert.ok(Math.abs(plog(r) - Math.log(r)) < 1e-7, `r=${r}`);
  }
  assert.throws(() => plog(0.1));
  assert.throws(() => plog(5));
});

test('pexp: within 1e-13 of Math.exp on [-2, 2]; domain guarded', () => {
  for (let x = -2; x <= 2; x += 0.01) {
    assert.ok(Math.abs(pexp(x) - Math.exp(x)) < 1e-13 * Math.exp(x) + 1e-15, `x=${x}`);
  }
  assert.throws(() => pexp(3));
});

test('pnormal: mean ~0, sd ~1 over many draws (Irwin–Hall)', () => {
  const rand = mulberry32(99);
  let s = 0, s2 = 0;
  const N = 100_000;
  for (let i = 0; i < N; i++) { const x = pnormal(rand); s += x; s2 += x * x; }
  const mean = s / N, sd = Math.sqrt(s2 / N - mean * mean);
  assert.ok(Math.abs(mean) < 0.02, `mean=${mean}`);
  assert.ok(Math.abs(sd - 1) < 0.02, `sd=${sd}`);
});

test('portable mode: deterministic and self-consistent', () => {
  const a = runMizuta({ seed: 7, te: 60_000, dt: 10, spreadRatio: 0.0003, mmType: 'PMM4', portable: true });
  const b = runMizuta({ seed: 7, te: 60_000, dt: 10, spreadRatio: 0.0003, mmType: 'PMM4', portable: true });
  assert.deepEqual(a, b);
  assert.equal(a.params.portable, true);
});

// Cross-language bit-exactness is verified against py/mizuta_ref.py via
// bin/crossdump.js (see README): identical key=value dumps for the same seed.
