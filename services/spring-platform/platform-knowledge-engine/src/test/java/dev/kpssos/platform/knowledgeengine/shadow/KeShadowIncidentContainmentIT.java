package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncident;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — incident containment: a fact the shadow cannot reproduce writes ONE {@code parity_incident} (keys,
 * codes and digests only) and HALTS the stream in the same transaction; nothing of that fact is kept (no mirror row, no
 * receipt, no ContentVersion), the cursor stays at the previous sequence, and every later pass does nothing — no apply,
 * no further incident — although later facts are on the backbone. Covered: an inline effect-hash mismatch
 * ({@code EFFECT_MISMATCH}), a forged publication body hash ({@code PUBLICATION_MISMATCH}), an exception escaping the
 * apply ({@code UNEXPECTED_FAILURE}, brief §7 W4-3 / W5-1), an unreadable envelope ({@code INVALID_FACT}), a second fact
 * claiming an applied sequence ({@code REPLAY_CONFLICT}); and every persisted kind is accepted by V018.
 */
class KeShadowIncidentContainmentIT {

  @Test
  void an_effect_mismatch_halts_the_stream_and_leaves_nothing_of_the_fact() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int k = 6; // review.submit_outcome
      h.publishRange(1, k - 1);
      h.publish(List.of(KeShadowCorpus.forgedHash(h.texts.get(k - 1))));
      h.publishRange(k + 1, h.facts.size());

      KeShadowConsumer consumer = h.consumer();
      consumer.drainToQuiescence(500, 5);
      Map<KeAuthoringTable, Map<String, String>> atHalt = h.mirrorRows();
      KeShadowResult again = consumer.drainToQuiescence(500, 5);

      assertHaltedAt(h, k, "EFFECT_MISMATCH");
      Map<String, Object> incident = incidentRow(h);
      assertThat(incident.get("op")).isEqualTo(h.facts.get(k - 1).op().wireValue());
      assertThat((String[]) incident.get("row_ids")).isNotEmpty().allSatisfy(r -> assertThat(r).contains("#").doesNotContain("\u0000"));
      assertThat(incident.get("payload_digest")).isEqualTo(KeShadowConsumer.digest(KeShadowCorpus.forgedHash(h.texts.get(k - 1))));
      // no row of fact k is in the mirror: the halted mirror is Core's state at k-1, and later passes change nothing
      String forgedRowKey = h.facts.get(k - 1).effects().get(0).key();
      assertThat(atHalt.getOrDefault(KeAuthoringTable.ReviewRecord, Map.of())).doesNotContainKey(forgedRowKey);
      assertThat(again.streamHalted()).isTrue();
      assertThat(again.applied()).isZero();
      assertThat(again.incidents()).isZero();
      assertThat(h.mirrorRows()).isEqualTo(atHalt);
    }
  }

  @Test
  void a_forged_publication_body_hash_is_a_publication_mismatch_and_mints_nothing() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int k = 9; // block.promote_update_version (published)
      h.publishRange(1, k - 1);
      h.publish(List.of(KeShadowCorpus.tamperedText(h.texts.get(k - 1), p -> ((ObjectNode) p.get("publication")).put("bodyHash", "e".repeat(64)))));
      long outboxBefore = h.count("platform_outbox");
      h.consumer().drainToQuiescence(500, 5);
      assertHaltedAt(h, k, "PUBLICATION_MISMATCH");
      assertThat(h.owner().sql("SELECT count(*)::int FROM knowledge_engine.content_version WHERE origin = 'LEGACY_SHADOW'").query(Integer.class).single())
          .isZero();
      assertThat(h.count("platform_outbox")).as("no publication event was written").isEqualTo(outboxBefore);
    }
  }

  @Test
  void an_exception_escaping_the_apply_is_persisted_as_an_unexpected_failure() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int k = 4;
      h.publishRange(1, 8);
      KeShadowApplyPort real = KeShadowApplyPort.of(h.applyService());
      KeShadowApplyPort writesThenThrows =
          fact -> {
            GraphApplyOutcome outcome = real.apply(fact);
            if (fact.sequence() == k) {
              throw new IllegalStateException("a defect after the apply wrote its rows");
            }
            return outcome;
          };
      KeShadowResult result = h.consumer(writesThenThrows, h.store()).drainToQuiescence(500, 5);
      assertThat(result.incidents()).isEqualTo(1);
      assertHaltedAt(h, k, "UNEXPECTED_FAILURE");
      assertThat((String) incidentRow(h).get("detail")).contains("IllegalStateException").doesNotContain("a defect");
      String rowKey = h.facts.get(k - 1).effects().get(0).key();
      KeAuthoringTable table = h.facts.get(k - 1).effects().get(0).table();
      assertThat(h.mirrorRows().getOrDefault(table, Map.of())).as("the apply's write was rolled back").doesNotContainKey(rowKey);
    }
  }

  @Test
  void a_typed_unexpected_failure_returned_by_the_apply_is_persisted_the_same_way() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 3);
      KeShadowApplyPort typed =
          fact ->
              new GraphApplyOutcome.Incident(
                  new ParityIncident(ParityIncidentKind.UNEXPECTED_FAILURE, fact.op(), fact.sequence(), fact.eventId(), "the apply failed unexpectedly", List.of()));
      h.consumer(typed, h.store()).drainToQuiescence(500, 5);
      assertHaltedAt(h, 1, "UNEXPECTED_FAILURE");
    }
  }

  @Test
  void an_unreadable_envelope_is_an_invalid_fact_with_no_sequence() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 3);
      String id = UUID.randomUUID().toString();
      h.publishRaw(id, "{\"type\":\"knowledge_engine.legacy.mutation_recorded\",\"eventId\":\"" + id + "\"}");
      h.publishRange(4, 5);
      KeShadowResult result = h.consumer().drainToQuiescence(500, 5);
      assertThat(result.applied()).isEqualTo(3);
      assertThat(result.incidents()).isEqualTo(1);
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.halted()).isTrue();
      assertThat(cursor.appliedSequence()).isEqualTo(3);
      Map<String, Object> incident = incidentRow(h);
      assertThat(incident.get("kind")).isEqualTo("INVALID_FACT");
      assertThat(incident.get("sequence")).isNull();
      assertThat(incident.get("event_id").toString()).isEqualTo(id);
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(3);
    }
  }

  @Test
  void a_second_fact_claiming_an_applied_sequence_is_a_replay_conflict() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 3);
      KeShadowConsumer consumer = h.consumer();
      assertThat(consumer.drainToQuiescence(500, 5).applied()).isEqualTo(3);
      ObjectNode impostor = (ObjectNode) KeCanonicalJson.parseStrict(h.texts.get(1)).deepCopy();
      String impostorId = UUID.randomUUID().toString();
      impostor.put("eventId", impostorId);
      h.publishRaw(impostorId, KeCanonicalJson.canonicalize(impostor));
      h.publishRange(4, 5);
      KeShadowResult result = consumer.drainToQuiescence(500, 5);
      assertThat(result.incidents()).isEqualTo(1);
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.halted()).isTrue();
      assertThat(cursor.appliedSequence()).isEqualTo(3);
      Map<String, Object> incident = incidentRow(h);
      assertThat(incident.get("kind")).isEqualTo("REPLAY_CONFLICT");
      assertThat(incident.get("sequence")).isEqualTo(2L);
    }
  }

  @Test
  void every_persisted_incident_kind_is_accepted_by_v018_and_halts_its_stream() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      PostgresKeShadowStore store = h.store();
      LegacyMutationFact fact = h.facts.get(0);
      for (KeShadowIncidentKind kind : KeShadowIncidentKind.values()) {
        ShadowConsumerName name = new ShadowConsumerName("ke-kind-" + kind.name().toLowerCase(java.util.Locale.ROOT).replace('_', '-'));
        assertThat(store.open(name, KeShadowConsumer.GLOBAL_STREAM).halted()).isFalse();
        UUID id =
            store.recordIncident(
                name,
                KeShadowConsumer.GLOBAL_STREAM,
                new KeShadowStore.IncidentRecord(
                    kind, 1L, UUID.fromString(fact.eventId()), fact.op().wireValue(), "synthetic " + kind, List.of("concept\u0000{\"id\":\"x\"}"), null));
        KeShadowCursor cursor = store.find(name, KeShadowConsumer.GLOBAL_STREAM).orElseThrow();
        assertThat(cursor.halted()).as(kind.name()).isTrue();
        assertThat(cursor.haltedIncidentId()).isEqualTo(id);
        // a second incident is recorded but the FIRST halting incident stays on the cursor
        store.recordIncident(name, KeShadowConsumer.GLOBAL_STREAM, new KeShadowStore.IncidentRecord(kind, null, null, null, "again", List.of(), null));
        assertThat(store.find(name, KeShadowConsumer.GLOBAL_STREAM).orElseThrow().haltedIncidentId()).isEqualTo(id);
      }
      for (ParityIncidentKind applyKind : ParityIncidentKind.values()) {
        assertThat(KeShadowIncidentKind.of(applyKind).name()).isEqualTo(applyKind.name());
      }
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isEqualTo(2L * KeShadowIncidentKind.values().length);
    }
  }

  // -------------------------------------------------------------------------------------------------------------------

  private static void assertHaltedAt(KeShadowHarness h, int k, String kind) {
    KeShadowCursor cursor = h.cursor();
    assertThat(cursor.halted()).isTrue();
    assertThat(cursor.appliedSequence()).isEqualTo(k - 1);
    assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(k - 1);
    assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isEqualTo(1);
    Map<String, Object> incident = incidentRow(h);
    assertThat(incident.get("kind")).isEqualTo(kind);
    assertThat(incident.get("sequence")).isEqualTo((long) k);
    assertThat(incident.get("event_id").toString()).isEqualTo(h.facts.get(k - 1).eventId());
    assertThat(incident.get("id")).isEqualTo(cursor.haltedIncidentId());
    assertThat(h.owner().sql("SELECT count(*)::int FROM knowledge_engine.knowledge_engine_shadow_receipt WHERE sequence = ?").param(k).query(Integer.class).single())
        .isZero();
  }

  private static Map<String, Object> incidentRow(KeShadowHarness h) {
    Map<String, Object> row =
        h.owner()
            .sql("SELECT id, kind, sequence, event_id, op, detail, row_ids, payload_digest FROM knowledge_engine.parity_incident ORDER BY recorded_at LIMIT 1")
            .query()
            .singleRow();
    Object rows = row.get("row_ids");
    if (rows instanceof java.sql.Array array) {
      try {
        row = new java.util.HashMap<>(row);
        row.put("row_ids", array.getArray());
      } catch (java.sql.SQLException e) {
        throw new IllegalStateException(e);
      }
    }
    return row;
  }
}
