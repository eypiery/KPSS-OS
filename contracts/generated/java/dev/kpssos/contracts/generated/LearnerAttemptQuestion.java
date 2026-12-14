/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One question of an attempt at its position: the pinned learner-safe snapshot exactly as Question Bank derived it (`AttemptServingQuestionSnapshot`, closed, no key).
public final class LearnerAttemptQuestion {
    // required — 1-based position in the attempt (the BFF-supplied order, D-W9-6; at most 120 = Σ questionCount of the KPSS v1 ExamVersion).
    private long position;
    // required — The Assessment-owned pinned copy of the question (`pinned_question.snapshot`).
    private AttemptServingQuestionSnapshot snapshot;

    public long getPosition() {
        return position;
    }

    public void setPosition(long position) {
        this.position = position;
    }

    public AttemptServingQuestionSnapshot getSnapshot() {
        return snapshot;
    }

    public void setSnapshot(AttemptServingQuestionSnapshot snapshot) {
        this.snapshot = snapshot;
    }
}
