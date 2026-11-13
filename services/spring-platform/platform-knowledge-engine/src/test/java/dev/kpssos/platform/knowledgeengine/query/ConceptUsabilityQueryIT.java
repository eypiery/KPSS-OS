package dev.kpssos.platform.knowledgeengine.query;

import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.request;
import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.toJson;
import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.vector;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 (the committed migrations, V001 → head) — the concept usability query answers from
 * the context's OWN {@code knowledge_engine} schema through the RUNTIME role's {@code
 * ContextBoundDataSource}: the golden vector is reproduced against real rows, readiness follows the
 * backfill checkpoint, a multi-hop redirect chain (a legal Core state) answers NOT_USABLE with the direct
 * target, and a redirect cycle written behind the application's back fails closed. Synthetic identifiers
 * only.
 */
class ConceptUsabilityQueryIT {

  private static final String C1 = "00000000-0000-4000-8000-0000000c0001";
  private static final String C2 = "00000000-0000-4000-8000-0000000c0002";
  private static final String C3 = "00000000-0000-4000-8000-0000000c0003";
  private static final String C4 = "00000000-0000-4000-8000-0000000c0004";
  private static final String UNKNOWN = "00000000-0000-4000-8000-0000000c0fff";
  private static final String OWNER = "00000000-0000-4000-8000-00000000a001";

  private KnowledgeEngineProvisioning ke;
  private JdbcClient owner;
  private ContextBoundDataSource runtime;
  private ConceptUsabilityQueryService service;

  @BeforeEach
  void provision() {
    ke = KnowledgeEngineProvisioning.migrated();
    owner = JdbcClient.create(ke.ownerConnection());
    runtime = ke.newRuntimeDataSource();
    service = new ConceptUsabilityQueryService(new PostgresConceptUsabilityReadModel(runtime.dataSource()));
  }

  @AfterEach
  void tearDown() {
    if (runtime != null) runtime.close();
    if (ke != null) ke.close();
  }

  private void concept(String id, String status) {
    owner
        .sql(
            "INSERT INTO knowledge_engine.concept (id, unit_owner_id, domain_owner_id, created_at, updated_at,"
                + " canonical_name, short_definition, subject, lifecycle_status)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, now(), now(), ?, 'synthetic definition', 'tarih', ?)")
        .params(id, OWNER, OWNER, "synthetic concept " + id, status)
        .update();
  }

  private void redirect(String from, String to) {
    owner.sql("INSERT INTO knowledge_engine.concept_redirect (from_concept_id, to_concept_id) VALUES (?::uuid, ?::uuid)").params(from, to).update();
  }

  private void checkpoint(String runKey, long watermark, boolean completed) {
    owner
        .sql(
            "INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, status, started_at, updated_at, completed_at)"
                + " VALUES (?, ?, ?, now(), now(), " + (completed ? "now()" : "NULL") + ")")
        .params(runKey, watermark, completed ? "completed" : "in_progress")
        .update();
  }

  /** The shadow state the golden vector "every-verdict" describes. */
  private void goldenState() {
    concept(C1, "published");
    concept(C2, "deprecated");
    concept(C3, "draft");
    redirect(C2, C1);
    checkpoint("baseline-synthetic", 4, true);
  }

  @Test
  void the_golden_vector_is_reproduced_from_real_rows_through_the_runtime_role() {
    goldenState();
    JsonNode vector = vector("every-verdict");

    KeGetConceptUsabilityResponse response = service.getConceptUsability(request(vector.get("request")));

    assertThat(runtime.role()).isEqualTo(KnowledgeEngineProvisioning.RUNTIME_ROLE);
    assertThat(toJson(response)).isEqualTo(vector.get("response"));
  }

  @Test
  void with_no_backfill_checkpoint_the_shadow_is_not_ready() {
    concept(C1, "published");

    assertThatThrownBy(() -> service.getConceptUsability(request(C1)))
        .isInstanceOfSatisfying(
            ConceptUsabilityUnavailableException.class, e -> assertThat(e.failureCode()).isEqualTo(KeConceptUsabilityFailureCode.SHADOWNOTREADY));
  }

  @Test
  void a_backfill_run_still_in_progress_means_not_ready_even_after_an_earlier_completed_run() {
    goldenState();
    checkpoint("rebackfill-synthetic", 9, false);

    assertThatThrownBy(() -> service.getConceptUsability(request(C1))).isInstanceOf(ConceptUsabilityUnavailableException.class);
  }

  @Test
  void applied_sequence_is_the_highest_completed_backfill_watermark() {
    goldenState();
    checkpoint("rebackfill-synthetic", 11, true);

    assertThat(service.getConceptUsability(request(C1)).getAppliedSequence()).isEqualTo(11L);
  }

  @Test
  void an_unknown_only_request_answers_unknown_once_ready() {
    checkpoint("baseline-synthetic", 0, true);

    KeGetConceptUsabilityResponse response = service.getConceptUsability(request(UNKNOWN));

    assertThat(response.getAppliedSequence()).isZero();
    assertThat(response.getConcepts()).singleElement().satisfies(c -> {
      assertThat(c.getUsability()).isEqualTo(KeConceptUsabilityVerdict.UNKNOWN);
      assertThat(c.getLifecycleStatus()).isNull();
      assertThat(c.getRedirectToConceptId()).isNull();
    });
  }

  @Test
  void a_two_hop_chain_answers_not_usable_with_the_direct_target() {
    goldenState();
    concept(C4, "deprecated");
    // Core order redirect(C4 -> C2) then redirect(C2 -> C1): Core flattens only the NEW pair's target and
    // never re-points C4, so C4 -> C2 -> C1 is a legal state the backfill copies faithfully.
    redirect(C4, C2);

    KeGetConceptUsabilityResponse response = service.getConceptUsability(request(C4, C2, C1));

    assertThat(response.getConcepts()).extracting(c -> c.getConceptId()).containsExactly(C1, C2, C4);
    assertThat(response.getConcepts().get(2)).satisfies(c -> {
      assertThat(c.getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
      assertThat(c.getLifecycleStatus()).isEqualTo(KeStatus.Deprecated);
      assertThat(c.getRedirectToConceptId()).isEqualTo(C2); // the direct target: the caller re-asks for C2
    });
    assertThat(response.getConcepts().get(1).getRedirectToConceptId()).isEqualTo(C1);
    assertThat(response.getConcepts().get(0).getUsability()).isEqualTo(KeConceptUsabilityVerdict.USABLE);
  }

  @Test
  void a_redirect_cycle_terminates_and_fails_closed() {
    goldenState();
    concept(C4, "deprecated");
    owner.sql("DELETE FROM knowledge_engine.concept_redirect").update();
    redirect(C2, C4);
    redirect(C4, C2);

    assertThatThrownBy(() -> service.getConceptUsability(request(C2))).isInstanceOf(ConceptUsabilityIntegrityException.class).hasMessageContaining("cycle");
  }

  @Test
  void the_read_model_reads_only_and_returns_nothing_for_a_malformed_id() {
    goldenState();
    PostgresConceptUsabilityReadModel readModel = new PostgresConceptUsabilityReadModel(runtime.dataSource());

    assertThatThrownBy(() -> readModel.read(Set.of("00000000-0000-4000-8000-0000000C0001"))).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> readModel.read(Set.of(C1 + "','x"))).isInstanceOf(IllegalArgumentException.class);
    assertThat(readModel.read(Set.of(C1, C2)).orElseThrow().redirects()).containsEntry(C2, C1).hasSize(1);
  }
}
