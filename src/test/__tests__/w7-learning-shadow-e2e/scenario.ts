/**
 * W7-X — the deterministic learner corpus of the cross-runtime Learning shadow e2e (WAVE7_EXECUTION_BRIEF §4 W7-X).
 *
 * Seeding (before any baseline) goes through progress-api's REAL routes only: one `PUT /v1/progress/import` per learner
 * (sessions, SR items incl. a step-30 `aktif` item and a `kalici` one, reviews, a wrong answer with its `yanlis` item and a
 * review on it, topic progress) and then `POST /v1/internal/progress/cron/mastery` per learner (computed mastery). Every
 * learner holds rows in all five datasets. The topics come from W7-D2's fixture (a), so the seeded learners touch a 1:1, a
 * 1:N and an N:1 concept; the control learner C1 holds completed rows for every fan-in topic of the N:1 concept but ONE
 * (the untouched fan-in topic).
 *
 * The live writes (active set only, after the backfill) follow §4 W7-X's order: session create (64 KiB `source`) /
 * update / delete, review submits incl. step 30, wrong answer create (64 KiB `correctReasoning`) / re-topic / delete with
 * cascade, topic complete, sessions on an already-computed topic (stale stored mastery), THEN cron mastery, then an
 * import of one learner's own `/v1/progress/export` output with its row ids reused and its mastery values edited.
 *
 * Synthetic learner ids and text only. All dates are UTC calendar dates relative to the run's "today".
 */

import { randomUUID } from "node:crypto";
import type { NodeStack } from "./node-stack";

export interface FixtureTopic {
  readonly subjectKey: string;
  readonly topicKey: string;
  readonly disposition: string;
  readonly curriculumTopicId: string;
  readonly conceptIds: readonly string[];
}

export interface FixtureView {
  readonly mappingId: string;
  readonly catalogLabel: string;
  readonly topics: readonly FixtureTopic[];
}

/** The fixture-(a) topics the corpus uses, chosen by mapping shape (never hard-coded keys). */
export interface CorpusTopics {
  /** A topic whose only concept has this topic as its only fan-in (1:1). */
  readonly oneToOne: FixtureTopic;
  readonly oneToOneConcept: string;
  /** A topic mapped to two or more concepts (1:N). */
  readonly oneToN: FixtureTopic;
  /** A concept with a fan-in of two or more topics (N:1), each of them mapped to that concept only. */
  readonly nToOneConcept: string;
  readonly nToOne: readonly FixtureTopic[];
  /** Further 1:1 topics for plain activity (sessions), disjoint from the above. */
  readonly activity: readonly FixtureTopic[];
}

export function pickCorpusTopics(f: FixtureView): CorpusTopics {
  const mapped = f.topics.filter((t) => t.disposition === "mapped");
  const fanIn = new Map<string, FixtureTopic[]>();
  for (const t of mapped) for (const c of t.conceptIds) fanIn.set(c, [...(fanIn.get(c) ?? []), t]);
  const isOneToOne = (t: FixtureTopic) => t.conceptIds.length === 1 && fanIn.get(t.conceptIds[0]!)!.length === 1;
  const oneToOnes = mapped.filter(isOneToOne);
  const oneToN = mapped.find((t) => t.conceptIds.length >= 2);
  const nToOne = [...fanIn.entries()]
    .filter(([, ts]) => ts.length >= 2 && ts.length <= 4 && ts.every((t) => t.conceptIds.length === 1))
    .sort(([a], [b]) => (a < b ? -1 : 1))[0];
  if (oneToOnes.length < 7 || !oneToN || !nToOne) {
    throw new Error("fixture (a) lacks the 1:1 / 1:N / N:1 shapes the e2e needs (W7-D2 says it has all three)");
  }
  return {
    oneToOne: oneToOnes[0]!,
    oneToOneConcept: oneToOnes[0]!.conceptIds[0]!,
    oneToN,
    nToOneConcept: nToOne[0],
    nToOne: nToOne[1],
    activity: oneToOnes.slice(1, 7),
  };
}

const DAY_MS = 86_400_000;

export function utcDate(offsetDays: number, now = new Date()): string {
  return new Date(now.getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function instant(offsetDays: number, hour: number): string {
  return `${utcDate(offsetDays)}T${String(hour).padStart(2, "0")}:15:30.123Z`;
}

/** A 64 KiB ASCII text (65 536 bytes): far above the 8 192-byte `domain_outbox` envelope bound (C29). */
export function text64k(label: string): string {
  const unit = `${label} — w7x synthetic free text. `.replace(/[^\x20-\x7e]/g, "-");
  return unit.repeat(Math.ceil(65_536 / unit.length)).slice(0, 65_536);
}

interface SessionSeed {
  topic: FixtureTopic;
  daysAgo: number;
  q: number;
  correct: number;
  wrong: number;
}

interface KonuSeed {
  topic: FixtureTopic;
  step: number;
  dueInDays: number;
  status: string;
  lapses?: number;
}

export interface LearnerPlan {
  readonly userId: string;
  readonly label: string;
  readonly progress: readonly { topic: FixtureTopic; completed: boolean }[];
  readonly sessions: readonly SessionSeed[];
  readonly konu: readonly KonuSeed[];
  readonly wrongAnswerTopic: FixtureTopic;
}

/** The ids of what one learner's import created (the live phase refers to them). */
export interface SeededLearner {
  readonly plan: LearnerPlan;
  readonly sessionIds: string[];
  readonly konuItemIds: string[];
  readonly wrongAnswerId: string;
  readonly yanlisItemId: string;
}

/** The six learners: active A1..A3 (live writes), control C1..C3 (none after seeding). */
export function corpusPlans(ids: { A1: string; A2: string; A3: string; C1: string; C2: string; C3: string }, t: CorpusTopics): LearnerPlan[] {
  const [a0, a1, a2, a3, a4, a5] = t.activity as [FixtureTopic, FixtureTopic, FixtureTopic, FixtureTopic, FixtureTopic, FixtureTopic];
  const nLast = t.nToOne.length - 1;
  return [
    {
      userId: ids.A1,
      label: "A1",
      progress: [
        { topic: a0, completed: false },
        { topic: t.oneToN, completed: false },
      ],
      sessions: [
        { topic: a0, daysAgo: 6, q: 20, correct: 12, wrong: 6 },
        { topic: a0, daysAgo: 4, q: 25, correct: 18, wrong: 5 },
        { topic: a0, daysAgo: 2, q: 30, correct: 25, wrong: 3 },
        { topic: a1, daysAgo: 3, q: 10, correct: 5, wrong: 5 },
      ],
      konu: [
        { topic: a0, step: 3, dueInDays: 0, status: "aktif" },
        { topic: t.oneToOne, step: 30, dueInDays: 0, status: "aktif" },
        { topic: t.nToOne[0]!, step: 30, dueInDays: -5, status: "kalici" },
      ],
      wrongAnswerTopic: a1,
    },
    {
      userId: ids.A2,
      label: "A2",
      progress: [{ topic: a2, completed: false }, ...t.nToOne.map((topic) => ({ topic, completed: false }))],
      sessions: [
        { topic: a2, daysAgo: 5, q: 40, correct: 30, wrong: 8 },
        { topic: a2, daysAgo: 1, q: 15, correct: 10, wrong: 4 },
      ],
      konu: [{ topic: t.nToOne[1]!, step: 7, dueInDays: 3, status: "aktif", lapses: 1 }],
      wrongAnswerTopic: a2,
    },
    {
      userId: ids.A3,
      label: "A3",
      progress: [
        { topic: t.oneToN, completed: true },
        { topic: a3, completed: false },
      ],
      sessions: [
        { topic: a3, daysAgo: 7, q: 12, correct: 9, wrong: 2 },
        { topic: t.oneToN, daysAgo: 2, q: 18, correct: 14, wrong: 3 },
      ],
      konu: [{ topic: t.oneToN, step: 14, dueInDays: 1, status: "aktif" }],
      wrongAnswerTopic: a3,
    },
    {
      userId: ids.C1,
      label: "C1",
      // the untouched fan-in topic: every N:1 fan-in topic but the last, all completed
      progress: [...t.nToOne.slice(0, nLast).map((topic) => ({ topic, completed: true })), { topic: a4, completed: false }],
      sessions: [
        { topic: a4, daysAgo: 3, q: 22, correct: 17, wrong: 4 },
        { topic: t.nToOne[0]!, daysAgo: 1, q: 10, correct: 9, wrong: 1 },
      ],
      konu: [
        { topic: t.oneToOne, step: 7, dueInDays: 7, status: "aktif" },
        { topic: t.nToOne[0]!, step: 1, dueInDays: 30, status: "aktif" },
      ],
      wrongAnswerTopic: a4,
    },
    {
      userId: ids.C2,
      label: "C2",
      progress: [
        { topic: t.oneToOne, completed: true },
        { topic: a5, completed: false },
      ],
      sessions: [
        { topic: t.oneToOne, daysAgo: 8, q: 30, correct: 28, wrong: 1 },
        { topic: a5, daysAgo: 2, q: 16, correct: 8, wrong: 6 },
      ],
      konu: [{ topic: t.oneToOne, step: 30, dueInDays: -2, status: "kalici" }],
      wrongAnswerTopic: a5,
    },
    {
      userId: ids.C3,
      label: "C3",
      progress: [
        { topic: t.oneToN, completed: false },
        { topic: a0, completed: true },
      ],
      sessions: [
        { topic: t.oneToN, daysAgo: 4, q: 14, correct: 7, wrong: 7 },
        { topic: a0, daysAgo: 9, q: 20, correct: 20, wrong: 0 },
      ],
      konu: [
        { topic: t.oneToN, step: 3, dueInDays: 1, status: "aktif" },
        { topic: a0, step: 1, dueInDays: -1, status: "aktif", lapses: 2 },
      ],
      wrongAnswerTopic: t.oneToN,
    },
  ];
}

/** One learner's seed through `PUT /v1/progress/import`, then cron mastery; returns the ids it created. */
export async function seedLearner(stack: NodeStack, plan: LearnerPlan): Promise<SeededLearner> {
  const u = plan.userId;
  const sessionIds = plan.sessions.map(() => randomUUID());
  const konuItemIds = plan.konu.map(() => randomUUID());
  const wrongAnswerId = randomUUID();
  const yanlisItemId = randomUUID();
  const wa = plan.wrongAnswerTopic;
  const body = {
    userTopicProgress: plan.progress.map(({ topic, completed }) => ({
      userId: u,
      subjectId: topic.subjectKey,
      topicId: topic.topicKey,
      isCompleted: completed,
      masteryScore: 0,
      masteryComponents: null,
      masteryCalculatedAt: null,
    })),
    studySessions: plan.sessions.map((s, i) => ({
      id: sessionIds[i]!,
      userId: u,
      date: utcDate(-s.daysAgo),
      subjectId: s.topic.subjectKey,
      topicId: s.topic.topicKey,
      taskId: null,
      questionCount: s.q,
      correct: s.correct,
      wrong: s.wrong,
      blank: s.q - s.correct - s.wrong,
      durationMin: 20 + i,
      source: `w7x seed ${plan.label} #${i}`,
      createdAt: instant(-s.daysAgo, 9 + i),
    })),
    wrongAnswers: [
      {
        id: wrongAnswerId,
        userId: u,
        subjectId: wa.subjectKey,
        topicId: wa.topicKey,
        photoPath: null,
        source: `w7x seed ${plan.label}`,
        difficulty: "orta",
        mistakeReason: "dikkatsizlik",
        correctReasoning: `w7x seed reasoning ${plan.label}`,
        tags: ["w7x", plan.label.toLowerCase()],
        status: "acik",
        consecutiveCorrect: 0,
        examId: null,
        createdAt: instant(-6, 8),
        updatedAt: instant(-6, 8),
      },
    ],
    srItems: [
      ...plan.konu.map((k, i) => ({
        id: konuItemIds[i]!,
        userId: u,
        refType: "konu",
        topicId: k.topic.topicKey,
        wrongAnswerId: null,
        currentStep: k.step,
        nextReviewDate: utcDate(k.dueInDays),
        status: k.status,
        lapseCount: k.lapses ?? 0,
        createdAt: instant(-10, 7 + i),
      })),
      {
        id: yanlisItemId,
        userId: u,
        refType: "yanlis",
        topicId: null,
        wrongAnswerId,
        currentStep: 3,
        nextReviewDate: utcDate(2),
        status: "aktif",
        lapseCount: 0,
        createdAt: instant(-6, 8),
      },
    ],
    srReviews: [
      ...plan.konu.map((k, i) => ({
        id: randomUUID(),
        userId: u,
        srItemId: konuItemIds[i]!,
        reviewedAt: instant(-3, 10 + i),
        result: "kismen",
        stepBefore: k.step,
        stepAfter: k.step,
      })),
      { id: randomUUID(), userId: u, srItemId: yanlisItemId, reviewedAt: instant(-1, 11), result: "hatirladim", stepBefore: 1, stepAfter: 3 },
    ],
  };
  await stack.asLearner(u, "PUT", "/v1/progress/import", body);
  await stack.asLearner(u, "POST", "/v1/internal/progress/cron/mastery", {});
  return { plan, sessionIds, konuItemIds, wrongAnswerId, yanlisItemId };
}

export interface LiveWriteLog {
  readonly a1CreatedSessionId: string;
  readonly a2WrongAnswerId: string;
  readonly a2StaleTopicKey: string;
  readonly a3ImportedTopicKeys: string[];
  readonly steps: string[];
}

/**
 * The live writes, active set only, in §4 W7-X's order. `seeded` is keyed by label (A1, A2, A3).
 * Returns what later assertions need.
 */
export async function liveWrites(stack: NodeStack, seeded: Record<string, SeededLearner>, t: CorpusTopics): Promise<LiveWriteLog> {
  const steps: string[] = [];
  const A1 = seeded.A1!;
  const A2 = seeded.A2!;
  const A3 = seeded.A3!;
  const a0 = A1.plan.sessions[0]!.topic;
  const today = utcDate(0);

  // 1. sessions: create (64 KiB source), update, delete
  const created = await stack.asLearner<{ summary: { id: string } }>(A1.plan.userId, "POST", "/v1/study-sessions", {
    subjectId: a0.subjectKey,
    topicId: a0.topicKey,
    questionCount: 24,
    correct: 20,
    wrong: 3,
    blank: 1,
    durationMin: 35,
    source: text64k("A1 session source"),
    date: today,
  });
  const sessionId = created.summary.id;
  steps.push("session.create(64KiB source)");
  await stack.asLearner(A1.plan.userId, "PUT", `/v1/study-sessions/${sessionId}`, {
    subjectId: a0.subjectKey,
    topicId: a0.topicKey,
    questionCount: 28,
    correct: 21,
    wrong: 5,
    blank: 2,
    durationMin: 40,
    source: text64k("A1 session source (edited)"),
  });
  steps.push("session.update");
  await stack.asLearner(A1.plan.userId, "DELETE", `/v1/study-sessions/${A1.sessionIds[3]!}`);
  steps.push("session.delete");

  // 2. reviews: the step-30 `aktif` item graduates (hatirladim → kalici), another item lapses
  await stack.asLearner(A1.plan.userId, "POST", "/v1/reviews/submit", { srItemId: A1.konuItemIds[1]!, result: "hatirladim" });
  steps.push("review.submit(step 30 → kalici)");
  await stack.asLearner(A1.plan.userId, "POST", "/v1/reviews/submit", { srItemId: A1.konuItemIds[0]!, result: "unuttum" });
  steps.push("review.submit(unuttum)");

  // 3. wrong answer: create (64 KiB correctReasoning) + a review on its yanlis item, re-topic, delete (cascade)
  const reasoning = text64k("A2 correct reasoning");
  const wa = await stack.asLearner<{ id: string }>(A2.plan.userId, "POST", "/v1/wrong-answers", {
    subjectId: t.oneToN.subjectKey,
    topicId: t.oneToN.topicKey,
    source: "w7x live",
    difficulty: "zor",
    mistakeReason: "kavram yanılgısı",
    correctReasoning: reasoning,
    tags: ["w7x", "live"],
  });
  steps.push("wrongAnswer.create(64KiB correctReasoning)");
  const [yanlis] = await stack.progressSql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${wa.id}::uuid`;
  if (!yanlis) throw new Error("the wrong answer created no yanlis item");
  await stack.asLearner(A2.plan.userId, "POST", "/v1/reviews/submit", { srItemId: yanlis.id, result: "kismen" });
  steps.push("review.submit(yanlis)");
  await stack.asLearner(A2.plan.userId, "PUT", `/v1/wrong-answers/${wa.id}`, {
    subjectId: t.oneToOne.subjectKey,
    topicId: t.oneToOne.topicKey,
    source: "w7x live",
    difficulty: "zor",
    mistakeReason: "kavram yanılgısı",
    correctReasoning: reasoning,
    tags: ["w7x", "live", "retopic"],
  });
  steps.push("wrongAnswer.retopic");
  await stack.asLearner(A2.plan.userId, "DELETE", `/v1/wrong-answers/${wa.id}`);
  steps.push("wrongAnswer.delete(cascade)");

  // 4. topic complete (an N:1 contributor)
  await stack.asLearner(A2.plan.userId, "POST", `/v1/progress/topics/${encodeURIComponent(t.nToOne[0]!.topicKey)}/complete`);
  steps.push("topic.complete");

  // 5. sessions on an already-computed topic: its stored mastery is now stale (no cron for A2 in the live phase)
  const stale = A2.plan.sessions[0]!.topic;
  for (const q of [12, 18]) {
    await stack.asLearner(A2.plan.userId, "POST", "/v1/study-sessions", {
      subjectId: stale.subjectKey,
      topicId: stale.topicKey,
      questionCount: q,
      correct: q - 4,
      wrong: 3,
      blank: 1,
      durationMin: 15,
      date: today,
    });
  }
  steps.push("session.create x2 on a computed topic (stale mastery)");

  // 6. THEN cron mastery (A1: its inputs changed above, so the cron writes and emits)
  await stack.asLearner(A1.plan.userId, "POST", "/v1/internal/progress/cron/mastery", {});
  steps.push("cron.mastery(A1)");

  // 7. import of A3's own export, row ids reused (T7 re-creation), mastery values edited (not the formula)
  const backup = await stack.asLearner<{
    userTopicProgress: Array<{ topicId: string; masteryScore: number; masteryCalculatedAt?: string | null }>;
    studySessions: unknown[];
    wrongAnswers: unknown[];
    srItems: unknown[];
    srReviews: unknown[];
  }>(A3.plan.userId, "GET", "/v1/progress/export");
  if (backup.userTopicProgress.length === 0 || backup.studySessions.length === 0) throw new Error("A3's export is empty");
  const imported = backup.userTopicProgress.map((p, i) => ({
    ...p,
    masteryScore: 37 + 13 * i, // backup-supplied, non-formula
    masteryCalculatedAt: p.masteryCalculatedAt ?? instant(-1, 6),
  }));
  await stack.asLearner(A3.plan.userId, "PUT", "/v1/progress/import", { ...backup, userTopicProgress: imported });
  steps.push("import(own export, ids reused, mastery edited)");

  return {
    a1CreatedSessionId: sessionId,
    a2WrongAnswerId: wa.id,
    a2StaleTopicKey: stale.topicKey,
    a3ImportedTopicKeys: imported.map((p) => p.topicId),
    steps,
  };
}
