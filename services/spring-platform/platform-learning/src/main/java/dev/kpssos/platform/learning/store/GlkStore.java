package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Global learner knowledge and its append-only contributor rows ({@code learning.global_learner_knowledge} + {@code
 * learning.glk_contributor}, WAVE7_EXECUTION_BRIEF §2 T2 item 3). Learner-global: no Preparation key (T8). Written
 * together in ONE transaction; an unchanged derivation is not rewritten. Implemented by W7-E.
 */
public interface GlkStore {

  enum Provenance {
    IMPORTED_AGGREGATE("imported_aggregate"),
    OBSERVED("observed");

    private final String dbValue;

    Provenance(String dbValue) {
      this.dbValue = dbValue;
    }

    public String dbValue() {
      return dbValue;
    }
  }

  enum Confidence {
    MIGRATION_ESTIMATE("migration_estimate"),
    OBSERVED("observed");

    private final String dbValue;

    Confidence(String dbValue) {
      this.dbValue = dbValue;
    }

    public String dbValue() {
      return dbValue;
    }
  }

  /** One GLK row; {@code derivationId} is new on every rewrite; {@code masteryScore} null iff no contributor computed. */
  record GlkRow(
      UUID userId,
      UUID conceptId,
      Integer masteryScore,
      String masteryComponentsJson,
      LearningOrigin origin,
      Instant migratedAt,
      Provenance provenance,
      Confidence confidence,
      String ruleId,
      UUID mappingId,
      UUID curriculumVersionId,
      String sourceWatermarkJson,
      UUID derivationId,
      Instant updatedAt) {
    public GlkRow {
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(conceptId, "conceptId");
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(provenance, "provenance");
      Objects.requireNonNull(confidence, "confidence");
      StoreValues.token(ruleId, 64, "ruleId");
      Objects.requireNonNull(mappingId, "mappingId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(sourceWatermarkJson, "sourceWatermarkJson");
      Objects.requireNonNull(derivationId, "derivationId");
      Objects.requireNonNull(updatedAt, "updatedAt");
    }
  }

  /** One contributor of a derivation: one row per fan-in topic with a legacy row ({@code computed=false} included). */
  record GlkContributorRow(
      UUID derivationId,
      UUID userId,
      UUID conceptId,
      String legacyTopicKey,
      UUID curriculumTopicId,
      boolean computed,
      Integer contributorMasteryScore,
      int fanOut,
      String ruleId,
      UUID mappingId,
      LearningOrigin origin,
      Instant migratedAt,
      Instant recordedAt) {
    public GlkContributorRow {
      Objects.requireNonNull(derivationId, "derivationId");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(conceptId, "conceptId");
      StoreValues.token(legacyTopicKey, 128, "legacyTopicKey");
      Objects.requireNonNull(curriculumTopicId, "curriculumTopicId");
      if (computed != (contributorMasteryScore != null)) {
        throw new IllegalArgumentException("contributorMasteryScore is present iff the contributor is computed");
      }
      if (fanOut < 1) {
        throw new IllegalArgumentException("fanOut is at least 1");
      }
      StoreValues.token(ruleId, 64, "ruleId");
      Objects.requireNonNull(mappingId, "mappingId");
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  enum WriteOutcome {
    /** No row existed; the row and its contributors were inserted. */
    INSERTED,
    /** The derivation changed; the row was rewritten under a new derivation id with new contributor rows. */
    REWRITTEN,
    /** The derivation equals the stored one; nothing was written. */
    UNCHANGED
  }

  /**
   * Writes a GLK row together with its contributors, in one transaction. Every contributor names {@code
   * row.derivationId()}.
   */
  WriteOutcome write(GlkRow row, List<GlkContributorRow> contributors);

  Optional<GlkRow> find(UUID userId, UUID conceptId);

  /** The contributor rows of one derivation, ordered by legacy topic key. */
  List<GlkContributorRow> contributors(UUID derivationId);

  /** Removes a GLK row (its contributor rows stay as history); {@code true} iff a row was removed. */
  boolean delete(UUID userId, UUID conceptId);
}
