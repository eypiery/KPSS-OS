/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// CLOSED: the 28 Core KE write paths (brief §1 C6), one legacy mutation fact per committed op. There is no `submitForReview` op (it is `lifecycle.transition` draft→review), block publish rides on `lifecycle.transition` approved→published, `openSourceDefectEscalation` writes nothing and the AI pipeline writes nothing, so neither has an op. A new Core write path is a new contract version, never an unlisted string.
public enum KeAuthoringOp {
    ConceptCreate("concept.create"),
    ConceptAddAlias("concept.add_alias"),
    ConceptRename("concept.rename"),
    ConceptMerge("concept.merge"),
    ConceptSplit("concept.split"),
    ConceptDeprecate("concept.deprecate"),
    ConceptRedirect("concept.redirect"),
    FactNodeCreate("fact_node.create"),
    FactNodeCreateVersion("fact_node.create_version"),
    FactNodeApproveVersion("fact_node.approve_version"),
    FactNodePromoteVersion("fact_node.promote_version"),
    BlockCreate("block.create"),
    BlockCreateVersion("block.create_version"),
    BlockPromoteUpdateVersion("block.promote_update_version"),
    LifecycleTransition("lifecycle.transition"),
    PageCompose("page.compose"),
    PageAppendBlock("page.append_block"),
    EdgePropose("edge.propose"),
    ReviewSubmitOutcome("review.submit_outcome"),
    ReviewAssertExit("review.assert_exit"),
    ValidationRun("validation.run"),
    GovernanceProposeRfc("governance.propose_rfc"),
    GovernanceAdvanceRfcStage("governance.advance_rfc_stage"),
    GovernanceRecordAdr("governance.record_adr"),
    GovernanceGrantException("governance.grant_exception"),
    GovernanceGrantOverride("governance.grant_override"),
    GovernanceTransferOwnership("governance.transfer_ownership"),
    GovernanceRecordAuditLog("governance.record_audit_log");

    private final String wireValue;

    KeAuthoringOp(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeAuthoringOp fromWire(String value) {
        for (KeAuthoringOp v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeAuthoringOp wire value: " + value);
    }
}
