package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Topic- and concept-level Preparation progress ({@code learning.preparation_progress} + {@code
 * learning.preparation_concept_progress}, WAVE7_EXECUTION_BRIEF §2 T2 item 5, D-W7-29). Topic-level rows need only the
 * deterministic curriculum topic id; concept-level rows are written only by the concept stage and only when mapping
 * readiness is READY (T9 / T21). Implemented by W7-E.
 */
public interface PreparationProgressStore {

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

  /**
   * One topic-level row. Legacy has no completion timestamp: {@code completedAt} is null for baseline rows and the
   * fact's {@code occurredAt} for a live completion — never invented.
   */
  record TopicProgressRow(
      UUID preparationId,
      UUID curriculumTopicId,
      UUID userId,
      String legacyTopicKey,
      boolean isCompleted,
      Instant completedAt,
      LearningOrigin origin,
      Instant migratedAt,
      Provenance provenance,
      Instant updatedAt) {
    public TopicProgressRow {
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(curriculumTopicId, "curriculumTopicId");
      Objects.requireNonNull(userId, "userId");
      StoreValues.token(legacyTopicKey, 128, "legacyTopicKey");
      if (completedAt != null && !isCompleted) {
        throw new IllegalArgumentException("completedAt implies isCompleted");
      }
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(provenance, "provenance");
      Objects.requireNonNull(updatedAt, "updatedAt");
    }
  }

  /** One concept-level row; {@code contributingTopicIds} is the mapping's whole sorted fan-in for the concept. */
  record ConceptProgressRow(
      UUID preparationId,
      UUID conceptId,
      UUID userId,
      boolean isCompleted,
      List<UUID> contributingTopicIds,
      String ruleId,
      UUID mappingId,
      LearningOrigin origin,
      Instant migratedAt,
      Instant updatedAt) {
    public ConceptProgressRow {
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(conceptId, "conceptId");
      Objects.requireNonNull(userId, "userId");
      contributingTopicIds = List.copyOf(Objects.requireNonNull(contributingTopicIds, "contributingTopicIds"));
      if (contributingTopicIds.isEmpty()) {
        throw new IllegalArgumentException("a concept progress row has at least one contributing topic");
      }
      StoreValues.token(ruleId, 64, "ruleId");
      Objects.requireNonNull(mappingId, "mappingId");
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(updatedAt, "updatedAt");
    }
  }

  /** Inserts or replaces the topic-level row of {@code (preparationId, curriculumTopicId)}. */
  void upsertTopic(TopicProgressRow row);

  /** Removes a topic-level row; {@code true} iff a row was removed. */
  boolean deleteTopic(UUID preparationId, UUID curriculumTopicId);

  /** The topic-level rows of one Preparation, ordered by curriculum topic id text. */
  List<TopicProgressRow> topics(UUID preparationId);

  /** Inserts or replaces the concept-level row of {@code (preparationId, conceptId)}. */
  void upsertConcept(ConceptProgressRow row);

  /** Removes a concept-level row; {@code true} iff a row was removed. */
  boolean deleteConcept(UUID preparationId, UUID conceptId);

  /** The concept-level rows of one Preparation, ordered by concept id text. */
  List<ConceptProgressRow> concepts(UUID preparationId);
}
