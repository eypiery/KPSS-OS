package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeContentVersionOrigin;
import dev.kpssos.contracts.generated.KePublishedAtSource;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.identity.ContentVersionIdentity;
import dev.kpssos.platform.knowledgeengine.identity.LegacyArtifactRef;
import dev.kpssos.platform.knowledgeengine.publication.ContentVersionPublishedEvent;
import dev.kpssos.platform.knowledgeengine.publication.MirrorArtifactReader;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.InvalidPublishedBodyException;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PublishedBody;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * SHADOW PUBLICATION (W5-G1; WAVE5_KE_QB_PLAN §2.2; MIGRATION_ROADMAP §M15.2): when a Core publishing op published an
 * artifact ({@code lifecycle.transition} to {@code published}, {@code fact_node.promote_version}, a successful
 * {@code block.promote_update_version}), Spring mints the next immutable ContentVersion of that artifact in the SAME
 * transaction as the mirror writes:
 *
 * <ul>
 *   <li>{@code publish_sequence = last + 1} over the artifact's existing ContentVersions (a baseline is sequence 1);
 *   <li>{@code origin = LEGACY_SHADOW}, {@code published_at} = the fact's Core commit time ({@code occurredAt}) with
 *       {@code published_at_source = LEGACY_FACT} — nothing is fabricated;
 *   <li>the body is built from the mirror AFTER the writes ({@link PublishedBodyBuilder}, the Core
 *       {@code buildKePublishedBody} port) and its {@code content_hash} must equal {@code publication.bodyHash} —
 *       otherwise {@link ParityIncidentKind#PUBLICATION_MISMATCH};
 *   <li>a {@code legacy_ke_artifact_map} row with the ContentVersion ref (brief §7 W3-7:
 *       {@link LegacyArtifactRef#forContentVersion}, one ref per publish sequence) and the
 *       {@code knowledge_engine.content_version.published} outbox event
 *       ({@link ContentVersionPublishedEvent#envelope}, causation = the fact's event id).
 * </ul>
 *
 * Decision D5: only the published artifact itself gets a version — a block promote never mints a page version (pages
 * pin block versions; Core does the same). An op whose Core fact carries no publication mints nothing; if the mirror
 * WOULD yield a publishable body for an artifact the op moved to {@code published}, Core and Spring disagree and the
 * apply fails with {@link ParityIncidentKind#PUBLICATION_MISMATCH}.
 */
final class ShadowPublisher {

  private final JdbcClient jdbc;
  private final OutboxStore outbox;
  private final MirrorArtifactReader reader;

  ShadowPublisher(JdbcClient jdbc, OutboxStore outbox) {
    this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    this.outbox = Objects.requireNonNull(outbox, "outbox");
    this.reader = new MirrorArtifactReader(jdbc);
  }

  /** Mints what the op published (or verifies it published nothing). @return the minted ContentVersions */
  List<ContentVersionRecord> settle(ApplyContext ctx, GraphOpApplier applier) {
    LegacyMutationFact fact = ctx.fact;
    LegacyMutationFact.Publication publication = fact.publication();
    ApplyContext.PublishTarget target = ctx.publishTarget();
    if (!applier.mayPublish()) {
      if (publication != null) {
        throw new ApplyRejected(ParityIncidentKind.INVALID_FACT, fact.op().wireValue() + " is not a publishing op but carries a publication");
      }
      return List.of();
    }
    if (publication == null) {
      if (target != null && body(target.kind(), target.artifactId()).isPresent()) {
        throw new ApplyRejected(
            ParityIncidentKind.PUBLICATION_MISMATCH,
            "Core recorded no publication, but the mirror yields a publishable " + target.kind().wireValue() + " body");
      }
      return List.of();
    }
    if (target == null || target.kind() != publication.kind() || !target.artifactId().equals(publication.artifactId())) {
      throw new ApplyRejected(
          ParityIncidentKind.PUBLICATION_MISMATCH,
          "Core published " + publication.kind().wireValue() + " " + publication.artifactId() + ", the Spring apply published "
              + (target == null ? "nothing" : target.kind().wireValue() + " " + target.artifactId()));
    }
    PublishedBody body =
        body(publication.kind(), publication.artifactId())
            .orElseThrow(() -> new ApplyRejected(ParityIncidentKind.PUBLICATION_MISMATCH, "the mirror yields no publishable body"));
    if (!body.contentHash().equals(publication.bodyHash())) {
      throw new ApplyRejected(ParityIncidentKind.PUBLICATION_MISMATCH, "the Spring body content_hash differs from publication.bodyHash");
    }
    if (!Objects.equals(body.legacySemver(), publication.semver())) {
      throw new ApplyRejected(ParityIncidentKind.PUBLICATION_MISMATCH, "the Spring version pointer differs from publication.semver");
    }
    return List.of(mint(fact, body));
  }

  private Optional<PublishedBody> body(KeArtifactKind kind, UUID id) {
    try {
      return switch (kind) {
        case Concept -> reader.concept(id).map(PublishedBodyBuilder::concept);
        case FactNode -> reader.factNode(id).map(PublishedBodyBuilder::factNode);
        case Block -> reader.block(id).map(PublishedBodyBuilder::block);
        case Page -> reader.page(id).map(PublishedBodyBuilder::page);
      };
    } catch (InvalidPublishedBodyException e) {
      throw new ApplyRejected(ParityIncidentKind.PUBLICATION_MISMATCH, "the mirror body violates the closed W5-C body contract: " + e.getMessage());
    }
  }

  private ContentVersionRecord mint(LegacyMutationFact fact, PublishedBody body) {
    int sequence =
        jdbc.sql("SELECT coalesce(max(publish_sequence), 0) + 1 FROM knowledge_engine.content_version WHERE artifact_kind = ? AND artifact_id = ?::uuid")
            .params(body.kind().wireValue(), body.artifactId().toString())
            .query(Integer.class)
            .single();
    ContentVersionRecord record =
        new ContentVersionRecord(
            ContentVersionIdentity.of(body.kind(), body.artifactId(), sequence),
            body.kind().wireValue(),
            body.artifactId(),
            sequence,
            body.legacySemver(),
            body.canonicalJson(),
            body.contentHash(),
            KeContentVersionOrigin.LEGACYSHADOW.wireValue(),
            fact.occurredAt().truncatedTo(ChronoUnit.MICROS),
            KePublishedAtSource.LEGACYFACT.wireValue());
    jdbc.sql(
            "INSERT INTO knowledge_engine.content_version (id, artifact_kind, artifact_id, publish_sequence, legacy_semver, body, content_hash,"
                + " origin, published_at, published_at_source) VALUES (?::uuid, ?, ?::uuid, ?, ?, ?::jsonb, ?, ?, ?, ?)")
        .params(
            record.id().toString(),
            record.artifactKind(),
            record.artifactId().toString(),
            record.publishSequence(),
            record.legacySemver(),
            record.bodyJson(),
            record.contentHash(),
            record.origin(),
            record.publishedAt().atOffset(ZoneOffset.UTC),
            record.publishedAtSource())
        .update();
    jdbc.sql(
            "INSERT INTO knowledge_engine.legacy_ke_artifact_map (legacy_ref, artifact_kind, artifact_id, legacy_semver, legacy_status,"
                + " content_version_id, disposition, reason, recorded_at) VALUES (?, ?, ?::uuid, ?, ?, ?::uuid, 'CONTENT_VERSION', NULL, ?)")
        .params(
            LegacyArtifactRef.forContentVersion(body.kind(), body.artifactId(), body.legacySemver(), sequence),
            record.artifactKind(),
            record.artifactId().toString(),
            record.legacySemver(),
            KeStatus.Published.wireValue(),
            record.id().toString(),
            record.publishedAt().atOffset(ZoneOffset.UTC))
        .update();
    outbox.append(ContentVersionPublishedEvent.envelope(record, fact.correlationId(), fact.eventId()));
    return record;
  }
}
