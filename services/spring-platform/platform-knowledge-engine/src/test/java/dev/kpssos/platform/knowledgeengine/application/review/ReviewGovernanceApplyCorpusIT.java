package dev.kpssos.platform.knowledgeengine.application.review;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncident;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.domain.RfcStage;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — W5-G2 EXIT EVIDENCE: the committed W5-G2 fixture corpus (REAL Core facts of all ten review /
 * validation / governance ops, the graph ops its scenario needs, and unresolved-actor facts of the three role-ungated
 * ops; see {@link W5g2Corpus}) replayed through the full {@link KnowledgeEngineApplyService} on the runtime role
 * reproduces EVERY Core effect hash and Core's whole end state; every per-op failure path is a typed parity incident that
 * leaves nothing behind; and the unresolved-actor facts are applied and reported (brief §7 W3-4), never dropped.
 *
 * <p>For EACH fact, before the real apply, inside an outer transaction that is rolled back: a forged post-state hash
 * ({@code EFFECT_MISMATCH}); an actor the role mirror does not know (a role-gated op: {@code AUTHORIZATION_DENIED}; a
 * role-ungated one: applied); and the op's own divergences — stale CAS ({@code advance_rfc_stage},
 * {@code transfer_ownership}, the promotion pointer), four-eyes violations and an identity that is not the actor
 * ({@code submit_outcome}), skipped RFC stages, a non-overridable / unknown rule, an ownership target Core did not
 * derive, a recorded validation run Core's engine could not have produced, a successful promotion whose recorded exit
 * gate blocks it. Then the real apply runs NESTED after a forged one in the same outer transaction (which commits), and a
 * redelivery is refused. Finally the mirror equals Core's recorded end state row for row.
 */
class ReviewGovernanceApplyCorpusIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String FORGED_HASH = "f".repeat(64);
  private static final Set<KeAuthoringOp> UNGATED = EnumSet.of(KeAuthoringOp.ValidationRun, KeAuthoringOp.ReviewAssertExit, KeAuthoringOp.GovernanceRecordAuditLog);

  @Test
  void the_w5g2_corpus_reproduces_every_core_effect_and_the_end_state() {
    W5g2Corpus corpus = W5g2Corpus.load();
    List<String> texts = corpus.factTexts();
    List<LegacyMutationFact> facts = corpus.facts();
    assertThat(facts.stream().map(LegacyMutationFact::op).distinct().toList()).containsAll(KnowledgeEngineApplyService.reviewAndGovernanceOps());
    assertThat(KnowledgeEngineApplyService.supportedOps()).containsExactlyInAnyOrder(KeAuthoringOp.values());

    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      corpus.loadBaseline(backfill);
      JdbcClient jdbc = runtime.jdbc();
      KnowledgeEngineApplyService service = new KnowledgeEngineApplyService(runtime, new OutboxStore(jdbc, JSON));
      TransactionTemplate outer = new TransactionTemplate(new DataSourceTransactionManager(runtime.dataSource()));
      Probe probe = new Probe(outer, service, jdbc, new int[1]);
      Set<KeAuthoringOp> applied = EnumSet.noneOf(KeAuthoringOp.class);
      Set<KeAuthoringOp> staleCovered = EnumSet.noneOf(KeAuthoringOp.class);
      Set<KeAuthoringOp> ruleCovered = EnumSet.noneOf(KeAuthoringOp.class);
      int unresolvedApplied = 0;
      int minted = 0;

      for (int i = 0; i < facts.size(); i++) {
        LegacyMutationFact fact = facts.get(i);
        String text = texts.get(i);
        KeAuthoringOp op = fact.op();

        // 1. a forged post-state hash
        LegacyMutationFact forged = W5g2Corpus.tampered(text, pl -> ((ObjectNode) pl.get("effects").get(0)).put("postStateHash", FORGED_HASH));
        probe.expect(forged, ParityIncidentKind.EFFECT_MISMATCH, null);

        // 2. an actor the role mirror does not know
        LegacyMutationFact stranger = W5g2Corpus.withActor(text, UUID.randomUUID(), fact.actorRole().wire());
        if (!UNGATED.contains(op)) {
          probe.expect(stranger, ParityIncidentKind.AUTHORIZATION_DENIED, null);
        } else if (op == KeAuthoringOp.GovernanceRecordAuditLog) {
          probe.expect(stranger, ParityIncidentKind.AUTHORIZATION_DENIED, null); // input.actorId is not the actor
        } else {
          assertThat(probe.applied(stranger).actorUnresolved()).isEqualTo("unresolved".equals(fact.actorSource())); // no role gate
        }

        // 3. the op's own divergences
        switch (op) {
          case ReviewSubmitOutcome -> {
            String contentRef = fact.input().get("contentRef").asText();
            String author =
                jdbc.sql("SELECT created_by::text FROM knowledge_engine.block_version WHERE block_id = ?::uuid AND version = ?")
                    .params(contentRef.substring("block:".length()), fact.input().get("contentVersion").asText())
                    .query(String.class)
                    .single();
            // four-eyes: Core "accepted" a self-review
            probe.expect(
                W5g2Corpus.tampered(
                    text,
                    pl -> {
                      ((ObjectNode) pl.get("input")).put("reviewerId", author);
                      ((ObjectNode) pl.get("actor")).put("userId", author).put("role", "author");
                    }),
                ParityIncidentKind.DOMAIN_RULE_DIVERGENCE,
                null);
            // four-eyes: no recorded author for a non-block reference
            probe.expect(
                W5g2Corpus.withInput(text, in -> in.put("contentRef", "concept:" + UUID.randomUUID())), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            // the reviewer is not the actor Core authorized
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("reviewerId", UUID.randomUUID().toString())), ParityIncidentKind.AUTHORIZATION_DENIED, null);
            ruleCovered.add(op);
          }
          case ReviewAssertExit -> {
            probe.expect(flipOverall(text), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            probe.expect(
                W5g2Corpus.withGenerated(text, g -> ((ObjectNode) g.get("nestedOps").get(0).get("input")).put("phase", "draft")),
                ParityIncidentKind.INVALID_FACT,
                null);
            ruleCovered.add(op);
          }
          case ValidationRun -> {
            probe.expect(flipOverall(text), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            probe.expect(addViolation(text, "VAL-9999", "fail"), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null); // not a registry rule
            if ("draft".equals(fact.input().get("phase").asText())) {
              probe.expect(addViolation(text, "VAL-5002", "fail"), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null); // L5 is not a draft level
            }
            probe.expect(
                W5g2Corpus.withInput(text, in -> in.put("entityRef", "block:" + UUID.randomUUID())), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            ruleCovered.add(op);
          }
          case BlockPromoteUpdateVersion -> {
            if (fact.publication() != null) {
              // the recorded exit gate blocks it (a mandatory S-01 violation fails EX-1), yet Core promoted
              probe.expect(addViolation(text, "VAL-1001", "fail"), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
              probe.expect(
                  fact,
                  ParityIncidentKind.STALE_PRIOR_STATE,
                  "UPDATE knowledge_engine.block SET latest_published_version = '9.9.9' WHERE id = '" + fact.input().get("blockId").asText() + "'");
              staleCovered.add(op);
              ruleCovered.add(op);
            }
          }
          case GovernanceProposeRfc -> {
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("proposedBy", UUID.randomUUID().toString())), ParityIncidentKind.AUTHORIZATION_DENIED, null);
          }
          case GovernanceAdvanceRfcStage -> {
            String rfcId = fact.input().get("rfcId").asText();
            String prior = fact.generated().get("prior").get("stage").asText();
            String other = RfcStage.RELEASE.wire().equals(prior) ? RfcStage.DRAFT.wire() : RfcStage.RELEASE.wire();
            probe.expect(fact, ParityIncidentKind.STALE_PRIOR_STATE, "UPDATE knowledge_engine.rfc SET stage = '" + other + "' WHERE id = '" + rfcId + "'");
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("toStage", RfcStage.DRAFT.wire())), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            staleCovered.add(op);
            ruleCovered.add(op);
          }
          case GovernanceRecordAdr -> {
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("rfcId", UUID.randomUUID().toString())), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            ruleCovered.add(op);
          }
          case GovernanceGrantException, GovernanceGrantOverride -> {
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("rule", "VAL-1001")), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null); // non-overridable
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("rule", "VAL-9999")), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null); // unknown
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("approverId", UUID.randomUUID().toString())), ParityIncidentKind.AUTHORIZATION_DENIED, null);
            ruleCovered.add(op);
          }
          case GovernanceTransferOwnership -> {
            String entityRef = fact.input().get("entityRef").asText();
            String table = entityRef.substring(0, entityRef.indexOf(':'));
            String id = entityRef.substring(entityRef.indexOf(':') + 1);
            probe.expect(
                fact,
                ParityIncidentKind.STALE_PRIOR_STATE,
                "UPDATE knowledge_engine." + table + " SET unit_owner_id = '" + UUID.randomUUID() + "' WHERE id = '" + id + "'");
            String target = fact.generated().get("ownershipTarget").asText();
            probe.expect(
                W5g2Corpus.withGenerated(text, g -> g.put("ownershipTarget", "both".equals(target) ? "unit" : "both")),
                ParityIncidentKind.DOMAIN_RULE_DIVERGENCE,
                null);
            probe.expect(
                W5g2Corpus.withInput(text, in -> in.put("toOwnerId", in.get("fromOwnerId").asText())), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            staleCovered.add(op);
            ruleCovered.add(op);
          }
          case GovernanceRecordAuditLog -> {
            probe.expect(W5g2Corpus.withInput(text, in -> in.put("ruleRef", "VAL-9999")), ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, null);
            ruleCovered.add(op);
          }
          default -> {}
        }

        // 4. the real apply, NESTED after a forged one in the same outer transaction (which commits)
        GraphApplyOutcome[] pair = outer.execute(status -> new GraphApplyOutcome[] {service.apply(forged), service.apply(fact)});
        assertThat(pair[0].applied()).as("forged inside the outer transaction").isFalse();
        assertThat(pair[1]).as("fact #" + fact.sequence() + " " + op.wireValue() + " " + pair[1]).isInstanceOf(GraphApplyOutcome.Applied.class);
        GraphApplyOutcome.Applied ok = (GraphApplyOutcome.Applied) pair[1];
        assertThat(ok.verifiedEffects()).isEqualTo(fact.effects().size());
        assertThat(ok.actorUnresolved()).isEqualTo("unresolved".equals(fact.actorSource()));
        if (ok.actorUnresolved()) {
          assertThat(UNGATED).contains(op);
          unresolvedApplied++;
        }
        if (fact.publication() == null) {
          assertThat(ok.minted()).isEmpty();
        } else {
          assertThat(ok.minted()).hasSize(1);
          ContentVersionRecord v = ok.minted().get(0);
          assertThat(v.contentHash()).isEqualTo(fact.publication().bodyHash());
          assertThat(v.origin()).isEqualTo("LEGACY_SHADOW");
          assertThat(v.publishSequence()).isEqualTo(2); // the seeded block's baseline is sequence 1
          minted++;
        }
        applied.add(op);

        // 5. a redelivery is never applied twice
        assertThat(service.apply(fact).applied()).as("redelivery of fact #" + fact.sequence()).isFalse();
      }

      assertThat(applied).containsAll(KnowledgeEngineApplyService.reviewAndGovernanceOps());
      assertThat(staleCovered)
          .containsExactlyInAnyOrder(KeAuthoringOp.GovernanceAdvanceRfcStage, KeAuthoringOp.GovernanceTransferOwnership, KeAuthoringOp.BlockPromoteUpdateVersion);
      assertThat(ruleCovered)
          .contains(
              KeAuthoringOp.ReviewSubmitOutcome,
              KeAuthoringOp.ReviewAssertExit,
              KeAuthoringOp.ValidationRun,
              KeAuthoringOp.GovernanceAdvanceRfcStage,
              KeAuthoringOp.GovernanceRecordAdr,
              KeAuthoringOp.GovernanceGrantException,
              KeAuthoringOp.GovernanceGrantOverride,
              KeAuthoringOp.GovernanceTransferOwnership,
              KeAuthoringOp.GovernanceRecordAuditLog);
      // W3-4: the three unresolved-actor facts were applied and counted
      assertThat(unresolvedApplied).isEqualTo(3);
      assertThat(minted).isEqualTo(1);
      assertThat(probe.checks()[0]).isGreaterThan(facts.size() * 3);

      // END STATE: the mirror equals Core's recorded end state, row for row (no incident left a residue)
      assertThat(W5g2Corpus.mirrorRows(new AuthoringMirrorStore(jdbc))).isEqualTo(corpus.finalRows());
    }
  }

  /** The recorded run's {@code overall} replaced by a value the registry categories contradict. */
  private static LegacyMutationFact flipOverall(String text) {
    return W5g2Corpus.tampered(
        text,
        pl -> {
          ObjectNode row = (ObjectNode) validationRows(pl).get(0);
          row.put("overall", "fail".equals(row.get("overall").asText()) ? "pass" : "fail");
        });
  }

  /** The recorded run with one more violated code (and its locus) and the given {@code overall}. */
  private static LegacyMutationFact addViolation(String text, String code, String overall) {
    return W5g2Corpus.tampered(
        text,
        pl -> {
          ObjectNode row = (ObjectNode) validationRows(pl).get(0);
          ((ArrayNode) row.get("violatedCodes")).add(code);
          ((ArrayNode) row.get("loci")).add(row.get("entityRef").asText());
          row.put("overall", overall);
        });
  }

  private static ArrayNode validationRows(ObjectNode payload) {
    JsonNode rows = payload.get("validationResults");
    if (rows == null) {
      rows = payload.get("generated").get("validationResults");
    }
    return (ArrayNode) rows;
  }

  /** Runs one provoked apply in an outer transaction that is always rolled back. */
  private record Probe(TransactionTemplate outer, KnowledgeEngineApplyService service, JdbcClient jdbc, int[] checks) {
    ParityIncident expect(LegacyMutationFact fact, ParityIncidentKind kind, String mutationSql) {
      GraphApplyOutcome outcome = run(fact, mutationSql);
      assertThat(outcome).as("fact #" + fact.sequence() + " " + fact.op().wireValue() + " expected " + kind).isInstanceOf(GraphApplyOutcome.Incident.class);
      ParityIncident incident = ((GraphApplyOutcome.Incident) outcome).incident();
      assertThat(incident.kind()).as(incident.toString()).isEqualTo(kind);
      assertThat(incident.op()).isEqualTo(fact.op());
      assertThat(incident.sequence()).isEqualTo(fact.sequence());
      checks[0]++;
      return incident;
    }

    GraphApplyOutcome.Applied applied(LegacyMutationFact fact) {
      GraphApplyOutcome outcome = run(fact, null);
      assertThat(outcome).as("fact #" + fact.sequence() + " " + fact.op().wireValue() + " " + outcome).isInstanceOf(GraphApplyOutcome.Applied.class);
      checks[0]++;
      return (GraphApplyOutcome.Applied) outcome;
    }

    private GraphApplyOutcome run(LegacyMutationFact fact, String mutationSql) {
      return outer.execute(
          status -> {
            if (mutationSql != null) {
              assertThat(jdbc.sql(mutationSql).update()).as(mutationSql).isEqualTo(1);
            }
            GraphApplyOutcome o = service.apply(fact);
            status.setRollbackOnly();
            return o;
          });
    }
  }
}
