/**
 * @deprecated Legacy schema definitions combining retained Core schemas and
 * the 27 extracted physical Core tables.
 * Used exclusively for historical reference and legacy test compatibility.
 * All active runtime traffic uses microservice edge clients and standalone databases.
 */
export * from "./index";
export * from "./settings";
export * from "./user-topic-progress";
export * from "./program-days";
export * from "./tasks";
export * from "./study-sessions";
export * from "./wrong-answers";
export * from "./sr-items";
export * from "./sr-reviews";
export * from "./exams";
export * from "./exam-subject-results";
export * from "./exam-topic-results";
export * from "./insights";
export * from "./daily-metrics";
export * from "./social";
export * from "./ai-coach";
