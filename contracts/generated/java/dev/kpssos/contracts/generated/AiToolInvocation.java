/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One tool invocation as sent to an owner Command. Every field is required.
public final class AiToolInvocation {
    // required — The registered tool name: 3–64 characters, lowercase ASCII letter first, then lowercase letters, digits, `_`, `.` or `-`.
    private String toolName;
    // required — The registered tool version (≥ 1); a proposal for an unknown version is refused with `UNKNOWN_TOOL_VERSION`.
    private long toolVersion;
    // required — The stable operation identity (RFC 9562 v5 UUID of `threadId:assistantTurnId:callIndex`); the owner deduplicates by it.
    private String operationId;
    // required — The SERVER-DERIVED scope; never model-supplied (§AI19).
    private AiToolInvocationScope scope;
    // required — The tool's validated argument object (its shape is the owner Command's, validated by the tool's versioned schema in the gateway registry). Never carries a scope key.
    private Object args;
    // required — How the invocation was (or must be) confirmed.
    private AiToolInvocationConfirmation confirmation;

    public String getToolName() {
        return toolName;
    }

    public void setToolName(String toolName) {
        this.toolName = toolName;
    }

    public long getToolVersion() {
        return toolVersion;
    }

    public void setToolVersion(long toolVersion) {
        this.toolVersion = toolVersion;
    }

    public String getOperationId() {
        return operationId;
    }

    public void setOperationId(String operationId) {
        this.operationId = operationId;
    }

    public AiToolInvocationScope getScope() {
        return scope;
    }

    public void setScope(AiToolInvocationScope scope) {
        this.scope = scope;
    }

    public Object getArgs() {
        return args;
    }

    public void setArgs(Object args) {
        this.args = args;
    }

    public AiToolInvocationConfirmation getConfirmation() {
        return confirmation;
    }

    public void setConfirmation(AiToolInvocationConfirmation confirmation) {
        this.confirmation = confirmation;
    }
}
