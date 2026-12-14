package dev.kpssos.platform.assessment.domain.scoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.assessment.domain.W9dFixtures;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/**
 * W9-D {@code ScoringRuleV1Test} (WAVE9 §4 W9-D, DEV_READY(9) item 4): the Assessment net rule equals BOTH legacy formula
 * copies on every frozen W9-L net fixture, as a scale-2 string, and a planted divisor of 3 does not.
 */
class ScoringRuleV1Test {

  @Test
  void everyFrozenNetFixtureEqualsTheRuleAsAScaleTwoString() {
    JsonNode fixtures = W9dFixtures.read(W9dFixtures.NET_FIXTURES);
    assertThat(fixtures.path("format").asText()).isEqualTo("kpss-w9-net-fixtures/v1");
    assertThat(fixtures.path("scale").intValue()).isEqualTo(2);
    JsonNode cases = fixtures.path("cases");
    assertThat(cases.size()).as("frozen net fixtures present").isGreaterThan(10);

    ScoringRule rule = W9dFixtures.KPSS_V1_RULE;
    for (JsonNode c : cases) {
      int correct = c.path("correct").intValue();
      int wrong = c.path("wrong").intValue();
      int blank = c.path("blank").intValue();
      BigDecimal net = rule.net(correct, wrong, blank);
      assertThat(net.scale()).isEqualTo(2);
      assertThat(net.toPlainString()).as("net(%d, %d, %d)", correct, wrong, blank).isEqualTo(c.path("net").asText());
    }
  }

  @Test
  void aPlantedDivisorOfThreeDoesNotReproduceTheFixtures() {
    ScoringRule planted = ScoringRule.netWrongPenalty(3, 2);
    int mismatches = 0;
    for (JsonNode c : W9dFixtures.read(W9dFixtures.NET_FIXTURES).path("cases")) {
      String expected = c.path("net").asText();
      try {
        if (!planted.net(c.path("correct").intValue(), c.path("wrong").intValue()).toPlainString().equals(expected)) mismatches++;
      } catch (ArithmeticException notExact) {
        mismatches++;
      }
    }
    assertThat(mismatches).as("wrong/3 must not pass the legacy fixtures").isPositive();
  }

  @Test
  void aBlankNeverChangesTheNetAndQuarterStepsAreExact() {
    ScoringRule rule = W9dFixtures.KPSS_V1_RULE;
    assertThat(rule.net(10, 3, 0)).isEqualTo(rule.net(10, 3, 50)).isEqualByComparingTo("9.25");
    assertThat(rule.net(0, 1).toPlainString()).isEqualTo("-0.25");
    assertThat(rule.net(0, 0).toPlainString()).isEqualTo("0.00");
    assertThat(rule.net(1, 4).toPlainString()).isEqualTo("0.00");
  }

  @Test
  void aNonExactDivisorIsRefusedNeverRounded() {
    assertThatThrownBy(() -> ScoringRule.netWrongPenalty(3, 2).net(0, 1)).isInstanceOf(ArithmeticException.class).hasMessageContaining("not exact");
    assertThat(ScoringRule.netWrongPenalty(3, 2).net(5, 3).toPlainString()).isEqualTo("4.00");
  }

  @Test
  void invalidRulesAndCountsAreRefused() {
    assertThatThrownBy(() -> ScoringRule.netWrongPenalty(0, 2)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ScoringRule.netWrongPenalty(4, 3)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> W9dFixtures.KPSS_V1_RULE.net(-1, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> W9dFixtures.KPSS_V1_RULE.net(0, 0, -1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> W9dFixtures.KPSS_V1_RULE.net(1000, 0)).isInstanceOf(ArithmeticException.class).hasMessageContaining("NUMERIC");
    assertThat(W9dFixtures.KPSS_V1_RULE.net(999, 0).toPlainString()).isEqualTo("999.00");
  }
}
