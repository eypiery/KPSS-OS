package dev.kpssos.platform.curriculum;

import java.util.List;
import java.util.UUID;

/**
 * A deterministic, CLEARLY-SYNTHETIC {@link LegacyCurriculumSource} test double (mirrors {@code
 * SyntheticIdentityEnumeration} in {@code platform-account}). Supplies non-null synthetic legacy
 * subject/topic UUIDs purely to prove the mapping-preservation PLUMBING (that a present legacy
 * id flows through to {@code CurriculumSubject.legacySubjectId} / {@code
 * CurriculumTopic.legacySubjectId/legacyTopicId} and survives a repeated import unchanged). These
 * values are NEVER claimed as real provenance — see {@link LegacyCurriculumSource}'s type-level
 * doc for why the real {@code src/main} adapter reports {@code null} instead.
 */
final class SyntheticLegacyCurriculumSource implements LegacyCurriculumSource {

  static final UUID SYN_SUBJECT_A = UUID.fromString("00000000-0000-4000-8000-00000000a001");
  static final UUID SYN_SUBJECT_B = UUID.fromString("00000000-0000-4000-8000-00000000a002");
  static final UUID SYN_TOPIC_A1 = UUID.fromString("00000000-0000-4000-8000-00000000a101");
  static final UUID SYN_TOPIC_A2 = UUID.fromString("00000000-0000-4000-8000-00000000a102");
  static final UUID SYN_TOPIC_B1 = UUID.fromString("00000000-0000-4000-8000-00000000a201");

  private final String versionMarker;

  SyntheticLegacyCurriculumSource(String versionMarker) {
    this.versionMarker = versionMarker;
  }

  SyntheticLegacyCurriculumSource() {
    this("synthetic-1.0");
  }

  @Override
  public LegacyCurriculumTree load() {
    return new LegacyCurriculumTree(
        versionMarker,
        List.of(
            new LegacySubject(
                "syn-subject-a",
                SYN_SUBJECT_A,
                "Synthetic Subject A",
                0,
                List.of(
                    new LegacyTopic("syn-topic-a1", SYN_TOPIC_A1, "Synthetic Topic A1", 0),
                    new LegacyTopic("syn-topic-a2", SYN_TOPIC_A2, "Synthetic Topic A2", 1))),
            new LegacySubject(
                "syn-subject-b",
                SYN_SUBJECT_B,
                "Synthetic Subject B",
                1,
                List.of(new LegacyTopic("syn-topic-b1", SYN_TOPIC_B1, "Synthetic Topic B1", 0)))));
  }
}
