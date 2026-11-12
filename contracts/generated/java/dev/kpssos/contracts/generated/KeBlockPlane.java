/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Block plane (Core `BLOCK_PLANE_VALUES`, Block Types §5.10).
public enum KeBlockPlane {
    Knowledge("knowledge"),
    MetaContent("meta_content");

    private final String wireValue;

    KeBlockPlane(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeBlockPlane fromWire(String value) {
        for (KeBlockPlane v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeBlockPlane wire value: " + value);
    }
}
