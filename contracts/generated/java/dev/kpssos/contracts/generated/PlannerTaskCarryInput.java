/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The inputs `decideTaskCarry` really used for the carried source task (T4, T10), so `LegacyCarryDecision` replays bit-exactly without a progress read: `completedQuestions` = the value legacy used (`questionCounts.get(id) ?? 0`; 0 when no progress read was made), `carryCountBefore` = the source's `carry_count` before the write, `targetQuestionsBefore` = its `target_questions` before the write. `null` on every fact that is not the source-task fact of a carry.
public final class PlannerTaskCarryInput {
    // required — The completed-question total legacy used for this task (`questionCounts.get(id) ?? 0`), exact: any integer legacy received (no range assumed beyond the IEEE-754 safe integers).
    private long completedQuestions;
    // required — The source task's `carry_count` before the write (SMALLINT), exact.
    private long carryCountBefore;
    // required, nullable — The source task's `target_questions` before the write (SMALLINT, nullable). An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
    private Long targetQuestionsBefore;

    public long getCompletedQuestions() {
        return completedQuestions;
    }

    public void setCompletedQuestions(long completedQuestions) {
        this.completedQuestions = completedQuestions;
    }

    public long getCarryCountBefore() {
        return carryCountBefore;
    }

    public void setCarryCountBefore(long carryCountBefore) {
        this.carryCountBefore = carryCountBefore;
    }

    public Long getTargetQuestionsBefore() {
        return targetQuestionsBefore;
    }

    public void setTargetQuestionsBefore(Long targetQuestionsBefore) {
        this.targetQuestionsBefore = targetQuestionsBefore;
    }
}
