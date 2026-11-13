package dev.kpssos.platform.knowledgeengine.identity;

import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentVersionIdentity;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;

/**
 * The deterministic identity of one immutable {@code knowledge_engine.content_version} row (W5-F; MIGRATION_ROADMAP
 * §M15.2; WAVE5_KE_QB_PLAN §2.2): {@code UUID.nameUUIDFromBytes(UTF-8("kpss-os:knowledge-engine:v1:content-version:" +
 * kind + ":" + artifactId + ":" + publishSequence))}.
 *
 * <p>There is exactly ONE derivation in the module: this class DELEGATES to the W5-C {@link KeContentVersionIdentity}
 * (golden-tested against {@code contracts/conformance/knowledge-engine.content-hash.v1.golden.json}
 * {@code contentVersionIdentity[]}, byte-for-byte the TypeScript {@code keContentVersionId}). It only adds the typed
 * application entry points the backfill and the shadow apply use, plus the id of the publication EVENT that rides the
 * same transaction.
 *
 * <p>Pure and stateless; nothing here reads or writes a database.
 */
public final class ContentVersionIdentity {

  /** The name prefix of every ContentVersion id (the W5-C constant). */
  public static final String NAMESPACE = KeContentVersionIdentity.NAMESPACE;

  /**
   * The name prefix of the {@code knowledge_engine.content_version.published} event id. One ContentVersion has exactly
   * one publication event, so the event id is derived from the ContentVersion id: a replayed baseline can never mint a
   * second, different event for the same version.
   */
  public static final String PUBLISHED_EVENT_NAMESPACE = "kpss-os:knowledge-engine:v1:content-version-published-event";

  private ContentVersionIdentity() {}

  /** The exact name hashed into the ContentVersion id. */
  public static String name(KeArtifactKind kind, UUID artifactId, long publishSequence) {
    return KeContentVersionIdentity.name(kind, artifactId, publishSequence);
  }

  /** The deterministic {@code content_version.id} of (kind, artifact, publish sequence). */
  public static UUID of(KeArtifactKind kind, UUID artifactId, long publishSequence) {
    return KeContentVersionIdentity.id(kind, artifactId, publishSequence);
  }

  /** The deterministic id for a kind given by its wire value ({@code concept}, {@code fact_node}, {@code block}, {@code page}). */
  public static UUID of(String kindWireValue, UUID artifactId, long publishSequence) {
    return of(KeArtifactKind.fromWire(kindWireValue), artifactId, publishSequence);
  }

  /** True iff {@code contentVersionId} is the deterministic id of the triple. Never throws. */
  public static boolean isIdFor(UUID contentVersionId, KeArtifactKind kind, UUID artifactId, long publishSequence) {
    if (contentVersionId == null || artifactId == null) {
      return false;
    }
    return KeContentVersionIdentity.isIdFor(contentVersionId.toString(), kind, artifactId.toString(), publishSequence);
  }

  /** The deterministic {@code eventId} of the publication event of one ContentVersion. */
  public static UUID publishedEventId(UUID contentVersionId) {
    Objects.requireNonNull(contentVersionId, "contentVersionId");
    return UUID.nameUUIDFromBytes(
        (PUBLISHED_EVENT_NAMESPACE + ":" + contentVersionId).getBytes(StandardCharsets.UTF_8));
  }
}
