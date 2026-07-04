# claytablets-lab — CLAUDE.md

## Overview

Artificial-market laboratory for latency-invariant market design. Public counterpart of the
(private) `claytablets` project: it holds the simulator, the survey of prior research, and
reproducible experiments. The paper (`claytablets/papers/latency-invariance/`) defines the
theory; this repo makes it run.

Three-stage program (fixed):
1. **Reproduce** published artificial-market research faithfully (first target: Mizuta
   SIG-FIN-018). Reproduction validates the simulator itself.
2. **Sweep** the mechanism design space ("shotgun"): find hot spots where liquidity
   concentrates.
3. **Calibrate** against reality (measured latency distributions, public feed data).

## Conventions (conform to rainfrog-js style)

- **Language**: vanilla JS, no TypeScript, no build step. Node 22, ESM (`"type": "module"`).
- **Types**: JSDoc annotations checked by `npm run check` (`tsc --checkJs`, noEmit). The
  compiler is a linter here, never a build step.
- **Tests**: `node:test` via `npm test`. Every formula in `src/core/` has an oracle test —
  the paper's equations are the expected values.
- **DB-less**: no database, ever. All state is files. A run's inputs (seed, profile,
  scenario) and outputs land together in `runs/` as one JSON document.
- **Dependencies**: zero runtime dependencies. `typescript` as dev-only checker.

## Reproducibility rules

- All randomness flows from one seeded RNG (`src/core/rng.js`). Same seed → identical
  output, byte for byte. Every result file records its seed, profile, and scenario.
- `runs/` is gitignored except curated results promoted to `runs/kept/` (committed —
  these are the numbers the paper cites).
- No wall-clock time in simulation logic. Simulation time is integer nanoseconds from
  simulation epoch 0.

## Notation ↔ code map (paper is canonical)

| Paper | Code |
|---|---|
| event e = (s, T) | `src/core/event.js` |
| L̲ / L / L̂ (floor / realized / adopted estimate) | `src/core/latency.js` |
| D(e) = T + max_r L̂, D_eff = D − δ_r − δ_c | `src/core/deadline.js` |
| τ(e) = T (CTC reading), Λ (coverage) | `src/core/ctc.js` |
| batch adjudication (uniform-price, priority by A) | `src/engine/batch.js` |
| design axes (shotgun profile) | `src/profile/profile.js` |

The audit criterion of paper §5 is implemented as an invariant: a realized latency below
the physical floor throws (`latency.js: assertPhysicalFloor`).

## Layout

```
bin/run.js        walking skeleton: 2 regions → event → stamps → deadline → batch → runs/*.json
src/core/         pure functions of the notation (no I/O)
src/engine/       batch adjudication engine
src/profile/      design-space profile definition (the shotgun axes)
test/             oracle tests (node:test)
runs/             outputs (gitignored; kept/ is committed)
docs/             survey of prior research (grows in stage 1)
```

## Working discipline

Same as the umbrella: English for code and commit messages. Model-layer claims about what
results "mean" belong in the paper with sources, not in code comments. Errors are assumed;
the whole is assembled first and audited as a whole.
