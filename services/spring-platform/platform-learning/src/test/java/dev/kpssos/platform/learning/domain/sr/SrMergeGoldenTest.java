package dev.kpssos.platform.learning.domain.sr;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — SR merge policy {@code sr-merge-v1-earliest-due-anchor} on the cross-runtime golden
 * {@code contracts/conformance/learning.global-sr-merge.v1.golden.json} (WAVE7_EXECUTION_BRIEF §2 T11, §4 W7-D2): every
 * vector yields exactly its golden states, audits and unmapped entries (the TypeScript mirror {@code mergeSrV1} is held to
 * the same file); the golden covers the ≥ 18 listed cases; every audit contributor and every unmapped entry carries its
 * item's raw {@code refType}; no audit lacks a concept (V019 {@code sr_merge_audit.concept_id NOT NULL}).
 */
class SrMergeGoldenTest {

  static final List<String> REQUIRED_CASES = List.of(
      "unknown-status",
      "empty-and-unknown-ref-type",
      "single-aktif-konu",
      "kalici-plus-new-aktif-konu",
      "konu-plus-two-yanlis",
      "two-topics-one-concept",
      "one-topic-two-concepts",
      "only-kalici",
      "only-donduruldu",
      "kalici-plus-aktif",
      "due-tie-lower-step",
      "due-and-step-tie-lowest-id",
      "unrepresentable-date",
      "off-ladder-step",
      "yanlis-on-needs-concept-topic",
      "unknown-key",
      "lapse-max",
      "empty");

  private static final JsonNode GOLDEN = SrMergeGoldenJson.golden();
  private final SrMergePolicy policy = new EarliestDueAnchorMergePolicyV1();

  @Test
  void the_golden_is_the_v1_policy_and_covers_the_listed_cases() {
    assertThat(policy.policyId()).isEqualTo("sr-merge-v1-earliest-due-anchor");
    assertThat(GOLDEN.get("policyId").asText()).isEqualTo(policy.policyId());
    List<String> names = new ArrayList<>();
    GOLDEN.get("cases").forEach(c -> names.add(c.get("name").asText()));
    assertThat(names).hasSizeGreaterThanOrEqualTo(18).doesNotHaveDuplicates().containsAll(REQUIRED_CASES);
  }

  @Test
  void every_golden_vector_yields_exactly_its_golden_states_audits_and_unmapped_entries() {
    int checked = 0;
    for (JsonNode c : GOLDEN.get("cases")) {
      SrMergeResult result = policy.merge(SrMergeGoldenJson.input(c.get("input")));
      assertThat(SrMergeGoldenJson.toJson(result)).as(c.get("name").asText()).isEqualTo(c.get("expected"));
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(18);
  }

  @Test
  void every_audit_contributor_and_unmapped_entry_carries_its_items_raw_ref_type() {
    for (JsonNode c : GOLDEN.get("cases")) {
      SrMergeInput input = SrMergeGoldenJson.input(c.get("input"));
      Map<String, String> refTypeOf = new HashMap<>();
      input.items().forEach(i -> refTypeOf.put(i.userId() + "|" + i.reviewItemId(), i.refType()));
      SrMergeResult result = policy.merge(input);
      for (SrMergeAudit a : result.audits()) {
        assertThat(a.conceptId()).as(c.get("name").asText() + ": every audit names a concept").isNotNull();
        for (SrMergeContributor k : a.contributors()) {
          assertThat(k.refType()).as(c.get("name").asText() + " " + k.reviewItemId())
              .isEqualTo(refTypeOf.get(a.userId() + "|" + k.reviewItemId()));
        }
      }
      for (SrMergeUnmapped u : result.unmapped()) {
        assertThat(u.refType()).as(c.get("name").asText() + " " + u.reviewItemId())
            .isEqualTo(refTypeOf.get(u.userId() + "|" + u.reviewItemId()));
      }
    }
    JsonNode unknown = caseNamed("empty-and-unknown-ref-type");
    SrMergeResult result = policy.merge(SrMergeGoldenJson.input(unknown.get("input")));
    assertThat(result.unmapped()).extracting(SrMergeUnmapped::refType).containsExactly("", "topic", "KONU");
    assertThat(result.unmapped()).extracting(SrMergeUnmapped::reason).containsOnly(ContributorReason.UNKNOWN_REF_TYPE);
    assertThat(result.audits()).singleElement().satisfies(a -> {
      assertThat(a.outcome()).isEqualTo(SrMergeOutcome.ACTIVE);
      assertThat(a.contributors()).extracting(SrMergeContributor::refType).containsExactly("konu");
    });
  }

  @Test
  void the_reasons_and_outcomes_named_by_the_golden_are_exactly_the_java_vocabulary() {
    Set<String> reasons = new HashSet<>();
    Set<String> outcomes = new HashSet<>();
    for (JsonNode c : GOLDEN.get("cases")) {
      for (JsonNode a : c.get("expected").get("audits")) {
        outcomes.add(a.get("outcome").asText());
        for (JsonNode k : a.get("contributors")) if (!k.get("reason").isNull()) reasons.add(k.get("reason").asText());
      }
      for (JsonNode u : c.get("expected").get("unmapped")) {
        assertThat(ContributorReason.valueOf(u.get("reason").asText()).isUnmappedReason()).isTrue();
        reasons.add(u.get("reason").asText());
      }
    }
    for (String r : reasons) assertThat(ContributorReason.valueOf(r)).isNotNull();
    Set<String> allOutcomes = new HashSet<>();
    for (SrMergeOutcome o : SrMergeOutcome.values()) allOutcomes.add(o.name());
    assertThat(outcomes).isEqualTo(allOutcomes);
  }

  static JsonNode caseNamed(String name) {
    for (JsonNode c : GOLDEN.get("cases")) if (c.get("name").asText().equals(name)) return c;
    throw new IllegalArgumentException(name);
  }
}
