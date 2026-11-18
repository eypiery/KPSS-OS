/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// A `TextDigest` of a NULLABLE legacy column, or `null` exactly when the column is SQL NULL (the digest of the empty string is a real digest, never `null`). Same fields and rules as `TextDigest`.
public final class TextDigestOrNull {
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
