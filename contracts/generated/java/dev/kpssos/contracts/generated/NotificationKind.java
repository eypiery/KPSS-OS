/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// What happened (closed v1 vocabulary, D-W11-14). `mention` has no producer and is excluded.
public enum NotificationKind {
    SocialFollow("social.follow"),
    SocialComment("social.comment"),
    SocialLike("social.like");

    private final String wireValue;

    NotificationKind(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static NotificationKind fromWire(String value) {
        for (NotificationKind v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown NotificationKind wire value: " + value);
    }
}
