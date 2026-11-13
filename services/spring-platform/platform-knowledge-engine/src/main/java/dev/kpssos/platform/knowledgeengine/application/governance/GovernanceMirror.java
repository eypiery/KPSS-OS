package dev.kpssos.platform.knowledgeengine.application.governance;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.Optional;
import java.util.UUID;

/**
 * The explicit SQL of the W5-G2 governance applies over the {@code knowledge_engine} mirror — the statements of Core's
 * {@code DrizzleGovernanceRepository} and the five {@code transferOwnershipIfCurrent} repository methods. Every
 * statement joins the apply transaction and writes only what V016 grants the runtime role (INSERT on the mirror,
 * {@code UPDATE (stage)} on {@code rfc}, {@code UPDATE (unit_owner_id, domain_owner_id, updated_at)} on the five owned
 * kinds); every write declares its row through {@link KeApplyScope#touch}. Values come from the fact; nothing here
 * generates an id or a clock.
 */
final class GovernanceMirror {

  private static final String KE = "knowledge_engine.";

  /** The owner columns of one owned artifact. */
  record Owners(String unitOwnerId, String domainOwnerId) {}

  private final KeApplyScope scope;

  GovernanceMirror(KeApplyScope scope) {
    this.scope = scope;
  }

  // ---- rfc / adr ----------------------------------------------------------------------------------------------------

  Optional<String> rfcStage(UUID rfcId) {
    return scope.jdbc().sql("SELECT stage FROM " + KE + "rfc WHERE id = ?::uuid").param(rfcId.toString()).query(String.class).optional();
  }

  void insertRfc(UUID id, String stage, UUID proposedBy, String createdAt) {
    scope.jdbc()
        .sql("INSERT INTO " + KE + "rfc (id, stage, proposed_by, created_at) VALUES (?::uuid, ?, ?::uuid, ?::timestamptz)")
        .params(id.toString(), stage, proposedBy.toString(), createdAt)
        .update();
    scope.touch(KeAuthoringTable.Rfc, KeApplyScope.key("id", id));
  }

  /** Core {@code updateRfcStage}: {@code UPDATE ... WHERE id = ? AND stage = expected} — true iff one row moved. */
  boolean advanceRfcStageIfCurrent(UUID id, String expected, String to) {
    int n =
        scope.jdbc().sql("UPDATE " + KE + "rfc SET stage = ? WHERE id = ?::uuid AND stage = ?").params(to, id.toString(), expected).update();
    if (n == 1) {
      scope.touch(KeAuthoringTable.Rfc, KeApplyScope.key("id", id));
    }
    return n == 1;
  }

  void insertAdr(UUID id, UUID rfcId, String createdAt) {
    scope.jdbc()
        .sql("INSERT INTO " + KE + "adr (id, rfc_id, created_at) VALUES (?::uuid, ?::uuid, ?::timestamptz)")
        .params(id.toString(), rfcId.toString(), createdAt)
        .update();
    scope.touch(KeAuthoringTable.Adr, KeApplyScope.key("id", id));
  }

  // ---- exception / override / audit ---------------------------------------------------------------------------------

  /** {@code exception_record} / {@code override_record} (same columns). */
  void insertGrant(KeAuthoringTable table, UUID id, String rule, String grantScope, String reason, UUID approverId, String reviewDate) {
    if (table != KeAuthoringTable.ExceptionRecord && table != KeAuthoringTable.OverrideRecord) {
      throw new IllegalArgumentException("not a grant table: " + table.wireValue());
    }
    scope.jdbc()
        .sql(
            "INSERT INTO " + KE + table.wireValue() + " (id, rule, scope, reason, approver_id, review_date)"
                + " VALUES (?::uuid, ?, ?, ?, ?::uuid, ?::timestamptz)")
        .params(id.toString(), rule, grantScope, reason, approverId.toString(), reviewDate)
        .update();
    scope.touch(table, KeApplyScope.key("id", id));
  }

  void insertAuditLog(UUID id, String ruleRef, UUID actorId, String action, String createdAt) {
    scope.jdbc()
        .sql("INSERT INTO " + KE + "audit_log (id, rule_ref, actor_id, action, created_at) VALUES (?::uuid, ?, ?::uuid, ?, ?::timestamptz)")
        .params(id.toString(), ruleRef, actorId.toString(), action, createdAt)
        .update();
    scope.touch(KeAuthoringTable.AuditLog, KeApplyScope.key("id", id));
  }

  // ---- ownership ----------------------------------------------------------------------------------------------------

  /** The owner columns of {@code table} row {@code id} ({@code table} from the closed owned-kind list). */
  Optional<Owners> owners(KeAuthoringTable table, UUID id) {
    return scope.jdbc()
        .sql("SELECT unit_owner_id::text AS u, domain_owner_id::text AS d FROM " + KE + owned(table).wireValue() + " WHERE id = ?::uuid")
        .param(id.toString())
        .query((rs, n) -> new Owners(rs.getString("u"), rs.getString("d")))
        .optional();
  }

  /**
   * Core {@code transferOwnershipIfCurrent}: the CAS on the owner column(s) of the target ({@code unit} / {@code domain}
   * / {@code both}) still holding {@code from}, setting them to {@code to} and {@code updated_at} — true iff one row
   * moved.
   */
  boolean transferIfCurrent(KeAuthoringTable table, UUID id, String target, UUID from, UUID to, String updatedAt) {
    String update = "UPDATE " + KE + owned(table).wireValue();
    int n =
        switch (target) {
          case "unit" ->
              scope.jdbc()
                  .sql(update + " SET unit_owner_id = ?::uuid, updated_at = ?::timestamptz WHERE id = ?::uuid AND unit_owner_id = ?::uuid")
                  .params(to.toString(), updatedAt, id.toString(), from.toString())
                  .update();
          case "domain" ->
              scope.jdbc()
                  .sql(update + " SET domain_owner_id = ?::uuid, updated_at = ?::timestamptz WHERE id = ?::uuid AND domain_owner_id = ?::uuid")
                  .params(to.toString(), updatedAt, id.toString(), from.toString())
                  .update();
          case "both" ->
              scope.jdbc()
                  .sql(
                      update + " SET unit_owner_id = ?::uuid, domain_owner_id = ?::uuid, updated_at = ?::timestamptz"
                          + " WHERE id = ?::uuid AND unit_owner_id = ?::uuid AND domain_owner_id = ?::uuid")
                  .params(to.toString(), to.toString(), updatedAt, id.toString(), from.toString(), from.toString())
                  .update();
          default -> throw new IllegalArgumentException("unknown ownership target " + target);
        };
    if (n == 1) {
      scope.touch(table, KeApplyScope.key("id", id));
    }
    return n == 1;
  }

  void insertGovernanceEvent(UUID id, String eventType, String entityRef, UUID actorUserId, String actorRole, ObjectNode payload, String createdAt) {
    scope.jdbc()
        .sql(
            "INSERT INTO " + KE + "governance_event (id, event_type, entity_ref, actor_user_id, actor_role, payload, created_at)"
                + " VALUES (?::uuid, ?, ?, ?::uuid, ?, ?::jsonb, ?::timestamptz)")
        .params(id.toString(), eventType, entityRef, actorUserId.toString(), actorRole, KeCanonicalJson.canonicalize(payload), createdAt)
        .update();
    scope.touch(KeAuthoringTable.GovernanceEvent, KeApplyScope.key("id", id));
  }

  /** The five owned kinds ({@code ENTITY_REF_TABLES}); anything else is refused before any SQL. */
  static KeAuthoringTable owned(KeAuthoringTable table) {
    return switch (table) {
      case Concept, FactNode, Block, Page, LearningObjective -> table;
      default -> throw new IllegalArgumentException(table.wireValue() + " has no owner columns");
    };
  }
}
