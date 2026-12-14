package dev.kpssos.platform.planner.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.planner.domain.W8dRepoFiles;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

/**
 * W8-D — the carry, rest-day and capacity ports agree with EVERY case of the W8-Q differential corpus (outputs of the
 * real TypeScript functions {@code decideTaskCarry}, {@code shouldMoveForRestDay}, {@code remainingDayTaskCapacity},
 * {@code exceedsDayTaskLimit}). The {@code getProgramSlice} cases are checked by {@code ProgramSliceV1Test}.
 */
class LegacyCorpusTest {

  private static final JsonNode CORPUS = W8dRepoFiles.readClasspathJson(W8dRepoFiles.CORPUS_RESOURCE);

  @Test
  void the_corpus_is_complete_for_its_domains() {
    JsonNode d = CORPUS.get("domains");
    int product = d.get("status").size() * d.get("type").size() * d.get("carryCount").size()
        * d.get("targetQuestions").size() * d.get("completedQuestions").size();
    assertThat(CORPUS.at("/counts/decideTaskCarry").asInt()).isEqualTo(product).isEqualTo(1536);
    assertThat(CORPUS.get("dayTaskLimit").asInt()).isEqualTo(LegacyDayCapacity.DAY_TASK_LIMIT);
    Map<String, Integer> counted = new TreeMap<>();
    for (JsonNode c : CORPUS.get("cases")) {
      counted.merge(c.get("fn").asText(), 1, Integer::sum);
    }
    Map<String, Integer> declared = new TreeMap<>();
    CORPUS.get("counts").fields().forEachRemaining(e -> declared.put(e.getKey(), e.getValue().asInt()));
    assertThat(counted).isEqualTo(declared);
    assertThat(CORPUS.get("count").asInt()).isEqualTo(1846).isEqualTo(CORPUS.get("cases").size());
  }

  @Test
  void decide_task_carry_every_case_exact() {
    List<String> mismatches = new ArrayList<>();
    int n = 0;
    for (JsonNode c : CORPUS.get("cases")) {
      if (!"decideTaskCarry".equals(c.get("fn").asText())) {
        continue;
      }
      JsonNode a = c.get("args");
      LegacyCarryDecision.CarryDecision d = LegacyCarryDecision.decide(
          a.get("status").textValue(),
          a.get("type").textValue(),
          a.get("carryCount").intValue(),
          a.get("targetQuestions").isNull() ? null : a.get("targetQuestions").intValue(),
          a.get("completedQuestions").longValue());
      JsonNode e = c.get("expected");
      boolean ok = d.action().equals(e.get("action").textValue());
      if (d instanceof LegacyCarryDecision.Carry carry) {
        ok &= e.has("targetQuestions")
            && (e.get("targetQuestions").isNull()
                ? carry.targetQuestions() == null
                : carry.targetQuestions() != null && carry.targetQuestions() == e.get("targetQuestions").intValue());
        ok &= e.size() == 2;
      } else {
        ok &= e.size() == 1;
      }
      if (!ok) {
        mismatches.add(a + " -> " + d + " expected " + e);
      }
      n++;
    }
    assertThat(mismatches).isEmpty();
    assertThat(n).isEqualTo(1536);
  }

  @Test
  void should_move_for_rest_day_every_case_exact() {
    int n = 0;
    for (JsonNode c : CORPUS.get("cases")) {
      if ("shouldMoveForRestDay".equals(c.get("fn").asText())) {
        assertThat(LegacyCarryDecision.shouldMoveForRestDay(c.at("/args/status").textValue()))
            .as(c.toString()).isEqualTo(c.get("expected").booleanValue());
        n++;
      }
    }
    assertThat(n).isEqualTo(4);
    // Open legacy strings: only the exact "bekliyor" moves.
    assertThat(LegacyCarryDecision.shouldMoveForRestDay("Bekliyor")).isFalse();
    assertThat(LegacyCarryDecision.shouldMoveForRestDay("legacy_status")).isFalse();
  }

  @Test
  void capacity_functions_every_case_exact() {
    int remaining = 0;
    int exceeds = 0;
    for (JsonNode c : CORPUS.get("cases")) {
      switch (c.get("fn").asText()) {
        case "remainingDayTaskCapacity" -> {
          assertThat(LegacyDayCapacity.remaining(c.at("/args/currentTaskCount").intValue()))
              .as(c.toString()).isEqualTo(c.get("expected").intValue());
          remaining++;
        }
        case "exceedsDayTaskLimit" -> {
          assertThat(LegacyDayCapacity.exceeds(c.at("/args/taskCount").intValue()))
              .as(c.toString()).isEqualTo(c.get("expected").booleanValue());
          exceeds++;
        }
        default -> { }
      }
    }
    assertThat(remaining).isEqualTo(102);
    assertThat(exceeds).isEqualTo(102);
  }

  @Test
  void open_legacy_values_follow_the_ts_comparisons() {
    // An unknown legacy status is neither tamamlandi nor iptal, so it carries like bekliyor.
    assertThat(LegacyCarryDecision.decide("legacy_status", "konu_calisma", 0, null, 0).action()).isEqualTo("carry");
    // An unknown legacy type never uses the question remainder.
    assertThat(LegacyCarryDecision.decide("bekliyor", "legacy_type", 1, 40, 41))
        .isEqualTo(new LegacyCarryDecision.Carry(40));
    // Negative legacy counts (no lower CHECK) carry; a huge completed total never overflows.
    assertThat(LegacyCarryDecision.decide("bekliyor", "soru_cozumu", -3, 5, Long.MAX_VALUE).action()).isEqualTo("no_carry");
    assertThat(LegacyCarryDecision.decide("bekliyor", "soru_cozumu", 0, 5, -10))
        .isEqualTo(new LegacyCarryDecision.Carry(15));
  }
}
