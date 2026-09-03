# Pre-Migration RED Error/Latency Baseline (W0-C6 Part 5)

**Roadmap requirement (§M10 / §M9.2):** _"RED metrics on every current service +
Core route; a recorded pre-migration baseline (§O36 targets as the yardstick)."_

## Instrumentation capability ≠ recorded operational baseline

| | Status |
|---|---|
| RED instrumentation on every current standalone service + a representative Core route | see the C6 report — RED COVERAGE section |
| A recorded pre-migration **operational** error-rate / latency baseline from real traffic | **OPERATIONAL BASELINE — EXTERNAL RUN REQUIRED** |

The repository contains the **mechanism and the artifact format**; it does **not**
and must **not** contain fabricated p95 / error-rate numbers or hermetic unit-test
timings presented as an SLO baseline.

---

## Artifact format (canonical)

`RedMetricsRegistry.getSnapshot()` / `formatBaselineSnapshot()` from
`@kpss/service-core` — deterministic, bounded dimensions only
(`service` / `operation` = route template / `method` / `statusClass`), latency as
histogram buckets, `errorRate` per operation and per service. Wrap it as:

```jsonc
{
  "formatVersion": "1.0.0",
  "provenance": "staging" | "production-readonly-window" | "hermetic-in-process",
  "capturedAt": "<ISO>",
  "windowSeconds": <number>,
  "environment": { "region": "...", "deployment_generation": "..." },
  "snapshot": { /* RedMetricsSnapshot */ }
}
```

Only `provenance: "staging"` or `"production-readonly-window"` count toward the
Wave-0 exit gate. `"hermetic-in-process"` (what `npm run red:baseline` produces)
is a format/plumbing check only.

---

## How to record the real baseline (EXTERNAL — operator with staging access)

**Preconditions:** a deployed staging (or a bounded production observation window)
where all 9 services + the Core BFF are running the RED middleware, and a way to
scrape each service's in-process snapshot (a `GET /internal/metrics/red` style
endpoint, or a short-lived sidecar dump — adding that endpoint is a small
follow-up, deliberately not done in C6 because there is no deployed environment
to target).

1. Let representative traffic run for a **bounded, documented window**
   (recommended: ≥ 30 min of steady traffic, or a scripted synthetic load that
   mirrors the §M38 critical journeys — never fabricated volume).
2. Capture each service's `formatBaselineSnapshot()` + the Core route snapshot.
3. Merge into one artifact per the format above with `provenance: "staging"`.
4. Commit the artifact under `baseline/` (it contains **no** secrets and **no**
   business IDs — the registry forbids them structurally).
5. Record, per operation: `errorRate`, `duration` histogram, and the derived
   p50/p95/p99 vs the §O36 canonical initial SLO targets.

**Hermetic format check (safe to run anywhere, proves the plumbing):**

```bash
npm run red:baseline    # writes baseline/red-baseline-<ISO>.json, provenance: hermetic-in-process
```

---

## §O36 yardstick (targets, not measurements)

Core interactive 99.9% / p95 ≤ 400 ms · Learning mutation 99.9% / p95 ≤ 500 ms ·
Assessment submission 99.95% / p95 ≤ 800 ms · authoritative result read p95 ≤
400 ms · AI contract reliability 99.9% + TTFT p95 ≤ 3 s. The recorded baseline is
compared against these; it does not redefine them.
