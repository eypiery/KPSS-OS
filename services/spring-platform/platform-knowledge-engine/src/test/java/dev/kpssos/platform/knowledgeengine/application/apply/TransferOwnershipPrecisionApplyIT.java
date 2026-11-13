package dev.kpssos.platform.knowledgeengine.application.apply;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowCorpus;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowHarness;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the two brief §7 W5-2 precision fixes of {@code governance.transfer_ownership} at the APPLY level:
 * a recorded W5-G2 transfer fact, tampered, sent through the full {@link KnowledgeEngineApplyService} yields the TYPED
 * incident kind, never {@code UNEXPECTED_FAILURE}:
 *
 * <ul>
 *   <li>an entity reference naming an unknown table, or a known table without owner columns → {@code INVALID_FACT};
 *   <li>a CAS prior owner that differs from the mirror → {@code STALE_PRIOR_STATE}; a NULL prior owner →
 *       {@code INVALID_FACT} ({@code generated.prior} must carry both owners). A NULL MIRROR owner is unreachable here —
 *       V016 declares every owner column NOT NULL — so the null-safe comparison is pinned by {@code GovernancePrecisionTest}.
 * </ul>
 *
 * Every refused apply is rolled back; the untampered fact then applies.
 */
class TransferOwnershipPrecisionApplyIT {

  private static final String STRANGER = "00000000-0000-4000-8000-0000000bad01";

  @Test
  void tampered_transfer_ownership_facts_yield_typed_incidents_and_the_recorded_fact_still_applies() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      KnowledgeEngineApplyService service = h.applyService();
      int transfer = -1;
      for (int i = 0; i < h.facts.size(); i++) {
        if (h.facts.get(i).op() == KeAuthoringOp.GovernanceTransferOwnership) {
          transfer = i;
          break;
        }
        assertThat(service.apply(h.facts.get(i)).applied()).as("fact #" + (i + 1)).isTrue();
      }
      assertThat(transfer).isPositive();
      String recorded = h.texts.get(transfer);
      String entityRef = LegacyMutationFact.parse(recorded).input().get("entityRef").asText();
      String artifactId = entityRef.substring(entityRef.indexOf(':') + 1);

      assertThat(kindOf(service, recorded, p -> input(p).put("entityRef", "no_such_table:" + artifactId)))
          .isEqualTo(ParityIncidentKind.INVALID_FACT);
      assertThat(kindOf(service, recorded, p -> input(p).put("entityRef", "rfc:" + artifactId)))
          .as("rfc is a Core table without owner columns")
          .isEqualTo(ParityIncidentKind.INVALID_FACT);
      assertThat(kindOf(service, recorded, p -> prior(p).put("unitOwnerId", STRANGER)))
          .isEqualTo(ParityIncidentKind.STALE_PRIOR_STATE);
      assertThat(kindOf(service, recorded, p -> prior(p).put("domainOwnerId", STRANGER)))
          .isEqualTo(ParityIncidentKind.STALE_PRIOR_STATE);
      assertThat(kindOf(service, recorded, p -> prior(p).putNull("unitOwnerId"))).isEqualTo(ParityIncidentKind.INVALID_FACT);

      GraphApplyOutcome untampered = service.apply(LegacyMutationFact.parse(recorded));
      assertThat(untampered.applied()).as("every refused apply rolled back: " + untampered).isTrue();
    }
  }

  private static ParityIncidentKind kindOf(KnowledgeEngineApplyService service, String recorded, Consumer<ObjectNode> tamper) {
    GraphApplyOutcome outcome = service.apply(LegacyMutationFact.parse(KeShadowCorpus.tamperedText(recorded, tamper)));
    assertThat(outcome).as(outcome.toString()).isInstanceOf(GraphApplyOutcome.Incident.class);
    return ((GraphApplyOutcome.Incident) outcome).incident().kind();
  }

  private static ObjectNode input(ObjectNode payload) {
    return (ObjectNode) payload.get("input");
  }

  private static ObjectNode prior(ObjectNode payload) {
    return (ObjectNode) payload.get("generated").get("prior");
  }
}
