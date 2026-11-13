/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner-safe projection of one published Knowledge Engine `assessment` block (decision D3: `correct_answer` stays in the KE block body; learners get this ALLOW-LIST projection only). Allowed: the block identity and version, the stem, the option texts in the authored order, `measured_lo` and the difficulty, and the block's outgoing edges of the learner edge types. Everything else in the open block body is dropped — `correct_answer`, `answer_rationale`, solution references (`worked_example`), distractor metadata, any per-option correctness marker — and `misconception` edges (which tie a distractor to the misconception it encodes) are dropped too. CLOSED at every level.
public final class KeAssessmentLearnerProjection {
    // required — The KE block id (`block.id`).
    private String blockId;
    // required — Only the `assessment` block type has a learner projection.
    private String blockType;
    // required — The published block version.
    private String version;
    // required — `body.stem`.
    private String stem;
    // required — The option texts of `body.options` in the authored order (a string option, or the `text` of an object option — every other option member is dropped); `[]` when the body has no options.
    private java.util.List<KeAssessmentLearnerOption> options;
    // required, nullable — `body.measured_lo` verbatim, or `null`.
    private String measuredLo;
    // required, nullable — `body.difficulty` verbatim, or `null`.
    private String difficulty;
    // required — The block's OUTGOING edges of a learner edge type, de-duplicated and sorted by (`edgeType`, `toId`) as UTF-16 code units. `misconception` (and every non-learner type) is dropped.
    private java.util.List<KeAssessmentLearnerEdge> edges;

    public String getBlockId() {
        return blockId;
    }

    public void setBlockId(String blockId) {
        this.blockId = blockId;
    }

    public String getBlockType() {
        return blockType;
    }

    public void setBlockType(String blockType) {
        this.blockType = blockType;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public String getStem() {
        return stem;
    }

    public void setStem(String stem) {
        this.stem = stem;
    }

    public java.util.List<KeAssessmentLearnerOption> getOptions() {
        return options;
    }

    public void setOptions(java.util.List<KeAssessmentLearnerOption> options) {
        this.options = options;
    }

    public String getMeasuredLo() {
        return measuredLo;
    }

    public void setMeasuredLo(String measuredLo) {
        this.measuredLo = measuredLo;
    }

    public String getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(String difficulty) {
        this.difficulty = difficulty;
    }

    public java.util.List<KeAssessmentLearnerEdge> getEdges() {
        return edges;
    }

    public void setEdges(java.util.List<KeAssessmentLearnerEdge> edges) {
        this.edges = edges;
    }
}
