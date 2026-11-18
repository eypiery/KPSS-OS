package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.learning.domain.legacy.LegacySrLadder.SrTransition;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 exit gate (WAVE7_EXECUTION_BRIEF §2 T10, §4 W7-D1) — {@link LegacySrLadder} against the frozen W0 fixture
 * {@code src/test/migration/fixtures/sr.fixture.json}, read IN PLACE (not copied): 20 transitions + 8 level scores = 28/28.
 * The same 28 cases bind progress-api's {@code sr-ladder.ts} in {@code PA/__tests__/legacy-formula-fixture-parity.test.ts}.
 */
class LegacySrLadderFixtureParityTest {

  private static final JsonNode FIXTURE = W7d1RepoFiles.readJson("src/test/migration/fixtures/sr.fixture.json");

  @Test
  void every_one_of_the_28_w0_cases_matches() {
    List<String> mismatches = new ArrayList<>();
    int checked = 0;
    for (JsonNode c : FIXTURE.get("transitions")) {
      JsonNode in = c.get("input");
      JsonNode exp = c.get("expected");
      SrTransition actual =
          LegacySrLadder.transition(in.get("currentStep").asInt(), in.get("today").asText(), in.get("result").asText());
      SrTransition expected =
          new SrTransition(
              exp.get("stepAfter").asInt(),
              exp.get("nextReviewDate").asText(),
              exp.get("statusAfter").asText(),
              exp.get("lapseCountDelta").asInt());
      if (!actual.equals(expected)) mismatches.add(c.get("id").asText() + ": " + actual + " != " + expected);
      checked++;
    }
    for (JsonNode c : FIXTURE.get("scoring")) {
      JsonNode in = c.get("input");
      int actual = LegacySrLadder.levelScore(in.get("step").asInt(), in.get("status").asText());
      int expected = c.get("expected").get("levelScore").asInt();
      if (actual != expected) mismatches.add(c.get("id").asText() + ": " + actual + " != " + expected);
      checked++;
    }
    assertThat(mismatches).as("W0 SR fixture mismatches").isEmpty();
    assertThat(checked).isEqualTo(28).isEqualTo(FIXTURE.get("meta").get("totalCases").asInt());
  }
}
