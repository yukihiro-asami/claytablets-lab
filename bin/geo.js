#!/usr/bin/env node
// Stage 2 runner: same world, two ordering rules. Usage: node bin/geo.js [seed] [cycleMs]
import { mkdirSync, writeFileSync } from 'node:fs';
import { makeWorld, runGeo } from '../src/sim/geo.js';

const seed = Number(process.argv[2] ?? 42);
const cycleMs = Number(process.argv[3] ?? 100);
const w = makeWorld(seed);
const a = runGeo(w, 'arrival');
const c = runGeo(w, 'ctc', cycleMs * 1_000_000);
const out = { seed, cycleMs, events: w.events.length, orders: w.orders.length, arrival: a, ctc: c,
  rentReduction: a.sniperRent ? 1 - c.sniperRent / a.sniperRent : null };
mkdirSync('runs', { recursive: true });
writeFileSync(`runs/geo-${seed}.json`, JSON.stringify(out, null, 2));
console.log(`seed=${seed} Δ=${cycleMs}ms  events=${w.events.length}`);
console.log(`arrival: rent=${a.sniperRent}  NJ=${a.surplusByRegion.NJ}  TKO=${a.surplusByRegion.TKO}  vol=${a.volume}`);
console.log(`ctc    : rent=${c.sniperRent}  NJ=${c.surplusByRegion.NJ}  TKO=${c.surplusByRegion.TKO}  vol=${c.volume}`);
console.log(`sniper rent reduction: ${(100 * out.rentReduction).toFixed(1)}%`);
