package dev.kpssos.platform.curriculum;

import java.util.List;
import java.util.UUID;

/**
 * The provider-neutral port for the current legacy curriculum content (Core {@code subjects} /
 * {@code topics}, MIGRATION_ROADMAP §M13.2). The application layer knows only this interface —
 * never a direct query against the legacy Core Postgres tables (a different bounded context's
 * physical schema; PLATFORM_ARCHITECTURE §D1 "a domain depends on another domain's contract,
 * never its physical schema").
 *
 * <h2>Why {@code legacySubjectId} / {@code legacyTopicId} are honestly {@code null} here</h2>
 *
 * The real Core {@code subjects.id} / {@code topics.id} values are {@code uuid.defaultRandom()}
 * columns — genuinely random, assigned once by Postgres at insert time inside whichever real
 * database was actually seeded (confirmed against {@code src/db/seed/index.ts}: the seed script
 * never assigns a literal id). They exist ONLY inside a live provider database. W3-B has NO
 * provider connection (explicit governance fence) and therefore cannot honestly know them.
 * {@link #load()}'s ONLY {@code src/main} implementation, {@link CanonicalJsonCurriculumSource},
 * reads the real, checked-in canonical curriculum CONTENT (names / keys / ordering — genuinely
 * current, not fabricated) and reports {@code legacySubjectId} / {@code legacyTopicId} as {@code
 * null} for every entry, honestly, rather than fabricating a stand-in UUID (explicit instruction:
 * "do not fabricate provenance"). A later, separately-authorized cutover-time import would
 * supply a real adapter reading the live table through a narrow, read-only, authorized
 * mechanism (the same "port now, real adapter later" pattern already used for Account
 * Lifecycle's {@code AuthorizedIdentityEnumeration}, W2-C) and would populate these fields for
 * real. Tests exercise the mapping-preservation PLUMBING with a clearly-synthetic test double
 * ({@code SyntheticLegacyCurriculumSource}, {@code src/test} only) that supplies non-null
 * synthetic ids — never claimed as real provenance.
 */
public interface LegacyCurriculumSource {

  /** @return the current legacy curriculum tree, as of whatever this implementation reads. */
  LegacyCurriculumTree load();

  /** The version marker this tree corresponds to (e.g. {@code "1.0"}) + its subject tree. */
  record LegacyCurriculumTree(String curriculumVersionMarker, List<LegacySubject> subjects) {
    public LegacyCurriculumTree {
      if (curriculumVersionMarker == null || curriculumVersionMarker.isBlank()) {
        throw new IllegalArgumentException("curriculumVersionMarker must not be blank");
      }
      if (subjects == null || subjects.isEmpty()) {
        throw new IllegalArgumentException("subjects must be non-empty");
      }
      subjects = List.copyOf(subjects);
    }
  }

  /**
   * @param key the stable, content-addressable subject key (e.g. {@code "turkce"}) — the
   *     identity {@link CurriculumIdentity#subjectId} hashes, NOT the legacy row id
   * @param legacySubjectId the real Core {@code subjects.id}, or {@code null} when unknown
   *     (see the type-level doc — honestly {@code null} for the shipped real source)
   */
  record LegacySubject(String key, UUID legacySubjectId, String name, int sortOrder, List<LegacyTopic> topics) {
    public LegacySubject {
      if (key == null || key.isBlank()) throw new IllegalArgumentException("key must not be blank");
      if (name == null || name.isBlank()) throw new IllegalArgumentException("name must not be blank");
      if (sortOrder < 0) throw new IllegalArgumentException("sortOrder must not be negative");
      topics = topics == null ? List.of() : List.copyOf(topics);
    }
  }

  /**
   * @param key the stable, content-addressable topic key (e.g. {@code "sozcukte-anlam"})
   * @param legacyTopicId the real Core {@code topics.id}, or {@code null} when unknown
   */
  record LegacyTopic(String key, UUID legacyTopicId, String name, int sortOrder) {
    public LegacyTopic {
      if (key == null || key.isBlank()) throw new IllegalArgumentException("key must not be blank");
      if (name == null || name.isBlank()) throw new IllegalArgumentException("name must not be blank");
      if (sortOrder < 0) throw new IllegalArgumentException("sortOrder must not be negative");
    }
  }
}
