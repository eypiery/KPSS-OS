/**
 * @fileoverview Service metadata endpoint for Planner Service.
 */

import type { PlannerMetaDto } from "@kpss/contracts";
import { EXAM_DATE, PROGRAM_FIRST_DATE, TOTAL_PROGRAM_DAYS, TOTAL_PROGRAM_TASKS } from "@kpss/planner-program";
import { HttpServer } from "@kpss/service-core";
import type { PlannerServiceConfig } from "../config.js";

export function registerMetaRoutes(server: HttpServer, config: PlannerServiceConfig, startTime: number): void {
  server.get("/meta", async (): Promise<PlannerMetaDto> => {
    return {
      service: config.serviceName,
      version: "0.1.0",
      environment: config.environment,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      canonicalProgram: {
        totalDays: TOTAL_PROGRAM_DAYS,
        totalTasks: TOTAL_PROGRAM_TASKS,
        firstDate: PROGRAM_FIRST_DATE,
        examDate: EXAM_DATE,
      },
      capabilities: {
        programOverview: true,
        dayDetail: true,
        todayFocus: true,
        taskManagement: true,
        restDayDeclaration: true,
        programProvisioning: true,
        taskCarryover: true,
      },
    };
  });
}
