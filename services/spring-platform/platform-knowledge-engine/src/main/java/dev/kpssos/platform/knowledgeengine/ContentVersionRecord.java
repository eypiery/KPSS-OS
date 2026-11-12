package dev.kpssos.platform.knowledgeengine;

import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * One immutable {@code knowledge_engine.content_version} row (§M15.2) as the repository seam writes
 * it. Pure value: the id, body and hash are computed by the caller (identity and publication rules
 * are later slices); this record only rejects values the V016 constraints would reject anyway, so a
 * bad row fails before it reaches the database.
 *
 * @param bodyJson the canonical publication body as JSON text (never logged)
 */
public record ContentVersionRecord(
    UUID id,
    String artifactKind,
    UUID artifactId,
    int publishSequence,
    String legacySemver,
    String bodyJson,
    String contentHash,
    String origin,
    Instant publishedAt,
    String publishedAtSource) {

  public static final Set<String> ARTIFACT_KINDS = Set.of("concept", "fact_node", "block", "page");
  public static final Set<String> ORIGINS = Set.of("MIGRATION_BASELINE", "LEGACY_SHADOW");
  public static final Set<String> PUBLISHED_AT_SOURCES = Set.of("LEGACY_FACT", "MIGRATION_TIME");

  // matches() is a whole-input match, so no anchors are needed (and none can admit a trailing newline)
  private static final Pattern SEMVER = Pattern.compile("[0-9]+\\.[0-9]+\\.[0-9]+");
  private static final Pattern SHA256_HEX = Pattern.compile("[0-9a-f]{64}");

  public ContentVersionRecord {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(artifactId, "artifactId");
    Objects.requireNonNull(bodyJson, "bodyJson");
    Objects.requireNonNull(publishedAt, "publishedAt");
    if (artifactKind == null || !ARTIFACT_KINDS.contains(artifactKind)) {
      throw new IllegalArgumentException("unknown artifact kind");
    }
    if (publishSequence < 1) {
      throw new IllegalArgumentException("publishSequence must be >= 1");
    }
    if (legacySemver != null && !SEMVER.matcher(legacySemver).matches()) {
      throw new IllegalArgumentException("legacySemver must be MAJOR.MINOR.PATCH");
    }
    if (contentHash == null || !SHA256_HEX.matcher(contentHash).matches()) {
      throw new IllegalArgumentException("contentHash must be lowercase sha256 hex");
    }
    if (origin == null || !ORIGINS.contains(origin)) {
      throw new IllegalArgumentException("unknown origin");
    }
    if (publishedAtSource == null || !PUBLISHED_AT_SOURCES.contains(publishedAtSource)) {
      throw new IllegalArgumentException("unknown publishedAtSource");
    }
  }
}
