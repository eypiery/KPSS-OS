# `contracts/generated/` — DO NOT EDIT

Every file here is produced by `npm run contracts:generate` from the canonical
JSON Schema source in `contracts/schema/`. Hand edits are overwritten;
`npm run contracts:check` fails on drift **or an orphan file** (one not produced
by the current schema).

| Path | Target | Purpose |
|---|---|---|
| `java/dev/kpssos/contracts/generated/*.java` | Java (`dev.kpssos.contracts.generated`) | one public type per file (valid `javac` layout) — model output for the future Spring foundation (M9.6) |
| `kotlin/Contracts.kt` | Kotlin (`dev.kpssos.contracts.generated`) | enums carry `wireValue` + `fromWire` (exact schema literals) — Spring-foundation model output |
| `go/contracts.go` | Go (`package contracts`) | Go target-readiness proof for Wave 12 (M9.7) — **not** a Go runtime |
| `manifest.json` | — | machine-readable index of every contract + its canonical version / retry-safety metadata |

The **TypeScript** target is generated elsewhere —
`packages/contracts/src/generated/` — so it is reachable through
`@kpss/contracts` without a second package. The `KpssNeutralContracts` aggregate
is a TypeScript-only generation vehicle; the Java/Kotlin/Go targets emit only the
real contract types.

Each generated file records `required` / `optional` / `nullable` per field as a
machine-readable comment; string enums and const discriminants preserve the exact
JSON wire literal; integer enums expose their allowed value set
(`ALLOWED` / `*Allowed`). These properties are asserted by
`packages/contracts/src/__tests__/neutral-contracts.test.ts` (M5), which also
runs an opportunistic native compile (`javac` / `go vet`) when a toolchain is
present.
