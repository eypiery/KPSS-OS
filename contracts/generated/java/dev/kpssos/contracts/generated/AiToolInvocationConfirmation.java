/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The confirmation record. An invocation the gateway EXECUTES has `mode: confirm_required` and a non-null `confirmedAt` (`isExecutableAiToolInvocation`); a `suggest_only` invocation is never executed.
public final class AiToolInvocationConfirmation {
    // required — The confirmation mode of the tool.
    private AiToolConfirmationMode mode;
    // required, nullable — The instant the same principal confirmed, as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision), or `null` while unconfirmed (always `null` for `suggest_only`).
    private String confirmedAt;

    public AiToolConfirmationMode getMode() {
        return mode;
    }

    public void setMode(AiToolConfirmationMode mode) {
        this.mode = mode;
    }

    public String getConfirmedAt() {
        return confirmedAt;
    }

    public void setConfirmedAt(String confirmedAt) {
        this.confirmedAt = confirmedAt;
    }
}
