/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The four publishable KE artifact kinds — exactly the kinds that receive an immutable ContentVersion (WAVE5_KE_QB_PLAN §2.2 `artifact_kind`).
public enum KeArtifactKind {
    Concept("concept"),
    FactNode("fact_node"),
    Block("block"),
    Page("page");

    private final String wireValue;

    KeArtifactKind(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeArtifactKind fromWire(String value) {
        for (KeArtifactKind v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeArtifactKind wire value: " + value);
    }
}
