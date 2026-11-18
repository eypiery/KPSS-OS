package dev.kpssos.platform.learning.domain.glk;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.learning.domain.legacy.W7d1RepoFiles;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 exit gate (WAVE7_EXECUTION_BRIEF §2 T2 item 3, T11, §4 W7-D1, D-W7-10) — the Spring half of {@code
 * glk-baseline-v1}: every vector of {@code contracts/conformance/learning.glk-baseline.v1.golden.json} (verified
 * independently by the TS {@code learning-glk-baseline.test.ts}) yields its golden result or rejection as canonical JSON;
 * ≥ 12 result cases with contributor lists; 200 input permutations per vector byte-identical; the N:1 score stays within
 * [min, max]; the outcome vocabulary is the TS one.
 */
class GlkBaselineRuleGoldenTest {

  private static final String GOLDEN = "contracts/conformance/learning.glk-baseline.v1.golden.json";
  private static final GlkBaselineRule RULE = new GlkBaselineRuleV1();

  private record Input(UUID mappingId, UUID curriculumVersionId, Map<UUID, List<UUID>> fanIn, List<GlkTopicInput> topics) {}

  private static Input parse(JsonNode in) {
    Map<UUID, List<UUID>> fanIn = new LinkedHashMap<>();
    in.get("fanIn").fields().forEachRemaining(e -> {
      List<UUID> topics = new ArrayList<>();
      e.getValue().forEach(t -> topics.add(UUID.fromString(t.asText())));
      fanIn.put(UUID.fromString(e.getKey()), topics);
    });
    List<GlkTopicInput> topics = new ArrayList<>();
    for (JsonNode t : in.get("topics")) {
      List<UUID> concepts = new ArrayList<>();
      t.get("conceptIds").forEach(c -> concepts.add(UUID.fromString(c.asText())));
      topics.add(
          new GlkTopicInput(
              t.get("legacyTopicKey").asText(),
              t.get("curriculumTopicId").isNull() ? null : UUID.fromString(t.get("curriculumTopicId").asText()),
              GlkTopicOutcome.valueOf(t.get("outcome").asText()),
              concepts,
              t.get("masteryScore").asInt(),
              t.get("masteryComputed").asBoolean()));
    }
    return new Input(
        UUID.fromString(in.get("mappingId").asText()), UUID.fromString(in.get("curriculumVersionId").asText()), fanIn, topics);
  }

  private static String run(Input in) {
    try {
      return LearningRuleCanonicalJson.canonical(
          LearningRuleCanonicalJson.glkResult(RULE.apply(in.mappingId(), in.curriculumVersionId(), in.fanIn(), in.topics())));
    } catch (GlkBaselineRuleV1.InputRejected e) {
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
    List<GlkTopicInput> topics = new ArrayList<>();
    for (GlkTopicInput t : in.topics()) {
      List<UUID> ids = new ArrayList<>(t.conceptIds());
      Collections.shuffle(ids, random);
      topics.add(new GlkTopicInput(t.legacyTopicKey(), t.curriculumTopicId(), t.outcome(), ids, t.masteryScore(), t.masteryComputed()));
    }
    Collections.shuffle(topics, random);
    return new Input(in.mappingId(), in.curriculumVersionId(), fanIn, topics);
  }

  @Test
  void every_golden_vector_yields_its_result_or_rejection() {
    JsonNode golden = W7d1RepoFiles.readJson(GOLDEN);
    assertThat(golden.get("ruleId").asText()).isEqualTo(GlkBaselineRuleV1.RULE_ID).isEqualTo(RULE.ruleId());
    assertThat(golden.get("status").asText()).contains("W7-HUM-GLK-RULE-SIGNOFF");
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
    assertThat(results).as("result cases").isGreaterThanOrEqualTo(12);
    assertThat(ids)
        .contains(
            "one_to_one_computed",
            "one_to_one_uncomputed",
            "one_to_one_computed_zero",
            "many_to_one_one_uncomputed",
            "one_to_many",
            "non_canonical_legacy_uuid_key",
            "mixed_sign_id_order",
            "rejected_duplicate_curriculum_topic");
    for (GlkTopicOutcome o : GlkTopicOutcome.values()) {
      if (o != GlkTopicOutcome.MAPPED) assertThat(ids).contains("unmapped_" + o.name().toLowerCase(Locale.ROOT));
    }
  }

  @Test
  void the_contributor_lists_are_the_briefs() {
    JsonNode golden = W7d1RepoFiles.readJson(GOLDEN);
    Map<String, JsonNode> byId = new LinkedHashMap<>();
    golden.get("cases").forEach(c -> byId.put(c.get("id").asText(), c));
    Input one = parse(byId.get("one_to_one_computed").get("input"));
    GlkBaselineResult oneToOne = RULE.apply(one.mappingId(), one.curriculumVersionId(), one.fanIn(), one.topics());
    assertThat(oneToOne.rows()).hasSize(1);
    assertThat(oneToOne.rows().get(0).contributors()).singleElement().extracting(GlkContributor::fanOut).isEqualTo(1);

    Input n1 = parse(byId.get("many_to_one_one_uncomputed").get("input"));
    List<GlkContributor> n1c = RULE.apply(n1.mappingId(), n1.curriculumVersionId(), n1.fanIn(), n1.topics()).rows().get(0).contributors();
    assertThat(n1c).extracting(GlkContributor::computed).containsExactly(true, true, false);
    assertThat(n1c.get(2).contributorMasteryScore()).isNull();

    Input oneToMany = parse(byId.get("one_to_many").get("input"));
    GlkBaselineResult r = RULE.apply(oneToMany.mappingId(), oneToMany.curriculumVersionId(), oneToMany.fanIn(), oneToMany.topics());
    assertThat(r.rows()).hasSize(2);
    for (GlkBaselineRow row : r.rows()) {
      assertThat(row.contributors()).singleElement().extracting(GlkContributor::fanOut).isEqualTo(2);
      assertThat(row.origin()).isEqualTo("MIGRATION_BASELINE");
      assertThat(row.provenance()).isEqualTo("imported_aggregate");
      assertThat(row.confidence()).isEqualTo("migration_estimate");
      assertThat(row.ruleId()).isEqualTo("glk-baseline-v1");
    }

    // a non-canonical (Core UUID) legacy key on a 1:1 concept: exactly one contributor, fanOut 1, the score carried
    Input nc = parse(byId.get("non_canonical_legacy_uuid_key").get("input"));
    GlkBaselineRow ncRow = RULE.apply(nc.mappingId(), nc.curriculumVersionId(), nc.fanIn(), nc.topics()).rows().get(0);
    assertThat(ncRow.contributors()).singleElement().satisfies(c -> {
      assertThat(c.fanOut()).isEqualTo(1);
      assertThat(c.contributorMasteryScore()).isEqualTo(ncRow.masteryScore());
    });

    // one contributor per fan-in topic, never one per legacy row (W7-K counts the fan-in)
    for (Map.Entry<String, JsonNode> e : byId.entrySet()) {
      if (e.getValue().get("expected").has("rejected")) continue;
      Input in = parse(e.getValue().get("input"));
      for (GlkBaselineRow row : RULE.apply(in.mappingId(), in.curriculumVersionId(), in.fanIn(), in.topics()).rows()) {
        assertThat(row.contributors().stream().map(GlkContributor::curriculumTopicId).distinct().count())
            .as(e.getKey())
            .isEqualTo(row.contributors().size());
      }
    }
  }

  @Test
  void two_legacy_rows_on_one_curriculum_topic_fail_closed() {
    UUID concept = UUID.fromString("c0000000-0000-4000-8000-000000000001");
    UUID topic = UUID.fromString("70000000-0000-4000-8000-000000000001");
    List<GlkTopicInput> rows =
        List.of(
            new GlkTopicInput("sozcukte-anlam", topic, GlkTopicOutcome.MAPPED, List.of(concept), 70, true),
            new GlkTopicInput("3f2a9c4e-1b7d-4e8a-9c3f-5d6e7f8a9b0c", topic, GlkTopicOutcome.MAPPED, List.of(concept), 81, false));
    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> RULE.apply(UUID.randomUUID(), UUID.randomUUID(), Map.of(concept, List.of(topic)), rows))
        .isInstanceOfSatisfying(
            GlkBaselineRuleV1.InputRejected.class,
            e -> assertThat(e.rejection()).isEqualTo(GlkBaselineRuleV1.Rejection.DUPLICATE_CURRICULUM_TOPIC));
  }

  @Test
  void the_id_order_is_lowercase_uuid_text_not_uuid_compare_to() {
    UUID low = UUID.fromString("0c000000-0000-4000-8000-000000000001");
    UUID high = UUID.fromString("fc000000-0000-4000-8000-000000000001");
    assertThat(high.compareTo(low)).as("signed-long order puts fc... first").isNegative();
    assertThat(ConceptFanInMap.ID_ORDER.compare(low, high)).as("text / PostgreSQL uuid order puts 0c... first").isNegative();
    List<UUID> ids = new ArrayList<>(List.of(high, UUID.fromString("80000000-0000-4000-8000-000000000001"), low,
        UUID.fromString("7fffffff-ffff-4fff-bfff-ffffffffffff")));
    ids.sort(ConceptFanInMap.ID_ORDER);
    assertThat(ids).extracting(UUID::toString).isSorted();
  }

  @Test
  void two_hundred_permutations_of_every_vector_are_byte_identical() {
    JsonNode golden = W7d1RepoFiles.readJson(GOLDEN);
    Random random = new Random(0x7d1L);
    for (JsonNode c : golden.get("cases")) {
      Input in = parse(c.get("input"));
      String reference = run(in);
      for (int i = 0; i < 200; i++) {
        assertThat(run(permute(in, random))).as(c.get("id").asText() + " permutation " + i).isEqualTo(reference);
      }
    }
  }

  @Test
  void many_to_one_scores_stay_within_min_and_max_of_the_computed_contributors() {
    Random random = new Random(0x61cL);
    UUID concept = UUID.fromString("c0000000-0000-4000-8000-000000000001");
    UUID mapping = UUID.fromString("a1000000-0000-4000-8000-000000000001");
    UUID version = UUID.fromString("b1000000-0000-4000-8000-000000000001");
    for (int i = 0; i < 500; i++) {
      int size = 1 + random.nextInt(6);
      List<UUID> fan = new ArrayList<>();
      List<GlkTopicInput> topics = new ArrayList<>();
      int min = Integer.MAX_VALUE;
      int max = Integer.MIN_VALUE;
      for (int t = 0; t < size; t++) {
        UUID topic = UUID.fromString(String.format("70000000-0000-4000-8000-%012d", t));
        fan.add(topic);
        int score = random.nextInt(201) - 50;
        boolean computed = t == 0 || random.nextDouble() < 0.7;
        if (computed) {
          min = Math.min(min, score);
          max = Math.max(max, score);
        }
        topics.add(new GlkTopicInput("k" + t, topic, GlkTopicOutcome.MAPPED, List.of(concept), score, computed));
      }
      GlkBaselineResult r = RULE.apply(mapping, version, Map.of(concept, fan), topics);
      assertThat(r.rows()).hasSize(1);
      assertThat(r.rows().get(0).masteryScore()).isBetween(min, max);
      assertThat(r.rows().get(0).contributors()).hasSize(size);
    }
  }

  @Test
  void the_outcome_vocabulary_is_the_ts_mirrors() {
    String ts = W7d1RepoFiles.readText("packages/contracts/src/learning-glk-baseline.ts");
    Matcher block = Pattern.compile("LEARNING_CONCEPT_RESOLUTION_OUTCOMES = \\[([^\\]]*)\\]").matcher(ts);
    assertThat(block.find()).isTrue();
    List<String> names = new ArrayList<>();
    Matcher name = Pattern.compile("\"([A-Z_]+)\"").matcher(block.group(1));
    while (name.find()) names.add(name.group(1));
    List<String> java = new ArrayList<>();
    for (GlkTopicOutcome o : GlkTopicOutcome.values()) java.add(o.name());
    assertThat(names).isEqualTo(java);
  }
}
