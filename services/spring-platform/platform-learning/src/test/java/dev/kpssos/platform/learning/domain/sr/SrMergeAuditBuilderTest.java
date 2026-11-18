package dev.kpssos.platform.learning.domain.sr;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — the {@link SrMergeAudit} builder, the {@link SrMergeUnmapped} quarantine entry and the {@link GlobalSrStateDraft}
 * shape rules (T2 items 4 and 6).
 */
class SrMergeAuditBuilderTest {

  private static final UUID USER = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID CONCEPT = UUID.fromString("c0000000-0000-4000-8000-000000000001");
  private static final String POLICY = EarliestDueAnchorMergePolicyV1.POLICY_ID;

  private static SrMergeContributor k(String id, ContributorDisposition d, ContributorReason reason) {
    return new SrMergeContributor(id, "konu", d, reason);
  }

  @Test
  void the_builder_sorts_contributors_and_names_the_anchor() {
    SrMergeAudit a = SrMergeAudit.builder(USER, CONCEPT, POLICY)
        .outcome(SrMergeOutcome.ACTIVE)
        .contributor(k("b", ContributorDisposition.FOLDED, null))
        .contributor(k("c", ContributorDisposition.UNREPRESENTABLE, ContributorReason.UNKNOWN_STATUS))
        .contributor(k("a", ContributorDisposition.ANCHOR, null))
        .build();
    assertThat(a.contributors()).extracting(SrMergeContributor::reviewItemId).containsExactly("a", "b", "c");
    assertThat(a.anchorReviewItemId()).isEqualTo("a");
    assertThat(a.count(ContributorDisposition.FOLDED)).isEqualTo(1);
  }

  @Test
  void the_builder_refuses_audits_that_break_the_t2_rules() {
    // no anchor on a live outcome
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).outcome(SrMergeOutcome.ACTIVE)
        .contributor(k("a", ContributorDisposition.FOLDED, null)).build()).hasMessageContaining("anchors");
    // two anchors
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).outcome(SrMergeOutcome.GRADUATED)
        .contributor(k("a", ContributorDisposition.ANCHOR, null)).contributor(k("b", ContributorDisposition.ANCHOR, null))
        .build()).hasMessageContaining("anchors");
    // a contributor named twice
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).outcome(SrMergeOutcome.ACTIVE)
        .contributor(k("a", ContributorDisposition.ANCHOR, null)).contributor(k("a", ContributorDisposition.FOLDED, null))
        .build()).hasMessageContaining("twice");
    // an audit always names its concept (V019 sr_merge_audit.concept_id NOT NULL)
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, null, POLICY)).hasMessageContaining("conceptId");
    assertThatThrownBy(() -> new SrMergeAudit(USER, null, POLICY, SrMergeOutcome.NO_STATE, null,
        List.of(k("a", ContributorDisposition.UNREPRESENTABLE, ContributorReason.UNKNOWN_STATUS))))
        .hasMessageContaining("conceptId");
    // an UNREPRESENTABLE contributor carries a T22 reason, never an unmapped one
    assertThatThrownBy(() -> k("a", ContributorDisposition.UNREPRESENTABLE, ContributorReason.TOPIC_UNKNOWN_KEY))
        .hasMessageContaining("T22 reason");
    // HISTORICAL_ONLY has no anchor / folded; NO_STATE only unrepresentable
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).outcome(SrMergeOutcome.HISTORICAL_ONLY)
        .contributor(k("a", ContributorDisposition.FOLDED, null)).build()).hasMessageContaining("FOLDED");
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).outcome(SrMergeOutcome.NO_STATE)
        .contributor(k("a", ContributorDisposition.HISTORICAL, null)).build()).hasMessageContaining("UNREPRESENTABLE");
    // an empty audit, a missing outcome, a reason on the wrong disposition
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).outcome(SrMergeOutcome.NO_STATE).build())
        .hasMessageContaining("at least one");
    assertThatThrownBy(() -> SrMergeAudit.builder(USER, CONCEPT, POLICY).build()).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> k("a", ContributorDisposition.ANCHOR, ContributorReason.UNKNOWN_STATUS))
        .hasMessageContaining("reason");
    assertThatThrownBy(() -> k("a", ContributorDisposition.UNREPRESENTABLE, null)).hasMessageContaining("reason");
  }

  @Test
  void unmapped_entries_carry_the_raw_ref_type_and_only_an_unmapped_reason() {
    SrMergeUnmapped u = new SrMergeUnmapped(USER, "a", "", ContributorReason.UNKNOWN_REF_TYPE);
    assertThat(u.refType()).isEmpty();
    assertThatThrownBy(() -> new SrMergeUnmapped(USER, "a", "konu", ContributorReason.UNKNOWN_STATUS))
        .hasMessageContaining("unmapped reason");
    assertThatThrownBy(() -> new SrMergeUnmapped(USER, "a", "konu", null)).isInstanceOf(NullPointerException.class);
    for (ContributorReason r : ContributorReason.values()) {
      assertThat(r.isUnmappedReason()).isNotEqualTo(r.isUnrepresentableReason());
      // V019 learning_unmapped.outcome CHECK
      assertThat(r.name()).matches("^[A-Z][A-Z0-9_]*$").hasSizeLessThanOrEqualTo(64);
    }
    assertThat(ContributorDisposition.values()).extracting(Enum::name)
        .containsExactly("ANCHOR", "FOLDED", "HISTORICAL", "UNREPRESENTABLE");
  }

  @Test
  void state_drafts_follow_the_v019_shape_rules() {
    GlobalSrKey key = new GlobalSrKey(USER, CONCEPT);
    LocalDate d = LocalDate.of(2026, 11, 20);
    assertThat(new GlobalSrStateDraft(key, ScheduleStatus.ACTIVE, 7, d, 0, POLICY).nextReviewDate()).isEqualTo(d);
    assertThatThrownBy(() -> new GlobalSrStateDraft(key, ScheduleStatus.ACTIVE, 7, null, 0, POLICY));
    assertThatThrownBy(() -> new GlobalSrStateDraft(key, ScheduleStatus.ACTIVE, 5, d, 0, POLICY));
    assertThatThrownBy(() -> new GlobalSrStateDraft(key, ScheduleStatus.GRADUATED, 14, null, 0, POLICY));
    assertThatThrownBy(() -> new GlobalSrStateDraft(key, ScheduleStatus.GRADUATED, 30, d, 0, POLICY));
    assertThatThrownBy(() -> new GlobalSrStateDraft(key, ScheduleStatus.HISTORICAL_ONLY, 3, null, 0, POLICY));
    assertThat(new GlobalSrStateDraft(key, ScheduleStatus.HISTORICAL_ONLY, null, null, 2, POLICY).currentStep()).isNull();
  }

  @Test
  void date_tokens_are_representable_only_as_fixed_width_calendar_dates_in_years_0001_to_9999() {
    assertThat(LegacySrValues.parseDateToken("2024-02-29")).contains(LocalDate.of(2024, 2, 29));
    assertThat(LegacySrValues.parseDateToken("0001-01-01")).isPresent();
    assertThat(LegacySrValues.parseDateToken("9999-12-31")).isPresent();
    for (String bad : new String[] {"UNREPRESENTABLE", "0000-01-01", "2026-02-29", "1900-02-29", "2026-13-01",
        "2026-11-31", "2026-1-01", " 2026-11-18", "infinity", null}) {
      assertThat(LegacySrValues.parseDateToken(bad)).as(String.valueOf(bad)).isEmpty();
    }
  }
}
