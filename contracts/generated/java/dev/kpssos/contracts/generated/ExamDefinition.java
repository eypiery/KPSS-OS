/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The stable exam-family identity, independent of any particular version. Carries no mutable lifecycle field — an exam family's identity does not change; only its versions do.
public final class ExamDefinition {
    // required — Stable ExamDefinition identity. Immutable once created.
    private String id;
    // required — Stable machine-readable exam-family code, e.g. "kpss" (§M13.1: KPSS becomes the first canonical exam/version family). Lowercase snake_case; never reused for a different exam family.
    private String code;
    // required — Human-readable exam-family name, e.g. "KPSS".
    private String name;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }
}
