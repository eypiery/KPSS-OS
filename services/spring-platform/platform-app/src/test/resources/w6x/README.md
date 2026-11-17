# W6-X1 fixtures (WAVE6_EXECUTION_BRIEF §4 "W6-X1", §4 "W6-R" Fixtures)

`ke-fixture-snapshot.json` — the Knowledge Engine baseline `WaveSixPipelineHarness` loads through the operator backfill
(`kpss.platform.knowledgeengine.backfill.*`, the W5-W path). Synthetic identifiers only.

Provenance:

- source: `services/spring-platform/platform-knowledge-engine/src/test/resources/w5f/fixture-snapshot.json`
  (the W5-F synthetic Core authoring snapshot, last changed in commit `0171187`);
- copy: byte-identical (it is already the reduced, synthetic W5-F corpus: watermark 7, 18 316 bytes; 6 content versions
  are minted from it by the backfill);
- sha256 (UTF-8, LF line endings): `92e683a6e7e6b812ffb442fdcc7dd16bdd3cf65a659794c7fce09f3b969194bd`.

`WaveSixPipelineHarness` pins that hash (`KE_FIXTURE_SHA256`) and refuses to start when the copy drifts. The copy exists
because `platform-app/pom.xml` has no Knowledge Engine test-jar dependency and Wave 6 edits no pom (brief §2 T3): KE
test resources are not on the app test classpath.

No other fixture is committed here: the Question Bank baseline (487 versions) is the MAIN-resource pool
`platform-question-bank/src/main/resources/baseline/study-content-pool.rev-c46701e1.json`, imported through the operator
path (`kpss.platform.questionbank.baseline-import.enabled`). No outbox, backbone, `content_version` or
`question_version` row is ever inserted by SQL.
