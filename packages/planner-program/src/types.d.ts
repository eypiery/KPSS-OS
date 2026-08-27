/**
 * @fileoverview Canonical Study Program Types.
 */
import type { PlannerPhase, PlannerTaskType } from "@kpss/contracts";
export interface CanonicalMasterProgramTask {
    sortOrder: number;
    type: PlannerTaskType;
    subjectName: string | null;
    topicKey: string | null;
    title: string;
    targetQuestions: number | null;
}
export interface CanonicalMasterProgramDay {
    dayNumber: number;
    date: string;
    phase: PlannerPhase;
    isBuffer: boolean;
    isExamDay: boolean;
    note: string | null;
    tasks: CanonicalMasterProgramTask[];
}
export interface CanonicalMasterProgram {
    days: CanonicalMasterProgramDay[];
}
//# sourceMappingURL=types.d.ts.map