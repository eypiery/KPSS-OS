/**
 * @fileoverview Pure domain logic for Planner task carryover and rest day transitions.
 */

import type { PlannerTaskStatus, PlannerTaskType } from "@kpss/contracts";

export type CarryDecision =
  | { action: "no_carry" }
  | { action: "carry_blocked" }
  | { action: "carry"; targetQuestions: number | null };

export function decideTaskCarry(task: {
  status: PlannerTaskStatus;
  type: PlannerTaskType;
  carryCount: number;
  targetQuestions: number | null;
  completedQuestions: number;
}): CarryDecision {
  if (task.status === "tamamlandi" || task.status === "iptal") {
    return { action: "no_carry" };
  }

  if (task.type === "soru_cozumu" && task.targetQuestions !== null) {
    const remaining = task.targetQuestions - task.completedQuestions;
    if (remaining <= 0) {
      return { action: "no_carry" };
    }
    if (task.carryCount >= 2) {
      return { action: "carry_blocked" };
    }
    return { action: "carry", targetQuestions: remaining };
  }

  if (task.carryCount >= 2) {
    return { action: "carry_blocked" };
  }

  return { action: "carry", targetQuestions: task.targetQuestions };
}

export function shouldMoveForRestDay(status: PlannerTaskStatus): boolean {
  return status === "bekliyor";
}
