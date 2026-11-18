package dev.kpssos.platform.learning.domain.progress;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.learning.domain.glk.LearningRuleCanonicalJson;
import dev.kpssos.platform.learning.domain.legacy.W7d1RepoFiles;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 exit gate (WAVE7_EXECUTION_BRIEF §1 C37, §2 T2 item 5, §4 W7-D1, D-W7-29) — the Spring half of {@code
 * prep-concept-progress-v1}: every vector of {@code contracts/conformance/learning.prep-concept-progress.v1.golden.json}
 * (the sign-off fixture of {@code W7-HUM-PREP-CONCEPT-RULE-SIGNOFF}, verified independently by the TS test) yields its
 * golden result or rejection; ≥ 8 result cases; 200 permutations per vector byte-identical; a row is never completed
 * while a fan-in topic is open or untouched.
 */
class PrepConceptProgressRuleGoldenTest {

  private static final String GOLDEN = "contracts/conformance/learning.prep-concept-progress.v1.golden.json";
  private static final PrepConceptProgressRule RULE = new PrepConceptProgressRuleV1();

  private record Input(UUID mappingId, Map<UUID, List<UUID>> fanIn, List<PrepTopicCompletion> topics) {}

  private static Input parse(JsonNode in) {
    Map<UUID, List<UUID>> fanIn = new LinkedHashMap<>();
    in.get("fanIn").fields().forEachRemaining(e -> {
      List<UUID> topics = new ArrayList<>();
      e.getValue().forEach(t -> topics.add(UUID.fromString(t.asText())));
      fanIn.put(UUID.fromString(e.getKey()), topics);
    });
    List<PrepTopicCompletion> topics = new ArrayList<>();
    for (JsonNode t : in.get("topics")) {
      topics.add(new PrepTopicCompletion(UUID.fromString(t.get("curriculumTopicId").asText()), t.get("isCompleted").asBoolean()));
    }
    return new Input(UUID.fromString(in.get("mappingId").asText()), fanIn, topics);
  }

  private static String run(Input in) {
    try {
      return LearningRuleCanonicalJson.canonical(LearningRuleCanonicalJson.prepResult(RULE.apply(in.mappingId(), in.fanIn(), in.topics())));
    } catch (PrepConceptProgressRuleV1.InputRejected e) {
      return LearningRuleCanonicalJson.canonical(LearningRuleCanonicalJson.rejected(e.rejection().name()));
    }
  }

  private static Input permute(Input in, Random random) {
    List<UUID> concepts = new ArrayList<>(in.fanIn().keySet());
    Collections.shuffle(concepts, random);
    Map<UUID, List<UUID>> fanIn = new LinkedHashMap<>();
    for (UUID c : concepts) {
      List<UUID> topics = new ArrayList<>(in.fanIn().get(c));
      Collections.shuffle(topics, random);
      fanIn.put(c, topics);
    }
    List<PrepTopicCompletion> topics = new ArrayList<>(in.topics());
    Collections.shuffle(topics, random);
    return new Input(in.mappingId(), fanIn, topics);
  }

  @Test
  void every_golden_vector_yields_its_result_or_rejection() {
    JsonNode golden = W7d1RepoFiles.readJson(GOLDEN);
    assertThat(golden.get("ruleId").asText()).isEqualTo(PrepConceptProgressRuleV1.RULE_ID).isEqualTo(RULE.ruleId());
    assertThat(golden.get("status").asText()).contains("W7-HUM-PREP-CONCEPT-RULE-SIGNOFF");
    List<String> mismatches = new ArrayList<>();
    int results = 0;
    Set<String> ids = new HashSet<>();
    for (JsonNode c : golden.get("cases")) {
      ids.add(c.get("id").asText());
      String expected = LearningRuleCanonicalJson.canonical(c.get("expected"));
      String actual = run(parse(c.get("input")));
      if (!expected.equals(actual)) mismatches.add(c.get("id").asText() + ": expected " + expected + " got " + actual);
      if (!c.get("expected").has("rejected")) results++;
    }
    assertThat(mismatches).isEmpty();
    assertThat(results).as("result cases").isGreaterThanOrEqualTo(8);
    assertThat(ids)
        .contains(
            "one_to_one_completed",
            "one_to_one_not_completed",
            "one_to_many_completed",
            "many_to_one_all_completed",
            "many_to_one_one_not_completed",
            "many_to_one_untouched_topic",
            "no_touched_topic_absent",
            "mixed_permuted_input",
            "mixed_sign_id_order");
  }

  @Test
  void two_hundred_permutations_of_every_vector_are_byte_identical() {
    JsonNode golden = W7d1RepoFiles.readJson(GOLDEN);
    Random random = new Random(0x9c9L);
    for (JsonNode c : golden.get("cases")) {
      Input in = parse(c.get("input"));
      String reference = run(in);
      for (int i = 0; i < 200; i++) {
        assertThat(run(permute(in, random))).as(c.get("id").asText() + " permutation " + i).isEqualTo(reference);
      }
    }
  }

  @Test
  void never_overstates_progress_and_never_fabricates_a_row() {
    Random random = new Random(0x5e7L);
    UUID mapping = UUID.fromString("a1000000-0000-4000-8000-000000000001");
    for (int i = 0; i < 500; i++) {
      Map<UUID, List<UUID>> fanIn = new LinkedHashMap<>();
      int conceptCount = 1 + random.nextInt(4);
      for (int c = 0; c < conceptCount; c++) {
        Set<UUID> topics = new HashSet<>();
        int size = 1 + random.nextInt(4);
        while (topics.size() < size) topics.add(topic(random.nextInt(8)));
        fanIn.put(UUID.fromString(String.format("c0000000-0000-4000-8000-%012d", c)), new ArrayList<>(topics));
      }
      List<PrepTopicCompletion> topics = new ArrayList<>();
      Map<UUID, Boolean> done = new HashMap<>();
      for (int t = 0; t < 8; t++) {
        if (random.nextDouble() < 0.6) {
          boolean completed = random.nextDouble() < 0.6;
          topics.add(new PrepTopicCompletion(topic(t), completed));
          done.put(topic(t), completed);
        }
      }
      List<PrepConceptProgressRow> rows = RULE.apply(mapping, fanIn, topics);
      for (Map.Entry<UUID, List<UUID>> e : fanIn.entrySet()) {
        PrepConceptProgressRow row = rows.stream().filter(r -> r.conceptId().equals(e.getKey())).findFirst().orElse(null);
        boolean touched = e.getValue().stream().anyMatch(done::containsKey);
        assertThat(row != null).isEqualTo(touched);
        if (row != null) {
          assertThat(row.isCompleted()).isEqualTo(e.getValue().stream().allMatch(t -> Boolean.TRUE.equals(done.get(t))));
          assertThat(row.contributingTopicIds()).containsExactlyInAnyOrderElementsOf(e.getValue());
        }
      }
    }
  }

  private static UUID topic(int n) {
    return UUID.fromString(String.format("70000000-0000-4000-8000-%012d", n));
  }
}
