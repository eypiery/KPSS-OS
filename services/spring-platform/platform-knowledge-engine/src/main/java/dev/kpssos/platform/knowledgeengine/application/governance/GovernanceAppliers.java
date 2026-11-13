package dev.kpssos.platform.knowledgeengine.application.governance;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.application.graph.KeOpApplier;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import dev.kpssos.platform.knowledgeengine.application.review.ValidationRuleRegistry;
import dev.kpssos.platform.knowledgeengine.domain.ContentRef;
import dev.kpssos.platform.knowledgeengine.domain.RfcStage;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The seven GOVERNANCE op appliers of the shadow apply (W5-G2; Core {@code DrizzleGovernanceService},
 * {@code src/services/knowledge-engine/drizzle/governance.service.ts}), one class per op, contributed to the shared
 * dispatcher as {@link KeOpApplier}s. Every Core governance Server Action is {@code requireKeRole()}-gated (any KE role)
 * except {@code recordAuditLog} (role-UNGATED, brief §7 W3-4). The server-derived identity of an op's input
 * ({@code proposedBy}, {@code approverId}, {@code actorId}) must be the fact's actor — otherwise the role re-check would
 * authorize someone other than the recorded author of the row.
 *
 * <ul>
 *   <li>{@code governance.propose_rfc} — one {@code rfc} at stage {@code draft};
 *   <li>{@code governance.advance_rfc_stage} — RFC STAGE CAS: the mirror stage must be the observed
 *       {@code generated.prior.stage}, the move must be the next of the seven Governance §11.2 stages, and the conditional
 *       UPDATE must hit;
 *   <li>{@code governance.record_adr} — one {@code adr} of an existing RFC;
 *   <li>{@code governance.grant_exception} / {@code grant_override} — the rule must be in the mirror's registry and
 *       overridable (Validation §12.2.1), then the record and its {@code audit_log} row;
 *   <li>{@code governance.transfer_ownership} — OWNERSHIP TRANSFER CAS: the mirror owners must be the observed
 *       {@code generated.prior}, the target ({@code unit} / {@code domain} / {@code both}) is re-derived and must equal
 *       {@code generated.ownershipTarget}, the conditional UPDATE must hit, then one {@code governance_event};
 *   <li>{@code governance.record_audit_log} — one {@code audit_log} row of an existing rule (an unresolved actor is applied
 *       and reported).
 * </ul>
 */
public final class GovernanceAppliers {

  private static final Pattern REVIEW_DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,6})?Z");

  private GovernanceAppliers() {}

  /** One applier per governance op. */
  public static List<KeOpApplier> all() {
    return List.of(
        new ProposeRfc(), new AdvanceRfcStage(), new RecordAdr(), new GrantException(), new GrantOverride(), new TransferOwnership(), new RecordAuditLog());
  }

  static void requireActor(KeApplyScope scope, UUID identity, String field) {
    if (!scope.fact().actorUserId().equals(identity)) {
      throw scope.reject(ParityIncidentKind.AUTHORIZATION_DENIED, "input." + field + " is not the fact's actor");
    }
  }

  /** {@code governance.propose_rfc} ({@code proposeRfc}): Governance §11.2 — an RFC always starts at {@code draft}. */
  static final class ProposeRfc implements KeOpApplier {

    record Input(UUID proposedBy) {}

    static Input decode(KeApplyScope scope) {
      return new Input(scope.inputUuid("proposedBy"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceProposeRfc;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      requireActor(scope, in.proposedBy(), "proposedBy");
      ObjectNode generated = scope.onlyGeneratedRow(KeAuthoringTable.Rfc);
      new GovernanceMirror(scope)
          .insertRfc(scope.generatedRowId(generated), RfcStage.DRAFT.wire(), in.proposedBy(), scope.generatedTimestamp(generated, "created_at"));
    }
  }

  /** {@code governance.advance_rfc_stage} ({@code advanceRfcStage}): the RFC stage CAS. */
  static final class AdvanceRfcStage implements KeOpApplier {

    record Input(UUID rfcId, RfcStage toStage, RfcStage priorStage) {}

    static Input decode(KeApplyScope scope) {
      RfcStage to = RfcStage.fromWire(scope.inputText("toStage")).orElseThrow(() -> new InvalidLegacyFactException("input.toStage is not an RFC stage"));
      RfcStage prior =
          RfcStage.fromWire(scope.priorText("stage")).orElseThrow(() -> new InvalidLegacyFactException("generated.prior.stage is not an RFC stage"));
      return new Input(scope.inputUuid("rfcId"), to, prior);
    }

    /** Governance §11.2: exactly the next of the seven stages (no skip, no way back). */
    static boolean isNext(RfcStage from, RfcStage to) {
      return to.ordinal() == from.ordinal() + 1;
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceAdvanceRfcStage;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      GovernanceMirror mirror = new GovernanceMirror(scope);
      Optional<String> current = mirror.rfcStage(in.rfcId());
      scope.expectRule(current.isPresent(), "the RFC is not in the mirror");
      scope.expectPriorState(current.get().equals(in.priorStage().wire()), "the mirror RFC stage differs from generated.prior.stage");
      scope.expectRule(isNext(in.priorStage(), in.toStage()), "Governance §11.2: " + in.priorStage().wire() + " -> " + in.toStage().wire() + " is not the next stage");
      scope.expectPriorState(mirror.advanceRfcStageIfCurrent(in.rfcId(), in.priorStage().wire(), in.toStage().wire()), "the RFC stage CAS lost");
    }
  }

  /** {@code governance.record_adr} ({@code recordAdr}). */
  static final class RecordAdr implements KeOpApplier {

    record Input(UUID rfcId) {}

    static Input decode(KeApplyScope scope) {
      return new Input(scope.inputUuid("rfcId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceRecordAdr;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      GovernanceMirror mirror = new GovernanceMirror(scope);
      scope.expectRule(mirror.rfcStage(in.rfcId()).isPresent(), "the ADR's RFC is not in the mirror");
      ObjectNode generated = scope.onlyGeneratedRow(KeAuthoringTable.Adr);
      mirror.insertAdr(scope.generatedRowId(generated), in.rfcId(), scope.generatedTimestamp(generated, "created_at"));
    }
  }

  /** The shared shape of {@code grant_exception} / {@code grant_override} (Core: identical apart from the table). */
  abstract static class Grant implements KeOpApplier {

    record Input(String rule, String scope, String reason, UUID approverId, String reviewDate) {}

    static Input decode(KeApplyScope scope) {
      String reviewDate = scope.inputText("reviewDate");
      if (!REVIEW_DATE.matcher(reviewDate).matches()) {
        throw new InvalidLegacyFactException("input.reviewDate is not an ISO-8601 UTC timestamp");
      }
      return new Input(scope.inputText("rule"), scope.inputText("scope"), scope.inputText("reason"), scope.inputUuid("approverId"), reviewDate);
    }

    abstract KeAuthoringTable table();

    abstract String auditAction();

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      requireActor(scope, in.approverId(), "approverId");
      Optional<ValidationRuleRegistry.Rule> rule = new ValidationRuleRegistry(scope.jdbc()).rule(in.rule());
      scope.expectRule(rule.isPresent(), "rule_not_found: " + in.rule() + " is not in the mirror's rule registry");
      scope.expectRule(rule.get().overridable(), "non_overridable_rule: " + in.rule() + " (Validation §12.2.1)");
      ObjectNode record = scope.onlyGeneratedRow(table());
      ObjectNode audit = scope.onlyGeneratedRow(KeAuthoringTable.AuditLog);
      GovernanceMirror mirror = new GovernanceMirror(scope);
      mirror.insertGrant(table(), scope.generatedRowId(record), in.rule(), in.scope(), in.reason(), in.approverId(), in.reviewDate());
      mirror.insertAuditLog(scope.generatedRowId(audit), in.rule(), in.approverId(), auditAction(), scope.generatedTimestamp(audit, "created_at"));
    }
  }

  /** {@code governance.grant_exception} ({@code grantException}). */
  static final class GrantException extends Grant {
    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceGrantException;
    }

    @Override
    KeAuthoringTable table() {
      return KeAuthoringTable.ExceptionRecord;
    }

    @Override
    String auditAction() {
      return "grant_exception";
    }
  }

  /** {@code governance.grant_override} ({@code grantOverride}). */
  static final class GrantOverride extends Grant {
    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceGrantOverride;
    }

    @Override
    KeAuthoringTable table() {
      return KeAuthoringTable.OverrideRecord;
    }

    @Override
    String auditAction() {
      return "grant_override";
    }
  }

  /** {@code governance.transfer_ownership} ({@code transferOwnership}, P2-F): the ownership transfer CAS. */
  static final class TransferOwnership implements KeOpApplier {

    record Input(String entityRef, KeAuthoringTable table, UUID artifactId, String fromOwnerId, String toOwnerId, String priorUnit, String priorDomain, String target) {}

    static Input decode(KeApplyScope scope) {
      String entityRef = scope.inputText("entityRef");
      ContentRef ref;
      try {
        ref = ContentRef.parse(entityRef);
      } catch (IllegalArgumentException e) {
        throw new InvalidLegacyFactException("input.entityRef is not a <table>:<uuid> entity reference");
      }
      KeAuthoringTable table = ownedTable(ref.table());
      String from = scope.inputText("fromOwnerId");
      String to = scope.inputText("toOwnerId");
      KeApplyScope.toUuid(from, "input.fromOwnerId");
      KeApplyScope.toUuid(to, "input.toOwnerId");
      String target = scope.generatedText("ownershipTarget");
      if (!List.of("unit", "domain", "both").contains(target)) {
        throw new InvalidLegacyFactException("generated.ownershipTarget is not unit / domain / both");
      }
      return new Input(
          entityRef, table, KeApplyScope.toUuid(ref.id(), "input.entityRef id"), from, to, scope.priorText("unitOwnerId"), scope.priorText("domainOwnerId"), target);
    }

    /**
     * The owned {@link KeAuthoringTable} of an entity reference's table name (brief §7 W5-2): an unknown table name or a
     * table without owner columns is an invalid fact ({@link InvalidLegacyFactException}), never an unexpected failure.
     */
    static KeAuthoringTable ownedTable(String wire) {
      KeAuthoringTable table;
      if (wire == null) {
        throw new InvalidLegacyFactException("input.entityRef names no table");
      }
      try {
        table = KeAuthoringTable.fromWire(wire);
      } catch (IllegalArgumentException e) {
        throw new InvalidLegacyFactException("input.entityRef names an unknown table", e);
      }
      try {
        return GovernanceMirror.owned(table);
      } catch (IllegalArgumentException e) {
        throw new InvalidLegacyFactException("input.entityRef names a table without owner columns", e);
      }
    }

    /**
     * True iff the mirror owners are exactly the CAS-observed prior owners, compared null-safely (brief §7 W5-2): a NULL
     * owner on either side is a stale prior state, never an unexpected failure.
     */
    static boolean priorOwnersHold(GovernanceMirror.Owners owners, String priorUnit, String priorDomain) {
      return owners != null
          && owners.unitOwnerId() != null
          && owners.domainOwnerId() != null
          && Objects.equals(lower(owners.unitOwnerId()), lower(priorUnit))
          && Objects.equals(lower(owners.domainOwnerId()), lower(priorDomain));
    }

    /** Core: the column(s) still holding {@code from} — both, unit, domain, or none ({@code owner_mismatch}). */
    static String deriveTarget(String from, String unitOwner, String domainOwner) {
      boolean unit = from.equals(unitOwner);
      boolean domain = from.equals(domainOwner);
      return unit && domain ? "both" : unit ? "unit" : domain ? "domain" : null;
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceTransferOwnership;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      scope.expectRule(!in.fromOwnerId().equals(in.toOwnerId()), "same_owner: fromOwnerId equals toOwnerId");
      GovernanceMirror mirror = new GovernanceMirror(scope);
      Optional<GovernanceMirror.Owners> owners = mirror.owners(in.table(), in.artifactId());
      scope.expectRule(owners.isPresent(), "not_found: the " + in.table().wireValue() + " is not in the mirror");
      scope.expectPriorState(priorOwnersHold(owners.get(), in.priorUnit(), in.priorDomain()), "the mirror owners differ from generated.prior");
      String target = deriveTarget(lower(in.fromOwnerId()), lower(in.priorUnit()), lower(in.priorDomain()));
      scope.expectRule(target != null, "owner_mismatch: fromOwnerId holds neither owner column");
      scope.expectRule(Objects.equals(target, in.target()), "the mirror derives the " + target + " target, Core recorded " + in.target());
      ObjectNode row = scope.generatedRow(in.table(), KeApplyScope.key("id", in.artifactId()));
      scope.expectPriorState(
          mirror.transferIfCurrent(
              in.table(),
              in.artifactId(),
              target,
              UUID.fromString(lower(in.fromOwnerId())),
              UUID.fromString(lower(in.toOwnerId())),
              scope.generatedTimestamp(row, "updated_at")),
          "the ownership CAS lost");
      ObjectNode event = scope.onlyGeneratedRow(KeAuthoringTable.GovernanceEvent);
      ObjectNode payload = JsonNodeFactory.instance.objectNode();
      payload.put("fromOwnerId", in.fromOwnerId());
      payload.put("toOwnerId", in.toOwnerId());
      payload.put("ownershipTarget", target);
      mirror.insertGovernanceEvent(
          scope.generatedRowId(event),
          "transfer_ownership",
          in.entityRef(),
          scope.fact().actorUserId(),
          scope.fact().actorRole().wire(),
          payload,
          scope.generatedTimestamp(event, "created_at"));
    }

    private static String lower(String uuid) {
      return uuid == null ? null : uuid.toLowerCase(java.util.Locale.ROOT);
    }
  }

  /** {@code governance.record_audit_log} ({@code recordAuditLog}) — role-UNGATED (W3-4). */
  static final class RecordAuditLog implements KeOpApplier {

    record Input(String ruleRef, UUID actorId, String action) {}

    static Input decode(KeApplyScope scope) {
      return new Input(scope.inputText("ruleRef"), scope.inputUuid("actorId"), scope.inputText("action"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.GovernanceRecordAuditLog;
    }

    @Override
    public boolean roleGated() {
      return false;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      // Core derives the actor from `input.actorId` (role from the profile); a bound actor is the caller itself
      requireActor(scope, in.actorId(), "actorId");
      scope.expectRule(new ValidationRuleRegistry(scope.jdbc()).rule(in.ruleRef()).isPresent(), in.ruleRef() + " is not in the mirror's rule registry");
      ObjectNode generated = scope.onlyGeneratedRow(KeAuthoringTable.AuditLog);
      new GovernanceMirror(scope)
          .insertAuditLog(scope.generatedRowId(generated), in.ruleRef(), in.actorId(), in.action(), scope.generatedTimestamp(generated, "created_at"));
    }
  }
}
