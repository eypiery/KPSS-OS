package dev.kpssos.platform.knowledgeengine.application.governance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.application.graph.KeOpApplier;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import dev.kpssos.platform.knowledgeengine.domain.RfcStage;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Pure, one case per governance op: the decoder over EVERY recorded fact of the op in the REAL W5-G2 corpus, its
 * fail-closed refusal of a fact whose required input / generated value is missing or malformed, the pure decisions (the
 * Governance §11.2 next-stage rule, the ownership target derivation) and the authorization profile (every governance op
 * is gated by any KE role except the role-UNGATED {@code record_audit_log}, brief §7 W3-4). The database side is
 * {@code ReviewGovernanceApplyCorpusIT}.
 */
class GovernanceApplierUnitTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final List<String> TEXTS = load();

  private record Case(KeAuthoringOp op, Function<KeApplyScope, Object> decode, String requiredInput) {}

  private static final List<Case> CASES =
      List.of(
          new Case(KeAuthoringOp.GovernanceProposeRfc, GovernanceAppliers.ProposeRfc::decode, "proposedBy"),
          new Case(KeAuthoringOp.GovernanceAdvanceRfcStage, GovernanceAppliers.AdvanceRfcStage::decode, "toStage"),
          new Case(KeAuthoringOp.GovernanceRecordAdr, GovernanceAppliers.RecordAdr::decode, "rfcId"),
          new Case(KeAuthoringOp.GovernanceGrantException, GovernanceAppliers.Grant::decode, "rule"),
          new Case(KeAuthoringOp.GovernanceGrantOverride, GovernanceAppliers.Grant::decode, "reviewDate"),
          new Case(KeAuthoringOp.GovernanceTransferOwnership, GovernanceAppliers.TransferOwnership::decode, "entityRef"),
          new Case(KeAuthoringOp.GovernanceRecordAuditLog, GovernanceAppliers.RecordAuditLog::decode, "actorId"));

  @Test
  void there_is_one_applier_per_governance_op_with_the_core_authorization_profile() {
    Map<KeAuthoringOp, KeOpApplier> appliers = GovernanceAppliers.all().stream().collect(Collectors.toMap(KeOpApplier::op, a -> a));
    assertThat(appliers.keySet()).containsExactlyInAnyOrderElementsOf(CASES.stream().map(Case::op).toList());
    appliers.forEach(
        (op, applier) -> {
          assertThat(applier.allowedRoles()).as(op.wireValue()).containsExactlyInAnyOrder(AuthoringRole.values());
          assertThat(applier.roleGated()).as(op.wireValue()).isEqualTo(op != KeAuthoringOp.GovernanceRecordAuditLog);
        });
  }

  @Test
  void decodes_every_recorded_fact_and_refuses_a_missing_input() {
    for (Case c : CASES) {
      int decoded = 0;
      for (String text : TEXTS) {
        LegacyMutationFact fact = LegacyMutationFact.parse(text);
        if (fact.op() != c.op()) {
          continue;
        }
        assertThat(c.decode().apply(KeApplyScope.readOnly(fact))).isNotNull();
        decoded++;
        LegacyMutationFact broken = edit(text, p -> ((ObjectNode) p.get("input")).remove(c.requiredInput()));
        assertThatThrownBy(() -> c.decode().apply(KeApplyScope.readOnly(broken)))
            .as(c.op().wireValue() + " without " + c.requiredInput())
            .isInstanceOf(InvalidLegacyFactException.class);
      }
      assertThat(decoded).as("the corpus covers " + c.op().wireValue()).isPositive();
    }
  }

  @Test
  void the_rfc_stage_cas_decodes_the_observed_prior_stage_and_only_the_next_stage_is_a_move() {
    List<GovernanceAppliers.AdvanceRfcStage.Input> moves =
        TEXTS.stream()
            .map(LegacyMutationFact::parse)
            .filter(f -> f.op() == KeAuthoringOp.GovernanceAdvanceRfcStage)
            .map(f -> GovernanceAppliers.AdvanceRfcStage.decode(KeApplyScope.readOnly(f)))
            .toList();
    assertThat(moves).hasSize(7).allSatisfy(m -> assertThat(GovernanceAppliers.AdvanceRfcStage.isNext(m.priorStage(), m.toStage())).isTrue());
    for (RfcStage from : RfcStage.values()) {
      for (RfcStage to : RfcStage.values()) {
        assertThat(GovernanceAppliers.AdvanceRfcStage.isNext(from, to)).isEqualTo(to.ordinal() == from.ordinal() + 1);
      }
    }
    String advance = text(KeAuthoringOp.GovernanceAdvanceRfcStage);
    assertThatThrownBy(() -> GovernanceAppliers.AdvanceRfcStage.decode(KeApplyScope.readOnly(edit(advance, p -> ((ObjectNode) p.get("generated")).remove("prior")))))
        .isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(
            () -> GovernanceAppliers.AdvanceRfcStage.decode(KeApplyScope.readOnly(edit(advance, p -> ((ObjectNode) p.get("input")).put("toStage", "done")))))
        .isInstanceOf(InvalidLegacyFactException.class);
  }

  @Test
  void the_ownership_target_is_derived_from_the_observed_owners_like_core() {
    assertThat(GovernanceAppliers.TransferOwnership.deriveTarget("a", "a", "a")).isEqualTo("both");
    assertThat(GovernanceAppliers.TransferOwnership.deriveTarget("a", "a", "b")).isEqualTo("unit");
    assertThat(GovernanceAppliers.TransferOwnership.deriveTarget("a", "b", "a")).isEqualTo("domain");
    assertThat(GovernanceAppliers.TransferOwnership.deriveTarget("a", "b", "c")).isNull();
    List<String> targets = new ArrayList<>();
    for (String text : TEXTS) {
      LegacyMutationFact fact = LegacyMutationFact.parse(text);
      if (fact.op() == KeAuthoringOp.GovernanceTransferOwnership) {
        GovernanceAppliers.TransferOwnership.Input in = GovernanceAppliers.TransferOwnership.decode(KeApplyScope.readOnly(fact));
        assertThat(GovernanceAppliers.TransferOwnership.deriveTarget(in.fromOwnerId(), in.priorUnit(), in.priorDomain())).isEqualTo(in.target());
        targets.add(in.target());
      }
    }
    assertThat(targets).contains("unit", "domain", "both");
    String transfer = text(KeAuthoringOp.GovernanceTransferOwnership);
    assertThatThrownBy(
            () ->
                GovernanceAppliers.TransferOwnership.decode(
                    KeApplyScope.readOnly(edit(transfer, p -> ((ObjectNode) p.get("generated")).put("ownershipTarget", "everyone")))))
        .isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(
            () -> GovernanceAppliers.TransferOwnership.decode(KeApplyScope.readOnly(edit(transfer, p -> ((ObjectNode) p.get("input")).put("entityRef", "rfc:x")))))
        .isInstanceOf(InvalidLegacyFactException.class);
    assertThat(GovernanceMirror.owned(dev.kpssos.contracts.generated.KeAuthoringTable.LearningObjective).wireValue()).isEqualTo("learning_objective");
    assertThatThrownBy(() -> GovernanceMirror.owned(dev.kpssos.contracts.generated.KeAuthoringTable.Rfc)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void a_grant_needs_an_iso_review_date() {
    String grant = text(KeAuthoringOp.GovernanceGrantException);
    assertThat(GovernanceAppliers.Grant.decode(KeApplyScope.readOnly(LegacyMutationFact.parse(grant))).reviewDate()).isEqualTo("2027-01-15T09:30:00.000Z");
    assertThatThrownBy(
            () -> GovernanceAppliers.Grant.decode(KeApplyScope.readOnly(edit(grant, p -> ((ObjectNode) p.get("input")).put("reviewDate", "next year")))))
        .isInstanceOf(InvalidLegacyFactException.class);
  }

  // -------------------------------------------------------------------------------------------------------------------

  private static String text(KeAuthoringOp op) {
    return TEXTS.stream().filter(t -> LegacyMutationFact.parse(t).op() == op).findFirst().orElseThrow();
  }

  private static LegacyMutationFact edit(String text, Consumer<ObjectNode> editPayload) {
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(text).deepCopy();
    editPayload.accept((ObjectNode) envelope.get("payload"));
    return LegacyMutationFact.of(envelope);
  }

  private static List<String> load() {
    try (InputStream in = GovernanceApplierUnitTest.class.getResourceAsStream("/w5g2/ke-op-fixture-corpus.json")) {
      if (in == null) {
        throw new IllegalStateException("w5g2 corpus is missing");
      }
      List<String> out = new ArrayList<>();
      for (JsonNode f : JSON.readTree(in).get("facts")) {
        out.add(KeCanonicalJson.canonicalize(f));
      }
      return List.copyOf(out);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
