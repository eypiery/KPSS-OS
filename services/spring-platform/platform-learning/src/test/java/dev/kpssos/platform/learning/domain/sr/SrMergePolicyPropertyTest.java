package dev.kpssos.platform.learning.domain.sr;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import dev.kpssos.platform.learning.domain.mapping.TopicResolutionOutcome;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — property tests of {@code sr-merge-v1-earliest-due-anchor} (WAVE7_EXECUTION_BRIEF §4 W7-D2): 1000 permutations
 * give byte-identical results; ≤ 1 state per {@code (user, concept)}; exactly one audit per {@code (user, concept)},
 * every audit naming a concept; every input item named either by the audit of each concept it routes to or by exactly
 * one unmapped entry, never both; the partition identity contributors = anchor + folded + historical + unrepresentable
 * (audits) + unmapped (quarantine entries); due-set exactness {@code {concepts due ≤ D}} = mapped projection of {@code {aktif legacy
 * items due ≤ D}} for random D. Seeded, so a failure reproduces.
 */
class SrMergePolicyPropertyTest {

  private static final List<Integer> LADDER = List.of(1, 3, 7, 14, 30);
  private static final List<String> STATUSES = List.of("aktif", "aktif", "aktif", "kalici", "donduruldu", "pausado", "");
  private static final UUID U1 = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID U2 = UUID.fromString("22222222-2222-4222-8222-222222222222");

  private final SrMergePolicy policy = new EarliestDueAnchorMergePolicyV1();

  static UUID uuid(String prefix, int n) {
    return UUID.fromString(String.format("%s-0000-4000-8000-%012d", prefix, n));
  }

  static String id(String prefix, int n) {
    return uuid(prefix, n).toString();
  }

  /** A random multi-learner input over 8 random 1:1 / 1:2 topics, one NEEDS_CONCEPT topic and one unknown topic. */
  static SrMergeInput randomInput(Random r, Map<String, TopicResolution> topics) {
    List<String> topicKeys = new ArrayList<>(topics.keySet());
    Collections.sort(topicKeys);
    topicKeys.add("topic-unknown");
    List<UUID> users = List.of(U1, U2);
    List<LegacyWrongAnswerTopic> wrongAnswers = new ArrayList<>();
    for (int u = 0; u < users.size(); u++) {
      for (int i = 0; i < 4; i++) {
        wrongAnswers.add(new LegacyWrongAnswerTopic(users.get(u), id("b0000000", u * 10 + i), "matematik",
            topicKeys.get(r.nextInt(topicKeys.size()))));
      }
    }
    int n = r.nextInt(16);
    List<LegacySrItem> items = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      int u = r.nextInt(users.size());
      double kind = r.nextDouble();
      String refType = kind < 0.55 ? "konu" : kind < 0.95 ? "yanlis" : "";
      String date = r.nextDouble() < 0.05 ? "UNREPRESENTABLE" : LocalDate.of(2026, 11, 1).plusDays(r.nextInt(60)).toString();
      items.add(new LegacySrItem(users.get(u), id("a0000000", i), refType,
          r.nextDouble() < 0.05 ? null : topicKeys.get(r.nextInt(topicKeys.size())),
          id("b0000000", u * 10 + r.nextInt(5)),
          r.nextDouble() < 0.05 ? 5 : LADDER.get(r.nextInt(LADDER.size())),
          date,
          STATUSES.get(r.nextInt(STATUSES.size())),
          r.nextInt(7) - 1));
    }
    return new SrMergeInput(items, wrongAnswers, topics);
  }

  static Map<String, TopicResolution> randomTopics(Random r) {
    Map<String, TopicResolution> topics = new HashMap<>();
    for (int t = 0; t < 8; t++) {
      Set<UUID> ids = new HashSet<>();
      int fan = 1 + r.nextInt(2);
      while (ids.size() < fan) ids.add(uuid("c0000000", 1 + r.nextInt(6)));
      topics.put("topic-" + t, TopicResolution.mapped("matematik", new ArrayList<>(ids)));
    }
    topics.put("topic-blocked", TopicResolution.unmapped("guncel", TopicResolutionOutcome.NEEDS_CONCEPT));
    return topics;
  }

  static SrMergeInput permute(SrMergeInput in, Random r) {
    List<LegacySrItem> items = new ArrayList<>(in.items());
    List<LegacyWrongAnswerTopic> was = new ArrayList<>(in.wrongAnswers());
    Collections.shuffle(items, r);
    Collections.shuffle(was, r);
    Map<String, TopicResolution> topics = new HashMap<>();
    in.topicResolutions().forEach((k, v) -> {
      List<UUID> ids = new ArrayList<>(v.conceptIds());
      Collections.shuffle(ids, r);
      topics.put(k, new TopicResolution(v.subjectKey(), v.outcome(), ids));
    });
    return new SrMergeInput(items, was, topics);
  }

  /** The concepts an item routes to, restated independently of the policy. */
  static List<UUID> mappedConceptsOf(LegacySrItem item, SrMergeInput in) {
    String topic = null;
    if (item.refType().equals("konu")) topic = item.topicId();
    else if (item.refType().equals("yanlis")) {
      for (LegacyWrongAnswerTopic wa : in.wrongAnswers()) {
        if (wa.userId().equals(item.userId()) && wa.wrongAnswerId().equals(item.wrongAnswerId())) topic = wa.topicId();
      }
    }
    if (topic == null) return List.of();
    TopicResolution res = in.topicResolutions().get(topic);
    return res == null || !res.isMapped() ? List.of() : res.conceptIds();
  }

  @Test
  void one_thousand_permutations_are_byte_identical() {
    Random r = new Random(7);
    SrMergeInput rich = randomInput(new Random(3), randomTopics(new Random(3)));
    while (rich.items().size() < 12) rich = randomInput(r, rich.topicResolutions());
    String expected = SrMergeGoldenJson.canonical(policy.merge(rich));
    for (int p = 0; p < 1000; p++) {
      assertThat(SrMergeGoldenJson.canonical(policy.merge(permute(rich, r)))).isEqualTo(expected);
    }
    for (JsonNode c : SrMergeGoldenJson.golden().get("cases")) {
      SrMergeInput in = SrMergeGoldenJson.input(c.get("input"));
      String golden = SrMergeGoldenJson.canonical(policy.merge(in));
      for (int p = 0; p < 50; p++) {
        assertThat(SrMergeGoldenJson.canonical(policy.merge(permute(in, r)))).as(c.get("name").asText()).isEqualTo(golden);
      }
    }
  }

  @Test
  void at_most_one_state_and_exactly_one_audit_per_user_concept_and_the_partition_identity_holds() {
    Random r = new Random(42);
    for (int run = 0; run < 1000; run++) {
      SrMergeInput in = randomInput(r, randomTopics(r));
      SrMergeResult result = policy.merge(in);

      Set<GlobalSrKey> stateKeys = new HashSet<>();
      for (GlobalSrStateDraft s : result.states()) assertThat(stateKeys.add(s.key())).as("one clock per (user, concept)").isTrue();

      Set<String> auditKeys = new HashSet<>();
      Set<String> named = new HashSet<>();
      for (SrMergeAudit a : result.audits()) {
        assertThat(auditKeys.add(a.userId() + "|" + a.conceptId())).as("one audit per (user, concept)").isTrue();
        long sum = 0;
        for (ContributorDisposition d : ContributorDisposition.values()) sum += a.count(d);
        assertThat(sum).isEqualTo(a.contributors().size());
        assertThat(a.conceptId()).as("every audit names a concept (V019 concept_id NOT NULL)").isNotNull();
        boolean live = a.outcome() == SrMergeOutcome.ACTIVE || a.outcome() == SrMergeOutcome.GRADUATED;
        assertThat(a.count(ContributorDisposition.ANCHOR)).isEqualTo(live ? 1 : 0);
        for (SrMergeContributor k : a.contributors()) named.add(a.userId() + "|" + k.reviewItemId());
      }
      for (GlobalSrStateDraft s : result.states()) assertThat(auditKeys).contains(s.key().userId() + "|" + s.key().conceptId());

      // every input item is named: by as many concept audits as it routes to, or (routing to none) by exactly one
      // unmapped entry and no audit
      Map<String, Integer> unmappedAppearances = new HashMap<>();
      for (SrMergeUnmapped u : result.unmapped()) {
        assertThat(u.reason().isUnmappedReason()).isTrue();
        unmappedAppearances.merge(u.userId() + "|" + u.reviewItemId(), 1, Integer::sum);
      }
      assertThat(result.unmapped()).isSortedAccordingTo(SrMergeUnmapped.ORDER);
      Set<String> inputs = new HashSet<>();
      Map<String, Integer> appearances = new HashMap<>();
      for (SrMergeAudit a : result.audits()) {
        for (SrMergeContributor k : a.contributors()) appearances.merge(a.userId() + "|" + k.reviewItemId(), 1, Integer::sum);
      }
      for (LegacySrItem i : in.items()) {
        String key = i.userId() + "|" + i.reviewItemId();
        inputs.add(key);
        int routes = mappedConceptsOf(i, in).size();
        assertThat(appearances.getOrDefault(key, 0)).as(key).isEqualTo(routes);
        assertThat(unmappedAppearances.getOrDefault(key, 0)).as(key).isEqualTo(routes == 0 ? 1 : 0);
      }
      Set<String> namedAnywhere = new HashSet<>(named);
      namedAnywhere.addAll(unmappedAppearances.keySet());
      assertThat(namedAnywhere).isEqualTo(inputs);
      long partition = result.audits().stream().mapToLong(a -> a.contributors().size()).sum() + result.unmapped().size();
      long expectedSlots = in.items().stream().mapToLong(i -> Math.max(1, mappedConceptsOf(i, in).size())).sum();
      assertThat(partition).isEqualTo(expectedSlots);
    }
  }

  @Test
  void due_set_is_exactly_the_mapped_projection_of_the_aktif_legacy_due_set() {
    Random r = new Random(99);
    for (int run = 0; run < 1000; run++) {
      SrMergeInput in = randomInput(r, randomTopics(r));
      SrMergeResult result = policy.merge(in);
      LocalDate d = LocalDate.of(2026, 11, 1).plusDays(r.nextInt(60));
      Set<GlobalSrKey> due = new HashSet<>();
      for (GlobalSrStateDraft s : result.states()) {
        if (s.scheduleStatus() == ScheduleStatus.ACTIVE && !s.nextReviewDate().isAfter(d)) due.add(s.key());
      }
      Set<GlobalSrKey> projected = new HashSet<>();
      for (LegacySrItem i : in.items()) {
        if (!i.status().equals("aktif") || !LADDER.contains(i.currentStep())) continue;
        var date = LegacySrValues.parseDateToken(i.nextReviewDate());
        if (date.isEmpty() || date.get().isAfter(d)) continue;
        for (UUID c : mappedConceptsOf(i, in)) projected.add(new GlobalSrKey(i.userId(), c));
      }
      assertThat(due).as("run " + run + " D=" + d).isEqualTo(projected);
    }
  }

  @Test
  void on_the_ready_synthetic_fixture_states_exist_only_for_fixture_concepts_and_never_for_needs_concept_topics() {
    SyntheticMappingFixture ready = SyntheticMappingFixture.load(SyntheticMappingFixture.Variant.READY);
    SyntheticMappingFixture notReady = SyntheticMappingFixture.load(SyntheticMappingFixture.Variant.NOT_READY);
    Random r = new Random(5);
    for (SyntheticMappingFixture f : List.of(ready, notReady)) {
      Set<UUID> concepts = new HashSet<>(f.conceptFanIn().keySet());
      Set<String> blocked = new HashSet<>();
      f.needsConceptTopics().forEach(t -> blocked.add(t.topicKey()));
      for (int run = 0; run < 100; run++) {
        SrMergeInput in = randomInput(r, f.topicResolutions());
        SrMergeResult result = policy.merge(in);
        for (GlobalSrStateDraft s : result.states()) assertThat(concepts).contains(s.key().conceptId());
        for (LegacySrItem i : in.items()) {
          if (i.refType().equals("konu") && blocked.contains(i.topicId())) {
            assertThat(result.unmapped().stream()
                .filter(u -> u.userId().equals(i.userId()) && u.reviewItemId().equals(i.reviewItemId()))
                .map(SrMergeUnmapped::reason)).containsExactly(ContributorReason.TOPIC_NEEDS_CONCEPT);
            assertThat(result.audits().stream()
                .filter(a -> a.userId().equals(i.userId()))
                .flatMap(a -> a.contributors().stream())
                .noneMatch(k -> k.reviewItemId().equals(i.reviewItemId()))).isTrue();
          }
        }
      }
    }
  }
}
