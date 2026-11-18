/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The producer-defined write path that changed the row (CLOSED; drives the T20 formula check): `topic_completed` = setTopicCompleted; `mastery_updated` = updateMastery (a caller-supplied score); `cron_mastery` = runCronMastery (emitted only on a value change or the first computation, D-W7-14); `import_backup` = importBackup.
public enum TopicProgressChangedCause {
    TopicCompleted("topic_completed"),
    MasteryUpdated("mastery_updated"),
    CronMastery("cron_mastery"),
    ImportBackup("import_backup");

    private final String wireValue;

    TopicProgressChangedCause(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static TopicProgressChangedCause fromWire(String value) {
        for (TopicProgressChangedCause v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown TopicProgressChangedCause wire value: " + value);
    }
}
