/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `wrong.answer.changed` payload: the learner, the wrong answer id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`, including a delete whose `ON DELETE CASCADE` also removed its review items and reviews: those removals ride their own `sr.item.state.changed` / `sr.review.recorded` facts). `state` is `null` iff `deleted`.
public final class WrongAnswerChangedPayload {
    // required — Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — The `wrong_answers` row id.
    private String wrongAnswerId;
    // required — `false` = `state` is the `wrong_answers` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
    private boolean deleted;
    // required
    private WrongAnswerFactState state;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getWrongAnswerId() {
        return wrongAnswerId;
    }

    public void setWrongAnswerId(String wrongAnswerId) {
        this.wrongAnswerId = wrongAnswerId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }

    public WrongAnswerFactState getState() {
        return state;
    }

    public void setState(WrongAnswerFactState state) {
        this.state = state;
    }
}
