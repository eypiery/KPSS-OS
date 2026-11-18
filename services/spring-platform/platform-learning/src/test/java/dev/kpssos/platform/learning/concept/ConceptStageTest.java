package dev.kpssos.platform.learning.concept;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.learning.backfill.W7eFakePorts;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FixtureConceptPort;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.MappingState;
import dev.kpssos.platform.learning.concept.ConceptStageResult.ConceptOutcome;
import dev.kpssos.platform.learning.concept.ConceptStageResult.Status;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineResult;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.LearningRuleCanonicalJson;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import dev.kpssos.platform.learning.domain.mapping.TopicResolutionOutcome;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.EarliestDueAnchorMergePolicyV1;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.LegacySrItem;
import dev.kpssos.platform.learning.domain.sr.LegacyWrongAnswerTopic;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.domain.sr.SrMergeInput;
import dev.kpssos.platform.learning.domain.sr.SrMergeResult;
import dev.kpssos.platform.learning.domain.sr.SrMergeUnmapped;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-E — {@link ConceptStage} (WAVE7_EXECUTION_BRIEF §4 W7-E {@code ConceptStageTest}, T21): pure; deterministic over
 * input permutations; output identical to W7-D1's GLK / concept-progress goldens and to W7-D2's SR merge (golden inputs
 * replayed through the stage); the untouched-fan-in-topic case; {@code Unavailable} fan-in → zero concept rows.
 */
class ConceptStageTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID USER = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID PREP = UUID.fromString("22222222-2222-4222-8222-222222222222");
  private static final UUID OTHER_VERSION = UUID.fromString("0e000000-0000-4000-8000-0000000000ff");
  private final ConceptStage stage = ConceptStage.v1();

  // ------------------------------------------------------------------------------------------------ readiness gate

  @Test
  void an_unavailable_fan_in_derives_zero_concept_rows() {
    FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
    SyntheticMappingFixture.Topic t = port.fixture.topics().get(0);
    for (ResolutionOutcome outcome : List.of(ResolutionOutcome.NOT_READY, ResolutionOutcome.NO_EFFECTIVE_MAPPING)) {
      ConceptStageInput in =
          input(
              List.of(new ConceptStageInput.TopicState(t.topicKey(), true, 80, true)),
              List.of(),
              List.of(),
              Map.of(t.topicKey(), new ConceptResolution(ResolutionOutcome.MAPPED, t.conceptIds(), port.mappingId(), "w7-synthetic-fixture")),
              Map.of(t.topicKey(), resolved(W7eFakePorts.topicId(t.subjectKey(), t.topicKey()))),
              new ConceptFanInResult.Unavailable(outcome),
              Optional.empty());
      ConceptStageResult r = stage.derive(in);
      assertThat(r.status()).isEqualTo(Status.NOT_READY);
      assertThat(r.reason()).isEqualTo(outcome.name());
      assertThat(r.concepts()).isEmpty();
      assertThat(r.derived()).isFalse();
    }
  }

  @Test
  void a_mapped_resolution_of_another_mapping_or_another_version_is_rejected_with_zero_rows() {
    FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
    SyntheticMappingFixture.Topic t = port.fixture.topics().get(0);
    ConceptStageResult mismatch =
        stage.derive(
            input(
                List.of(new ConceptStageInput.TopicState(t.topicKey(), true, 80, true)),
                List.of(),
                List.of(),
                Map.of(t.topicKey(), new ConceptResolution(ResolutionOutcome.MAPPED, t.conceptIds(), UUID.randomUUID(), "x")),
                Map.of(t.topicKey(), resolved(W7eFakePorts.topicId(t.subjectKey(), t.topicKey()))),
                new ConceptFanInResult.Available(port.fanIn()),
                Optional.empty()));
    assertThat(mismatch.status()).isEqualTo(Status.RULE_INPUT_REJECTED);
    assertThat(mismatch.reason()).isEqualTo("MAPPING_MISMATCH");
    assertThat(mismatch.concepts()).isEmpty();

    ConceptStageInput other =
        new ConceptStageInput(
            USER, PREP, OTHER_VERSION, List.of(), List.of(), List.of(), Map.of(), Map.of(),
            new ConceptFanInResult.Available(port.fanIn()), Optional.empty());
    assertThat(stage.derive(other).reason()).isEqualTo("CURRICULUM_VERSION_MISMATCH");
  }

  // ------------------------------------------------------------------------------------------------ the fixture (a)

  @Test
  void untouched_fan_in_topic_keeps_an_n_to_1_concept_not_completed_and_has_no_contributor() {
    FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
    UUID concept = port.manyToOneConcept();
    List<SyntheticMappingFixture.TopicKey> fan = port.fanInOf(concept);
    List<SyntheticMappingFixture.TopicKey> touched = fan.subList(0, fan.size() - 1);
    SyntheticMappingFixture.TopicKey untouched = fan.get(fan.size() - 1);

    ConceptStageResult r = stage.derive(learner(port, touched, true));
    assertThat(r.derived()).isTrue();
    ConceptOutcome o = r.concepts().get(concept);
    PrepConceptProgressRow progress = o.progress().orElseThrow();
    assertThat(progress.isCompleted()).isFalse();
    List<UUID> whole = fan.stream().map(k -> W7eFakePorts.topicId(k.subjectKey(), k.topicKey())).sorted(ConceptStage.ID_ORDER).toList();
    assertThat(progress.contributingTopicIds()).isEqualTo(whole);
    assertThat(progress.contributingTopicIds()).contains(W7eFakePorts.topicId(untouched.subjectKey(), untouched.topicKey()));
    assertThat(progress.ruleId()).isEqualTo("prep-concept-progress-v1");
    GlkBaselineRow glk = o.glk().orElseThrow();
    assertThat(glk.contributors()).extracting(c -> c.legacyTopicKey())
        .containsExactlyElementsOf(touched.stream().map(SyntheticMappingFixture.TopicKey::topicKey).sorted().toList());
    assertThat(glk.contributors()).allSatisfy(c -> assertThat(c.fanOut()).isEqualTo(1));

    // completing the last topic flips the concept to completed
    ConceptStageResult all = stage.derive(learner(port, fan, true));
    assertThat(all.concepts().get(concept).progress().orElseThrow().isCompleted()).isTrue();
  }

  @Test
  void every_fan_in_concept_is_affected_by_default_and_an_affected_subset_restricts_the_output() {
    FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
    UUID concept = port.oneToOneConcept();
    List<SyntheticMappingFixture.TopicKey> fan = port.fanInOf(concept);
    ConceptStageResult all = stage.derive(learner(port, fan, true));
    assertThat(all.concepts().keySet()).containsExactlyElementsOf(port.fanIn().fanIn().keySet());
    assertThat(all.concepts().values().stream().filter(c -> c.glk().isPresent())).hasSize(1);

    ConceptStageInput base = learner(port, fan, true);
    UUID absent = UUID.fromString("ffffffff-0000-4000-8000-000000000001");
    ConceptStageInput subset =
        new ConceptStageInput(base.userId(), base.preparationId(), base.curriculumVersionId(), base.topics(), base.srItems(),
            base.wrongAnswers(), base.resolutions(), base.topicIds(), base.fanIn(), Optional.of(Set.of(concept, absent)));
    ConceptStageResult r = stage.derive(subset);
    assertThat(r.concepts().keySet()).containsExactlyInAnyOrder(concept, absent);
    ConceptOutcome gone = r.concepts().get(absent);
    assertThat(gone.glk()).isEmpty();
    assertThat(gone.srState()).isEmpty();
    assertThat(gone.progress()).isEmpty();
  }

  @Test
  void the_stage_is_deterministic_over_input_permutations() {
    FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
    List<SyntheticMappingFixture.TopicKey> keys = new ArrayList<>(port.fixture.topicsByKey().keySet());
    Collections.sort(keys);
    ConceptStageInput base = learner(port, keys.subList(0, 30), false);
    List<LegacySrItem> items = new ArrayList<>();
    for (int i = 0; i < 30; i++) {
      SyntheticMappingFixture.TopicKey k = keys.get(i);
      items.add(new LegacySrItem(USER, String.format("a0000000-0000-4000-8000-%012d", i), "konu", k.topicKey(), null,
          List.of(1, 3, 7, 14, 30).get(i % 5), "2026-11-" + (10 + i % 15), i % 7 == 0 ? "kalici" : "aktif", i % 3));
    }
    ConceptStageResult expected = stage.derive(with(base, base.topics(), items));
    Random random = new Random(7);
    for (int run = 0; run < 50; run++) {
      List<ConceptStageInput.TopicState> topics = new ArrayList<>(base.topics());
      List<LegacySrItem> shuffledItems = new ArrayList<>(items);
      Collections.shuffle(topics, random);
      Collections.shuffle(shuffledItems, random);
      assertThat(stage.derive(with(base, topics, shuffledItems))).isEqualTo(expected);
    }
  }

  // ------------------------------------------------------------------------------------------------ goldens

  @Test
  void the_stage_reproduces_the_d1_glk_golden_including_contributor_lists() throws IOException {
    JsonNode golden = golden("contracts/conformance/learning.glk-baseline.v1.golden.json");
    int checked = 0;
    for (JsonNode c : golden.get("cases")) {
      JsonNode in = c.get("input");
      UUID mapping = UUID.fromString(in.get("mappingId").asText());
      UUID version = UUID.fromString(in.get("curriculumVersionId").asText());
      ConceptFanInResult fanIn;
      try {
        fanIn = new ConceptFanInResult.Available(new ConceptFanIn(mapping, version, fanIn(in.get("fanIn"))));
      } catch (IllegalArgumentException e) {
        assertThat(c.get("expected").has("rejected")).as(c.get("id").asText()).isTrue();
        checked++;
        continue; // the port type itself refuses an invalid fan-in (the rule's INVALID_FAN_IN)
      }
      List<ConceptStageInput.TopicState> topics = new ArrayList<>();
      Map<String, ConceptResolution> resolutions = new HashMap<>();
      Map<String, TopicRefResolution> ids = new HashMap<>();
      for (JsonNode t : in.get("topics")) {
        String key = t.get("legacyTopicKey").asText();
        topics.add(new ConceptStageInput.TopicState(key, false, t.get("masteryScore").asInt(), t.get("masteryComputed").asBoolean()));
        ResolutionOutcome outcome = ResolutionOutcome.valueOf(t.get("outcome").asText());
        List<UUID> concepts = outcome == ResolutionOutcome.MAPPED ? uuids(t.get("conceptIds")) : List.of();
        resolutions.put(key, new ConceptResolution(outcome, concepts, outcome == ResolutionOutcome.MAPPED ? mapping : null, "w7-synthetic-fixture"));
        ids.put(key, t.get("curriculumTopicId").isNull() ? TopicRefResolution.unresolved(TopicRefResolution.Outcome.UNKNOWN_REFERENCE)
            : resolved(UUID.fromString(t.get("curriculumTopicId").asText())));
      }
      ConceptStageResult r;
      try {
        r = stage.derive(new ConceptStageInput(USER, PREP, version, topics, List.of(), List.of(), resolutions, ids, fanIn, Optional.empty()));
      } catch (IllegalArgumentException e) {
        // a duplicate legacy key cannot even be expressed as a per-ref resolution map entry twice — the rule saw it
        throw new AssertionError(c.get("id").asText(), e);
      }
      if (c.get("expected").has("rejected")) {
        assertThat(r.status()).as(c.get("id").asText()).isEqualTo(Status.RULE_INPUT_REJECTED);
        assertThat(r.reason()).as(c.get("id").asText()).isEqualTo(c.get("expected").get("rejected").asText());
        assertThat(r.concepts()).isEmpty();
      } else {
        assertThat(r.derived()).as(c.get("id").asText()).isTrue();
        List<GlkBaselineRow> rows = r.concepts().values().stream().flatMap(o -> o.glk().stream()).toList();
        String actual = LearningRuleCanonicalJson.canonical(LearningRuleCanonicalJson.glkResult(new GlkBaselineResult(rows, r.unmappedTopics())));
        assertThat(actual).as(c.get("id").asText()).isEqualTo(LearningRuleCanonicalJson.canonical(c.get("expected")));
      }
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(12);
  }

  @Test
  void the_stage_reproduces_the_d1_concept_progress_golden() throws IOException {
    JsonNode golden = golden("contracts/conformance/learning.prep-concept-progress.v1.golden.json");
    UUID version = W7eFakePorts.CURRICULUM_VERSION;
    int checked = 0;
    for (JsonNode c : golden.get("cases")) {
      JsonNode in = c.get("input");
      UUID mapping = UUID.fromString(in.get("mappingId").asText());
      ConceptFanIn fan;
      try {
        fan = new ConceptFanIn(mapping, version, fanIn(in.get("fanIn")));
      } catch (IllegalArgumentException e) {
        assertThat(c.get("expected").has("rejected")).as(c.get("id").asText()).isTrue();
        checked++;
        continue;
      }
      Map<UUID, List<UUID>> conceptsOfTopic = new HashMap<>();
      fan.fanIn().forEach((concept, topics) -> topics.forEach(t -> conceptsOfTopic.computeIfAbsent(t, k -> new ArrayList<>()).add(concept)));
      List<ConceptStageInput.TopicState> topics = new ArrayList<>();
      Map<String, ConceptResolution> resolutions = new HashMap<>();
      Map<String, TopicRefResolution> ids = new HashMap<>();
      int i = 0;
      for (JsonNode t : in.get("topics")) {
        UUID topic = UUID.fromString(t.get("curriculumTopicId").asText());
        String key = "t" + (i++);
        topics.add(new ConceptStageInput.TopicState(key, t.get("isCompleted").asBoolean(), 0, false));
        List<UUID> concepts = conceptsOfTopic.getOrDefault(topic, List.of());
        resolutions.put(key, concepts.isEmpty()
            ? ConceptResolution.unmapped(ResolutionOutcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING, mapping, "w7-synthetic-fixture")
            : new ConceptResolution(ResolutionOutcome.MAPPED, concepts, mapping, "w7-synthetic-fixture"));
        ids.put(key, resolved(topic));
      }
      ConceptStageResult r =
          stage.derive(new ConceptStageInput(USER, PREP, version, topics, List.of(), List.of(), resolutions, ids,
              new ConceptFanInResult.Available(fan), Optional.empty()));
      if (c.get("expected").has("rejected")) {
        assertThat(r.status()).as(c.get("id").asText()).isEqualTo(Status.RULE_INPUT_REJECTED);
        assertThat(r.concepts()).isEmpty();
      } else {
        List<PrepConceptProgressRow> rows = r.concepts().values().stream().flatMap(o -> o.progress().stream()).toList();
        assertThat(LearningRuleCanonicalJson.canonical(LearningRuleCanonicalJson.prepResult(rows)))
            .as(c.get("id").asText())
            .isEqualTo(LearningRuleCanonicalJson.canonical(c.get("expected")));
      }
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(8);
  }

  @Test
  void the_stage_merges_sr_exactly_as_the_d2_policy_on_every_golden_input() throws IOException {
    JsonNode golden = golden("contracts/conformance/learning.global-sr-merge.v1.golden.json");
    UUID mapping = UUID.fromString("a1000000-0000-4000-8000-0000000000aa");
    UUID version = W7eFakePorts.CURRICULUM_VERSION;
    int checked = 0;
    for (JsonNode c : golden.get("cases")) {
      JsonNode in = c.get("input");
      List<LegacySrItem> items = new ArrayList<>();
      for (JsonNode i : in.get("items")) {
        items.add(new LegacySrItem(UUID.fromString(i.get("userId").asText()), i.get("reviewItemId").asText(), i.get("refType").asText(),
            text(i.get("topicId")), text(i.get("wrongAnswerId")), i.get("currentStep").asInt(), i.get("nextReviewDate").asText(),
            i.get("status").asText(), i.get("lapseCount").asInt()));
      }
      List<LegacyWrongAnswerTopic> wrongs = new ArrayList<>();
      for (JsonNode w : in.get("wrongAnswers")) {
        wrongs.add(new LegacyWrongAnswerTopic(UUID.fromString(w.get("userId").asText()), w.get("wrongAnswerId").asText(),
            text(w.get("subjectId")), text(w.get("topicId"))));
      }
      Map<String, TopicResolution> topicResolutions = new HashMap<>();
      Map<String, ConceptResolution> resolutions = new HashMap<>();
      TreeMap<UUID, List<UUID>> fan = new TreeMap<>(ConceptStage.ID_ORDER);
      in.get("topicResolutions").fields().forEachRemaining(e -> {
        TopicResolutionOutcome outcome = TopicResolutionOutcome.valueOf(e.getValue().get("outcome").asText());
        List<UUID> concepts = uuids(e.getValue().get("conceptIds"));
        topicResolutions.put(e.getKey(), new TopicResolution(text(e.getValue().get("subjectKey")), outcome, concepts));
        resolutions.put(e.getKey(), new ConceptResolution(ResolutionOutcome.valueOf(outcome.name()), concepts,
            outcome == TopicResolutionOutcome.MAPPED ? mapping : null, "w7-synthetic-fixture"));
        UUID topicId = W7eFakePorts.topicId("golden", e.getKey());
        concepts.forEach(concept -> fan.computeIfAbsent(concept, k -> new ArrayList<>()).add(topicId));
      });
      SrMergeResult direct = new EarliestDueAnchorMergePolicyV1().merge(new SrMergeInput(items, wrongs, topicResolutions));

      Set<UUID> users = new LinkedHashSet<>();
      items.forEach(i -> users.add(i.userId()));
      List<GlobalSrStateDraft> states = new ArrayList<>();
      List<SrMergeAudit> audits = new ArrayList<>();
      List<SrMergeUnmapped> unmapped = new ArrayList<>();
      for (UUID user : users) {
        ConceptStageResult r =
            stage.derive(new ConceptStageInput(user, PREP, version, List.of(),
                items.stream().filter(i -> i.userId().equals(user)).toList(),
                wrongs.stream().filter(w -> w.userId().equals(user)).toList(), resolutions, Map.of(),
                fan.isEmpty() ? new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY)
                    : new ConceptFanInResult.Available(new ConceptFanIn(mapping, version, fan)),
                Optional.empty()));
        if (fan.isEmpty()) {
          continue;
        }
        assertThat(r.derived()).as(c.get("name").asText()).isTrue();
        r.concepts().values().forEach(o -> {
          o.srState().ifPresent(states::add);
          o.srAudit().ifPresent(audits::add);
        });
        unmapped.addAll(r.unmappedSrItems());
      }
      if (fan.isEmpty()) {
        assertThat(direct.states()).isEmpty();
        checked++;
        continue;
      }
      states.sort(java.util.Comparator.comparing(GlobalSrStateDraft::key, dev.kpssos.platform.learning.domain.sr.GlobalSrKey.ORDER));
      audits.sort(SrMergeAudit.ORDER);
      unmapped.sort(SrMergeUnmapped.ORDER);
      assertThat(states).as(c.get("name").asText()).isEqualTo(direct.states());
      assertThat(audits).as(c.get("name").asText()).isEqualTo(direct.audits());
      assertThat(unmapped).as(c.get("name").asText()).isEqualTo(direct.unmapped());
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(18);
  }

  // ------------------------------------------------------------------------------------------------ helpers

  private static ConceptStageInput input(
      List<ConceptStageInput.TopicState> topics,
      List<LegacySrItem> items,
      List<LegacyWrongAnswerTopic> wrongs,
      Map<String, ConceptResolution> resolutions,
      Map<String, TopicRefResolution> ids,
      ConceptFanInResult fanIn,
      Optional<Set<UUID>> affected) {
    return new ConceptStageInput(USER, PREP, W7eFakePorts.CURRICULUM_VERSION, topics, items, wrongs, resolutions, ids, fanIn, affected);
  }

  private static ConceptStageInput with(ConceptStageInput base, List<ConceptStageInput.TopicState> topics, List<LegacySrItem> items) {
    return new ConceptStageInput(base.userId(), base.preparationId(), base.curriculumVersionId(), topics, items, base.wrongAnswers(),
        base.resolutions(), base.topicIds(), base.fanIn(), base.affectedConcepts());
  }

  /** A learner with a computed, completed (or not) row for each given fixture topic, answered by the READY fake. */
  private static ConceptStageInput learner(FixtureConceptPort port, List<SyntheticMappingFixture.TopicKey> keys, boolean completed) {
    List<ConceptStageInput.TopicState> topics = new ArrayList<>();
    Map<String, ConceptResolution> resolutions = new LinkedHashMap<>();
    Map<String, TopicRefResolution> ids = new LinkedHashMap<>();
    int score = 40;
    for (SyntheticMappingFixture.TopicKey k : keys) {
      topics.add(new ConceptStageInput.TopicState(k.topicKey(), completed, score++, true));
      resolutions.put(k.topicKey(), port.resolve(W7eFakePorts.CURRICULUM_VERSION, k.topicKey()));
      ids.put(k.topicKey(), port.curriculumTopicId(W7eFakePorts.CURRICULUM_VERSION, k.topicKey()));
    }
    return input(topics, List.of(), List.of(), resolutions, ids, port.conceptFanIn(port.mappingId()), Optional.empty());
  }

  private static TopicRefResolution resolved(UUID id) {
    return new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_CANONICAL_KEY, id);
  }

  private static TreeMap<UUID, List<UUID>> fanIn(JsonNode node) {
    TreeMap<UUID, List<UUID>> out = new TreeMap<>(ConceptStage.ID_ORDER);
    node.fields().forEachRemaining(e -> out.put(UUID.fromString(e.getKey()), uuids(e.getValue())));
    return out;
  }

  private static List<UUID> uuids(JsonNode array) {
    List<UUID> out = new ArrayList<>();
    if (array != null) {
      array.forEach(n -> out.add(UUID.fromString(n.asText())));
    }
    return out;
  }

  private static String text(JsonNode n) {
    return n == null || n.isNull() ? null : n.asText();
  }

  static JsonNode golden(String repoRelative) throws IOException {
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    for (Path p = dir; p != null; p = p.getParent()) {
      Path candidate = p.resolve(repoRelative);
      if (Files.isRegularFile(candidate)) {
        return JSON.readTree(Files.readString(candidate, StandardCharsets.UTF_8));
      }
    }
    throw new IllegalStateException("golden not found walking up from " + dir + ": " + repoRelative);
  }

  @Test
  void the_result_type_refuses_concept_rows_on_a_refused_stage() {
    assertThatThrownBy(
            () ->
                new ConceptStageResult(Status.NOT_READY, "NOT_READY", null, null,
                    new TreeMap<>(Map.of(USER, new ConceptOutcome(USER, Optional.empty(), Optional.empty(), Optional.empty(), Optional.empty()))),
                    List.of(), List.of()))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
