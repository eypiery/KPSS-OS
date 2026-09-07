/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Ladder step in days.
// allowed values: 1, 3, 7, 14, 30
public final class SrStep {
    private SrStep() {}

    public static final long[] ALLOWED = { 1, 3, 7, 14, 30 };

    public static boolean isValid(long value) {
        for (long a : ALLOWED) {
            if (a == value) {
                return true;
            }
        }
        return false;
    }
}
