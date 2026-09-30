package dev.kpssos.platform.preparation;

import dev.kpssos.contracts.generated.PreparationOrigin;
import java.time.Instant;
import java.util.UUID;

/**
 * A learner's scoped exam preparation, pinned to one immutable ExamVersion and one immutable
 * CurriculumVersion for its lifetime (MIGRATION_ROADMAP §M13.4, PLATFORM_ARCHITECTURE §FTA8).
 *
 * <p>The first six components are, field-for-field, the accepted W3-A neutral contract {@code
 * Preparation} ({@code contracts/schema/shared/preparation.v1.json}). {@link #migration()} is
 * INTERNAL persistence metadata (§M13.4 {@code migrated_at} / {@code migrated_from}) that the
 * public contract deliberately does not carry.
 *
 * <p>There is NO {@code selected} / {@code active} / {@code current} flag and no lifecycle state
 * here: a user may own many Preparations, and "selected" is a separate Preparation-owned pointer
 * (§FTA8). A user's identity is the Supabase Auth {@code sub}; {@code userId} is a plain UUID —
 * this type never models or creates a user identity.
 */
public record Preparation(
    UUID id,
    UUID userId,
    UUID examVersionId,
    UUID curriculumVersionId,
    PreparationOrigin origin,
    Instant createdAt,
    MigrationProvenance migration) {

  private static final UUID NIL = new UUID(0L, 0L);

  public Preparation {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (userId == null || NIL.equals(userId)) throw new IllegalArgumentException("userId is required");
    if (examVersionId == null) throw new IllegalArgumentException("examVersionId is required");
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    if (origin == null) throw new IllegalArgumentException("origin is required");
    if (createdAt == null) throw new IllegalArgumentException("createdAt is required");
    if (origin == PreparationOrigin.MigrationBaseline && migration == null) {
      throw new IllegalArgumentException("a migration_baseline Preparation requires migration provenance");
    }
    if (origin == PreparationOrigin.UserCreated && migration != null) {
      throw new IllegalArgumentException("a user_created Preparation carries no migration provenance");
    }
  }

  /** Internal §M13.4 provenance: when and from which legacy model a baseline was migrated. */
  public record MigrationProvenance(Instant migratedAt, String migratedFrom) {
    public MigrationProvenance {
      if (migratedAt == null) throw new IllegalArgumentException("migratedAt is required");
      if (migratedFrom == null || migratedFrom.isBlank()) {
        throw new IllegalArgumentException("migratedFrom is required");
      }
    }
  }

  public static Preparation userCreated(
      UUID id, UUID userId, UUID examVersionId, UUID curriculumVersionId, Instant createdAt) {
    return new Preparation(id, userId, examVersionId, curriculumVersionId, PreparationOrigin.UserCreated, createdAt, null);
  }

  /** {@code createdAt} == {@code migratedAt} == the migration run time — never a fabricated date. */
  public static Preparation migrationBaseline(
      UUID id, UUID userId, UUID examVersionId, UUID curriculumVersionId, Instant migratedAt, String migratedFrom) {
    return new Preparation(
        id,
        userId,
        examVersionId,
        curriculumVersionId,
        PreparationOrigin.MigrationBaseline,
        migratedAt,
        new MigrationProvenance(migratedAt, migratedFrom));
  }

  /**
   * Content equality for idempotent replay: identity, owner, pins, origin and the migration
   * SOURCE. The two timestamps are deliberately excluded — a replay carries a fresh clock reading
   * and PostgreSQL TIMESTAMPTZ round-trips at microsecond grain.
   */
  public boolean sameContentAs(Preparation other) {
    return other != null
        && id.equals(other.id)
        && userId.equals(other.userId)
        && examVersionId.equals(other.examVersionId)
        && curriculumVersionId.equals(other.curriculumVersionId)
        && origin == other.origin
        && java.util.Objects.equals(
            migration == null ? null : migration.migratedFrom(),
            other.migration == null ? null : other.migration.migratedFrom());
  }
}
