package dev.kpssos.platform.knowledgeengine.application.graph;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — the remaining typed incidents of the graph apply, each provoked at the right point of the corpus
 * replay inside an outer transaction that is rolled back (so the replay continues from Core's state): a role the Core
 * action layer does not let run the op, an unresolved Core actor, an empty role mirror, Core domain rules re-evaluated
 * over a diverged mirror (§10.3 publishable block, M-01 requires cycle, M-09 redirect target, SUP-02), a fact missing a
 * generated value, and a publishing op whose Core fact recorded no publication although the mirror yields a body.
 */
class GraphApplyIncidentIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void every_divergence_is_a_typed_incident_that_rolls_the_apply_back() {
    W5g1Corpus corpus = W5g1Corpus.load();
    List<String> texts = corpus.factTexts();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      corpus.loadBaseline(backfill);
      JdbcClient jdbc = runtime.jdbc();
      GraphApplyService service = new GraphApplyService(runtime, new OutboxStore(jdbc, JSON));
      TransactionTemplate outer = new TransactionTemplate(new DataSourceTransactionManager(runtime.dataSource()));
      int[] checks = new int[1];

      for (String text : texts) {
        LegacyMutationFact fact = LegacyMutationFact.parse(text);
        Probe probe = new Probe(outer, service, jdbc, checks);
        switch (fact.op()) {
          case FactNodeApproveVersion -> {
            // reviewer-only: the same user with a granted author role is still refused
            probe.expect(fact.with(fact.effects(), fact.publication(), fact.actorUserId(), AuthoringRole.AUTHOR), ParityIncidentKind.AUTHORIZATION_DENIED, null);
          }
          case ConceptCreate -> {
            // Core could not resolve the actor (sentinel user, actorSource "unresolved")
            String unresolved =
                text.replace("\"actorSource\":\"bound\"", "\"actorSource\":\"unresolved\"")
                    .replace(fact.actorUserId().toString(), "00000000-0000-0000-0000-000000000000");
            ParityIncident incident = probe.expect(LegacyMutationFact.parse(unresolved), ParityIncidentKind.AUTHORIZATION_DENIED, null);
            assertThat(incident.detail()).contains("unresolved");
            // a missing generated value: the row id Core generated is not carried
            probe.expect(withGenerated(text, g -> g.remove("rows")), ParityIncidentKind.INVALID_FACT, null);
          }
          case PageAppendBlock -> {
            // §10.3: the block is no longer approved / published in the mirror
            probe.expect(
                fact, ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, "UPDATE knowledge_engine.block SET status = 'draft' WHERE id = '" + fact.input().get("blockId").asText() + "'");
          }
          case EdgePropose -> {
            if ("requires".equals(fact.input().get("edgeType").asText())) {
              // M-01: the mirror already holds the reverse requires edge, so this one closes a cycle
              probe.expect(
                  fact,
                  ParityIncidentKind.DOMAIN_RULE_DIVERGENCE,
                  "INSERT INTO knowledge_engine.edge (id, from_id, to_id, edge_type, taxonomy_tier) VALUES ('" + UUID.randomUUID() + "', '"
                      + fact.input().get("toId").asText() + "', '" + fact.input().get("fromId").asText() + "', 'requires', 'core')");
            }
          }
          case ConceptRedirect -> {
            // M-09: Core resolved another final target than the mirror does
            probe.expect(withGenerated(text, g -> g.put("finalTarget", UUID.randomUUID().toString())), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
          }
          case BlockCreate -> {
            // SUP-02: the supports_ref target is a draft in the mirror
            probe.expect(
                fact, ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, "UPDATE knowledge_engine.block SET status = 'draft' WHERE id = '" + fact.input().get("supportsRef").asText() + "'");
          }
          case LifecycleTransition -> {
            if (fact.publication() != null) {
              // Core recorded no publication, but the mirror yields a publishable body
              probe.expect(fact.with(fact.effects(), null, fact.actorUserId(), fact.actorRole()), ParityIncidentKind.PUBLICATION_MISMATCH, null);
            }
          }
          case ConceptMerge -> {
            // an empty role mirror cannot be produced by the runtime role (SELECT only): a user absent from it is refused
            probe.expect(fact.with(fact.effects(), fact.publication(), UUID.randomUUID(), AuthoringRole.DOMAIN_OWNER), ParityIncidentKind.AUTHORIZATION_DENIED, null);
          }
          default -> {}
        }
        GraphApplyOutcome outcome = service.apply(fact);
        assertThat(outcome).as("fact #" + fact.sequence() + " " + outcome).isInstanceOf(GraphApplyOutcome.Applied.class);
      }
      assertThat(checks[0]).isGreaterThanOrEqualTo(12);
      assertThat(W5g1Corpus.mirrorRows(new dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore(jdbc))).isEqualTo(corpus.finalRows());
      assertThat(GraphApplyService.supports(KeAuthoringOp.EdgePropose)).isTrue();
    }
  }

  /** Runs one provoked apply in an outer transaction that is always rolled back. */
  private record Probe(TransactionTemplate outer, GraphApplyService service, JdbcClient jdbc, int[] checks) {
    ParityIncident expect(LegacyMutationFact fact, ParityIncidentKind kind, String mutationSql) {
      GraphApplyOutcome outcome =
          outer.execute(
              status -> {
                if (mutationSql != null) {
                  assertThat(jdbc.sql(mutationSql).update()).isEqualTo(1);
                }
                GraphApplyOutcome o = service.apply(fact);
                status.setRollbackOnly();
                return o;
              });
      assertThat(outcome).as("fact #" + fact.sequence() + " " + fact.op().wireValue() + " expected " + kind).isInstanceOf(GraphApplyOutcome.Incident.class);
      ParityIncident incident = ((GraphApplyOutcome.Incident) outcome).incident();
      assertThat(incident.kind()).as(incident.toString()).isEqualTo(kind);
      assertThat(incident.op()).isEqualTo(fact.op());
      checks[0]++;
      return incident;
    }
  }

  private static LegacyMutationFact withGenerated(String text, Consumer<ObjectNode> edit) {
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(text);
    edit.accept((ObjectNode) envelope.get("payload").get("generated"));
    return LegacyMutationFact.of(envelope);
  }
}
