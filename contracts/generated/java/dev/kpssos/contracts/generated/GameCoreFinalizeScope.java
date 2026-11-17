/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The session scope, as stored on the session (`game_sessions.scope`): `karisik` carries no slug, `ders` carries `subjectSlug`, `konu` carries `subjectSlug` and `topicSlug` (the hand-written `GameScope` union). CLOSED.
public final class GameCoreFinalizeScope {
    // required
    private GameCoreScopeMode mode;
    // optional — The subject slug (`ders` and `konu` only).
    private String subjectSlug;
    // optional — The topic slug (`konu` only).
    private String topicSlug;

    public GameCoreScopeMode getMode() {
        return mode;
    }

    public void setMode(GameCoreScopeMode mode) {
        this.mode = mode;
    }

    public String getSubjectSlug() {
        return subjectSlug;
    }

    public void setSubjectSlug(String subjectSlug) {
        this.subjectSlug = subjectSlug;
    }

    public String getTopicSlug() {
        return topicSlug;
    }

    public void setTopicSlug(String topicSlug) {
        this.topicSlug = topicSlug;
    }
}
