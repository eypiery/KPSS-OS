package dev.kpssos.platform.knowledgeengine.publication;

import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeContentVersionOrigin;
import dev.kpssos.contracts.generated.KePublishedAtSource;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.identity.ContentVersionIdentity;
import dev.kpssos.platform.knowledgeengine.identity.LegacyArtifactRef;
import dev.kpssos.platform.knowledgeengine.publication.MirrorArtifactReader.ArtifactState;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.InvalidPublishedBodyException;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PublishedBody;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The MIGRATION BASELINE of one Knowledge Engine artifact (W5-F; MIGRATION_ROADMAP §M15.2; WAVE5_KE_QB_PLAN §2.2;
 * decision D1), run over the backfilled mirror at the snapshot watermark W:
 *
 * <ul>
 *   <li>{@code published} → ONE immutable ContentVersion: {@code publish_sequence = 1}, origin
 *       {@code MIGRATION_BASELINE}, {@code published_at} = the run's migration time with source {@code MIGRATION_TIME}
 *       (Core stores no publish time — nothing is fabricated), {@code legacy_semver} = the Core pointer (fact node,
 *       block), the body built by {@link PublishedBodyBuilder} and its {@code content_hash}; ITS publication event is
 *       appended to {@code platform_outbox} in the SAME transaction (FTA17); and a {@code CONTENT_VERSION} map row;
 *   <li>{@code draft} / {@code review} / {@code approved} → no ContentVersion; an {@code UNPUBLISHED} map row;
 *   <li>{@code deprecated} / {@code archived} → no ContentVersion (no history is presumed); a
 *       {@code NO_CONTENT_VERSION} map row with the reason (D1).
 * </ul>
 *
 * <p>Idempotent by deterministic identity: the ContentVersion id ({@link ContentVersionIdentity}) and the map ref
 * ({@link LegacyArtifactRef}) are derived, so a re-run inserts nothing and only VERIFIES what exists — a row that
 * exists with different identity or hash fails closed ({@link BaselinePublicationException}), never rewritten. The
 * outbox row is written only by the transaction that inserts its ContentVersion, so an artifact never gets two events.
 *
 * <p>All statements join the caller's transaction (the backfill DataSource).
 */
public final class BaselinePublicationService {

  /** The baseline publish sequence. */
  public static final int BASELINE_SEQUENCE = 1;

  private final JdbcClient jdbc;
  private final OutboxStore outbox;
  private final MirrorArtifactReader reader;

  public BaselinePublicationService(JdbcClient jdbc, OutboxStore outbox) {
    this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    this.outbox = Objects.requireNonNull(outbox, "outbox");
    this.reader = new MirrorArtifactReader(jdbc);
  }

  /**
   * The run-wide values of a baseline.
   *
   * @param watermark the snapshot watermark W (recorded in the D1 reason)
   * @param migrationTime the run's migration time — every baseline {@code published_at} and map {@code recorded_at}
   * @param correlationId the run's strict LineageId (outbox envelopes)
   */
  public record BaselineContext(long watermark, Instant migrationTime, String correlationId) {
    public BaselineContext {
      Objects.requireNonNull(migrationTime, "migrationTime");
      Objects.requireNonNull(correlationId, "correlationId");
      migrationTime = migrationTime.truncatedTo(ChronoUnit.MICROS);
    }
  }

  /** The map disposition (V016 {@code chk_legacy_ke_artifact_map_disposition}). */
  public enum Disposition {
    CONTENT_VERSION,
    NO_CONTENT_VERSION,
    UNPUBLISHED
  }

  /** What one {@link #publish} call did. */
  public record Outcome(
      KeArtifactKind kind,
      UUID artifactId,
      Disposition disposition,
      String legacyRef,
      UUID contentVersionId,
      String contentHash,
      boolean contentVersionInserted,
      boolean mapRowInserted) {}

  /** Artifact ids of one kind strictly after {@code after}, in id order. */
  public List<UUID> artifactIds(KeArtifactKind kind, UUID after, int limit) {
    return reader.idsAfter(kind, after, limit);
  }

  /**
   * Records the baseline of one artifact.
   *
   * @throws BaselinePublicationException fail closed (the caller rolls the unit back and reports)
   */
  public Outcome publish(KeArtifactKind kind, UUID artifactId, BaselineContext ctx) {
    ArtifactState state =
        reader
            .state(kind, artifactId)
            .orElseThrow(
                () ->
                    new BaselinePublicationException(
                        BaselinePublicationException.Reason.UNPUBLISHABLE_ARTIFACT, "the artifact is not in the mirror"));
    return switch (state.status()) {
      case Published -> publishContentVersion(state, ctx);
      case Deprecated, Archived ->
          recordWithoutContentVersion(
              state,
              Disposition.NO_CONTENT_VERSION,
              "D1: "
                  + state.status().wireValue()
                  + " at snapshot watermark "
                  + ctx.watermark()
                  + "; no publish history is presumed, so no ContentVersion is minted",
              ctx);
      case Draft, Review, Approved -> recordWithoutContentVersion(state, Disposition.UNPUBLISHED, null, ctx);
    };
  }

  // -------------------------------------------------------------------------------------------------------------------

  private Outcome publishContentVersion(ArtifactState state, BaselineContext ctx) {
    PublishedBody body = buildBody(state);
    UUID id = ContentVersionIdentity.of(state.kind(), state.id(), BASELINE_SEQUENCE);
    ContentVersionRecord record =
        new ContentVersionRecord(
            id,
            state.kind().wireValue(),
            state.id(),
            BASELINE_SEQUENCE,
            body.legacySemver(),
            body.canonicalJson(),
            body.contentHash(),
            KeContentVersionOrigin.MIGRATIONBASELINE.wireValue(),
            ctx.migrationTime(),
            KePublishedAtSource.MIGRATIONTIME.wireValue());
    boolean inserted = insertContentVersionIfAbsent(record);
    if (inserted) {
      outbox.append(ContentVersionPublishedEvent.envelope(record, ctx.correlationId(), null));
    } else {
      verifyExistingContentVersion(record);
    }
    String ref = LegacyArtifactRef.forContentVersion(state.kind(), state.id(), body.legacySemver(), BASELINE_SEQUENCE);
    boolean mapInserted =
        recordMapRow(ref, state, KeStatus.Published, id, Disposition.CONTENT_VERSION, null, ctx.migrationTime());
    return new Outcome(state.kind(), state.id(), Disposition.CONTENT_VERSION, ref, id, body.contentHash(), inserted, mapInserted);
  }

  private Outcome recordWithoutContentVersion(ArtifactState state, Disposition disposition, String reason, BaselineContext ctx) {
    String ref = LegacyArtifactRef.forBaselineState(state.kind(), state.id(), state.legacySemver(), state.status());
    boolean mapInserted = recordMapRow(ref, state, state.status(), null, disposition, reason, ctx.migrationTime());
    return new Outcome(state.kind(), state.id(), disposition, ref, null, null, false, mapInserted);
  }

  private PublishedBody buildBody(ArtifactState state) {
    try {
      Optional<PublishedBody> built =
          switch (state.kind()) {
            case Concept -> reader.concept(state.id()).map(PublishedBodyBuilder::concept);
            case FactNode -> reader.factNode(state.id()).map(PublishedBodyBuilder::factNode);
            case Block -> reader.block(state.id()).map(PublishedBodyBuilder::block);
            case Page -> reader.page(state.id()).map(PublishedBodyBuilder::page);
          };
      return built.orElseThrow(
          () ->
              new BaselinePublicationException(
                  BaselinePublicationException.Reason.UNPUBLISHABLE_ARTIFACT,
                  "published, but no publishable body (no version pointer or no version row at the pointer)"));
    } catch (InvalidPublishedBodyException e) {
      throw new BaselinePublicationException(BaselinePublicationException.Reason.UNPUBLISHABLE_ARTIFACT, e.getMessage());
    }
  }

  private boolean insertContentVersionIfAbsent(ContentVersionRecord v) {
    return jdbc.sql(
                "INSERT INTO knowledge_engine.content_version"
                    + " (id, artifact_kind, artifact_id, publish_sequence, legacy_semver, body, content_hash, origin,"
                    + "  published_at, published_at_source)"
                    + " VALUES (?::uuid, ?, ?::uuid, ?, ?, ?::jsonb, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
            .params(
                v.id().toString(),
                v.artifactKind(),
                v.artifactId().toString(),
                v.publishSequence(),
                v.legacySemver(),
                v.bodyJson(),
                v.contentHash(),
                v.origin(),
                v.publishedAt().atOffset(ZoneOffset.UTC),
                v.publishedAtSource())
            .update()
        == 1;
  }

  /** A re-run: the existing row must be the same ContentVersion (its first {@code published_at} stands). */
  private void verifyExistingContentVersion(ContentVersionRecord v) {
    List<String> existing =
        jdbc.sql(
                "SELECT concat_ws('|', artifact_kind, artifact_id::text, publish_sequence::text, coalesce(legacy_semver, '-'),"
                    + " content_hash, origin, published_at_source) FROM knowledge_engine.content_version WHERE id = ?::uuid")
            .param(v.id().toString())
            .query(String.class)
            .list();
    String expected =
        String.join(
            "|",
            v.artifactKind(),
            v.artifactId().toString(),
            Integer.toString(v.publishSequence()),
            v.legacySemver() == null ? "-" : v.legacySemver(),
            v.contentHash(),
            v.origin(),
            v.publishedAtSource());
    if (existing.size() != 1 || !existing.get(0).equals(expected)) {
      throw new BaselinePublicationException(
          BaselinePublicationException.Reason.CONFLICTING_CONTENT_VERSION,
          existing.isEmpty()
              ? "another ContentVersion already holds (kind, artifact, sequence 1)"
              : "ContentVersion " + v.id() + " exists with a different identity or content_hash");
    }
  }

  private boolean recordMapRow(
      String ref, ArtifactState state, KeStatus legacyStatus, UUID contentVersionId, Disposition disposition, String reason, Instant at) {
    boolean inserted =
        jdbc.sql(
                    "INSERT INTO knowledge_engine.legacy_ke_artifact_map"
                        + " (legacy_ref, artifact_kind, artifact_id, legacy_semver, legacy_status, content_version_id,"
                        + "  disposition, reason, recorded_at)"
                        + " VALUES (?, ?, ?::uuid, ?, ?, ?::uuid, ?, ?, ?) ON CONFLICT DO NOTHING")
                .params(
                    ref,
                    state.kind().wireValue(),
                    state.id().toString(),
                    state.legacySemver(),
                    legacyStatus.wireValue(),
                    contentVersionId == null ? null : contentVersionId.toString(),
                    disposition.name(),
                    reason,
                    at.atOffset(ZoneOffset.UTC))
                .update()
            == 1;
    if (!inserted) {
      List<String> existing =
          jdbc.sql(
                  "SELECT concat_ws('|', artifact_kind, artifact_id::text, coalesce(legacy_semver, '-'), legacy_status,"
                      + " coalesce(content_version_id::text, '-'), disposition, coalesce(reason, '-'))"
                      + " FROM knowledge_engine.legacy_ke_artifact_map WHERE legacy_ref = ?")
              .param(ref)
              .query(String.class)
              .list();
      String expected =
          String.join(
              "|",
              state.kind().wireValue(),
              state.id().toString(),
              state.legacySemver() == null ? "-" : state.legacySemver(),
              legacyStatus.wireValue(),
              contentVersionId == null ? "-" : contentVersionId.toString(),
              disposition.name(),
              reason == null ? "-" : reason);
      if (existing.size() != 1 || !existing.get(0).equals(expected)) {
        throw new BaselinePublicationException(
            BaselinePublicationException.Reason.CONFLICTING_MAP_ROW,
            existing.isEmpty() ? "the map insert hit another unique key" : "map row " + ref + " exists with different content");
      }
    }
    return inserted;
  }
}
