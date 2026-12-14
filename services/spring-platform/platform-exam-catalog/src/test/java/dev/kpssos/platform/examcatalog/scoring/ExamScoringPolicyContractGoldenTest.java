package dev.kpssos.platform.examcatalog.scoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * The W9-K "hash = C golden" check (WAVE9_EXECUTION_BRIEF §4 W9-K): the bundled KPSS v1 policy equals, member for member,
 * every KPSS v1 policy object in W9-C's committed conformance golden {@value #GOLDEN}.
 *
 * <p>The golden is W9-C's file (contract registry, committed before K in the R2 commit order). The test never skips:
 * until W9-C lands it fails with an explicit message, and the policy objects are found by shape ({@code examVersionId}
 * plus {@code policyHash}) anywhere in the document, so the check does not depend on how C wraps them.
 *
 * <p>Only VALID vectors are compared. The repo's goldens keep negative cases next to the valid ones under keys such as
 * {@code rejected}, {@code rejectedRequests}, {@code rejectedBodies}, {@code identityMismatch}, {@code digestMismatch},
 * {@code bodyRejected}, {@code producerGuaranteeViolations}, {@code oversize} or {@code failures}; a tampered KPSS v1
 * policy there is expected to differ, so every subtree under a key that names a negative case ({@link #NEGATIVE_KEY})
 * is skipped, and so is any object that marks itself negative ({@code "valid": false}, or an {@code expect},
 * {@code expected} or {@code outcome} text naming a negative case). At least one KPSS v1 policy must remain in the
 * valid part.
 */
class ExamScoringPolicyContractGoldenTest {

  static final String GOLDEN = "contracts/conformance/exam-catalog.scoring-policy.v1.golden.json";

  /** A member name that holds negative cases (case-insensitive substring match). */
  static final Pattern NEGATIVE_KEY =
      Pattern.compile("(?i).*(reject|invalid|mismatch|violation|tamper|oversize|failure|negative|malformed).*");

  @Test
  void theBundledKpssV1PolicyEqualsTheW9cConformanceGolden() throws Exception {
    Path golden = repoRoot().resolve(GOLDEN);
    assertThat(Files.isRegularFile(golden)).as("W9-C conformance golden %s must be committed (BLOCKED-ON-SIBLING W9-C until then)", GOLDEN).isTrue();

    ObjectMapper mapper = new ObjectMapper();
    List<JsonNode> policies = new ArrayList<>();
    collectPolicies(mapper.readTree(golden.toFile()), policies);
    ExamScoringPolicy expected = BundledScoringPolicySource.kpssV1(mapper).load();

    List<JsonNode> kpssV1 =
        policies.stream().filter(n -> expected.examVersionId().toString().equals(n.path("examVersionId").asText())).toList();
    assertThat(kpssV1).as("the golden carries at least one VALID KPSS v1 policy object").isNotEmpty();
    for (JsonNode node : kpssV1) {
      assertThat(node.path("id").asText()).isEqualTo(expected.id().toString());
      assertThat(node.path("ruleKind").asText()).isEqualTo(expected.ruleKind().wire());
      assertThat(node.path("wrongAnswersPerDeduction").isInt()).isTrue();
      assertThat(node.path("wrongAnswersPerDeduction").intValue()).isEqualTo(expected.wrongAnswersPerDeduction());
      assertThat(node.path("netScale").isInt()).isTrue();
      assertThat(node.path("netScale").intValue()).isEqualTo(expected.netScale());
      assertThat(node.path("policyHash").asText()).isEqualTo(expected.policyHash());
      assertThat(node.path("provenance").asText()).isEqualTo(expected.provenance());
    }
  }

  static void collectPolicies(JsonNode node, List<JsonNode> out) {
    if (node.isObject()) {
      if (marksItselfNegative(node)) {
        return;
      }
      if (node.has("examVersionId") && node.has("policyHash")) {
        out.add(node);
      }
      for (Map.Entry<String, JsonNode> member : node.properties()) {
        if (!NEGATIVE_KEY.matcher(member.getKey()).matches()) {
          collectPolicies(member.getValue(), out);
        }
      }
    } else if (node.isArray()) {
      node.elements().forEachRemaining(child -> collectPolicies(child, out));
    }
  }

  private static boolean marksItselfNegative(JsonNode node) {
    if (node.path("valid").isBoolean() && !node.path("valid").booleanValue()) {
      return true;
    }
    for (String flag : List.of("expect", "expected", "outcome")) {
      JsonNode value = node.path(flag);
      if (value.isTextual() && NEGATIVE_KEY.matcher(value.textValue()).matches()) {
        return true;
      }
    }
    return false;
  }

  @Test
  void onlyValidVectorsAreCollectedNegativeCasesAreSkipped() throws Exception {
    String doc =
        """
        {"contract":"exam-catalog.scoring-policy","vectors":[{"name":"kpss v1","policy":{"examVersionId":"v","policyHash":"good"}}],
         "rejected":[{"examVersionId":"v","policyHash":"tampered"}],
         "rejectedPolicies":{"netScale3":{"examVersionId":"v","policyHash":"bad1"}},
         "identityMismatch":[{"examVersionId":"v","policyHash":"bad2"}],
         "cases":[{"valid":false,"policy":{"examVersionId":"v","policyHash":"bad3"}},
                  {"expect":"REJECTED","policy":{"examVersionId":"v","policyHash":"bad4"}},
                  {"valid":true,"policy":{"examVersionId":"v","policyHash":"good2"}}]}
        """;
    List<JsonNode> found = new ArrayList<>();
    collectPolicies(new ObjectMapper().readTree(doc), found);
    assertThat(found).extracting(n -> n.path("policyHash").asText()).containsExactly("good", "good2");
  }

  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isDirectory(dir.resolve("contracts/conformance")) && Files.isDirectory(dir.resolve("services/spring-platform"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("repository root not found from " + Path.of("").toAbsolutePath());
  }
}
