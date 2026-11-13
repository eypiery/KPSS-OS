package dev.kpssos.platform.knowledgeengine.query;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowConsumer;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowCorpus;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowHarness;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowSnapshot;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — W5-H switches concept-usability READINESS from the backfill watermark to the shadow consumer's
 * OWN apply cursor (brief §7 W3-8), through the runtime role:
 *
 * <ul>
 *   <li>before the consumer opens its stream: ready at the latest completed backfill watermark (the mirror IS the
 *       snapshot; this is where the stream opens);
 *   <li>once the stream advances: {@code appliedSequence} = the cursor's applied sequence;
 *   <li>a HALTED stream (a parity incident) is NOT READY; a real re-backfill (W5-F {@code AuthoringBackfillService}) +
 *       rebase makes it ready again at the new cursor;
 *   <li>a newer completed backfill the stream is not yet rebased onto is NOT READY; a backfill run in progress is NOT
 *       READY (a crashed {@code in_progress} checkpoint keeps it so — fail closed).
 * </ul>
 */
class ConceptUsabilityShadowCursorReadinessIT {

  @Test
  void readiness_follows_the_shadow_apply_cursor() {
    // Core's snapshot at watermark 8 (built before the harness: the reference datastore re-creates the KE roles)
    KeShadowSnapshot snapshotAt8 = KeShadowSnapshot.w5g2At(8).get(8);
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      PostgresConceptUsabilityReadModel model = new PostgresConceptUsabilityReadModel(h.runtime.dataSource());
      JsonNode concept = KeCanonicalJson.parseStrict(h.corpus.seedRows(KeAuthoringTable.Concept).get(0));
      Set<String> ids = Set.of(concept.get("id").asText());

      // the stream is not open yet: the mirror is the completed snapshot at watermark 0
      assertThat(appliedSequence(model, ids)).contains(0L);
      assertThat(model.read(ids).orElseThrow().lifecycleStatusById()).containsKey(concept.get("id").asText());

      // the stream advances: readiness follows the cursor
      h.publishRange(1, 7);
      KeShadowConsumer consumer = h.consumer();
      assertThat(consumer.drainToQuiescence(500, 5).applied()).isEqualTo(7);
      assertThat(appliedSequence(model, ids)).contains(7L);
      assertThat(appliedSequence(model, Set.of())).contains(7L);

      // a parity incident halts the stream: NOT READY
      h.publish(List.of(KeShadowCorpus.forgedHash(h.texts.get(7))));
      h.publishRange(9, 10);
      consumer.drainToQuiescence(500, 5);
      assertThat(h.cursor().halted()).isTrue();
      assertThat(model.read(ids)).isEmpty();

      // a REAL re-backfill (fact 8 only inserts a review_record, so the in-place run completes) + rebase: ready again
      h.rebackfill(snapshotAt8, "w5h-readiness-rebackfill");
      assertThat(model.read(ids)).as("a newer completed backfill the stream is not rebased onto yet").isEmpty();
      assertThat(consumer.drainToQuiescence(500, 5).applied()).isEqualTo(2);
      assertThat(appliedSequence(model, ids)).contains(10L);

      // a backfill run in progress: NOT READY (fail closed)
      h.startBackfill("w5h-readiness-in-flight", 10);
      assertThat(model.read(ids)).isEmpty();
    }
  }

  @Test
  void without_a_completed_backfill_the_shadow_is_not_ready_even_with_rows() {
    try (KeShadowHarness h = KeShadowHarness.w5g2WithoutCheckpoint()) {
      PostgresConceptUsabilityReadModel model = new PostgresConceptUsabilityReadModel(h.runtime.dataSource());
      assertThat(model.read(Set.of())).isEmpty();
    }
  }

  private static Optional<Long> appliedSequence(PostgresConceptUsabilityReadModel model, Set<String> ids) {
    return model.read(ids).map(ConceptUsabilitySnapshot::appliedSequence);
  }
}
