package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The state of ONE apply: the fact, the typed accessors over its {@code input} / {@code generated} members (a missing
 * or malformed value is an {@link InvalidLegacyFactException}), the rows the Spring writes TOUCHED (the Spring side of
 * the effect comparison — the analogue of the Core recorder's {@code touch} / {@code touchWhere}), the artifact the op
 * published, and the {@link GraphMirror} the appliers write through. Not thread-safe; one per apply. It is also the
 * {@link KeApplyScope} handed to the W5-G2 extension appliers and guards of the shared dispatcher.
 */
final class ApplyContext implements KeApplyScope {

  /** Core inputs carry uuids as the caller sent them; the database (and every row key) stores them lowercase. */
  private static final Pattern UUID_TEXT = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private static final Pattern TIMESTAMP = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z");

  /** One row the Spring writes touched, by its key-column object and canonical key. */
  record Touched(KeAuthoringTable table, ObjectNode key, String canonicalKey) {
    String rowId() {
      return table.wireValue() + "\u0000" + canonicalKey;
    }
  }

  /** The artifact the op's publishing step selected (a status CAS to {@code published}, a successful promote). */
  record PublishTarget(KeArtifactKind kind, UUID artifactId) {}

  final LegacyMutationFact fact;
  final GraphMirror mirror;
  private final JdbcClient jdbc;
  private final ObjectNode input;
  private final ObjectNode generated;
  private final Map<String, Touched> touched = new LinkedHashMap<>();
  private PublishTarget publishTarget;

  ApplyContext(LegacyMutationFact fact, JdbcClient jdbc) {
    this.fact = Objects.requireNonNull(fact, "fact");
    this.input = fact.input();
    this.generated = fact.generated();
    this.jdbc = jdbc;
    this.mirror = new GraphMirror(jdbc, this);
  }

  // ---- touched rows -------------------------------------------------------------------------------------------------

  /** Records that the apply inserted, updated or deleted the row of {@code table} with key-column object {@code key}. */
  @Override
  public void touch(KeAuthoringTable table, ObjectNode key) {
    Touched t = new Touched(table, key.deepCopy(), KeCanonicalJson.canonicalize(key));
    touched.putIfAbsent(t.rowId(), t);
  }

  Collection<Touched> touched() {
    return List.copyOf(touched.values());
  }

  void publishes(KeArtifactKind kind, UUID artifactId) {
    if (publishTarget != null) {
      throw new ApplyRejected(ParityIncidentKind.INVALID_FACT, "an op publishes at most one artifact");
    }
    publishTarget = new PublishTarget(kind, artifactId);
  }

  PublishTarget publishTarget() {
    return publishTarget;
  }

  // ---- input --------------------------------------------------------------------------------------------------------

  @Override
  public JsonNode inputNode(String field) {
    JsonNode value = input.get(field);
    if (value == null) {
      throw new InvalidLegacyFactException("input." + field + " is missing");
    }
    return value;
  }

  @Override
  public ObjectNode inputObject(String field) {
    return LegacyMutationFact.object(inputNode(field), "input." + field);
  }

  @Override
  public String inputText(String field) {
    return text(input, field, "input");
  }

  @Override
  public String inputTextOrNull(String field) {
    return textOrNull(input, field, "input");
  }

  @Override
  public UUID inputUuid(String field) {
    return uuid(input, field, "input");
  }

  @Override
  public UUID inputUuidOrNull(String field) {
    String value = textOrNull(input, field, "input");
    return value == null ? null : toUuid(value, "input." + field);
  }

  @Override
  public int inputInt(String field) {
    Long value = LegacyMutationFact.integral(inputNode(field));
    if (value == null || value < Integer.MIN_VALUE || value > Integer.MAX_VALUE) {
      throw new InvalidLegacyFactException("input." + field + " must be an integer");
    }
    return value.intValue();
  }

  // ---- generated ----------------------------------------------------------------------------------------------------

  /** The generated values ({@code id}, {@code seq}, {@code created_at}, {@code updated_at}) of the row with this key. */
  @Override
  public ObjectNode generatedRow(KeAuthoringTable table, ObjectNode key) {
    String canonicalKey = KeCanonicalJson.canonicalize(key);
    for (ObjectNode row : generatedRows()) {
      if (table.wireValue().equals(row.path("table").asText(null)) && canonicalKey.equals(row.path("key").asText(null))) {
        return LegacyMutationFact.object(row.get("values"), "generated.rows[].values");
      }
    }
    throw new InvalidLegacyFactException("generated.rows has no " + table.wireValue() + " row " + canonicalKey);
  }

  /** The generated values of the ONLY generated row of {@code table} (a row whose key Core generated). */
  @Override
  public ObjectNode onlyGeneratedRow(KeAuthoringTable table) {
    List<ObjectNode> found = new ArrayList<>();
    for (ObjectNode row : generatedRows()) {
      if (table.wireValue().equals(row.path("table").asText(null))) {
        found.add(LegacyMutationFact.object(row.get("values"), "generated.rows[].values"));
      }
    }
    if (found.size() != 1) {
      throw new InvalidLegacyFactException("generated.rows holds " + found.size() + " " + table.wireValue() + " rows, expected exactly one");
    }
    return found.get(0);
  }

  /** A generated timestamp value ({@code created_at} / {@code updated_at}) in the row encoding. */
  static String timestamp(ObjectNode values, String column) {
    String value = text(values, column, "generated.rows[].values");
    if (!TIMESTAMP.matcher(value).matches()) {
      throw new InvalidLegacyFactException("generated " + column + " is not an RFC 3339 UTC timestamp with six fractional digits");
    }
    return value;
  }

  static UUID generatedId(ObjectNode values) {
    return uuid(values, "id", "generated.rows[].values");
  }

  /** {@code generated.prior.<name>} — must be present (its value may be JSON {@code null}). */
  @Override
  public JsonNode prior(String name) {
    JsonNode prior = generated.get("prior");
    if (prior == null || !prior.isObject() || !prior.has(name)) {
      throw new InvalidLegacyFactException("generated.prior." + name + " is missing");
    }
    return prior.get(name);
  }

  @Override
  public String priorTextOrNull(String name) {
    JsonNode value = prior(name);
    if (value.isNull()) {
      return null;
    }
    if (!value.isTextual()) {
      throw new InvalidLegacyFactException("generated.prior." + name + " must be text or null");
    }
    return value.textValue();
  }

  @Override
  public String priorText(String name) {
    String value = priorTextOrNull(name);
    if (value == null) {
      throw new InvalidLegacyFactException("generated.prior." + name + " must not be null");
    }
    return value;
  }

  /** A top-level {@code generated.<name>} text value (an op-specific decision, e.g. {@code finalTarget}). */
  @Override
  public String generatedText(String name) {
    return text(generated, name, "generated");
  }

  @Override
  public JsonNode generatedNode(String name) {
    JsonNode value = generated.get(name);
    return value == null ? null : value.deepCopy();
  }

  // ---- the shared apply scope (W5-G2; see KeApplyScope) -------------------------------------------------------------

  @Override
  public LegacyMutationFact fact() {
    return fact;
  }

  @Override
  public JdbcClient jdbc() {
    return jdbc;
  }

  @Override
  public String generatedTimestamp(ObjectNode values, String column) {
    return timestamp(values, column);
  }

  @Override
  public UUID generatedRowId(ObjectNode values) {
    return generatedId(values);
  }

  @Override
  public void expectPriorState(boolean holds, String detail) {
    requirePriorState(holds, detail);
  }

  @Override
  public void expectRule(boolean holds, String detail) {
    requireRule(holds, detail);
  }

  @Override
  public RuntimeException reject(ParityIncidentKind kind, String detail) {
    return new ApplyRejected(kind, detail);
  }

  @Override
  public void storeValidationEvidence() {
    BlockAppliers.ValidationEvidence.store(this);
  }

  @Override
  public void insertReviewRecord(
      UUID id, String contentRef, String contentVersion, UUID reviewerId, String outcome, JsonNode violatedCodes, String ruleVersions, String createdAt) {
    mirror.insertReviewRecord(id, contentRef, contentVersion, reviewerId, outcome, violatedCodes, ruleVersions, createdAt);
  }

  @Override
  public boolean hasApproval(String contentRef, String contentVersion) {
    return mirror.hasApproval(contentRef, contentVersion);
  }

  private List<ObjectNode> generatedRows() {
    JsonNode rows = generated.get("rows");
    if (rows == null) {
      return List.of();
    }
    if (!rows.isArray()) {
      throw new InvalidLegacyFactException("generated.rows must be an array");
    }
    List<ObjectNode> out = new ArrayList<>();
    rows.forEach(r -> out.add(LegacyMutationFact.object(r, "generated.rows[]")));
    return out;
  }

  // ---- outcome helpers ----------------------------------------------------------------------------------------------

  /** The mirror is not in the state the fact's CAS observed. */
  static void requirePriorState(boolean holds, String detail) {
    if (!holds) {
      throw new ApplyRejected(ParityIncidentKind.STALE_PRIOR_STATE, detail);
    }
  }

  /** A Core domain rule, evaluated over the mirror, does not accept the op Core accepted. */
  static void requireRule(boolean holds, String detail) {
    if (!holds) {
      throw new ApplyRejected(ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, detail);
    }
  }

  // ---- key / value helpers ------------------------------------------------------------------------------------------

  /** A key-column object from (column, value) pairs; a value is a String or an Integer. */
  static ObjectNode key(Object... columnsAndValues) {
    ObjectNode key = JsonNodeFactory.instance.objectNode();
    for (int i = 0; i < columnsAndValues.length; i += 2) {
      String column = (String) columnsAndValues[i];
      Object value = columnsAndValues[i + 1];
      if (value instanceof Integer n) {
        key.put(column, n);
      } else {
        key.put(column, String.valueOf(value));
      }
    }
    return key;
  }

  static String text(JsonNode parent, String field, String where) {
    JsonNode value = parent.get(field);
    if (value == null || !value.isTextual()) {
      throw new InvalidLegacyFactException(where + "." + field + " must be text");
    }
    return value.textValue();
  }

  static String textOrNull(JsonNode parent, String field, String where) {
    JsonNode value = parent.get(field);
    if (value == null) {
      throw new InvalidLegacyFactException(where + "." + field + " is missing");
    }
    if (value.isNull()) {
      return null;
    }
    if (!value.isTextual()) {
      throw new InvalidLegacyFactException(where + "." + field + " must be text or null");
    }
    return value.textValue();
  }

  static UUID uuid(JsonNode parent, String field, String where) {
    return toUuid(text(parent, field, where), where + "." + field);
  }

  static UUID toUuid(String value, String what) {
    if (!UUID_TEXT.matcher(value).matches()) {
      throw new InvalidLegacyFactException(what + " must be a uuid");
    }
    return UUID.fromString(value);
  }
}
