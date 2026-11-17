/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The artifact kinds of a generation. `catalog`, `topic`, `secure_game_pool` come from the study-content baseline (g0, carried forward by every later generation); `ke_content_version` and `learner_question` are materialized from the Spring publication stream (W6-M).
public enum DeliveryArtifactKind {
    Catalog("catalog"),
    Topic("topic"),
    SecureGamePool("secure_game_pool"),
    KeContentVersion("ke_content_version"),
    LearnerQuestion("learner_question");

    private final String wireValue;

    DeliveryArtifactKind(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryArtifactKind fromWire(String value) {
        for (DeliveryArtifactKind v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryArtifactKind wire value: " + value);
    }
}
