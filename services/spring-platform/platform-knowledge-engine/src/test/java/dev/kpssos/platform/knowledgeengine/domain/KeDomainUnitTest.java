package dev.kpssos.platform.knowledgeengine.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.RecordedNotEvaluated;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.RecordedValidationRun;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.RecordedViolation;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.ReviewVerdict;
import dev.kpssos.platform.knowledgeengine.domain.SemverDecision.ChangeType;
import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaNumberFormat;
import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * Readable spot checks of the W5-B domain port. The exhaustive proof is {@link
 * KeDomainDifferentialParityTest}; these pin the behaviours most likely to regress silently in a
 * "Java-idiomatic" refactor (ES whitespace, ES number layout, Turkish casing, the /iu word
 * boundary, JavaScript {@code $}). Characters are built from explicit codepoints.
 */
class KeDomainUnitTest {

  private static String cp(int... codepoints) {
    return new String(codepoints, 0, codepoints.length);
  }

  @Test
  void ecmaWhitespaceIsNotJavaWhitespace() {
    assertThat(EcmaWhitespace.isWhitespace(0x00A0)).as("NBSP is ES whitespace").isTrue();
    assertThat(EcmaWhitespace.isWhitespace(0xFEFF)).as("BOM is ES whitespace").isTrue();
    assertThat(EcmaWhitespace.isWhitespace(0x001C)).as("U+001C is Java whitespace, not ES").isFalse();
    assertThat(EcmaWhitespace.isWhitespace(0x0085)).as("NEL is not ES whitespace").isFalse();
    assertThat(EcmaWhitespace.isWhitespace(0x200B)).as("ZWSP is not ES whitespace").isFalse();
    assertThat(EcmaWhitespace.trim(cp(0x3000) + "a" + cp(0x00A0))).isEqualTo("a");
    assertThat(EcmaWhitespace.split(" a  b ")).containsExactly("", "a", "b", "");
    assertThat(EcmaWhitespace.split("")).containsExactly("");
  }

  @Test
  void ecmaNumberFormatFollowsNumberToString() {
    assertThat(EcmaNumberFormat.format(100)).isEqualTo("100");
    assertThat(EcmaNumberFormat.format(1e21)).isEqualTo("1e+21");
    assertThat(EcmaNumberFormat.format(1e23)).isEqualTo("1e+23");
    assertThat(EcmaNumberFormat.format(123456789012345680000d)).isEqualTo("123456789012345680000");
    assertThat(EcmaNumberFormat.format(1e-7)).isEqualTo("1e-7");
    assertThat(EcmaNumberFormat.format(0.000001)).isEqualTo("0.000001");
    assertThat(EcmaNumberFormat.format(Double.MIN_VALUE)).isEqualTo("5e-324");
    assertThat(EcmaNumberFormat.format(0.1 + 0.2)).isEqualTo("0.30000000000000004");
    assertThat(EcmaNumberFormat.format(-0.0)).isEqualTo("0");
    assertThat(EcmaNumberFormat.format(Double.POSITIVE_INFINITY)).isEqualTo("Infinity");
  }

  @Test
  void semverReproducesTheJavaScriptNumberAndAnchorQuirks() {
    assertThat(SemverDecision.nextVersion("01.02.003", ChangeType.FORMATTING)).isEqualTo("1.2.4");
    assertThat(SemverDecision.nextVersion("9007199254740993.0.0", ChangeType.MEANING_BREAKING)).isEqualTo("9007199254740992.0.0");
    assertThat(SemverDecision.nextVersion("1" + "0".repeat(23) + ".0.0", ChangeType.FORMATTING)).isEqualTo("1e+23.0.1");
    assertThat(SemverDecision.nextVersion(" 1.2.3\n", ChangeType.MEANING_PRESERVING_ADDITION)).isEqualTo("1.3.0");
    assertThatThrownBy(() -> SemverDecision.classifyVersionBump("1.2.3\n", "1.2.3")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> SemverDecision.nextVersion(cp(0x0661) + ".2.3", ChangeType.FORMATTING))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(SemverDecision.classifyVersionBump("9007199254740992.0.0", "9007199254740993.0.0")).isEqualTo(SemverDecision.SemverBump.NONE);
  }

  @Test
  void turkishCasingDrivesBloomAndDensity() {
    assertThat(BloomVerb.classify("TANIMLAR")).isEqualTo(new BloomVerb.Classification.Allowed(BloomVerb.Level.HATIRLAMA));
    assertThat(BloomVerb.isBanned("B" + cp(0x0130) + "L" + cp(0x0130) + "R")).isTrue();
    assertThat(BloomVerb.isBanned("BILIR")).as("dotless: bılır").isFalse();
    assertThat(Density.containsMetaLearningPromise("bunu g" + cp(0x00F6) + "recek" + cp(0x017F) + "iniz"))
        .as("long s folds to s under /iu")
        .isTrue();
    assertThat(Density.containsMetaLearningPromise("bunu " + cp(0x00F6, 0x011F) + "renece" + cp(0x011F) + "iz" + cp(0x0131)))
        .as("dotless i is not a word character, so \\b holds")
        .isTrue();
    assertThat(Density.containsMetaLearningPromise("ele alacak" + cp(0x017F))).as("long s IS a /iu word character").isFalse();
  }

  @Test
  void reviewGatesFailClosed() {
    String ref = "block:5b3c1f0e-0000-4000-8000-000000000001";
    var clean = Optional.of(new RecordedValidationRun(List.of(), List.of()));
    var approved = List.of(new ReviewVerdict("1.0.0", "approve"));
    assertThat(ReviewGates.exitForVersion(ref, "1.0.0", clean, approved).failedCriteria()).containsExactly("EX-2", "EX-3", "EX-6");
    assertThat(ReviewGates.exitForVersion(ref, "1.0.0", Optional.empty(), List.of()).failedCriteria())
        .containsExactly("EX-1", "EX-2", "EX-3", "EX-4", "EX-5", "EX-6", "EX-7");
    var editorial = Optional.of(new RecordedValidationRun(List.of(new RecordedViolation("VAL-7034", "warning")), List.of(new RecordedNotEvaluated("L3_SEMANTIC"))));
    assertThat(ReviewGates.exitForVersion(ref, "1.0.0", editorial, approved).failedCriteria())
        .containsExactly("EX-1", "EX-2", "EX-3", "EX-4", "EX-6", "EX-7");
    assertThat(ReviewGates.entry("concept:x", 1, 1).failedCriteria()).containsExactly("EN-1", "EN-2", "EN-5", "EN-6", "EN-7", "EN-3");
    assertThatThrownBy(() -> ReviewGates.entry("block:" + cp(0x2028), 1, 1)).isInstanceOf(IllegalArgumentException.class);
    assertThat(FourEyes.decide(ref, "u-1", "u-1")).isEqualTo(FourEyes.Decision.REVIEWER_IS_AUTHOR);
    assertThat(FourEyes.decide("concept:x", "u-2", "u-1")).isEqualTo(FourEyes.Decision.AUTHOR_UNKNOWN);
    assertThat(FourEyes.decide(ref, "u-2", "u-1")).isEqualTo(FourEyes.Decision.ACCEPTED);
  }
}
