package dev.kpssos.platform.knowledgeengine.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.canonical.KePublishedBodies;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Deliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.NotDeliverable;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;

/**
 * The owner side of {@code knowledgeEngine.getContentVersionDelivery} v1 (WAVE6_EXECUTION_BRIEF §4 W6-S; contract {@code
 * contracts/schema/queries/knowledge-engine.get-content-version-delivery.v1.json}): the learner-safe delivery of ONE
 * published Knowledge Engine ContentVersion, fetched by the content-api materializer (W6-M) because the {@code
 * knowledge_engine.content_version.published} event carries identity + {@code contentHash} only (C3).
 *
 * <p>Per request, in ONE consistent read ({@link Reader#snapshot}):
 *
 * <ol>
 *   <li>the {@code knowledge_engine.content_version} row by id — absent → {@link NotFound};
 *   <li>the stored body is parsed strictly and must be a valid closed published body whose {@code kind} / {@code
 *       artifactId} equal the row's {@code artifact_kind} / {@code artifact_id} and which hashes ({@link
 *       KeContentHash#contentHash}) to the row's {@code content_hash} — otherwise {@link IntegrityFailure} (fail closed:
 *       nothing is projected or served);
 *   <li>for a page only, the {@code kind = block} ContentVersion rows of exactly the blocks it pins (ids, publish
 *       sequence, legacy semver — no body), handed to W6-K's {@link PageBlockResolver};
 *   <li>W6-K's pure {@code ke-delivery-v1} projection ({@link DeliveryProjection}) — a {@link NotDeliverable} outcome is
 *       answered as {@link Held} (the materializer records a HELD entry, T5; never an incident).
 * </ol>
 *
 * <p>NOTHING ELSE is read: no {@code knowledge_engine.edge} row (C7 no-edge rule, T9 — assessments are projected with
 * {@code edges: []}), no mirror table, no draft. TIME DEPENDENCE (C7, accepted and recorded): a page's tracking pins
 * resolve at THIS call's read time, so two answers for the same page are byte-identical only while no tracked block is
 * re-published in between.
 *
 * <p>Stateless and thread-safe; it writes nothing.
 */
public final class ContentVersionDeliveryQueryService {

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  /** The ONE read port: a consistent, read-only snapshot of the Knowledge Engine publication history. */
  public interface Reader {

    /** Runs {@code work} inside one read-only snapshot (both reads see the same instant). */
    <T> T snapshot(Function<Snapshot, T> work);

    /** The reads available inside a snapshot. */
    interface Snapshot {

      /** The {@code content_version} row with this id (lowercase UUID text), if any. */
      Optional<StoredContentVersion> contentVersion(String contentVersionId);

      /**
       * Every {@code kind = block} {@code content_version} row whose {@code artifact_id} is one of {@code blockIds}
       * (identity, sequence and semver only — never a body), in a deterministic order.
       */
      List<PageBlockResolver.BlockCvRow> blockContentVersions(Set<String> blockIds);
    }
  }

  /**
   * One stored {@code knowledge_engine.content_version} row.
   *
   * @param id {@code id} (lowercase UUID text)
   * @param artifactKind {@code artifact_kind}
   * @param artifactId {@code artifact_id} (lowercase UUID text)
   * @param publishSequence {@code publish_sequence}
   * @param bodyText {@code body::text} (the stored JSONB as text)
   * @param contentHash {@code content_hash}
   */
  public record StoredContentVersion(
      String id, String artifactKind, String artifactId, long publishSequence, String bodyText, String contentHash) {

    /** Never prints the body. */
    @Override
    public String toString() {
      return "StoredContentVersion[" + id + ", " + artifactKind + ", sequence=" + publishSequence + "]";
    }
  }

  /** The answer of one delivery request. */
  public sealed interface Result permits Delivered, NotFound, Held, IntegrityFailure {}

  /**
   * The contract response {@code KeGetContentVersionDeliveryResponse} (closed, every field present, contract member
   * order).
   */
  public record Delivered(ObjectNode response) implements Result {
    public Delivered {
      Objects.requireNonNull(response, "response");
      response = response.deepCopy();
    }

    /** A deep copy of the response. */
    @Override
    public ObjectNode response() {
      return response.deepCopy();
    }

    @Override
    public String toString() {
      return "Delivered[" + response.path("contentVersionId").asText() + "]";
    }
  }

  /** {@code NOT_FOUND}: no ContentVersion with that id. */
  public record NotFound() implements Result {}

  /** {@code NOT_DELIVERABLE}: the projection refuses the ContentVersion (a HOLD, never an incident). */
  public record Held(DeliveryOutcome.Reason reason, String detail) implements Result {
    public Held {
      Objects.requireNonNull(reason, "reason");
      detail = detail == null ? "" : detail;
    }
  }

  /** {@code INTEGRITY_FAILURE}: the stored row does not verify; nothing is projected (fail closed). */
  public record IntegrityFailure(String detail) implements Result {
    public IntegrityFailure {
      detail = detail == null ? "" : detail;
    }
  }

  private final Reader reader;

  public ContentVersionDeliveryQueryService(Reader reader) {
    this.reader = Objects.requireNonNull(reader, "reader");
  }

  /**
   * The delivery of one ContentVersion.
   *
   * @param contentVersionId a lowercase canonical UUID (the contract's {@code KeLowerUuid})
   * @throws IllegalArgumentException when {@code contentVersionId} is not a lowercase canonical UUID (the transport
   *     validates before calling)
   */
  public Result deliver(String contentVersionId) {
    if (!KePublishedBodies.isLowerUuid(contentVersionId)) {
      throw new IllegalArgumentException("contentVersionId must be a lowercase canonical UUID");
    }
    return reader.snapshot(snapshot -> deliver(snapshot, contentVersionId));
  }

  private static Result deliver(Reader.Snapshot snapshot, String contentVersionId) {
    Optional<StoredContentVersion> found = snapshot.contentVersion(contentVersionId);
    if (found.isEmpty()) return new NotFound();
    StoredContentVersion row = found.get();
    if (!contentVersionId.equals(row.id())) return new IntegrityFailure("the stored row answers another id");

    JsonNode body;
    try {
      body = KeCanonicalJson.parseStrict(row.bodyText());
    } catch (IllegalArgumentException e) { // KeCanonicalJsonException included
      return new IntegrityFailure("the stored body is not strict JSON");
    }
    if (!KePublishedBodies.isPublishedArtifactBody(body)) {
      return new IntegrityFailure("the stored body is not a valid closed published body");
    }
    if (!body.get("kind").textValue().equals(row.artifactKind()) || !body.get("artifactId").textValue().equals(row.artifactId())) {
      return new IntegrityFailure("the stored body names another artifact than its row");
    }
    if (!KeContentHash.contentHash(body).equals(row.contentHash())) {
      return new IntegrityFailure("the stored body does not hash to its content_hash");
    }

    DeliveryOutcome outcome;
    if ("page".equals(row.artifactKind())) {
      Set<String> blockIds = new TreeSet<>();
      for (PageBlockResolver.Pin pin : PageBlockResolver.pinsOf(body)) blockIds.add(pin.blockId());
      List<PageBlockResolver.BlockCvRow> rows = blockIds.isEmpty() ? List.of() : snapshot.blockContentVersions(blockIds);
      outcome = DeliveryProjection.project(body, rows);
    } else {
      outcome = DeliveryProjection.project(body);
    }
    return switch (outcome) {
      case NotDeliverable held -> new Held(held.reason(), held.detail());
      case Deliverable deliverable -> new Delivered(response(row, deliverable));
    };
  }

  /** The contract response, members in the contract order. */
  private static ObjectNode response(StoredContentVersion row, Deliverable deliverable) {
    ObjectNode out = NODES.objectNode();
    out.put("contentVersionId", row.id());
    out.put("artifactKind", row.artifactKind());
    out.put("artifactId", row.artifactId());
    out.put("publishSequence", row.publishSequence());
    out.put("contentHash", row.contentHash());
    out.put("deliveryProjectionVersion", DeliveryProjection.PROJECTION_VERSION);
    out.set("deliveryBody", deliverable.deliveryBody().json());
    out.put("deliveryHash", deliverable.deliveryHash());
    ArrayNode resolved = out.putArray("resolvedBlocks");
    for (PageBlockResolver.ResolvedBlock block : deliverable.deliveryBody().resolvedBlocks()) resolved.add(block.toJson());
    return out;
  }
}
