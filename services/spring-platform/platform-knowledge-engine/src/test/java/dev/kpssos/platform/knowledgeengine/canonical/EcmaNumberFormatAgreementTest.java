package dev.kpssos.platform.knowledgeengine.canonical;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaNumberFormat;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Brief §7 W2-10 — the two ECMAScript Number-to-String implementations of the Knowledge Engine module agree:
 * {@code canonical/KeEcmaNumberToString} (W5-C, the RFC 8785 number serializer behind every {@code content_hash} and
 * row hash) and {@code domain/ecma/EcmaNumberFormat} (W5-B, the domain-parity port). Held to EVERY
 * {@code EcmaNumberFormat.toString} case of the committed W5-B differential corpus (values Node.js produced), plus the
 * edge values both must treat alike (signed zero, the exponent switch points, subnormals, the extremes, non-finite).
 */
class EcmaNumberFormatAgreementTest {

  private static final String CORPUS = "/w5b/ke-differential-corpus.json";
  private static final String FN = "EcmaNumberFormat.toString";

  private record NumberCase(double value, String expected) {}

  private static List<NumberCase> corpusCases() throws Exception {
    try (InputStream in = EcmaNumberFormatAgreementTest.class.getResourceAsStream(CORPUS)) {
      assertThat(in).as(CORPUS + " is on the test classpath").isNotNull();
      JsonNode root = new ObjectMapper().readTree(in);
      List<NumberCase> out = new ArrayList<>();
      for (JsonNode c : root.get("cases")) {
        if (!FN.equals(c.get("fn").asText())) {
          continue;
        }
        JsonNode arg = c.get("args").get(0);
        assertThat(arg.isNumber()).as("a number case argument is a JSON number").isTrue();
        out.add(new NumberCase(arg.doubleValue(), c.get("expected").get("ok").asText()));
      }
      return out;
    }
  }

  @Test
  void both_implementations_agree_with_each_other_and_with_node_on_every_corpus_number_case() throws Exception {
    List<NumberCase> cases = corpusCases();
    assertThat(cases).as("the W5-B corpus number cases").hasSizeGreaterThanOrEqualTo(500);
    List<String> disagreements = new ArrayList<>();
    for (NumberCase c : cases) {
      String canonical = KeEcmaNumberToString.format(c.value());
      String domain = EcmaNumberFormat.format(c.value());
      if (!canonical.equals(domain) || !canonical.equals(c.expected())) {
        disagreements.add(Double.toString(c.value()) + " canonical=" + canonical + " domain=" + domain + " node=" + c.expected());
      }
    }
    assertThat(disagreements).as("number cases where the implementations disagree").isEmpty();
  }

  @Test
  void both_implementations_agree_on_the_edge_values() {
    double[] edges = {
      0.0, -0.0, 1.0, -1.0, 0.1, 0.000001, 0.0000001, 1e-7, 123456789012345680000.0, 1e21, 1e20, 9007199254740991.0,
      9007199254740993.0, Double.MIN_VALUE, -Double.MIN_VALUE, Double.MIN_NORMAL, Double.MAX_VALUE, -Double.MAX_VALUE,
      5e-324, 1.7976931348623157e308, 0.1 + 0.2, 1.0 / 3.0, 100.0, 1.5e-10, 2.5e300
    };
    for (double v : edges) {
      assertThat(EcmaNumberFormat.format(v)).as("format(%s)", v).isEqualTo(KeEcmaNumberToString.format(v));
    }
  }

  /**
   * The ONE intended divergence: non-finite values. The domain port is ECMAScript {@code String(x)} ("NaN",
   * "Infinity", "-Infinity"); the canonical serializer refuses them (RFC 8785 has no non-finite number, decision T4).
   * Neither can reach a hash: the canonical side fails closed.
   */
  @Test
  void non_finite_values_are_the_documented_divergence() {
    assertThat(EcmaNumberFormat.format(Double.NaN)).isEqualTo("NaN");
    assertThat(EcmaNumberFormat.format(Double.POSITIVE_INFINITY)).isEqualTo("Infinity");
    assertThat(EcmaNumberFormat.format(Double.NEGATIVE_INFINITY)).isEqualTo("-Infinity");
    for (double v : new double[] {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY}) {
      assertThatThrownBy(() -> KeEcmaNumberToString.format(v))
          .isInstanceOf(KeCanonicalJsonException.class)
          .extracting(e -> ((KeCanonicalJsonException) e).code())
          .isEqualTo(KeCanonicalJsonRejection.NON_FINITE_NUMBER);
    }
  }
}
