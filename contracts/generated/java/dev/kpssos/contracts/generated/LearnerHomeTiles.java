/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Every dashboard tile of the read model; each is `{ status: 'ready', value }` or `{ status: 'warming' }`.
public final class LearnerHomeTiles {
    // required — Today's tasks.
    private LearnerHomeTodayTasksTile todayTasks;
    // required — The program-not-started notice.
    private LearnerHomeProgramStartTile programStart;
    // required — The week summary.
    private LearnerHomeWeekSummaryTile weekSummary;
    // required — The forgetting-risk items.
    private LearnerHomeAtRiskTopicsTile atRiskTopics;
    // required — The due review count.
    private LearnerHomeReviewQueueCountTile reviewQueueCount;
    // required — The exam trend.
    private LearnerHomeExamTrendTile examTrend;
    // required — The insight strip.
    private LearnerHomeActiveInsightTile activeInsight;
    // required — Today's discipline score.
    private LearnerHomeDisciplineScoreTile disciplineScore;
    // required — The streak.
    private LearnerHomeStreakTile streak;

    public LearnerHomeTodayTasksTile getTodayTasks() {
        return todayTasks;
    }

    public void setTodayTasks(LearnerHomeTodayTasksTile todayTasks) {
        this.todayTasks = todayTasks;
    }

    public LearnerHomeProgramStartTile getProgramStart() {
        return programStart;
    }

    public void setProgramStart(LearnerHomeProgramStartTile programStart) {
        this.programStart = programStart;
    }

    public LearnerHomeWeekSummaryTile getWeekSummary() {
        return weekSummary;
    }

    public void setWeekSummary(LearnerHomeWeekSummaryTile weekSummary) {
        this.weekSummary = weekSummary;
    }

    public LearnerHomeAtRiskTopicsTile getAtRiskTopics() {
        return atRiskTopics;
    }

    public void setAtRiskTopics(LearnerHomeAtRiskTopicsTile atRiskTopics) {
        this.atRiskTopics = atRiskTopics;
    }

    public LearnerHomeReviewQueueCountTile getReviewQueueCount() {
        return reviewQueueCount;
    }

    public void setReviewQueueCount(LearnerHomeReviewQueueCountTile reviewQueueCount) {
        this.reviewQueueCount = reviewQueueCount;
    }

    public LearnerHomeExamTrendTile getExamTrend() {
        return examTrend;
    }

    public void setExamTrend(LearnerHomeExamTrendTile examTrend) {
        this.examTrend = examTrend;
    }

    public LearnerHomeActiveInsightTile getActiveInsight() {
        return activeInsight;
    }

    public void setActiveInsight(LearnerHomeActiveInsightTile activeInsight) {
        this.activeInsight = activeInsight;
    }

    public LearnerHomeDisciplineScoreTile getDisciplineScore() {
        return disciplineScore;
    }

    public void setDisciplineScore(LearnerHomeDisciplineScoreTile disciplineScore) {
        this.disciplineScore = disciplineScore;
    }

    public LearnerHomeStreakTile getStreak() {
        return streak;
    }

    public void setStreak(LearnerHomeStreakTile streak) {
        this.streak = streak;
    }
}
