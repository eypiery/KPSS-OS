package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The SHARED APPLY SCOPE (W5-G2): what an op applier outside this package ({@link KeOpApplier}, {@link KeApplyGuard} —
 * the review / validation / governance appliers of {@code application.review} / {@code application.governance}) may use
 * of ONE apply that the {@link GraphApplyService} dispatcher runs. It is the same per-apply state the graph appliers use
 * ({@link ApplyContext} implements it), so every op — graph or not — goes through the one authorization re-check, the one
 * effect verifier ({@link EffectVerifier}) and the one shadow publisher ({@link ShadowPublisher}); nothing is forked.
 *
 * <p>Failures: a missing / malformed fact value throws {@link InvalidLegacyFactException}; {@link #expectPriorState},
 * {@link #expectRule} and {@link #reject} abandon the op with a typed {@link ParityIncident} (the dispatcher rolls the
 * whole apply back). Every write an applier makes through {@link #jdbc()} must be declared with {@link #touch} (before a
 * re-key or a delete), exactly like the Core recorder's {@code touch}: the verifier refuses an undeclared row.
 */
public interface KeApplyScope {

  /** The fact being applied. */
  LegacyMutationFact fact();

  /** The runtime context's JDBC client, joined to the apply transaction. */
  JdbcClient jdbc();

  /** Declares that the apply inserted, updated or deleted the {@code table} row with key-column object {@code key}. */
  void touch(KeAuthoringTable table, ObjectNode key);

  // ---- input --------------------------------------------------------------------------------------------------------

  JsonNode inputNode(String field);

  ObjectNode inputObject(String field);

  String inputText(String field);

  String inputTextOrNull(String field);

  UUID inputUuid(String field);

  UUID inputUuidOrNull(String field);

  int inputInt(String field);

  // ---- generated ----------------------------------------------------------------------------------------------------

  /** The generated values ({@code id}, {@code seq}, {@code created_at}, {@code updated_at}) of the row with this key. */
  ObjectNode generatedRow(KeAuthoringTable table, ObjectNode key);

  /** The generated values of the ONLY generated row of {@code table}. */
  ObjectNode onlyGeneratedRow(KeAuthoringTable table);

  /** {@code generated.prior.<name>} (must be present; may be JSON {@code null}). */
  JsonNode prior(String name);

  String priorText(String name);

  String priorTextOrNull(String name);

  /** A top-level {@code generated.<name>} text value. */
  String generatedText(String name);

  /** A top-level {@code generated.<name>} member as recorded, or {@code null} when absent. */
  JsonNode generatedNode(String name);

  /** A generated timestamp ({@code created_at} / {@code updated_at}) of {@code values}, in the row encoding. */
  String generatedTimestamp(ObjectNode values, String column);

  /** The generated {@code id} of {@code values}. */
  UUID generatedRowId(ObjectNode values);

  // ---- outcomes -----------------------------------------------------------------------------------------------------

  /** The mirror is not in the CAS-observed prior state the fact records ({@link ParityIncidentKind#STALE_PRIOR_STATE}). */
  void expectPriorState(boolean holds, String detail);

  /** A Core rule over the mirror rejects what Core accepted ({@link ParityIncidentKind#DOMAIN_RULE_DIVERGENCE}). */
  void expectRule(boolean holds, String detail);

  /** An exception to THROW that abandons the op with an incident of {@code kind}. */
  RuntimeException reject(ParityIncidentKind kind, String detail);

  // ---- shared evidence writes (the graph package's SQL, reused) -----------------------------------------------------

  /** Stores the fact's {@code validation_result} rows verbatim (every column is carried by the fact). */
  void storeValidationEvidence();

  /** Inserts one {@code review_record} row. */
  void insertReviewRecord(
      UUID id, String contentRef, String contentVersion, UUID reviewerId, String outcome, JsonNode violatedCodes, String ruleVersions, String createdAt);

  /** True iff the mirror holds an {@code approve} {@code review_record} for exactly this content and version. */
  boolean hasApproval(String contentRef, String contentVersion);

  // ---- helpers ------------------------------------------------------------------------------------------------------

  /**
   * A scope over the fact ALONE, with no database: for decoding and inspecting a fact's op-specific values (e.g. a
   * consumer's pre-check, or a unit test of an applier's decoder). Any read or write through it fails.
   */
  static KeApplyScope readOnly(LegacyMutationFact fact) {
    return new ApplyContext(fact, null);
  }

  /** A key-column object from (column, value) pairs; a value is a String, a UUID or an Integer. */
  static ObjectNode key(Object... columnsAndValues) {
    return ApplyContext.key(columnsAndValues);
  }

  /** A uuid from fact text (any case); a malformed value is an {@link InvalidLegacyFactException}. */
  static UUID toUuid(String value, String what) {
    return ApplyContext.toUuid(value, what);
  }
}
