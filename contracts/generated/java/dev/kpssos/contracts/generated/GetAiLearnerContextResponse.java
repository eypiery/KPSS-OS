/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner's AI learner context for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7). `status` is `warming` exactly when the Preparation is not yet resolved (`preparationId` null) or any source is still WARMING; then NO data field is present (never a guess) and the caller falls back to its owner Queries. `status` is `ready` exactly when the Preparation is resolved and no source is warming; then `dueReviewsCount`, `todayProgram` and `recentExams` are present and `todayActivity` / `studySummary` are present unless W10-P left them out of v1 (§7). `sources` lists every `AiLearnerContextSourceName` exactly once, in that enum's order (a predicate-level rule: `isGetAiLearnerContextResponse`).
public final class GetAiLearnerContextResponse {
    // required — `ready`: every data field below is served from L4. `warming`: the Preparation is unresolved or a source is WARMING — no data field is present.
    private String status;
    // required, nullable — The Preparation the context is scoped to (resolved by read-api from its learner-home scope cache, read only), or `null` while it is not yet resolved (then `status` is `warming`).
    private String preparationId;
    // required — The projection version every row was read at (`readActiveProjectionVersion`, inside the same snapshot).
    private long projectionVersion;
    // required — The Europe/Istanbul calendar date the `today`-filtered fields were computed for (`app_today()` semantics, D-W10-7).
    private String today;
    // required — EXACTLY one freshness entry per AI learner-context source (every `AiLearnerContextSourceName` once, in that enum's order), read in the SAME snapshot as the data (§R7).
    private java.util.List<AiLearnerContextSourceFreshness> sources;
    // optional — Today's study activity (legacy `today_*` sums of progress `ai-context`). Optional: absent while `warming`, and absent in `ready` when W10-P could not prove the mirror exact (WAVE10 §3.7 risk 4).
    private AiLearnerContextTodayActivity todayActivity;
    // optional — The legacy recent study summary: ALL-TIME sums under the legacy label `periodDays: 14` (D-W10-19). Optional for the same reason as `todayActivity`.
    private AiLearnerContextStudySummary studySummary;
    // optional — Active review items due on or before `today`. Present exactly when `status` is `ready`.
    private Long dueReviewsCount;
    // optional — Today's program day. Present exactly when `status` is `ready`.
    private AiLearnerContextTodayProgram todayProgram;
    // optional — The learner's most recent practice exams (at most `AI_COACH_CONTEXT_MAX_EXAMS` = 5, newest first: `exam_date` DESC, then `exam_created_at` DESC, then `exam_id`). Present exactly when `status` is `ready`.
    private java.util.List<AiLearnerContextExam> recentExams;

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getPreparationId() {
        return preparationId;
    }

    public void setPreparationId(String preparationId) {
        this.preparationId = preparationId;
    }

    public long getProjectionVersion() {
        return projectionVersion;
    }

    public void setProjectionVersion(long projectionVersion) {
        this.projectionVersion = projectionVersion;
    }

    public String getToday() {
        return today;
    }

    public void setToday(String today) {
        this.today = today;
    }

    public java.util.List<AiLearnerContextSourceFreshness> getSources() {
        return sources;
    }

    public void setSources(java.util.List<AiLearnerContextSourceFreshness> sources) {
        this.sources = sources;
    }

    public AiLearnerContextTodayActivity getTodayActivity() {
        return todayActivity;
    }

    public void setTodayActivity(AiLearnerContextTodayActivity todayActivity) {
        this.todayActivity = todayActivity;
    }

    public AiLearnerContextStudySummary getStudySummary() {
        return studySummary;
    }

    public void setStudySummary(AiLearnerContextStudySummary studySummary) {
        this.studySummary = studySummary;
    }

    public Long getDueReviewsCount() {
        return dueReviewsCount;
    }

    public void setDueReviewsCount(Long dueReviewsCount) {
        this.dueReviewsCount = dueReviewsCount;
    }

    public AiLearnerContextTodayProgram getTodayProgram() {
        return todayProgram;
    }

    public void setTodayProgram(AiLearnerContextTodayProgram todayProgram) {
        this.todayProgram = todayProgram;
    }

    public java.util.List<AiLearnerContextExam> getRecentExams() {
        return recentExams;
    }

    public void setRecentExams(java.util.List<AiLearnerContextExam> recentExams) {
        this.recentExams = recentExams;
    }
}
