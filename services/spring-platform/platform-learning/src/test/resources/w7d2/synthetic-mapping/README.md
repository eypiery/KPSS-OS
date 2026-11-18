# W7 synthetic sealed-mapping fixtures (test only)

**This is NOT the KPSS topic → concept mapping.** No reviewed KPSS mapping, review or seal exists
(W3-OWN-1 carve-out, W3-OWN-2 NEEDS_HUMAN; WAVE7_EXECUTION_BRIEF C13). These two files exist only so the
Wave 7 concept-level machinery (GLK, Global SR, concept progress, the SR merge, re-merge) can be exercised
in disposable databases and unit tests (WAVE7_EXECUTION_BRIEF §2 T1, T9). Real re-keying stays
CARVED_OUT under `W7-OWN-1`.

- Catalog label: **`w7-synthetic-fixture`**. A label containing `synthetic` is accepted by the readiness
  check only under the test profile (T9); production readiness requires `spring-ke-shadow`.
- Owner: W7-D2 (R1). Readers: `SyntheticMappingFixture` (platform-learning test classpath, path
  `/w7d2/synthetic-mapping/<ready|not-ready>/mapping.json`) and W7-H's `SyntheticMappingFixtureLoader`
  (platform-app tests, repo-relative path).
- Frozen. A change is a lead decision recorded in WAVE7_EXECUTION_BRIEF §7.

## Files

| File | Content |
|---|---|
| `ready/mapping.json` | all 104 topics `mapped`; the fixture behind every "synthetic sealed mapping" CLEAN / GLK / GSR / re-merge claim |
| `not-ready/mapping.json` | the same concepts and topics, with 3 topics switched to `needs_concept`: the "sealed but not ready → zero concept rows" case and `NEEDS_CONCEPT_TOPICS(3)` |

## Schema (closed JSON, fixed by T9)

```
{ "fixtureVersion": 1, "catalogLabel": "w7-synthetic-fixture", "mappingId": <uuid>, "curriculumVersion": "1.0",
  "concepts": [ { "conceptId": <uuid>, "keSubject": <V016 concept_subject_enum_check value>, "name": <string>,
                  "lifecycleStatus": "published", "redirectToConceptId": null } ],
  "topics":   [ { "subjectKey", "topicKey", "disposition": "mapped" | "needs_concept",
                  "conceptIds": [<uuid>…] (sorted; empty iff needs_concept) } ] }
```

`topics` lists the 104 `(subjectKey, topicKey)` pairs of the bundled
`services/spring-platform/platform-curriculum/src/main/resources/curriculum/KPSS_OS_topics_v1_0.json`
exactly once, sorted by `subjectKey` then `topicKey`. `concepts` is sorted by `conceptId` text and is the
same list in both files. `curriculumTopicId` is **not stored**: whoever needs it derives
`CurriculumIdentity.topicId("1.0", subjectKey, topicKey)`.

## Mapping shape (`ready/`)

- **1:1** — every topic not listed below maps to its own concept (`keSubject` = its subject).
- **1:N** — `matematik/temel-kavramlar` → 2 concepts; `turkce/sozcukte-anlam` → 3 concepts.
- **N:1** — the first 3 `tarih` topics (sorted) → one concept; the first 2 `cografya` topics → one concept.
- **1:N overlapping an N:1 fan-in** — `matematik/sayi-basamaklari` → its own concept **and** the second
  concept of `temel-kavramlar` (fan-in of that concept = both topics).
- **`guncel` substitution** — V016 has no `guncel` KE subject (`concept_subject_enum_check` allows
  `matematik, tarih, cografya, vatandaslik, turkce`; D-W7-16, `W7-HUM-GUNCEL-KE-SUBJECT`). The 6 `guncel`
  topics therefore map, in sorted pairs, to 3 synthetic concepts with `keSubject = "vatandaslik"`. This
  substitution exists only to exercise the machinery; it is not a domain decision.

101 concepts in total, all `published`, none redirected.

## `not-ready/` switches

`tarih/ataturk-donemi-ic-politika`, `cografya/turkiyede-madenler-enerji` and `guncel/kultur-sanat-spor`
become `needs_concept` (each is a member of an N:1 group, so every concept keeps a non-empty fan-in and the
`concepts` list stays identical). Its `mappingId` differs from `ready/` (a different, never-READY seal), so
both can be seeded into one disposable stack.

## Id derivation (provenance)

Every id is `uuidOf(label)`: the SHA-256 hex of the UTF-8 string `w7-synthetic-fixture/<label>`, laid out
as `h[0..8]-h[8..12]-4h[13..16]-v h[17..20]-h[20..32]` where `v` = `(hex(h[16]) & 0x3) | 0x8` (an RFC 4122
version-4 layout). Labels: `concept/<subjectKey>/<topicKey>` for an own concept, `concept/<subjectKey>/<topicKey>#n`
for the extra concepts of a 1:N topic, `concept/tarih/n1-group`, `concept/cografya/n1-group`,
`concept/guncel/pair-1..3` for the shared concepts, and `mapping/ready` / `mapping/not-ready` for the mapping
ids. Concept names are `Synthetic concept <label without the concept/ prefix>`.
