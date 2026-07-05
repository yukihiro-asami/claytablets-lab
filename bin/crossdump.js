#!/usr/bin/env node
// Canonical key=value dump for cross-language comparison (matches py/mizuta_ref.py).
import { runMizuta } from '../src/sim/mizuta.js';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const portable = process.argv.includes('--portable');
const r = runMizuta({
  seed: Number(arg('seed', 11)), te: Number(arg('te', 200000)), dt: Number(arg('dt', 1)),
  spreadRatio: Number(arg('spread', 0.0003)), mmType: /** @type {any} */ (arg('mm', 'PMM4')), portable,
});
const out = {
  portable: String(portable), mmPosted: r.mm.posted, mmFilled: r.mm.filled, selfPairs: r.mm.selfPairs,
  fillRate: String(r.mm.fillRate), meanAbsS: String(r.mm.meanAbsS),
  meanAbsSDayEnd: r.mm.meanAbsSDayEnd === null ? 'null' : String(r.mm.meanAbsSDayEnd),
  finalPnLOverPf: String(r.mm.finalPnLOverPf), naPosted: r.na.posted, naFilled: r.na.filled,
  trades: r.trades, finalPrice: String(r.finalPrice),
};
for (const [k, v] of Object.entries(out)) console.log(`${k}=${v}`);
