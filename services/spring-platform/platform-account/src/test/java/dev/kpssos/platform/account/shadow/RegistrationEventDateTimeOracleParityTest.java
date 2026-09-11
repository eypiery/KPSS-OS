package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Unit — the mandatory differential exit gate for the third W2-D remediation
 * ({@code W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS}, separator-domain defect). Every case in
 * {@code w2d/datetime-differential-corpus.json} carries an {@code expected} verdict computed
 * by the LIVE repository Ajv2020 + {@code ajv-formats} pipeline (the exact construction
 * {@code contracts/codegen/resolve.mjs} uses — see {@code services/spring-platform/scripts/
 * generate-datetime-differential-corpus.mjs}, which produced this fixture and is re-runnable
 * against a newer {@code ajv-formats} to regenerate it). {@link RegistrationEventValidator
 * #parseCanonicalDateTime} must agree with that oracle on every single case — mismatches must
 * be exactly zero.
 *
 * <p>The corpus covers the mandatory Unicode date/time-separator matrix (every ECMAScript
 * {@code \s} WhiteSpace/LineTerminator codepoint {@code ajv-formats}' {@code /t|\s/i}
 * resolves to, plus adversarial near-whitespace codepoints that must still reject), the
 * fractional-second precision sweep (0..500 digits), the year/offset/leap-second matrix, and
 * malformed-shape negative controls — 2700+ cases, deterministic, reproducible.
 *
 * <p>Every codepoint used in this file is built via {@link Character#toChars(int)} from an
 * explicit hex literal — never a raw embedded Unicode character — so there is zero ambiguity
 * about which character is under test.
 */
class RegistrationEventDateTimeOracleParityTest {

  private record Case(String group, String value, boolean expected) {}

  private List<Case> loadCorpus() throws IOException {
    ObjectMapper mapper = new ObjectMapper();
    try (InputStream in =
        RegistrationEventDateTimeOracleParityTest.class.getResourceAsStream("/w2d/datetime-differential-corpus.json")) {
      assertThat(in).as("datetime-differential-corpus.json test resource present").isNotNull();
      JsonNode root = mapper.readTree(in);
      List<Case> cases = new ArrayList<>();
      for (JsonNode c : root.get("cases")) {
        cases.add(new Case(c.get("group").asText(), c.get("value").asText(), c.get("expected").asBoolean()));
      }
      return cases;
    }
  }

  @Test
  void everyCorpusCaseAgreesWithTheLiveAjvOracle() throws IOException {
    List<Case> cases = loadCorpus();
    assertThat(cases.size()).as("differential corpus size (mandated minimum 2196)").isGreaterThanOrEqualTo(2196);

    List<String> mismatches = new ArrayList<>();
    int crashes = 0;
    for (Case c : cases) {
      boolean actual;
      try {
        actual = RegistrationEventValidator.parseCanonicalDateTime(c.value()) != null;
      } catch (RuntimeException crash) {
        crashes++;
        mismatches.add(c.group() + " :: " + describe(c.value()) + " -- CRASHED: " + crash);
        continue;
      }
      if (actual != c.expected()) {
        mismatches.add(c.group() + " :: " + describe(c.value()) + " -- expected=" + c.expected() + " actual=" + actual);
      }
    }

    assertThat(crashes).as("parser crashes on any corpus case").isZero();
    assertThat(mismatches)
        .as(
            "Java parseCanonicalDateTime vs the live Ajv oracle -- every mismatch (0 required):\n"
                + String.join("\n", mismatches))
        .isEmpty();
  }

  /** A codepoint-safe rendering so a mismatch report never prints an invisible/control character raw. */
  private static String describe(String value) {
    StringBuilder codepoints = new StringBuilder();
    value.codePoints().forEach(cp -> codepoints.append(String.format("U+%04X ", cp)));
    return "\"" + value + "\" [" + codepoints.toString().trim() + "]";
  }

  /** Builds {@code "2026-09-11" + separator + "00:00:00Z"} from an explicit codepoint. */
  private static String withSeparator(int separatorCodepoint) {
    return "2026-09-11" + new String(Character.toChars(separatorCodepoint)) + "00:00:00Z";
  }

  @Test
  void theAcceptedCanonicalSeparatorsProduceAnInstant() {
    // spot-check a few of the previously-rejected Unicode separators individually, with a
    // readable failure message (the bulk proof is the full corpus above).
    int[] validUnicodeSeparatorCodepoints = {
      0x00A0, // NO-BREAK SPACE
      0x2003, // EM SPACE
      0x2028, // LINE SEPARATOR
      0x3000, // IDEOGRAPHIC SPACE
      0xFEFF, // ZERO WIDTH NO-BREAK SPACE (BOM)
    };
    for (int codepoint : validUnicodeSeparatorCodepoints) {
      String value = withSeparator(codepoint);
      Instant parsed = RegistrationEventValidator.parseCanonicalDateTime(value);
      assertThat(parsed).as("canonical-valid Unicode-separator date-time: %s", describe(value)).isNotNull();
    }
  }

  @Test
  void aLookalikeNonWhitespaceSeparatorStillRejects() {
    // ZERO WIDTH SPACE (U+200B) LOOKS like whitespace but is NOT in the ECMAScript \s domain.
    String value = withSeparator(0x200B);
    assertThat(RegistrationEventValidator.parseCanonicalDateTime(value))
        .as("ZERO WIDTH SPACE is not a canonical separator")
        .isNull();
  }
}
