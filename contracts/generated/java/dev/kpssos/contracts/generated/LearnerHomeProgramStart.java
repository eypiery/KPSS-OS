/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The program has not started yet: its first day lies `startsInDays` (>= 1) days after `today` (dashboard `ProgramStartInfo`).
public final class LearnerHomeProgramStart {
    // required — Whole calendar days from `today` to `startDate`.
    private long startsInDays;
    // required — The date of the program's first day.
    private String startDate;

    public long getStartsInDays() {
        return startsInDays;
    }

    public void setStartsInDays(long startsInDays) {
        this.startsInDays = startsInDays;
    }

    public String getStartDate() {
        return startDate;
    }

    public void setStartDate(String startDate) {
        this.startDate = startDate;
    }
}
