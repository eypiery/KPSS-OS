package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryModel.MasteryComponents;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryModel.MasteryResult;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 exit gate (WAVE7_EXECUTION_BRIEF §2 T10, §4 W7-D1) — {@link LegacyMasteryModel} against the frozen W0 fixture
 * {@code src/test/migration/fixtures/mastery.fixture.json}, read IN PLACE: 15/15 scores and components, including the
 * {@code .5} cases JS {@code Math.round} rounds up.
 */
class LegacyMasteryFixtureParityTest {

  private static final JsonNode FIXTURE = W7d1RepoFiles.readJson("src/test/migration/fixtures/mastery.fixture.json");

  @Test
  void every_one_of_the_15_w0_cases_matches_score_and_components() {
    List<String> mismatches = new ArrayList<>();
    int checked = 0;
    int halfCases = 0;
    for (JsonNode c : FIXTURE.get("cases")) {
      JsonNode in = c.get("input");
      Double exam = in.get("examNormPerf").isNull() ? null : in.get("examNormPerf").asDouble();
      MasteryResult r =
          LegacyMasteryModel.calculate(in.get("last50AccuracyPct").asDouble(), in.get("srLevelScore").asDouble(), exam);
      JsonNode exp = c.get("expected");
      JsonNode ec = exp.get("components");
      MasteryComponents comp = r.components();
      boolean ok =
          r.score() == exp.get("score").asLong()
              && comp.accuracy() == ec.get("accuracy").asDouble()
              && comp.srLevel() == ec.get("srLevel").asDouble()
              && (ec.get("exam").isNull() ? comp.exam() == null : comp.exam() != null && comp.exam() == ec.get("exam").asDouble())
              && comp.weights().ws() == ec.get("weights").get("ws").asDouble()
              && comp.weights().wr() == ec.get("weights").get("wr").asDouble()
              && comp.weights().wd() == ec.get("weights").get("wd").asDouble();
      if (!ok) mismatches.add(c.get("id").asText() + ": " + r);
      double raw = comp.weights().ws() * comp.accuracy() + comp.weights().wr() * comp.srLevel()
          + comp.weights().wd() * (comp.exam() == null ? 0 : comp.exam());
      if (raw - Math.floor(raw) == 0.5) halfCases++;
      checked++;
    }
    assertThat(mismatches).as("W0 mastery fixture mismatches").isEmpty();
    assertThat(checked).isEqualTo(15).isEqualTo(FIXTURE.get("meta").get("totalCases").asInt());
    assertThat(halfCases).as("the fixture holds exact .5 raw scores (half-up pinned)").isGreaterThanOrEqualTo(1);
  }
}
