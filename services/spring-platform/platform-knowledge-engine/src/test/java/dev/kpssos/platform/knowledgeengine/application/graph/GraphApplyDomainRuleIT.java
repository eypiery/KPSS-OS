package dev.kpssos.platform.knowledgeengine.application.graph;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — the G1 domain re-checks that had no IT yet (brief §7 W4-5, added by W5-G2), each provoked at the
 * right point of the W5-G1 corpus replay inside an outer transaction that is rolled back (so the replay continues from
 * Core's state), each a typed {@link ParityIncidentKind#DOMAIN_RULE_DIVERGENCE} that leaves nothing behind:
 *
 * <ul>
 *   <li>{@code concept.merge} into a TERMINAL concept (the mirror and Core's observed prior both say {@code archived});
 *   <li>a direct loser↔winner edge — {@code requires} (graph conflict) and {@code contradicts} (contradicts conflict), in
 *       either direction;
 *   <li>merge {@code redirect_conflict}: the loser already redirects to a third concept;
 *   <li>the AP-26 disallowed {@code lifecycle.transition} ({@code draft → published});
 *   <li>M-03 on {@code page.append_block}: the appended block contradicts a block already on the page.
 * </ul>
 */
class GraphApplyDomainRuleIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void the_w4_5_domain_re_checks_are_typed_incidents_that_roll_the_apply_back() {
    W5g1Corpus corpus = W5g1Corpus.load();
    List<String> texts = corpus.factTexts();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      corpus.loadBaseline(backfill);
      JdbcClient jdbc = runtime.jdbc();
      GraphApplyService service = new GraphApplyService(runtime, new OutboxStore(jdbc, JSON));
      TransactionTemplate outer = new TransactionTemplate(new DataSourceTransactionManager(runtime.dataSource()));
      List<String> covered = new ArrayList<>();

      for (String text : texts) {
        LegacyMutationFact fact = LegacyMutationFact.parse(text);
        switch (fact.op()) {
          case ConceptMerge -> {
            String loser = fact.input().get("losingConceptId").asText();
            String winner = fact.input().get("winningConceptId").asText();
            // merge into a terminal concept: the mirror holds it archived and Core's observed prior says so too
            expectDivergence(
                outer,
                service,
                jdbc,
                withGenerated(text, g -> ((ObjectNode) g.get("prior")).put("winningConceptStatus", "archived")),
                "the winning concept is terminal",
                "UPDATE knowledge_engine.concept SET lifecycle_status = 'archived' WHERE id = '" + winner + "'");
            covered.add("terminal");
            // a direct loser↔winner edge: graph conflict (requires) and contradicts conflict, either direction
            expectDivergence(outer, service, jdbc, fact, "graph conflict", insertEdge(loser, winner, "requires"));
            expectDivergence(outer, service, jdbc, fact, "graph conflict", insertEdge(winner, loser, "contradicts"));
            covered.add("graph_conflict");
            covered.add("contradicts_conflict");
            // redirect_conflict: the loser already redirects to a third concept (observed by Core as well)
            String third =
                jdbc.sql("SELECT id::text FROM knowledge_engine.concept WHERE id NOT IN (?::uuid, ?::uuid) ORDER BY id LIMIT 1")
                    .params(loser, winner)
                    .query(String.class)
                    .single();
            expectDivergence(
                outer,
                service,
                jdbc,
                withGenerated(text, g -> ((ObjectNode) g.get("prior")).put("redirectToConceptId", third)),
                "already redirects elsewhere",
                "INSERT INTO knowledge_engine.concept_redirect (from_concept_id, to_concept_id) VALUES ('" + loser + "', '" + third + "')");
            covered.add("redirect_conflict");
          }
          case LifecycleTransition -> {
            if ("draft".equals(fact.input().get("from").asText()) && !covered.contains("AP-26")) {
              // AP-26: draft → published skips review and approval
              expectDivergence(outer, service, jdbc, withInput(text, in -> in.put("to", "published")), "AP-26", null);
              covered.add("AP-26");
            }
          }
          case PageAppendBlock -> {
            String page = fact.input().get("pageId").asText();
            String block = fact.input().get("blockId").asText();
            List<String> onPage =
                jdbc.sql("SELECT block_id::text FROM knowledge_engine.page_block WHERE page_id = ?::uuid").param(page).query(String.class).list();
            if (!onPage.isEmpty()) {
              // M-03: the appended block contradicts a block already on the page (an edge in either direction counts)
              expectDivergence(outer, service, jdbc, fact, "M-03", insertEdge(onPage.get(0), block, "contradicts"));
              expectDivergence(outer, service, jdbc, fact, "M-03", insertEdge(block, onPage.get(0), "contradicts"));
              covered.add("M-03");
            }
          }
          default -> {}
        }
        GraphApplyOutcome outcome = service.apply(fact);
        assertThat(outcome).as("fact #" + fact.sequence() + " " + outcome).isInstanceOf(GraphApplyOutcome.Applied.class);
      }

      assertThat(covered).contains("terminal", "graph_conflict", "contradicts_conflict", "redirect_conflict", "AP-26", "M-03");
      // no probe left a residue: the end state is still Core's
      assertThat(W5g1Corpus.mirrorRows(new AuthoringMirrorStore(jdbc))).isEqualTo(corpus.finalRows());
    }
  }

  private static String insertEdge(String from, String to, String type) {
    return "INSERT INTO knowledge_engine.edge (id, from_id, to_id, edge_type, taxonomy_tier) VALUES ('" + UUID.randomUUID() + "', '" + from + "', '" + to
        + "', '" + type + "', 'core')";
  }

  private static void expectDivergence(
      TransactionTemplate outer, GraphApplyService service, JdbcClient jdbc, LegacyMutationFact fact, String detail, String mutationSql) {
    GraphApplyOutcome outcome =
        outer.execute(
            status -> {
              if (mutationSql != null) {
                assertThat(jdbc.sql(mutationSql).update()).as(mutationSql).isEqualTo(1);
              }
              GraphApplyOutcome o = service.apply(fact);
              status.setRollbackOnly();
              return o;
            });
    assertThat(outcome).as(fact.op().wireValue() + " expected " + detail).isInstanceOf(GraphApplyOutcome.Incident.class);
    ParityIncident incident = ((GraphApplyOutcome.Incident) outcome).incident();
    assertThat(incident.kind()).as(incident.toString()).isEqualTo(ParityIncidentKind.DOMAIN_RULE_DIVERGENCE);
    assertThat(incident.detail()).contains(detail);
  }

  private static LegacyMutationFact withGenerated(String text, Consumer<ObjectNode> edit) {
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(text);
    edit.accept((ObjectNode) envelope.get("payload").get("generated"));
    return LegacyMutationFact.of(envelope);
  }

  private static LegacyMutationFact withInput(String text, Consumer<ObjectNode> edit) {
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(text);
    edit.accept((ObjectNode) envelope.get("payload").get("input"));
    return LegacyMutationFact.of(envelope);
  }
}
