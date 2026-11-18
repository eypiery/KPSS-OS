# W7-D2 frozen test fixtures (provenance)

Owner: W7-D2 (WAVE7_EXECUTION_BRIEF §3.5). Everything here is synthetic test data; nothing is real learner
data and nothing is the KPSS concept mapping.

| Path | What | Provenance |
|---|---|---|
| `synthetic-mapping/ready/mapping.json` | T9 fixture (a): READY synthetic sealed mapping, all 104 topics mapped | generated once by a deterministic label → SHA-256 → UUID rule (see `synthetic-mapping/README.md`) from the bundled `KPSS_OS_topics_v1_0.json`; frozen |
| `synthetic-mapping/not-ready/mapping.json` | T9 fixture (b): the same with 3 topics `needs_concept` | same rule; frozen |
| `synthetic-mapping/README.md` | label, "not the KPSS mapping", schema, `guncel` substitution, id rule | — |

The SR merge golden that both runtimes are held to is not here: it is the cross-runtime file
`contracts/conformance/learning.global-sr-merge.v1.golden.json` (expected outputs computed by the TypeScript
mirror `packages/contracts/src/learning-sr-merge.ts`, verified independently by `SrMergeGoldenTest`).
