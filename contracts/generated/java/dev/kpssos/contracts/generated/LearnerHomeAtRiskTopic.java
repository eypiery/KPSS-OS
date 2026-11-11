/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One due review item of the 'forgetting risk' tile. The display label is NOT carried: the BFF renders it from `topicId` with the static curriculum catalog exactly as the fan-out does (`<subject> · <topic>`, or a generic label when the key is unknown or null).
public final class LearnerHomeAtRiskTopic {
    // required — The review item id.
    private String id;
    // required, nullable — The canonical `@kpss/curriculum` topic key of the item, or `null`.
    private String topicId;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTopicId() {
        return topicId;
    }

    public void setTopicId(String topicId) {
        this.topicId = topicId;
    }
}
