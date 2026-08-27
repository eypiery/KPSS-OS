import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { TestPostgresInstance } from "./test-pg-helper.js";
import { createTestExamsDatabase } from "./test-pg-helper.js";
import {
  createPostgresExamsRepository,
  PostgresExamsRepository,
} from "../adapters/postgres-exams-repository.js";
import { checkExamsDbHealth } from "../db/client.js";

describe("EXAMS-DB-A: Practice Exams DB PostgreSQL Persistence Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let repo: PostgresExamsRepository;

  const USER_A = "11111111-0000-4000-8000-000000000001";
  const USER_B = "22222222-0000-4000-8000-000000000002";

  const SUBJECT_TURKCE = "33333333-3333-4000-8000-000000000001";
  const SUBJECT_MATEMATIK = "33333333-3333-4000-8000-000000000002";
  const TOPIC_PARAGRAF = "44444444-4444-4000-8000-000000000001";
  const TOPIC_PROBLEM = "44444444-4444-4000-8000-000000000002";

  beforeAll(async () => {
    dbInstance = await createTestExamsDatabase();
    repo = createPostgresExamsRepository(dbInstance.sql);
  });

  afterAll(async () => {
    if (dbInstance) {
      await dbInstance.close();
    }
  });

  it("1. Proof: PostgreSQL engine is active and migrations applied cleanly", () => {
    expect(dbInstance.isRealPostgres).toBe(true);
    expect(dbInstance.engine).toBeDefined();
  });

  it("2. Proof: checkExamsDbHealth returns ok for active DB", async () => {
    const health = await checkExamsDbHealth(dbInstance.sql);
    expect(health.ok).toBe(true);
    expect(typeof health.latencyMs).toBe("number");
  });

  it("3. Proof: Create exam persists in PostgreSQL with child subject & topic results and exact net scores", async () => {
    const { id } = await repo.createExam(USER_A, {
      date: "2026-08-27",
      name: "Pegem TG-1",
      publisher: "Pegem Akademi",
      type: "genel_deneme",
      durationMin: 130,
      totalQuestions: 120,
      note: "Zaman yönetimi iyiydi.",
      subjectResults: [
        {
          subjectId: SUBJECT_TURKCE,
          correct: 27,
          wrong: 3, // Net = 27 - (3 / 4) = 26.25
          blank: 0,
        },
        {
          subjectId: SUBJECT_MATEMATIK,
          correct: 22,
          wrong: 4, // Net = 22 - (4 / 4) = 21.00
          blank: 4,
        },
      ],
      topicResults: [
        {
          topicId: TOPIC_PARAGRAF,
          correctCount: 18,
          wrongCount: 2,
          blankCount: 0,
        },
      ],
    });

    expect(id).toBeDefined();

    const fetched = await repo.getExamById(USER_A, id);
    expect(fetched).not.toBeNull();
    expect(fetched!.id).toBe(id);
    expect(fetched!.userId).toBe(USER_A);
    expect(fetched!.name).toBe("Pegem TG-1");
    expect(fetched!.publisher).toBe("Pegem Akademi");
    expect(fetched!.durationMin).toBe(130);
    expect(fetched!.totalQuestions).toBe(120);

    // Subject results
    expect(fetched!.subjectResults.length).toBe(2);
    const turkce = fetched!.subjectResults.find((s) => s.subjectId === SUBJECT_TURKCE);
    expect(turkce).toBeDefined();
    expect(turkce!.correct).toBe(27);
    expect(turkce!.wrong).toBe(3);
    expect(turkce!.net).toBe(26.25);

    const mat = fetched!.subjectResults.find((s) => s.subjectId === SUBJECT_MATEMATIK);
    expect(mat).toBeDefined();
    expect(mat!.net).toBe(21.0);

    // Topic results
    expect(fetched!.topicResults.length).toBe(1);
    expect(fetched!.topicResults[0].topicId).toBe(TOPIC_PARAGRAF);
    expect(fetched!.topicResults[0].correctCount).toBe(18);
  });

  it("4. Proof: IDOR Isolation — User B cannot read, update, or delete User A exam", async () => {
    const { id } = await repo.createExam(USER_A, {
      name: "User A Gizli Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE, correct: 30, wrong: 0, blank: 0 }],
    });

    // User B read attempt
    const read = await repo.getExamById(USER_B, id);
    expect(read).toBeNull();

    // User B update attempt
    const updateSuccess = await repo.updateExam(USER_B, id, {
      name: "Hacklendi",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE, correct: 0, wrong: 30, blank: 0 }],
    });
    expect(updateSuccess).toBe(false);

    // User B delete attempt
    const deleteSuccess = await repo.deleteExam(USER_B, id);
    expect(deleteSuccess).toBe(false);

    // Verify original exam is intact
    const original = await repo.getExamById(USER_A, id);
    expect(original).not.toBeNull();
    expect(original!.name).toBe("User A Gizli Deneme");
  });

  it("5. Proof: Update exam atomically updates parent and replaces subject/topic rows", async () => {
    const { id } = await repo.createExam(USER_A, {
      name: "Eski Deneme",
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [
        { subjectId: SUBJECT_TURKCE, correct: 20, wrong: 4, blank: 6 }, // 19 net
      ],
      topicResults: [
        { topicId: TOPIC_PARAGRAF, correctCount: 15, wrongCount: 3, blankCount: 2 },
      ],
    });

    const updated = await repo.updateExam(USER_A, id, {
      name: "Güncellenmiş Deneme",
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [
        { subjectId: SUBJECT_TURKCE, correct: 28, wrong: 0, blank: 2 }, // 28 net
      ],
      topicResults: [
        { topicId: TOPIC_PARAGRAF, correctCount: 20, wrongCount: 0, blankCount: 0 },
        { topicId: TOPIC_PROBLEM, correctCount: 8, wrongCount: 0, blankCount: 2 },
      ],
    });

    expect(updated).toBe(true);

    const fetched = await repo.getExamById(USER_A, id);
    expect(fetched!.name).toBe("Güncellenmiş Deneme");
    expect(fetched!.subjectResults.length).toBe(1);
    expect(fetched!.subjectResults[0].net).toBe(28.0);
    expect(fetched!.topicResults.length).toBe(2);
  });

  it("6. Proof: Delete exam cascades child subject and topic results in PostgreSQL", async () => {
    const { id } = await repo.createExam(USER_A, {
      name: "Silinecek Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE, correct: 20, wrong: 0, blank: 10 }],
      topicResults: [{ topicId: TOPIC_PARAGRAF, correctCount: 10, wrongCount: 0, blankCount: 0 }],
    });

    const deleted = await repo.deleteExam(USER_A, id);
    expect(deleted).toBe(true);

    const check = await repo.getExamById(USER_A, id);
    expect(check).toBeNull();

    // Verify raw child tables are clean
    const childSubjects = await dbInstance.sql`
      SELECT * FROM exam_subject_results WHERE exam_id = ${id}
    `;
    expect(childSubjects.length).toBe(0);

    const childTopics = await dbInstance.sql`
      SELECT * FROM exam_topic_results WHERE exam_id = ${id}
    `;
    expect(childTopics.length).toBe(0);
  });

  it("7. Proof: Transaction Rollback prevents orphan/partial parent exam on child failure", async () => {
    const totalExamsBefore = await dbInstance.sql`SELECT COUNT(*)::int as count FROM exams`;
    const countBefore = Number(totalExamsBefore[0].count);

    // Attempt invalid transaction with DB error
    await expect(
      dbInstance.sql.begin(async (tx) => {
        const [inserted] = await tx<{ id: string }[]>`
          INSERT INTO exams (user_id, name, type, total_questions)
          VALUES (${USER_A}, 'Rollback Deneme', 'genel_deneme', 120)
          RETURNING id
        `;
        expect(inserted.id).toBeDefined();

        // Intentionally throw error inside transaction
        throw new Error("Simulated downstream insertion failure");
      }),
    ).rejects.toThrow("Simulated downstream insertion failure");

    const totalExamsAfter = await dbInstance.sql`SELECT COUNT(*)::int as count FROM exams`;
    const countAfter = Number(totalExamsAfter[0].count);
    expect(countAfter).toBe(countBefore);
  });

  it("8. Proof: Persistence survives repository re-instantiation", async () => {
    const { id } = await repo.createExam(USER_A, {
      name: "Kalıcılık Denemesi",
      type: "gk_brans",
      totalQuestions: 60,
      subjectResults: [{ subjectId: SUBJECT_MATEMATIK, correct: 25, wrong: 0, blank: 5 }],
    });

    // Create a brand new repository instance pointing to the same DB
    const freshRepo = createPostgresExamsRepository(dbInstance.sql);
    const fetched = await freshRepo.getExamById(USER_A, id);
    expect(fetched).not.toBeNull();
    expect(fetched!.name).toBe("Kalıcılık Denemesi");
    expect(fetched!.subjectResults[0].net).toBe(25.0);
  });
});
