/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The digest of ONE legacy free-text value (T19): `sha256` = lowercase hex SHA-256 of the value's UTF-8 bytes, `length` = the UTF-8 byte count. Used for `study_sessions.source`, `wrong_answers.source`, `wrong_answers.correct_reasoning` and the PostgreSQL `mastery_components::text` rendering (C32). The raw text reaches Spring only through the baseline route and the per-user re-baseline.
public final class TextDigest {
    // required — Lowercase hex SHA-256 of the UTF-8 bytes of the value.
    private String sha256;
    // required — The UTF-8 byte count of the value.
    private long length;

    public String getSha256() {
        return sha256;
    }

    public void setSha256(String sha256) {
        this.sha256 = sha256;
    }

    public long getLength() {
        return length;
    }

    public void setLength(long length) {
        this.length = length;
    }
}
