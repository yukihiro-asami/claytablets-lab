// Stage 2: the controlled comparison — arrival ordering vs CTC on the same world.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeWorld, runGeo } from '../src/sim/geo.js';

test('determinism: same seed → identical world and results', () => {
  const a = runGeo(makeWorld(42), 'ctc');
  const b = runGeo(makeWorld(42), 'ctc');
  assert.deepEqual(a, b);
});

test('Budish-transfer proposition: CTC collapses inter-regional sniping rent', () => {
  for (const seed of [42, 7, 123]) {
    const w = makeWorld(seed);
    const arr = runGeo(w, 'arrival');
    const ctc = runGeo(w, 'ctc');
    assert.ok(arr.sniperRent > 1000, `arrival rent should be large, got ${arr.sniperRent}`);
    assert.ok(ctc.sniperRent < 0.15 * arr.sniperRent,
      `ctc rent ${ctc.sniperRent} should be <15% of arrival ${arr.sniperRent}`);
  }
});

test('location envy-freeness (directional): far region stops being the prey under CTC', () => {
  for (const seed of [42, 7, 123]) {
    const w = makeWorld(seed);
    const arr = runGeo(w, 'arrival');
    const ctc = runGeo(w, 'ctc');
    // arrival: far region (TKO) loses heavily; near region (NJ) gains or ~breaks even
    assert.ok(arr.surplusByRegion.TKO < -1000, `arrival TKO ${arr.surplusByRegion.TKO}`);
    // ctc: both regions' outcomes shrink toward zero; location gap collapses
    const gapArr = Math.abs(arr.surplusByRegion.NJ - arr.surplusByRegion.TKO);
    const gapCtc = Math.abs(ctc.surplusByRegion.NJ - ctc.surplusByRegion.TKO);
    assert.ok(gapCtc < 0.15 * gapArr, `location gap: ctc ${gapCtc} vs arrival ${gapArr}`);
  }
});
