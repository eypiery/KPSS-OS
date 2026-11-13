package dev.kpssos.platform.knowledgeengine.application.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.application.governance.GovernanceAppliers;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyGuard;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.application.graph.KeOpApplier;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the dispatcher's FINAL CATCH (brief §7 W4-3, closed in W5-G2) and its extension contract: an
 * applier or guard that throws an unexpected {@link RuntimeException} AFTER writing yields a typed
 * {@link ParityIncidentKind#UNEXPECTED_FAILURE} incident and its write is rolled back (nothing escapes, nothing is kept);
 * an extension cannot take over a graph op, an op cannot have two appliers and a guard needs an applier; the graph-only
 * dispatcher still refuses the W5-G2 ops.
 */
class ApplyCatchAllIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void an_unexpected_failure_after_a_write_is_a_typed_incident_and_the_write_is_rolled_back() {
    W5g2Corpus corpus = W5g2Corpus.load();
    LegacyMutationFact audit =
        corpus.facts().stream().filter(f -> f.op() == KeAuthoringOp.GovernanceRecordAuditLog && !"unresolved".equals(f.actorSource())).findFirst().orElseThrow();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      corpus.loadBaseline(backfill);
      JdbcClient jdbc = runtime.jdbc();
      OutboxStore outbox = new OutboxStore(jdbc, JSON);
      String rowId = audit.effects().get(0).key();

      KeOpApplier writesThenThrows =
          new KeOpApplier() {
            @Override
            public KeAuthoringOp op() {
              return KeAuthoringOp.GovernanceRecordAuditLog;
            }

            @Override
            public boolean roleGated() {
              return false;
            }

            @Override
            public void apply(KeApplyScope scope) {
              realAuditApplier().apply(scope); // the real write
              throw new IllegalStateException("a defect after the write");
            }
          };
      GraphApplyOutcome outcome = new GraphApplyService(runtime, outbox, List.of(writesThenThrows), List.of()).apply(audit);
      assertThat(outcome).isInstanceOf(GraphApplyOutcome.Incident.class);
      assertThat(((GraphApplyOutcome.Incident) outcome).incident().kind()).isEqualTo(ParityIncidentKind.UNEXPECTED_FAILURE);
      assertThat(((GraphApplyOutcome.Incident) outcome).incident().detail()).contains("IllegalStateException").doesNotContain("a defect");
      assertThat(auditRows(jdbc)).as("the write was rolled back: " + rowId).isZero();

      KeApplyGuard throwingGuard =
          new KeApplyGuard() {
            @Override
            public KeAuthoringOp op() {
              return KeAuthoringOp.GovernanceRecordAuditLog;
            }

            @Override
            public void check(KeApplyScope scope) {
              throw new NullPointerException();
            }
          };
      GraphApplyService guarded = new GraphApplyService(runtime, outbox, List.of(realAuditApplier()), List.of(throwingGuard));
      GraphApplyOutcome guardedOutcome = guarded.apply(audit);
      assertThat(((GraphApplyOutcome.Incident) guardedOutcome).incident().kind()).isEqualTo(ParityIncidentKind.UNEXPECTED_FAILURE);
      assertThat(auditRows(jdbc)).isZero();

      // the real applier alone applies it (the incident above left nothing behind)
      GraphApplyOutcome real = new GraphApplyService(runtime, outbox, List.of(realAuditApplier()), List.of()).apply(audit);
      assertThat(real.applied()).as(real.toString()).isTrue();
      assertThat(auditRows(jdbc)).isEqualTo(1);

      // extension contract
      assertThatThrownBy(() -> new GraphApplyService(runtime, outbox, List.of(stub(KeAuthoringOp.ConceptCreate)), List.of()))
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("two appliers");
      assertThatThrownBy(() -> new GraphApplyService(runtime, outbox, List.of(writesThenThrows, writesThenThrows), List.of()))
          .isInstanceOf(IllegalStateException.class);
      assertThatThrownBy(() -> new GraphApplyService(runtime, outbox, List.of(), List.of(throwingGuard)))
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("no applier");
      assertThatThrownBy(() -> new GraphApplyService(runtime, outbox).apply(audit)).isInstanceOf(IllegalArgumentException.class);
      assertThat(new GraphApplyService(runtime, outbox).handledOps()).isEqualTo(GraphApplyService.supportedOps());
    }
  }

  private static long auditRows(JdbcClient jdbc) {
    return jdbc.sql("SELECT count(*) FROM knowledge_engine.audit_log").query(Long.class).single();
  }

  private static KeOpApplier stub(KeAuthoringOp op) {
    return new KeOpApplier() {
      @Override
      public KeAuthoringOp op() {
        return op;
      }

      @Override
      public void apply(KeApplyScope scope) {}
    };
  }

  /** The real {@code governance.record_audit_log} applier (public governance appliers). */
  private static KeOpApplier realAuditApplier() {
    return GovernanceAppliers.all().stream().filter(a -> a.op() == KeAuthoringOp.GovernanceRecordAuditLog).findFirst().orElseThrow();
  }
}
