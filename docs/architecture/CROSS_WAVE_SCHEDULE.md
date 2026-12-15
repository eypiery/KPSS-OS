# Cross-wave parallel schedule, W6 R2 → Wave 11 (draft, 2026-11-18)

Base ce87bfd. Inputs: WAVE6/7, WAVE8 rev2, WAVE9 rev1, WAVE10 rev2, WAVE11 rev2.

## Rules applied
- ≤ 8 coding agents at once. One full gate (`gates2.sh`, ~40 min, TS half then Spring half) closes each super-window (SW) before its per-slice commits. Maven ≤ 2 concurrent.
- Registry mutex: per SW, **one writer agent per registry file**. If two slices need the same file in one SW, one agent writes both hunks (W11-N "on behalf of" precedent), committed per slice.
- Spring line stays serial: no new module/Flyway number enters a tree before the previous wave's EV (WAVE8 §3.4, WAVE9 §3.1).
- Combined agents (W6-ST precedent) keep sub-slice ids and commits.

## Schedule

| SW | Coding agents | Registry writers | Commit order → tail | Overlap |
|---|---|---|---|---|
| **SW1** = W6 R2 | W6-D, E, F, M, ST, XH, **W11-C, W11-G** (8) | contract W11-C; gov W6-M | M reg → W11-C → W11-G → W6 order | starts now |
| **SW2** = W6 R3 code | W6-P, X, G, **W8-LQ** (L+Q), **W9-L**, **W10-A1, D, E** (8) | gov: A1 (`package-lock` only) | W6-P/X/G → W8-L → W8-Q → W9-L → A1 → D → E → **EV6 → W6-G real** | over SW1 gate |
| **SW3** = W7 R1 | W6-O, W7-A, C, B, D1, D2, **W11-N, W11-S** (8) | Spring W7-A; contract W7-C; gov: W6-O agent writes its rows, commits mid-window (WAVE7 §3.1 doc-only gate), then applies N's hunk; N's `config.ts` appears only after it | W6-O (mid) → gate → W7-C → A → D1 → D2 → B → W11-N → W11-S | over SW2 gate + EV6 (D-XW-1) |
| **SW4** = W7 R2 | W7-P, T, E, F, H, K, **W8-C**, **W11-PI** (P then I) (8) | contract W8-C (lead-granted regeneration slot); gov W7-T; lock W11-I after T's reg commit | T reg → P → E → H → F → K → T final → W11-P → W11-I → W8-C | over SW3 gate |
| **SW5** = W7 R3 code | W7-X, N, G, **W11-R, X, V, CD**, **W10-CT** (8) | contract W10-C; Spring W7-G (V019 pin); gov W11-R | W7-X/N/G + pin → W10-C → W10-T → W11-R → CD → X → V → **EV7 → W7-G real → EV11** (same evidenceCommit, which holds all W11 code) **→ W11-V real** | over SW4 gate |
| **SW6** = W8 R1 | closure agent (**W7-O then W11-O**), W8-A, B, P, D, E, **W10-A2, W10-B** (8) | Spring W8-A; gov + docs closure agent; planner-api B/P; service-auth W8-B; ai-api A2 | W7-O → W11-O → B → A → D → P → E → A2 → B(W10) | over SW5 gate + EVs (D-XW-1) |
| **SW7** = W8 R2 | W8-T, H, F, K, N, X, G, **W10-P** (8); W8-O drafts in first freed slot | gov W8-T (config file only after SW6 commits); Spring W8-G (V020 pin); scope-fence W10-P | T reg → H → F → K → T final → N → X → W10-P → G + pin → **EV8 → W8-G real** | over SW6 gate |
| **SW8** = W9 R2 | W8-O, W9-CB, A, DK, S, E, H (7 + 1 reserve) | gov + docs W8-O; contract W9-C; Spring W9-A; exams-api + service-auth W9-B; ECAT W9-K | W8-O → C → A → K → D → B → S → H → E | over SW7 gate + EV8 (D-XW-1) |
| **SW9** = W9 R3 + W10 R3 | W9-R, P, N, X, G, **W10-K, H, X** (8); W10-G takes the first freed slot, W9-O/W10-O drafts later ones | Spring: W9-P (transport test), W9-G pins, W10-K scope-fence; service-auth W10-H; journey + read-api W10-K | W9-N → R → P → X → G + V021/V022 pins → W10-H → K → X → G → **EV9 → W9-G real** → closure agent: W9-O → W10-H gov row → **EV10 → W10-G real** → W10-O → final gates + QA | over SW8 gate |
| **SW10** = W12 R2 | W12-C, S, G, H, F, L, GA1, GA2, GB, GC, V (Path A, `W12-HUM-GO: approved`, 8 W12 coding cap) | contracts W12-C; gov + docs W12-O (`realtime-game`, `game-core`, `§4J`); game-api `0003` W12-G | W12-C..GC → V → **EV12 (`92c3b67c`) → W12-V real → W12-O (`c090e69d`, `DEV_READY(12)` PASS)** | after SW9 + `W10-O` (`3b7e31e6`) |
| **SW11** = W13 R1 + Tail | W13-P (lead, R0), **W13-DK, C1, J1, J2, J3, RA, CG** *(Path A; `K-fix`: not needed — probe `object`)* | gov (`auditDbConnectionAccess` + `D-W13-15` only) W13-RA; W13 baselines C1/CG; docs W13-O (`WAVE13_CLOSURE.md`, `§4K`, roadmap, schedule, brief) | W13-P → DK → C1 → J1 → RA → J2 → J3 → CG → **EV13 (`b0b3f234`) → W13-CG real (`verdict: PASS`) → W13-O (`DEV_READY(13)` `PARTIAL`, CLOSED)** | Path A after `W12-O` (`c090e69d`, `D-W13-13` / `D-W13-14`) |

**Overlap rule.** The next SW's agents start when the previous SW's coders finish. The gate (and, under D-XW-1, the EV) runs on a mirror copy. Until that heavy step ends, new agents read and author only: no Maven, no live-PG lane (54371), no full vitest (WAVE5 §7 W7-5 load lesson). Gate 0 checks needing prior commits (W8-C/W10-C regeneration, W8-T config file, W9-C after W8-O, W6-O/W7-O rows after the G real run) wait for those commits. Commits stay by path, and a red gate is fixed only in the red slice's files.

## Conflicts resolved (lead records them in each host §7)
1. W6 R2 was 9 (W8-L, W11-C, W11-G): W8-L moves to SW2.
2. W7 R1 was 9: W8-Q moves to SW2 as one agent with W8-L (both Node-only, new files). Re-points WAVE8 §3.1 item 2.
3. W7 R2 was 9: W11-P and W11-I run as one agent.
4. W7 R3 was 12 (WAVE10's "nothing else here" is stale, because W11 R3 sits there): CT stays, A2 + B move to SW6, P to SW7.
5. Stale cross-claims: WAVE10 puts W9-C/B in W6 R3, and WAVE9 puts W10-CP/T there. Recount: SW2 = 8. W10-E's "co-gate with W9-B" is moot. E binds on unmodified exams-api at SW2 and re-runs unmodified at SW8.
6. W9 R3 + W10 R3 = 11: W10-G, W9-O and W10-O start only in freed slots, and W9 gives up its 2 reserved fix slots. WAVE9 says W10 R3 needs DEV_READY(9); WAVE10 rev2 says only its tail does. **Adopted WAVE10.** If the lead keeps WAVE9's reservation, W10 R3 becomes SW10 (≈ +2 h).
7. Double governance holders (SW3, SW6, SW9) collapse into one steward/closure agent each.
8. The W10 park re-apply slot "W7 R2 spare" no longer exists. The replacement is the SW8 reserve slot, else the W10 tail.
9. WAVE6/7 §3.4a item 6 changes from cap 6 to cap 8 (WAVE11 Gate 0 items 5–6 already require this).
10. The W11 tail moves earlier: EV11 and the V real run follow the W7-G real run; W11-O runs in SW6 after W7-O. This amends WAVE11 §3.4.

## Lead decisions needed
- **D-XW-1:** EV on a mirror clone at `evidenceCommit`, with the porcelain check run on the mirror. The helpers hard-code `C:/Projects/KPSS-OS`, and how much work it takes to parameterize them is TBD. Without D-XW-1, SW3, SW6 and SW8 cannot overlap their EV (≈ +2 h).
- **D-XW-2:** `DEFERRED_EXTERNAL_GATES` letters. W11-O now closes before W8 (§4F) and W9 (§4G), so "next free letter" would take 4F. Reserve 4F/4G; W11 takes 4H, W10 takes 4I.
- **D-XW-3 (optional):** run EV7 and EV11 as one combined job (≈ −45 min).
- The W9/W10 R3 conflict (item 6).

## Wall-clock estimate (assumed durations, TBD until measured)
Coding 90 min (45 authoring + 45 testing), gate 40, commits 15, EV 45, G/V real run 10, O commit 15, final gates + QA 60.

| Plan | Windows | Estimate |
|---|---|---|
| This schedule, gate + EV on mirror | 9 SW | **≈ 23 h** |
| Same, gate on mirror only | 9 SW | ≈ 25 h |
| Same, no overlap | 9 SW | ≈ 29 h |
| Naive sequential: each wave alone per its brief, no riding (W6 2, W7 3, W8 2 + L step, W9 2, W10 3, W11 3) | 15 + 6 tails | ≈ 50 h |
| Wave 5 pace (8 windows/wave × 5⅔ waves) | ≈ 45 | ≈ 109 h |

Speed vs Wave 5: **5.0× by window count** (45 → 9), ≈ 4.7× by wall-clock, so the ≥ 3× target is met. Vs naive: ≈ 2.2×. The floor is the sequential heavy lane (9 gates + 4 EV tails ≈ 15 h). Each red gate adds ≈ 1 h (fix + re-gate).

## Risks
Maven pressure in SW1, SW4, SW8 and SW9. The mirror shares Docker/PG ports with the checkout, so heavy runs never overlap. A red rider is parked under its own brief's rule and never blocks a host gate or EV. External/paid gates stay deferred, never faked.

## Lead decisions recorded (2026-11-18)
- **D-XW-1 adopted.** Gates and evidence runs run on the mirror `C:/Projects/.kpss-gate`, filtered to HEAD + the slices under test. First used for the W6 R2 gate (WAVE6 §7 R2-2).
- SW1 deviation: W6-P and W6-G took the two SW1 rider slots (pulled forward from W6 R3); W11-C and W11-G started as early riders immediately after and finished before the W6 R2 gate; W8-LQ and W9-L also ran early. W10-D/E parked until W6 R2 was committed (their Gate 0 needs W6-F's routes). W7-A, B, D1, D2 started early under D-XW-1.
- **D-XW-2 resolved across closures:** `DEFERRED_EXTERNAL_GATES.md` sections assigned as `§4E` (Wave 7), `§4F` (Wave 8), `§4G` (Wave 9), `§4H` (Wave 11), `§4I` (Wave 10), `§4J` (Wave 12, `c090e69d`), and **`§4K`** (Wave 13, `D-W13-12`).
- **D-XW-4 & `D-W13-13` / `D-W13-14` recorded (`2026-12-15`):** `D-XW-4` (later waves may code before the previous wave's EV while preserving commit order, `WAVE9_EXECUTION_BRIEF.md` §7 L-2 / `WAVE13_EXECUTION_BRIEF.md` C11) confirmed. Wave 12 approved Go (`W12-HUM-GO: approved`) and closed `DEV_READY(12)` PASS (`W12-O` `c090e69d`), placing Wave 13 on **Path A** (`SW11`, `D-W13-13`) with file-disjoint commit-order rules (`D-W13-14`) and `W13-O` closing after `W12-O` (`D-W13-2`). Wave 13 is ready for **`DEV_READY(13)`** (`WAVE13_CLOSURE.md`, local preparation only; zero retirements; every physical retirement row `EXTERNAL`).
