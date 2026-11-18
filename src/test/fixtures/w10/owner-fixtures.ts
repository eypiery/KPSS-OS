/**
 * W10-A1 — fixture owner responses and a request-recording stub owner server for
 * `src/test/w10-orchestration-parity.test.ts`.
 *
 * The DTOs are synthetic test data in the exact contract shapes Core's clients receive (`ProgressAiContextDto`,
 * `ExamsAiContextDto`, `PlannerTodayDto`, `UserSettingsDto`). The same objects feed Core's mocked clients and ai-api's
 * stub owner servers, so any difference in the two context objects is a mapping difference, never a data difference.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type {
  ExamsAiContextDto,
  PlannerTaskDto,
  PlannerTaskStatus,
  PlannerTodayDto,
  ProgressAiContextDto,
  UserSettingsDto,
} from "@kpss/contracts";

export const W10_PARITY_USER_ID = "55555555-5555-4555-8555-555555555555";
/** A pinned instant whose UTC and Europe/Istanbul calendar dates agree (13:00 in Istanbul). */
export const W10_PARITY_INSTANT = "2026-03-10T10:00:00Z";
export const W10_PARITY_TODAY = "2026-03-10";

export interface OwnerFixtureSet {
  readonly progress: ProgressAiContextDto;
  readonly exams: ExamsAiContextDto;
  readonly planner: PlannerTodayDto;
  readonly settings: UserSettingsDto;
}

function task(sortOrder: number, title: string, subjectKey: string | null, status: PlannerTaskStatus): PlannerTaskDto {
  return {
    id: `77777777-7777-4777-8777-${String(sortOrder).padStart(12, "0")}`,
    programDayId: "66666666-6666-4666-8666-666666666666",
    userId: W10_PARITY_USER_ID,
    subjectKey,
    topicKey: null,
    type: "soru_cozumu",
    title,
    targetQuestions: null,
    status,
    carryCount: 0,
    sortOrder,
  };
}

export const FULL_OWNER_FIXTURES: OwnerFixtureSet = {
  progress: {
    todayQuestions: 64,
    todayStudyMinutes: 95,
    dueReviewsCount: 9,
    priorityTopics: [
      { topicId: "sozcukte-anlam", wrongCount: 7 },
      { topicId: "Sözcükte Anlam", wrongCount: 5 },
      { topicId: "retired-topic-key", wrongCount: 4 },
      { topicId: "sozcukte-anlam", wrongCount: 2 },
    ],
    weakTopics: [
      { topicId: "sozcukte-anlam", wrongCount: 21 },
      { topicId: "retired-topic-key", wrongCount: 13 },
      { topicId: "sozcukte-anlam", wrongCount: 12 },
      { topicId: "sozcukte-anlam", wrongCount: 11 },
      { topicId: "sozcukte-anlam", wrongCount: 10 },
      { topicId: "sozcukte-anlam", wrongCount: 9 },
      { topicId: "sozcukte-anlam", wrongCount: 8 },
      { topicId: "sozcukte-anlam", wrongCount: 7 },
    ],
    srBacklogCount: 4,
    waBacklogCount: 17,
    studySummary: { totalQuestions: 433, correctCount: 301, wrongCount: 99, blankCount: 33, totalStudyMinutes: 1_210 },
  },
  exams: {
    recentExams: [
      { name: "KPSS Genel Deneme 3", date: "2026-03-08", totalNet: 78.3333333, durationMin: 130 },
      { name: "KPSS Genel Deneme 2", date: "2026-03-01", totalNet: 74.125, durationMin: null },
      { name: "Branş: Tarih", date: "2026-02-25", totalNet: 19.5, durationMin: 40 },
    ],
  },
  planner: {
    todayDate: W10_PARITY_TODAY,
    programDay: {
      id: "66666666-6666-4666-8666-666666666666",
      userId: W10_PARITY_USER_ID,
      date: W10_PARITY_TODAY,
      dayNumber: 34,
      phase: "temel",
      isBuffer: false,
      isExamDay: false,
      isRestDay: false,
      tasks: [
        task(1, "Sözcükte anlam 40 soru", "turkce", "tamamlandi"),
        task(2, "Türev tekrar", "matematik", "bekliyor"),
        task(3, "Genel tekrar", null, "bekliyor"),
        task(4, "Eski ders", "retired-subject", "iptal"),
      ],
    },
    pendingTasksCount: 2,
    completedTasksCount: 1,
    isBufferDay: false,
    isRestDay: false,
    isExamDay: false,
  },
  settings: {
    userId: W10_PARITY_USER_ID,
    examDate: "2026-10-04",
    targetNetTotal: 85,
    targetNets: {},
    dailyReviewCap: 60,
    srDebtThreshold: 120,
    theme: "dark",
  },
};

/** A learner with no data yet: owners answer, but with empty / zero state. */
export const EMPTY_OWNER_FIXTURES: OwnerFixtureSet = {
  progress: {
    todayQuestions: 0,
    todayStudyMinutes: 0,
    dueReviewsCount: 0,
    priorityTopics: [],
    weakTopics: [],
    srBacklogCount: 0,
    waBacklogCount: 0,
    studySummary: { totalQuestions: 0, correctCount: 0, wrongCount: 0, blankCount: 0, totalStudyMinutes: 0 },
  },
  exams: { recentExams: [] },
  planner: {
    todayDate: W10_PARITY_TODAY,
    programDay: null,
    pendingTasksCount: 0,
    completedTasksCount: 0,
    isBufferDay: false,
    isRestDay: true,
    isExamDay: false,
  },
  settings: {
    userId: W10_PARITY_USER_ID,
    examDate: "2026-03-09",
    targetNetTotal: 70,
    targetNets: {},
    dailyReviewCap: 40,
    srDebtThreshold: 100,
    theme: "light",
  },
};

export const OWNER_PATHS = {
  progress: "/v1/internal/progress/ai-context",
  exams: "/v1/internal/exams/ai-context",
  planner: "/v1/planner/today",
  settings: "/v1/internal/settings/user",
} as const;

export interface RecordedOwnerRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
  readonly caller: string | undefined;
}

/** "up" serves the fixture, "down" answers 503 (Core's clients then degrade). */
export type OwnerAvailability = Readonly<Record<keyof typeof OWNER_PATHS, "up" | "down">>;

export const ALL_OWNERS_UP: OwnerAvailability = { progress: "up", exams: "up", planner: "up", settings: "up" };
export const ALL_OWNERS_DOWN: OwnerAvailability = { progress: "down", exams: "down", planner: "down", settings: "down" };

export interface OwnerStubServer {
  readonly baseUrl: string;
  readonly recorded: RecordedOwnerRequest[];
  serve(fixtures: OwnerFixtureSet, availability: OwnerAvailability): void;
  close(): Promise<void>;
}

/** One loopback HTTP server answering the four owner routes from the configured fixtures. */
export async function startOwnerStubServer(): Promise<OwnerStubServer> {
  let fixtures: OwnerFixtureSet = FULL_OWNER_FIXTURES;
  let availability: OwnerAvailability = ALL_OWNERS_UP;
  const recorded: RecordedOwnerRequest[] = [];

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const callerHeader = req.headers["x-service-caller"];
    recorded.push({
      method: req.method ?? "",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      caller: typeof callerHeader === "string" ? callerHeader : undefined,
    });
    const owner = (Object.keys(OWNER_PATHS) as Array<keyof typeof OWNER_PATHS>).find((key) => OWNER_PATHS[key] === url.pathname);
    if (!owner) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { code: "NOT_FOUND" } }));
      return;
    }
    if (availability[owner] === "down") {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE" } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(fixtures[owner]));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    baseUrl,
    recorded,
    serve(nextFixtures, nextAvailability) {
      fixtures = nextFixtures;
      availability = nextAvailability;
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
