/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The digest of `wrong_answers.tags` (TEXT[] NOT NULL, T19): `sha256` = lowercase hex SHA-256 of the UTF-8 bytes of the RFC 8785 (JCS) serialization of the tags as a JSON array exactly as PostgreSQL `to_jsonb(tags)` renders it (array order and nesting kept, a SQL NULL element as JSON `null`; for an array of strings and nulls JCS equals ECMAScript `JSON.stringify`); `count` = the number of leaf elements (PostgreSQL `cardinality(tags)`, NULL elements included).
public final class TagsDigest {
    // required — Lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON array.
    private String sha256;
    // required — PostgreSQL `cardinality(tags)`: the number of leaf elements, NULL elements included.
    private long count;

    public String getSha256() {
        return sha256;
    }

    public void setSha256(String sha256) {
        this.sha256 = sha256;
    }

    public long getCount() {
        return count;
    }

    public void setCount(long count) {
        this.count = count;
    }
}
