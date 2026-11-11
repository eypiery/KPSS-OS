/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The week window `today-7 .. today-1` (dashboard `WeekSummary`): task totals and questions target from the planner days of the window, questions answered from the study sessions of the window. `reviewsDone` / `reviewsDue` mirror the canonical daily formula, which derives both as 0.
public final class LearnerHomeWeekSummary {
    // required — Completed tasks in the window.
    private long tasksCompleted;
    // required — Planned tasks in the window.
    private long tasksTotal;
    // required — Carried tasks in the window.
    private long tasksCarried;
    // required — Questions answered in the window.
    private long questionsActual;
    // required — Questions target of the window.
    private long questionsTarget;
    // required — Always 0 today (the canonical daily formula).
    private long reviewsDone;
    // required — Always 0 today (the canonical daily formula).
    private long reviewsDue;

    public long getTasksCompleted() {
        return tasksCompleted;
    }

    public void setTasksCompleted(long tasksCompleted) {
        this.tasksCompleted = tasksCompleted;
    }

    public long getTasksTotal() {
        return tasksTotal;
    }

    public void setTasksTotal(long tasksTotal) {
        this.tasksTotal = tasksTotal;
    }

    public long getTasksCarried() {
        return tasksCarried;
    }

    public void setTasksCarried(long tasksCarried) {
        this.tasksCarried = tasksCarried;
    }

    public long getQuestionsActual() {
        return questionsActual;
    }

    public void setQuestionsActual(long questionsActual) {
        this.questionsActual = questionsActual;
    }

    public long getQuestionsTarget() {
        return questionsTarget;
    }

    public void setQuestionsTarget(long questionsTarget) {
        this.questionsTarget = questionsTarget;
    }

    public long getReviewsDone() {
        return reviewsDone;
    }

    public void setReviewsDone(long reviewsDone) {
        this.reviewsDone = reviewsDone;
    }

    public long getReviewsDue() {
        return reviewsDue;
    }

    public void setReviewsDue(long reviewsDue) {
        this.reviewsDue = reviewsDue;
    }
}
