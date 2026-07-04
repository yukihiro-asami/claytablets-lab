#!/usr/bin/env node
// Walking skeleton: one full pass through the mechanism.
//   event at the source → wavefront reaches two regions → clients react →
//   regional servers stamp A before transmission → deadline D = T + max L̂ →
//   batch admits & uncrosses → result JSON in runs/.
// Usage: node bin/run.js [seed]

import { mkdirSync, writeFileSync } from 'node:fs';
import { mulberry32, randInt } from '../src/core/rng.js';
import { infoEvent } from '../src/core/event.js';
import { link, sampleLatency } from '../src/core/latency.js';
import { deadline } from '../src/core/deadline.js';
import { tau, coverageNs } from '../src/core/ctc.js';
import { admit, uncross } from '../src/engine/batch.js';
import { profile } from '../src/profile/profile.js';

const MS = 1_000_000;
const seed = Number(process.argv[2] ?? 20260705);
const rand = mulberry32(seed);

// --- scenario: one source, two regions (illustrative one-way latencies) ---
const latencies = new Map([
  ['NJ', link(4 * MS, 1 * MS, 7 * MS)], // near region: today's high ground
  ['TKO', link(60 * MS, 3 * MS, 67 * MS)], // far region
]);
const p = profile();
const e = infoEvent('AUR', 1_000 * MS, { kind: 'price-move', direction: +1 });

// --- clients react after the front reaches THEM; server stamps A pre-transmission ---
/** @type {import('../src/engine/batch.js').Order[]} */
const orders = [];
let id = 0;
for (const [region, l] of latencies) {
  for (let i = 0; i < 5; i++) {
    const arrival = e.T + sampleLatency(l, rand); // when the news reached this region
    const reaction = randInt(rand, 1 * MS, 10 * MS); // client thinking time θ
    orders.push({
      id: `o${++id}`,
      side: rand() < 0.5 ? 'buy' : 'sell',
      priceTicks: 100 + randInt(rand, -2, 2),
      qty: randInt(rand, 1, 5),
      ANs: arrival + reaction,
      region,
      client: `${region.toLowerCase()}-client-${i}`,
    });
  }
}

// --- the mechanism ---
const D = deadline(e, latencies);
const { admitted, rejected } = admit(orders, D);
const result = uncross(admitted);

const run = {
  lab: 'claytablets-lab',
  seed,
  profile: p,
  event: e,
  ctc: { tauNs: tau(e), coverageNs: coverageNs(latencies) },
  deadlineNs: D,
  orders: orders.length,
  admitted: admitted.length,
  rejected: rejected.map((r) => r.order.id),
  result,
};

mkdirSync('runs', { recursive: true });
const file = `runs/skeleton-${seed}.json`;
writeFileSync(file, JSON.stringify(run, null, 2));

console.log(`event T=${e.T / MS}ms  Λ=${run.ctc.coverageNs / MS}ms  D=${D / MS}ms`);
console.log(`orders=${orders.length} admitted=${admitted.length} rejected=[${run.rejected}]`);
console.log(
  result.clearingPriceTicks === null
    ? 'no cross'
    : `clearing price=${result.clearingPriceTicks} volume=${result.volume}`,
);
console.log(`→ ${file}`);
