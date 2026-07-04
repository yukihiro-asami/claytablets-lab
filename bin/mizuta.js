#!/usr/bin/env node
// Stage-1 runner: Mizuta SIG-FIN-018 reproduction.
// Usage: node bin/mizuta.js [--dt 1] [--seed 1] [--te 200000] [--spread 0.0003] [--mm PMM4] [--full]
// --full uses the paper's exact scale (te=10,000,000) — slow; default is a smoke scale.

import { mkdirSync, writeFileSync } from 'node:fs';
import { runMizuta } from '../src/sim/mizuta.js';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const full = process.argv.includes('--full');

const cfg = {
  seed: Number(arg('seed', 1)),
  te: Number(arg('te', full ? 10_000_000 : 200_000)),
  dt: Number(arg('dt', 1)),
  spreadRatio: Number(arg('spread', 0.0003)),
  mmType: /** @type {'SMM'|'PMM'|'PMM3'|'PMM4'} */ (arg('mm', 'PMM4')),
};

const t0 = Date.now();
const r = runMizuta(cfg);
const secs = ((Date.now() - t0) / 1000).toFixed(1);

mkdirSync('runs', { recursive: true });
const file = `runs/mizuta-dt${cfg.dt}-${cfg.mmType}-s${cfg.seed}${full ? '-full' : ''}.json`;
writeFileSync(file, JSON.stringify(r, null, 2));

console.log(`δt=${cfg.dt} ${cfg.mmType} spread=${cfg.spreadRatio} te=${cfg.te} seed=${cfg.seed} (${secs}s)`);
console.log(`MM fill rate     : ${(r.mm.fillRate * 100).toFixed(2)}%   (paper δt=1: 8.06%, δt=10: 2.47%, δt=100: 0.48% @0.03%, full scale)`);
console.log(`mean|S| (all/day): ${r.mm.meanAbsS.toFixed(2)} / ${r.mm.meanAbsSDayEnd?.toFixed(2)}`);
console.log(`MM PnL/Pf        : ${r.mm.finalPnLOverPf.toFixed(3)}   trades=${r.trades}  P_final=${r.finalPrice.toFixed(2)}`);
console.log(`→ ${file}`);
