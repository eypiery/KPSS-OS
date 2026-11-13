package dev.kpssos.platform.knowledgeengine.publication;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.identity.ContentVersionIdentity;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * The {@code knowledge_engine.content_version.published} v1 outbox envelope of one ContentVersion
 * ({@code contracts/schema/events/knowledge-engine-content-version-published.v1.json}; brief §1 C12): IDENTITY PLUS
 * HASH, NEVER THE BODY. The payload is closed — exactly the nine contract fields — so the envelope stays far below the
 * {@code platform_outbox} 16384-byte CHECK whatever the body size.
 *
 * <p>{@code aggregateId} = the artifact id, {@code aggregateVersion} = {@code payload.publishSequence};
 * {@code eventId} = {@link ContentVersionIdentity#publishedEventId} (one event per ContentVersion, deterministic).
 */
public final class ContentVersionPublishedEvent {

  public static final String EVENT_TYPE = "knowledge_engine.content_version.published";
  public static final String CONTRACT_VERSION = "1.0.0";
  public static final String PRODUCER = "platform-knowledge-engine";
  public static final String AGGREGATE_TYPE = "knowledge_engine_artifact";

  /** The nine closed payload fields, in contract order. */
  public static final java.util.List<String> PAYLOAD_FIELDS =
      java.util.List.of(
          "contentVersionId",
          "artifactKind",
          "artifactId",
          "publishSequence",
          "legacySemver",
          "contentHash",
          "origin",
          "publishedAt",
          "publishedAtSource");

  private static final Pattern LINEAGE_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
  private static final DateTimeFormatter RFC3339_MICROS =
      DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSSSS'Z'", Locale.ROOT).withZone(ZoneOffset.UTC);

  private ContentVersionPublishedEvent() {}

  /** RFC 3339 UTC with exactly six fractional digits (the precision PostgreSQL stores). */
  public static String formatInstant(Instant at) {
    return RFC3339_MICROS.format(at.truncatedTo(ChronoUnit.MICROS));
  }

  /**
   * The envelope of one ContentVersion.
   *
   * @param correlationId the strict LineageId of the run or request
   * @param causationId {@code null} at a genuine root (a baseline run); the legacy fact's event id for a shadow publish
   */
  public static OutboxEnvelope envelope(ContentVersionRecord version, String correlationId, String causationId) {
    Objects.requireNonNull(version, "version");
    if (correlationId == null || !LINEAGE_ID.matcher(correlationId).matches()) {
      throw new IllegalArgumentException("correlationId must be a strict LineageId");
    }
    String eventId = ContentVersionIdentity.publishedEventId(version.id()).toString();
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("contentVersionId", version.id().toString());
    payload.put("artifactKind", version.artifactKind());
    payload.put("artifactId", version.artifactId().toString());
    payload.put("publishSequence", (long) version.publishSequence());
    payload.put("legacySemver", version.legacySemver());
    payload.put("contentHash", version.contentHash());
    payload.put("origin", version.origin());
    payload.put("publishedAt", formatInstant(version.publishedAt()));
    payload.put("publishedAtSource", version.publishedAtSource());
    return new OutboxEnvelope(
        eventId,
        EVENT_TYPE,
        CONTRACT_VERSION,
        formatInstant(version.publishedAt()),
        PRODUCER,
        correlationId,
        causationId,
        AGGREGATE_TYPE,
        version.artifactId().toString(),
        (long) version.publishSequence(),
        null,
        null,
        payload);
  }
}
