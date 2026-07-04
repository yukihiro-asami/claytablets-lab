#!/usr/bin/env node
// Temporary scale check for the directional facts (Table 1 / Table 2 directions).
import { runMizuta } from '../src/sim/mizuta.js';

const te = Number(process.argv[2] ?? 600_000);
for (const dt of [1, 10, 100]) {
  const t0 = Date.now();
  const r = runMizuta({ seed: 11, te, dt, spreadRatio: 0.0003, mmType: 'PMM4' });
  console.log(
    `dt=${dt} fill=${(r.mm.fillRate * 100).toFixed(2)}% |S|all=${r.mm.meanAbsS.toFixed(2)} ` +
    `|S|day=${r.mm.meanAbsSDayEnd?.toFixed(2)} trades=${r.trades} P=${r.finalPrice.toFixed(0)} ` +
    `(${((Date.now() - t0) / 1000).toFixed(0)}s)`,
  );
}
