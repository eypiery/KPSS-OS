# `contracts/generated/` — DO NOT EDIT

Every file here is produced by `npm run contracts:generate` from the canonical
JSON Schema source in `contracts/schema/`. Hand edits are overwritten and
`npm run contracts:check` fails on drift.

| Path | Target | Purpose |
|---|---|---|
| `java/Contracts.java` | Java (`dev.kpssos.contracts.generated`) | model output for the future Spring foundation (M9.6) |
| `kotlin/Contracts.kt` | Kotlin (`dev.kpssos.contracts.generated`) | model output for the future Spring foundation (M9.6) |
| `go/contracts.go` | Go (`package contracts`) | Go target-readiness proof for Wave 12 (M9.7) — **not** a Go runtime |
| `manifest.json` | — | machine-readable index of every contract + its canonical version metadata |

The **TypeScript** target is generated elsewhere —
`packages/contracts/src/generated/` — so it is reachable through
`@kpss/contracts` without a second package.

The Java/Kotlin/Go files are **readiness artifacts**: they prove the neutral IDL
supports a deterministic target for each runtime the roadmap names. Wave 2
(Spring) and Wave 12 (Go) will wire real build-time generation into those
projects; the prose documentation for each field lives in the canonical schema,
the TypeScript target, and `manifest.json`.
