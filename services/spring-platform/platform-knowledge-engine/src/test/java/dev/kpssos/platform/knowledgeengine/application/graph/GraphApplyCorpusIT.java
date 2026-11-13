package dev.kpssos.platform.knowledgeengine.application.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.identity.ContentVersionIdentity;
import dev.kpssos.platform.knowledgeengine.identity.LegacyArtifactRef;
import dev.kpssos.platform.knowledgeengine.publication.BaselinePublicationService;
import dev.kpssos.platform.knowledgeengine.publication.ContentVersionPublishedEvent;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — W5-G1 EXIT EVIDENCE: the committed fixture op corpus (REAL Core facts of all 18 graph ops, see
 * {@link W5g1Corpus}) replayed through {@link GraphApplyService} on the runtime role reproduces EVERY Core effect hash,
 * every publication body hash, and Core's whole end state; and every per-op failure path is a typed parity incident
 * that leaves nothing behind.
 *
 * <p>For EACH fact, before the real apply, inside an outer transaction that is rolled back afterwards: a forged
 * post-state hash ({@code EFFECT_MISMATCH}), an actor without a grant ({@code AUTHORIZATION_DENIED}), for a publishing
 * fact a forged body hash ({@code PUBLICATION_MISMATCH}), and for a CAS op the mirror moved away from the observed prior
 * state ({@code STALE_PRIOR_STATE}). Then the real apply runs NESTED after a forged one in the same outer transaction
 * (the incident rolls back only its savepoint), the outer commits, and a redelivery of the applied fact is refused.
 * Finally the mirror equals Core's recorded end state row for row — so none of the incidents left a residue.
 */
class GraphApplyCorpusIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String FORGED_HASH = "f".repeat(64);

  private record Mutation(String sql, Object... params) {}

  @Test
  void the_fixture_corpus_reproduces_every_core_effect_publication_and_the_end_state() {
    W5g1Corpus corpus = W5g1Corpus.load();
    List<LegacyMutationFact> facts = corpus.facts();
    assertThat(facts.stream().map(LegacyMutationFact::op).distinct()).containsExactlyInAnyOrderElementsOf(GraphApplyService.supportedOps());

    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      List<BaselinePublicationService.Outcome> baseline = corpus.loadBaseline(backfill);
      Map<String, Integer> versions = new HashMap<>();
      baseline.stream()
          .filter(o -> o.contentVersionId() != null)
          .forEach(o -> versions.merge(o.kind().wireValue() + ":" + o.artifactId(), 1, Integer::sum));
      assertThat(versions).hasSize(4); // the two published seed concepts, the seed fact node, the seed block

      JdbcClient jdbc = runtime.jdbc();
      GraphApplyService service = new GraphApplyService(runtime, new OutboxStore(jdbc, JSON));
      TransactionTemplate outer = new TransactionTemplate(new DataSourceTransactionManager(runtime.dataSource()));
      Set<KeAuthoringOp> applied = EnumSet.noneOf(KeAuthoringOp.class);
      Set<KeAuthoringOp> staleCovered = EnumSet.noneOf(KeAuthoringOp.class);
      List<ContentVersionRecord> minted = new ArrayList<>();
      int incidents = 0;

      for (LegacyMutationFact fact : facts) {
        String at = "fact #" + fact.sequence() + " " + fact.op().wireValue();

        // 1. a forged post-state hash
        LegacyMutationFact.Effect first = fact.effects().get(0);
        List<LegacyMutationFact.Effect> forgedEffects = new ArrayList<>(fact.effects());
        forgedEffects.set(0, new LegacyMutationFact.Effect(first.table(), first.key(), FORGED_HASH));
        assertIncident(outer, service, fact.with(forgedEffects, fact.publication(), fact.actorUserId(), fact.actorRole()), ParityIncidentKind.EFFECT_MISMATCH, at);
        incidents++;

        // 2. an actor the role mirror does not know
        assertIncident(outer, service, fact.with(fact.effects(), fact.publication(), UUID.randomUUID(), fact.actorRole()), ParityIncidentKind.AUTHORIZATION_DENIED, at);
        incidents++;

        // 3. a forged publication body hash
        if (fact.publication() != null) {
          LegacyMutationFact.Publication pub = fact.publication();
          assertIncident(
              outer,
              service,
              fact.with(fact.effects(), new LegacyMutationFact.Publication(pub.kind(), pub.artifactId(), pub.semver(), FORGED_HASH), fact.actorUserId(), fact.actorRole()),
              ParityIncidentKind.PUBLICATION_MISMATCH,
              at);
          incidents++;
        }

        // 4. the mirror moved away from the CAS-observed prior state
        Mutation stale = staleMutation(fact);
        if (stale != null) {
          GraphApplyOutcome outcome =
              outer.execute(
                  status -> {
                    assertThat(jdbc.sql(stale.sql()).params(stale.params()).update()).as(at + " stale mutation").isEqualTo(1);
                    GraphApplyOutcome o = service.apply(fact);
                    status.setRollbackOnly();
                    return o;
                  });
          assertThat(outcome).as(at).isInstanceOf(GraphApplyOutcome.Incident.class);
          assertThat(((GraphApplyOutcome.Incident) outcome).incident().kind()).as(at + " " + outcome).isEqualTo(ParityIncidentKind.STALE_PRIOR_STATE);
          staleCovered.add(fact.op());
          incidents++;
        }

        // 5. the real apply, NESTED after a forged one in the same outer transaction (which commits)
        GraphApplyOutcome[] pair =
            outer.execute(
                status ->
                    new GraphApplyOutcome[] {
                      service.apply(fact.with(forgedEffects, fact.publication(), fact.actorUserId(), fact.actorRole())), service.apply(fact)
                    });
        assertThat(pair[0].applied()).as(at + " forged inside the outer transaction").isFalse();
        assertThat(pair[1]).as(at + " " + pair[1]).isInstanceOf(GraphApplyOutcome.Applied.class);
        GraphApplyOutcome.Applied ok = (GraphApplyOutcome.Applied) pair[1];
        assertThat(ok.verifiedEffects()).isEqualTo(fact.effects().size());
        assertThat(ok.sequence()).isEqualTo(fact.sequence());
        applied.add(fact.op());

        // publication: exactly the artifact Core published, sequence = last + 1, published_at = the fact's commit time
        if (fact.publication() == null) {
          assertThat(ok.minted()).as(at).isEmpty();
        } else {
          assertThat(ok.minted()).as(at).hasSize(1);
          ContentVersionRecord v = ok.minted().get(0);
          String artifact = fact.publication().kind().wireValue() + ":" + fact.publication().artifactId();
          int expectedSequence = versions.merge(artifact, 1, Integer::sum);
          assertThat(v.artifactKind()).isEqualTo(fact.publication().kind().wireValue());
          assertThat(v.artifactId()).isEqualTo(fact.publication().artifactId());
          assertThat(v.publishSequence()).as(at).isEqualTo(expectedSequence);
          assertThat(v.id()).isEqualTo(ContentVersionIdentity.of(fact.publication().kind(), fact.publication().artifactId(), expectedSequence));
          assertThat(v.contentHash()).isEqualTo(fact.publication().bodyHash());
          assertThat(v.legacySemver()).isEqualTo(fact.publication().semver());
          assertThat(v.origin()).isEqualTo("LEGACY_SHADOW");
          assertThat(v.publishedAtSource()).isEqualTo("LEGACY_FACT");
          assertThat(v.publishedAt()).isEqualTo(fact.occurredAt());
          minted.add(v);
        }

        // 6. a redelivery of the applied fact is never applied twice
        assertThat(service.apply(fact).applied()).as(at + " redelivery").isFalse();
      }

      assertThat(applied).containsExactlyInAnyOrderElementsOf(GraphApplyService.supportedOps());
      assertThat(staleCovered)
          .containsExactlyInAnyOrder(
              KeAuthoringOp.ConceptRename,
              KeAuthoringOp.ConceptMerge,
              KeAuthoringOp.ConceptDeprecate,
              KeAuthoringOp.LifecycleTransition,
              KeAuthoringOp.FactNodePromoteVersion,
              KeAuthoringOp.BlockPromoteUpdateVersion);
      assertThat(incidents).isGreaterThan(facts.size() * 2);

      // END STATE: the mirror equals Core's recorded end state, row for row (no incident left a residue)
      assertThat(W5g1Corpus.mirrorRows(new AuthoringMirrorStore(jdbc))).isEqualTo(corpus.finalRows());

      assertPublications(p, facts, minted);
    }
  }

  /** ContentVersions, map rows and outbox events after the replay. */
  private static void assertPublications(KnowledgeEngineProvisioning p, List<LegacyMutationFact> facts, List<ContentVersionRecord> minted) {
    JdbcClient owner = JdbcClient.create(p.ownerConnection());
    long shadowPublications = facts.stream().filter(f -> f.publication() != null).count();
    assertThat(minted).hasSize((int) shadowPublications);
    assertThat(shadowPublications).isEqualTo(7);

    List<Map<String, Object>> rows =
        owner.sql(
                "SELECT artifact_kind, artifact_id::text AS artifact_id, publish_sequence, origin, content_hash, published_at"
                    + " FROM knowledge_engine.content_version ORDER BY artifact_kind, artifact_id, publish_sequence")
            .query()
            .listOfRows();
    assertThat(rows).hasSize(4 + 7);
    for (ContentVersionRecord v : minted) {
      assertThat(rows)
          .anySatisfy(
              r -> {
                assertThat(r.get("artifact_id")).isEqualTo(v.artifactId().toString());
                assertThat(r.get("publish_sequence")).isEqualTo(v.publishSequence());
                assertThat(r.get("origin")).isEqualTo("LEGACY_SHADOW");
                assertThat(r.get("content_hash")).isEqualTo(v.contentHash());
                assertThat(((Timestamp) r.get("published_at")).toInstant()).isEqualTo(v.publishedAt());
              });
    }

    // the fact node published twice from scratch is at sequence 2; the baseline-published seed fact node and block too
    assertThat(minted.stream().filter(v -> v.artifactKind().equals("fact_node")).map(ContentVersionRecord::publishSequence)).containsExactly(1, 2, 2);
    assertThat(minted.stream().filter(v -> v.artifactKind().equals("block")).map(ContentVersionRecord::publishSequence)).containsExactly(1, 2);

    // D5: the seed block was promoted AFTER the page that pins it was published — still ONE page ContentVersion
    long pageVersions = rows.stream().filter(r -> "page".equals(r.get("artifact_kind"))).count();
    assertThat(pageVersions).isEqualTo(1);
    LegacyMutationFact lastBlockPromote =
        facts.stream().filter(f -> f.op() == KeAuthoringOp.BlockPromoteUpdateVersion && f.publication() != null).reduce((a, b) -> b).orElseThrow();
    LegacyMutationFact pagePublish = facts.stream().filter(f -> f.publication() != null && f.publication().kind() == KeArtifactKind.Page).findFirst().orElseThrow();
    assertThat(lastBlockPromote.sequence()).isGreaterThan(pagePublish.sequence());

    // one map row per shadow ContentVersion, with the W3-7 ref
    for (ContentVersionRecord v : minted) {
      String ref = LegacyArtifactRef.forContentVersion(KeArtifactKind.fromWire(v.artifactKind()), v.artifactId(), v.legacySemver(), v.publishSequence());
      Map<String, Object> map =
          owner.sql("SELECT content_version_id::text AS cv, disposition, legacy_status, recorded_at FROM knowledge_engine.legacy_ke_artifact_map WHERE legacy_ref = ?")
              .param(ref)
              .query()
              .singleRow();
      assertThat(map.get("cv")).isEqualTo(v.id().toString());
      assertThat(map.get("disposition")).isEqualTo("CONTENT_VERSION");
      assertThat(map.get("legacy_status")).isEqualTo("published");
      assertThat(((Timestamp) map.get("recorded_at")).toInstant()).isEqualTo(v.publishedAt());
    }

    // one identity-only outbox event per ContentVersion; a shadow one is caused by its Core fact
    List<String> envelopes = owner.sql("SELECT envelope::text FROM knowledge_engine.platform_outbox").query(String.class).list();
    assertThat(envelopes).hasSize(4 + 7);
    Map<String, String> causationByVersion = new HashMap<>();
    for (String text : envelopes) {
      JsonNode e = read(text);
      assertThat(e.path("type").asText()).isEqualTo(ContentVersionPublishedEvent.EVENT_TYPE);
      causationByVersion.put(e.path("payload").path("contentVersionId").asText(), e.path("causationId").isNull() ? null : e.path("causationId").asText());
    }
    for (LegacyMutationFact f : facts) {
      if (f.publication() == null) {
        continue;
      }
      ContentVersionRecord v = minted.stream().filter(m -> m.artifactId().equals(f.publication().artifactId()) && m.contentHash().equals(f.publication().bodyHash())).findFirst().orElseThrow();
      assertThat(causationByVersion.get(v.id().toString())).isEqualTo(f.eventId());
    }
  }

  /** A mutation (as the runtime role may write it) that moves the mirror away from the prior state the fact observed. */
  private static Mutation staleMutation(LegacyMutationFact fact) {
    var input = fact.input();
    return switch (fact.op()) {
      case ConceptRename -> new Mutation("UPDATE knowledge_engine.concept SET canonical_name = canonical_name || ' (moved)' WHERE id = ?::uuid", input.get("conceptId").asText());
      case ConceptDeprecate -> new Mutation("UPDATE knowledge_engine.concept SET lifecycle_status = 'archived' WHERE id = ?::uuid", input.get("conceptId").asText());
      case ConceptMerge -> new Mutation("UPDATE knowledge_engine.concept SET lifecycle_status = 'review' WHERE id = ?::uuid", input.get("losingConceptId").asText());
      case LifecycleTransition -> {
        String[] ref = input.get("entityRef").asText().split(":", 2);
        String table = ref[0];
        String column = table.equals("concept") ? "lifecycle_status" : "status";
        String other = input.get("from").asText().equals("archived") ? "draft" : "archived";
        yield new Mutation("UPDATE knowledge_engine." + table + " SET " + column + " = '" + other + "' WHERE id = ?::uuid", ref[1]);
      }
      case FactNodePromoteVersion -> new Mutation("UPDATE knowledge_engine.fact_node SET latest_published_version = '99.0.0' WHERE id = ?::uuid", input.get("factNodeId").asText());
      case BlockPromoteUpdateVersion ->
          fact.publication() == null
              ? null
              : new Mutation("UPDATE knowledge_engine.block SET latest_published_version = '99.0.0' WHERE id = ?::uuid", input.get("blockId").asText());
      default -> null;
    };
  }

  private static void assertIncident(TransactionTemplate outer, GraphApplyService service, LegacyMutationFact fact, ParityIncidentKind expected, String at) {
    GraphApplyOutcome outcome =
        outer.execute(
            status -> {
              GraphApplyOutcome o = service.apply(fact);
              status.setRollbackOnly();
              return o;
            });
    assertThat(outcome).as(at + " expected " + expected).isInstanceOf(GraphApplyOutcome.Incident.class);
    ParityIncident incident = ((GraphApplyOutcome.Incident) outcome).incident();
    assertThat(incident.kind()).as(at + " " + incident).isEqualTo(expected);
    assertThat(incident.sequence()).isEqualTo(fact.sequence());
    assertThat(incident.eventId()).isEqualTo(fact.eventId());
    if (expected == ParityIncidentKind.EFFECT_MISMATCH) {
      LegacyMutationFact.Effect forged = fact.effects().get(0);
      assertThat(incident.rows()).as(at).contains(forged.rowId());
    }
  }

  private static JsonNode read(String text) {
    try {
      return JSON.readTree(text);
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  @Test
  void a_non_graph_op_is_refused_not_applied() {
    W5g1Corpus corpus = W5g1Corpus.load();
    String text = corpus.factTexts().get(0).replace("\"op\":\"concept.create\"", "\"op\":\"governance.record_audit_log\"");
    LegacyMutationFact fact = LegacyMutationFact.parse(text);
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      GraphApplyService service = new GraphApplyService(runtime, new OutboxStore(runtime.jdbc(), JSON));
      assertThatThrownBy(() -> service.apply(fact)).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("W5-G2");
      assertThat(GraphApplyService.supports(KeAuthoringOp.GovernanceRecordAuditLog)).isFalse();
    }
  }
}
