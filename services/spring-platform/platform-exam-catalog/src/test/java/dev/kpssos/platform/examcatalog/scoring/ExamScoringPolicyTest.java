package dev.kpssos.platform.examcatalog.scoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.examcatalog.CanonicalKpssExamSource;
import dev.kpssos.platform.examcatalog.ExamCatalogIdentity;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy.RuleKind;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Pure tests of the W9-K scoring policy value (WAVE9_EXECUTION_BRIEF §4 W9-K, T2a, D-W9-1): the RFC 8785 hash, the
 * deterministic id, the fail-closed constructor and the bundled KPSS v1 policy file.
 */
class ExamScoringPolicyTest {

  /** {@code BaselineTarget.KPSS_V1.examVersionId} (platform-preparation), restated: ECAT never depends on Preparation. */
  static final UUID KPSS_V1_EXAM_VERSION_ID = UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f");

  static final String KPSS_V1_PROVENANCE = "legacy:services/exams-api/src/domain/net-calculator.ts + src/domain/net.ts";

  /** Computed independently (Node: {@code JSON.stringify} of the sorted object, {@code sha256}, lowercase hex). */
  static final String KPSS_V1_POLICY_HASH = "13bbe45976a7c80e51861bde8dfb4d0b108ebbf2ee6f223b91fcd3227b6be3ee";

  /** Computed independently (Node: RFC 4122 v3 name-based UUID of the id name). */
  static final UUID KPSS_V1_POLICY_ID = UUID.fromString("3ea2103d-fe30-37f5-9d2d-e5b5f92f8bbd");

  @Test
  void theKpssV1PolicyHasTheIndependentlyComputedCanonicalFormHashAndId() {
    ExamScoringPolicy policy = ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, KPSS_V1_PROVENANCE);

    assertThat(policy.canonicalJson())
        .isEqualTo(
            "{\"examVersionId\":\"c82f749e-1497-3b9b-b450-a541160f4f3f\",\"netScale\":2,"
                + "\"provenance\":\"legacy:services/exams-api/src/domain/net-calculator.ts + src/domain/net.ts\","
                + "\"ruleKind\":\"NET_WRONG_PENALTY\",\"wrongAnswersPerDeduction\":4}");
    assertThat(policy.policyHash()).isEqualTo(KPSS_V1_POLICY_HASH);
    assertThat(policy.id()).isEqualTo(KPSS_V1_POLICY_ID);
    assertThat(ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, KPSS_V1_PROVENANCE)).isEqualTo(policy);
  }

  @Test
  void theHashAndIdChangeWithEveryHashedMember() {
    ExamScoringPolicy base = ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, KPSS_V1_PROVENANCE);
    ExamScoringPolicy otherDivisor = ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 3, 2, KPSS_V1_PROVENANCE);
    ExamScoringPolicy otherVersion = ExamScoringPolicy.of(UUID.randomUUID(), RuleKind.NET_WRONG_PENALTY, 4, 2, KPSS_V1_PROVENANCE);
    ExamScoringPolicy otherProvenance = ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, KPSS_V1_PROVENANCE + " ");

    for (ExamScoringPolicy other : new ExamScoringPolicy[] {otherDivisor, otherVersion, otherProvenance}) {
      assertThat(other.policyHash()).isNotEqualTo(base.policyHash());
      assertThat(other.id()).isNotEqualTo(base.id());
    }
  }

  @Test
  void canonicalStringsEscapeExactlyLikeJsonStringify() {
    ExamScoringPolicy policy = ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, "a\"b\\c\nd\u0001é/ ");
    assertThat(policy.canonicalJson()).contains("\"provenance\":\"a\\\"b\\\\c\\nd\\u0001é/ \"");
  }

  @Test
  void aStoredValueWhoseHashOrIdDoesNotMatchItsContentIsRefused() {
    ExamScoringPolicy good = ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, KPSS_V1_PROVENANCE);

    assertThatThrownBy(
            () -> new ExamScoringPolicy(good.id(), good.examVersionId(), good.ruleKind(), 3, 2, good.policyHash(), good.provenance()))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("policyHash");
    assertThatThrownBy(
            () -> new ExamScoringPolicy(UUID.randomUUID(), good.examVersionId(), good.ruleKind(), 4, 2, good.policyHash(), good.provenance()))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("id");
  }

  @Test
  void contentOutsideTheV022ChecksIsRefused() {
    assertThatThrownBy(() -> ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 0, 2, KPSS_V1_PROVENANCE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 3, KPSS_V1_PROVENANCE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, ""))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ExamScoringPolicy.of(KPSS_V1_EXAM_VERSION_ID, RuleKind.NET_WRONG_PENALTY, 4, 2, "x".repeat(501)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> RuleKind.fromWire("NET")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theBundledKpssV1FileDefinesTheD_W9_1Policy() {
    ExamScoringPolicy policy = BundledScoringPolicySource.kpssV1(new ObjectMapper()).load();

    assertThat(policy.examVersionId())
        .isEqualTo(KPSS_V1_EXAM_VERSION_ID)
        .isEqualTo(ExamCatalogIdentity.examVersionId(CanonicalKpssExamSource.EXAM_CODE, CanonicalKpssExamSource.EXAM_VERSION_MARKER));
    assertThat(policy.ruleKind()).isEqualTo(RuleKind.NET_WRONG_PENALTY);
    assertThat(policy.wrongAnswersPerDeduction()).isEqualTo(4);
    assertThat(policy.netScale()).isEqualTo(2);
    assertThat(policy.provenance()).isEqualTo(KPSS_V1_PROVENANCE);
    assertThat(policy.policyHash()).isEqualTo(KPSS_V1_POLICY_HASH);
    assertThat(policy.id()).isEqualTo(KPSS_V1_POLICY_ID);
  }

  @Test
  void theBundledFileParserFailsClosed() throws Exception {
    ObjectMapper mapper = new ObjectMapper();
    ObjectNode good =
        (ObjectNode) mapper.readTree(ExamScoringPolicyTest.class.getResourceAsStream(BundledScoringPolicySource.KPSS_V1_RESOURCE));
    assertThat(BundledScoringPolicySource.parse(good).policyHash()).isEqualTo(KPSS_V1_POLICY_HASH);

    ObjectNode unknown = good.deepCopy();
    unknown.put("blankValue", 0);
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(unknown)).hasMessageContaining("unknown member");

    ObjectNode otherVersion = good.deepCopy();
    otherVersion.put("examVersionId", UUID.randomUUID().toString());
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(otherVersion)).hasMessageContaining("does not match");

    ObjectNode upperCaseId = good.deepCopy();
    upperCaseId.put("examVersionId", KPSS_V1_EXAM_VERSION_ID.toString().toUpperCase(java.util.Locale.ROOT));
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(upperCaseId)).hasMessageContaining("does not match");

    ObjectNode stringDivisor = good.deepCopy();
    stringDivisor.put("wrongAnswersPerDeduction", "4");
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(stringDivisor)).hasMessageContaining("integer member");

    ObjectNode missingProvenance = good.deepCopy();
    missingProvenance.remove("provenance");
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(missingProvenance)).hasMessageContaining("provenance");

    ObjectNode unknownRule = good.deepCopy();
    unknownRule.put("ruleKind", "RAW_CORRECT");
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(unknownRule)).hasMessageContaining("ruleKind");

    ObjectNode badScale = good.deepCopy();
    badScale.put("netScale", 3);
    assertThatThrownBy(() -> BundledScoringPolicySource.parse(badScale)).isInstanceOf(IllegalStateException.class);
  }
}
