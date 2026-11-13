package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJsonException;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * One Core Knowledge Engine LEGACY MUTATION FACT ({@code knowledge_engine.legacy.mutation_recorded} v1,
 * {@code contracts/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json}; W5-C) as the Spring shadow apply
 * reads it: the envelope identity ({@code eventId}, the global stream {@code aggregateVersion}, the Core commit time
 * {@code occurredAt}) and the payload — {@code op}, the Core-resolved {@code actor}, the op's {@code input}, everything
 * Core {@code generated} (ids, {@code created_at} / {@code updated_at}, {@code seq}, the CAS-observed {@code prior}
 * state), the {@code effects[]} with their post-state hashes, the optional {@code publication} and the validation
 * evidence.
 *
 * <p>{@link #parse(String)} reads the envelope with the strict T4 parser and checks the closed envelope shape (the
 * fixed type / producer / aggregate, the semver-major-1 version, lowercase uuids, a known op and table, sha256 hex
 * hashes, unique effect keys); anything else fails with {@link InvalidLegacyFactException}. The op-specific
 * {@code input} / {@code generated} members are decoded by each op's applier. Immutable.
 */
public final class LegacyMutationFact {

  static final String EVENT_TYPE = "knowledge_engine.legacy.mutation_recorded";
  static final String PRODUCER = "kpss-core";
  static final String AGGREGATE_TYPE = "knowledge_engine_authoring";
  static final String AGGREGATE_ID = "global";

  private static final Pattern VERSION = Pattern.compile("1\\.\\d+\\.\\d+");
  private static final Pattern LOWER_UUID = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  private static final Pattern SHA256_HEX = Pattern.compile("[0-9a-f]{64}");
  private static final Pattern SEMVER = Pattern.compile("[0-9]+\\.[0-9]+\\.[0-9]+");
  private static final Pattern LINEAGE_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

  /** One row the op inserted, updated or deleted ({@code postStateHash} {@code null} = deleted). */
  public record Effect(KeAuthoringTable table, String key, String postStateHash) {
    public Effect {
      Objects.requireNonNull(table, "table");
      Objects.requireNonNull(key, "key");
    }

    /** The {@code table + key} identity of the row. */
    public String rowId() {
      return table.wireValue() + "\u0000" + key;
    }
  }

  /** The artifact the op published, with the content hash of its published body after the commit. */
  public record Publication(KeArtifactKind kind, UUID artifactId, String semver, String bodyHash) {
    public Publication {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(artifactId, "artifactId");
      Objects.requireNonNull(bodyHash, "bodyHash");
    }
  }

  private final String eventId;
  private final long sequence;
  private final Instant occurredAt;
  private final String occurredAtText;
  private final String correlationId;
  private final KeAuthoringOp op;
  private final UUID actorUserId;
  private final AuthoringRole actorRole;
  private final ObjectNode input;
  private final ObjectNode generated;
  private final List<Effect> effects;
  private final Publication publication;
  private final List<ObjectNode> validationResults;

  private LegacyMutationFact(
      String eventId,
      long sequence,
      Instant occurredAt,
      String occurredAtText,
      String correlationId,
      KeAuthoringOp op,
      UUID actorUserId,
      AuthoringRole actorRole,
      ObjectNode input,
      ObjectNode generated,
      List<Effect> effects,
      Publication publication,
      List<ObjectNode> validationResults) {
    this.eventId = eventId;
    this.sequence = sequence;
    this.occurredAt = occurredAt;
    this.occurredAtText = occurredAtText;
    this.correlationId = correlationId;
    this.op = op;
    this.actorUserId = actorUserId;
    this.actorRole = actorRole;
    this.input = input;
    this.generated = generated;
    this.effects = effects;
    this.publication = publication;
    this.validationResults = validationResults;
  }

  /**
   * Parses one envelope (JSON text, e.g. a {@code platform_event_backbone} row or a corpus entry).
   *
   * @throws InvalidLegacyFactException when the text is not a strict, canonicalizable JSON object of the closed
   *     envelope shape
   */
  public static LegacyMutationFact parse(String envelopeJson) {
    if (envelopeJson == null) {
      throw new InvalidLegacyFactException("the envelope is null");
    }
    JsonNode node;
    try {
      node = KeCanonicalJson.parseStrict(envelopeJson);
    } catch (KeCanonicalJsonException e) {
      throw new InvalidLegacyFactException("the envelope is not strict JSON (" + e.getMessage() + ")", e);
    }
    return of(node);
  }

  /** Reads an already-parsed envelope (see {@link #parse(String)}). */
  public static LegacyMutationFact of(JsonNode envelope) {
    ObjectNode e = object(envelope, "envelope");
    if (!KeCanonicalJson.isCanonicalizable(e)) {
      throw new InvalidLegacyFactException("the envelope is not RFC 8785-canonicalizable");
    }
    requireConst(e, "type", EVENT_TYPE);
    requireConst(e, "producer", PRODUCER);
    requireConst(e, "aggregateType", AGGREGATE_TYPE);
    requireConst(e, "aggregateId", AGGREGATE_ID);
    String version = text(e, "version");
    if (!VERSION.matcher(version).matches()) {
      throw new InvalidLegacyFactException("envelope version " + version + " is not 1.x.y");
    }
    String eventId = lowerUuid(e, "eventId");
    Long aggregateVersion = integral(e.get("aggregateVersion"));
    if (aggregateVersion == null || aggregateVersion < 1) {
      throw new InvalidLegacyFactException("aggregateVersion must be an integer >= 1");
    }
    String occurredAtText = text(e, "occurredAt");
    Instant occurredAt;
    try {
      occurredAt = Instant.parse(occurredAtText);
    } catch (DateTimeParseException ex) {
      throw new InvalidLegacyFactException("occurredAt is not an RFC 3339 instant", ex);
    }
    String correlationId = text(e, "correlationId");
    if (!LINEAGE_ID.matcher(correlationId).matches()) {
      throw new InvalidLegacyFactException("correlationId is not a LineageId");
    }

    ObjectNode payload = object(e.get("payload"), "payload");
    KeAuthoringOp op;
    try {
      op = KeAuthoringOp.fromWire(text(payload, "op"));
    } catch (IllegalArgumentException ex) {
      throw new InvalidLegacyFactException("payload.op is not a KeAuthoringOp", ex);
    }
    ObjectNode actor = object(payload.get("actor"), "payload.actor");
    UUID actorUserId = UUID.fromString(lowerUuid(actor, "userId"));
    AuthoringRole actorRole =
        AuthoringRole.fromWire(text(actor, "role")).orElseThrow(() -> new InvalidLegacyFactException("payload.actor.role is not a KE role"));
    ObjectNode input = object(payload.get("input"), "payload.input");
    ObjectNode generated = object(payload.get("generated"), "payload.generated");

    JsonNode effectsNode = payload.get("effects");
    if (effectsNode == null || !effectsNode.isArray() || effectsNode.isEmpty()) {
      throw new InvalidLegacyFactException("payload.effects must be a non-empty array");
    }
    List<Effect> effects = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (JsonNode item : effectsNode) {
      ObjectNode effect = object(item, "payload.effects[]");
      KeAuthoringTable table;
      try {
        table = KeAuthoringTable.fromWire(text(effect, "table"));
      } catch (IllegalArgumentException ex) {
        throw new InvalidLegacyFactException("an effect names an unknown table", ex);
      }
      String key = text(effect, "key");
      if (key.length() < 2) {
        throw new InvalidLegacyFactException("an effect key is too short");
      }
      JsonNode hash = effect.get("postStateHash");
      if (hash == null || !(hash.isNull() || (hash.isTextual() && SHA256_HEX.matcher(hash.textValue()).matches()))) {
        throw new InvalidLegacyFactException("an effect postStateHash is neither null nor sha256 hex");
      }
      Effect parsed = new Effect(table, key, hash.isNull() ? null : hash.textValue());
      if (!seen.add(parsed.rowId())) {
        throw new InvalidLegacyFactException("two effects name the same row");
      }
      effects.add(parsed);
    }

    Publication publication = null;
    JsonNode pub = payload.get("publication");
    if (pub != null && !pub.isNull()) {
      ObjectNode p = object(pub, "payload.publication");
      KeArtifactKind kind;
      try {
        kind = KeArtifactKind.fromWire(text(p, "kind"));
      } catch (IllegalArgumentException ex) {
        throw new InvalidLegacyFactException("publication.kind is not an artifact kind", ex);
      }
      JsonNode semverNode = p.get("semver");
      String semver = null;
      if (semverNode == null || !(semverNode.isNull() || semverNode.isTextual())) {
        throw new InvalidLegacyFactException("publication.semver must be text or null");
      }
      if (semverNode.isTextual()) {
        semver = semverNode.textValue();
        if (!SEMVER.matcher(semver).matches()) {
          throw new InvalidLegacyFactException("publication.semver is not MAJOR.MINOR.PATCH");
        }
      }
      String bodyHash = text(p, "bodyHash");
      if (!SHA256_HEX.matcher(bodyHash).matches()) {
        throw new InvalidLegacyFactException("publication.bodyHash is not sha256 hex");
      }
      publication = new Publication(kind, UUID.fromString(lowerUuid(p, "artifactId")), semver, bodyHash);
    }

    List<ObjectNode> validationResults = new ArrayList<>();
    JsonNode vr = payload.get("validationResults");
    if (vr == null || vr.isNull()) {
      vr = generated.get("validationResults"); // carried in `generated` by an op outside KE_VALIDATION_WRITING_OPS
    }
    if (vr != null && !vr.isNull()) {
      if (!vr.isArray()) {
        throw new InvalidLegacyFactException("validationResults must be an array");
      }
      for (JsonNode row : vr) {
        validationResults.add(object(row, "validationResults[]").deepCopy());
      }
    }

    return new LegacyMutationFact(
        eventId,
        aggregateVersion,
        occurredAt,
        occurredAtText,
        correlationId,
        op,
        actorUserId,
        actorRole,
        input.deepCopy(),
        generated.deepCopy(),
        List.copyOf(effects),
        publication,
        List.copyOf(validationResults));
  }

  public String eventId() {
    return eventId;
  }

  /** The global authoring stream sequence ({@code aggregateVersion}). */
  public long sequence() {
    return sequence;
  }

  /** The Core commit time of the op — the {@code published_at} of a {@code LEGACY_SHADOW} ContentVersion. */
  public Instant occurredAt() {
    return occurredAt;
  }

  /** {@link #occurredAt()} exactly as Core wrote it (RFC 3339 UTC, six fractional digits). */
  public String occurredAtText() {
    return occurredAtText;
  }

  public String correlationId() {
    return correlationId;
  }

  public KeAuthoringOp op() {
    return op;
  }

  public UUID actorUserId() {
    return actorUserId;
  }

  public AuthoringRole actorRole() {
    return actorRole;
  }

  /** {@code generated.actorSource} ({@code bound} / {@code derived} / {@code unresolved}), or {@code null}. */
  public String actorSource() {
    JsonNode source = generated.get("actorSource");
    return source != null && source.isTextual() ? source.textValue() : null;
  }

  /** A copy of the op's {@code input}. */
  public ObjectNode input() {
    return input.deepCopy();
  }

  /** A copy of {@code generated}. */
  public ObjectNode generated() {
    return generated.deepCopy();
  }

  public List<Effect> effects() {
    return effects;
  }

  /** The publication, or {@code null} when the op published nothing. */
  public Publication publication() {
    return publication;
  }

  /** The {@code validation_result} rows the op wrote (payload {@code validationResults}, else {@code generated.validationResults}). */
  public List<ObjectNode> validationResults() {
    return validationResults.stream().map(ObjectNode::deepCopy).toList();
  }

  /** A copy of this fact with different effects / publication / actor — for tests that tamper with a recorded fact. */
  LegacyMutationFact with(List<Effect> newEffects, Publication newPublication, UUID newActorUserId, AuthoringRole newActorRole) {
    return new LegacyMutationFact(
        eventId,
        sequence,
        occurredAt,
        occurredAtText,
        correlationId,
        op,
        newActorUserId,
        newActorRole,
        input,
        generated,
        List.copyOf(newEffects),
        newPublication,
        validationResults);
  }

  // -------------------------------------------------------------------------------------------------------------------

  static ObjectNode object(JsonNode node, String what) {
    if (node == null || !node.isObject()) {
      throw new InvalidLegacyFactException(what + " must be a JSON object");
    }
    return (ObjectNode) node;
  }

  static String text(JsonNode parent, String field) {
    JsonNode value = parent.get(field);
    if (value == null || !value.isTextual()) {
      throw new InvalidLegacyFactException(field + " must be text");
    }
    return value.textValue();
  }

  static String lowerUuid(JsonNode parent, String field) {
    String value = text(parent, field);
    if (!LOWER_UUID.matcher(value).matches()) {
      throw new InvalidLegacyFactException(field + " must be a lowercase uuid");
    }
    return value;
  }

  private static void requireConst(JsonNode parent, String field, String expected) {
    if (!expected.equals(text(parent, field))) {
      throw new InvalidLegacyFactException(field + " must be " + expected);
    }
  }

  /**
   * The value of an integral JSON number, or {@code null} when {@code node} is not one. The strict T4 parser keeps ES
   * Number semantics (a double), so {@code 1} may arrive as a floating node: any finite number without a fractional
   * part inside the safe-integer range counts.
   */
  static Long integral(JsonNode node) {
    if (node == null || !node.isNumber()) {
      return null;
    }
    if (node.isIntegralNumber()) {
      return node.canConvertToLong() ? node.longValue() : null;
    }
    double d = node.doubleValue();
    if (Double.isNaN(d) || Double.isInfinite(d) || d != Math.rint(d) || Math.abs(d) > 9007199254740991d) {
      return null;
    }
    return (long) d;
  }

  /** An empty array node (helper for appliers). */
  static ArrayNode emptyArray() {
    return JsonNodeFactory.instance.arrayNode();
  }
}
