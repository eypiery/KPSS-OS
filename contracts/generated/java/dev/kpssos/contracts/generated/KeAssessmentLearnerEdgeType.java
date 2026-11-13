/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The KE edge types a learner projection keeps — an allow-list of the ratified Core types (Content Spec §3.3). `misconception` is never kept (it encodes which option is a distractor); `contradicts` and `formulaOf` are not assessment learner edges.
public enum KeAssessmentLearnerEdgeType {
    Requires("requires"),
    RelatedTo("relatedTo"),
    Elaborates("elaborates"),
    ExampleOf("exampleOf");

    private final String wireValue;

    KeAssessmentLearnerEdgeType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeAssessmentLearnerEdgeType fromWire(String value) {
        for (KeAssessmentLearnerEdgeType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeAssessmentLearnerEdgeType wire value: " + value);
    }
}
