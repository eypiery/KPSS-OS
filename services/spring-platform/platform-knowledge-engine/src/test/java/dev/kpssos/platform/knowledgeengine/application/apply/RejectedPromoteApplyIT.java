package dev.kpssos.platform.knowledgeengine.application.apply;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowCorpus;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — brief §7 W5-2 / W2-4: a REJECTED {@code block.promote_update_version} (Core's exit gate refused
 * the promotion; Core still emitted the fact with only its {@code validation_result} effect) applied through the full
 * {@link KnowledgeEngineApplyService} — the exit-gate guard included — over a mirror whose {@code validation_rule}
 * registry IS seeded (the W5-G2 corpus registry on top of the W5-G1 graph corpus baseline): the fact is APPLIED, its one
 * {@code validation_result} effect is reproduced, NOTHING is minted (no ContentVersion, no outbox row) and the block's
 * published pointer does not move. The whole W5-G1 corpus then applies through the same service to Core's end state.
 */
class RejectedPromoteApplyIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void a_rejected_promote_applies_its_validation_result_only_and_mints_nothing() {
    KeShadowCorpus graph = KeShadowCorpus.load(KeShadowCorpus.W5G1);
    KeShadowCorpus governance = KeShadowCorpus.load(KeShadowCorpus.W5G2);
    List<String> registry = governance.seedRows(KeAuthoringTable.ValidationRule);
    assertThat(registry).hasSizeGreaterThan(50);
    assertThat(graph.seedRows(KeAuthoringTable.ValidationRule)).as("the W5-G1 seed carries no registry of its own").isEmpty();
    List<LegacyMutationFact> facts = graph.facts();
    LegacyMutationFact rejected =
        facts.stream().filter(f -> f.op() == KeAuthoringOp.BlockPromoteUpdateVersion && f.publication() == null).findFirst().orElseThrow();
    assertThat(rejected.effects()).singleElement().satisfies(e -> assertThat(e.table()).isEqualTo(KeAuthoringTable.ValidationResult));

    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      graph.loadBaseline(backfill, Map.of(KeAuthoringTable.ValidationRule, registry));
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      assertThat(owner.sql("SELECT count(*)::int FROM knowledge_engine.validation_rule").query(Integer.class).single()).isEqualTo(registry.size());
      KnowledgeEngineApplyService service = new KnowledgeEngineApplyService(runtime, new OutboxStore(runtime.jdbc(), JSON));

      for (LegacyMutationFact fact : facts) {
        if (fact.sequence() == rejected.sequence()) {
          String blockId = fact.input().get("blockId").asText();
          String pointerBefore = pointer(owner, blockId);
          long versionsBefore = count(owner, "content_version");
          long outboxBefore = count(owner, "platform_outbox");
          long resultsBefore = count(owner, "validation_result");

          GraphApplyOutcome outcome = service.apply(fact);

          assertThat(outcome).as(outcome.toString()).isInstanceOf(GraphApplyOutcome.Applied.class);
          GraphApplyOutcome.Applied applied = (GraphApplyOutcome.Applied) outcome;
          assertThat(applied.verifiedEffects()).isEqualTo(1);
          assertThat(applied.minted()).isEmpty();
          assertThat(pointer(owner, blockId)).as("the published pointer did not move").isEqualTo(pointerBefore);
          assertThat(count(owner, "content_version")).isEqualTo(versionsBefore);
          assertThat(count(owner, "platform_outbox")).isEqualTo(outboxBefore);
          assertThat(count(owner, "validation_result")).isEqualTo(resultsBefore + 1);
          // a redelivery straight to the service is refused (the consumer's receipt makes it a no-op)
          assertThat(service.apply(fact).applied()).isFalse();
          continue;
        }
        GraphApplyOutcome outcome = service.apply(fact);
        assertThat(outcome.applied()).as("fact #" + fact.sequence() + " " + fact.op().wireValue() + " " + outcome).isTrue();
      }
      assertThat(KeShadowCorpus.mirrorRows(new AuthoringMirrorStore(owner))).isEqualTo(graph.finalRows());
    }
  }

  private static String pointer(JdbcClient owner, String blockId) {
    return owner.sql("SELECT latest_published_version FROM knowledge_engine.block WHERE id = ?::uuid").param(blockId).query(String.class).single();
  }

  private static long count(JdbcClient owner, String table) {
    return owner.sql("SELECT count(*)::bigint FROM knowledge_engine." + table).query(Long.class).single();
  }
}
