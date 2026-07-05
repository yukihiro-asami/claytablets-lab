# claytablets-lab

An artificial-market laboratory for **latency-invariant market design**.

Modern markets rank orders by arrival time, so execution priority is a function of
where you sit: T + L, not T. This lab implements and tests the alternative — a market
clocked by the **Claytablets Clock (CTC)**: application times are stamped at regional
servers *before* network transmission, and batch adjudication waits for the information
wavefront to cover every region (deadline **D = T + max L̂**). Priority becomes a
function of when you decided, not where you live.

The mechanism is described in a forthcoming paper; it is protected by patents registered
in Japan (JP7108263, JP7678455) and allowed in the United States. This repository is the
runnable half of the argument: **verify, don't trust.**

## Status

Early. The walking skeleton runs: one information event, two regions (7 ms / 67 ms),
pre-transmission stamps, propagation-conditioned deadline, uniform-price uncross with
application-time priority, reproducible JSON output.

Program (three stages):
1. **Reproduce** published artificial-market research (first target: Mizuta, SIG-FIN-018)
   — reproduction validates the simulator.
2. **Sweep** the design space to locate liquidity hot spots (5 major decision axes).
3. **Calibrate** against measured latency distributions and public feed data.

## Run

Requires Node ≥ 22. No dependencies, no build step, no database.

```
npm test              # oracle tests: the paper's formulas are the expected values
node bin/run.js 42    # walking skeleton with seed 42 → runs/skeleton-42.json
```

Same seed → identical output, byte for byte.

## Layout

```
src/core/      the notation as pure functions (event, latency L̲≤L≤L̂, deadline, CTC)
src/engine/    batch adjudication (uniform-price uncross, application-time priority)
src/profile/   the design-space profile (shotgun axes)
test/          node:test oracles
bin/run.js     walking skeleton
runs/          reproducible results (kept/ is committed)
```

## License

MIT (code). The market mechanism itself is patent-protected; see the paper for the
examination record.

## Cross-language verification

`py/mizuta_ref.py` is an independent Python port of the simulator. In `--portable` mode
both implementations replace transcendental library calls with a shared fixed-order
polynomial layer (`src/core/pmath.js`) built only from IEEE 754 basic operations — which
are exactly rounded and therefore bit-identical across runtimes. Result: for the same
seed, Node and Python produce **bit-exact identical outputs** (verified at δt ∈ {1, 10,
100}, 200k ticks):

```
node bin/crossdump.js --dt 10 --te 200000 --portable > a.txt
python3 py/mizuta_ref.py --dt 10 --te 200000 --portable > b.txt
diff a.txt b.txt   # empty — bit-exact
```

Two independent implementations agreeing to the last bit is the strongest form of
reproduction we know how to offer. The same dumps serve as conformance test vectors.
