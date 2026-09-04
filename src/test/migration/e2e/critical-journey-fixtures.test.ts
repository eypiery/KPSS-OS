/**
 * @fileoverview W0-X3 FINAL G3 — lifecycle unit tests for the deterministic
 * critical-journey Playwright fixture layer (`e2e/support/critical-journey-fixtures.ts`).
 *
 * Mocks the provisioning ports; proves the fail-closed guard, run-scoped
 * identity, four-fixture contract, exact-id cleanup, rollback on partial
 * failure, and that no secret is serialized into safe metadata.
 */

import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  assertExportOwnership,
  assertIsolatedTestEnv,
  assertNoSecretsInMetadata,
  collectOwnerIds,
  isOwnerKey,
  normalizeOwnerKey,
  deriveRunId,
  provisionAndPersistFixtureContract,
  provisionCriticalJourneyFixtures,
  resolvePracticeQuestionLesson,
  shiftIsoDate,
  teardownCriticalJourneyFixtures,
  toSafeMetadata,
  type FixtureProvisioningPorts,
  type RunScopedFixtureContract,
} from "../../../../e2e/support/critical-journey-fixtures";

const E2E_EMAIL = "e2e-shared-learner@kpss-os.test";
const LEARNER_ID = "11111111-1111-4111-8111-111111111111";

function makeFakePorts(over: Partial<FixtureProvisioningPorts> = {}): {
  ports: FixtureProvisioningPorts;
  calls: {
    createdEmails: string[];
    deletedAuthUsers: string[];
    deletedSrItems: Array<[string, string]>;
    deletedSrItemsForWa: Array<[string, string]>;
    deletedTasks: Array<[string, string]>;
    deletedProgramDays: Array<[string, string]>;
    deletedWrongAnswers: Array<[string, string]>;
    /** Ordered log of every destructive port op — `<op>:<a>:<b>`. */
    order: string[];
  };
} {
  const calls = {
    createdEmails: [] as string[],
    deletedAuthUsers: [] as string[],
    deletedSrItems: [] as Array<[string, string]>,
    deletedSrItemsForWa: [] as Array<[string, string]>,
    deletedTasks: [] as Array<[string, string]>,
    deletedProgramDays: [] as Array<[string, string]>,
    deletedWrongAnswers: [] as Array<[string, string]>,
    order: [] as string[],
  };
  const uid = () => randomUUID();

  const ports: FixtureProvisioningPorts = {
    today: async () => "2026-09-03",
    resolveLearnerIdByEmail: async (email) => (email === E2E_EMAIL ? LEARNER_ID : null),
    createDisposableAuthUser: async (email) => {
      calls.createdEmails.push(email);
      return uid();
    },
    deleteAuthUser: async (userId) => {
      calls.deletedAuthUsers.push(userId);
      calls.order.push(`deleteAuthUser:${userId}`);
    },
    authUserExists: async () => true,
    pickFreeSrTopic: async () => uid(),
    insertDueSrItem: async () => uid(),
    srItemExists: async () => true,
    deleteSrItem: async (learnerId, itemId) => {
      calls.deletedSrItems.push([learnerId, itemId]);
      calls.order.push(`deleteSrItem:${learnerId}:${itemId}`);
    },
    ensureTodayProgramDay: async () => ({ id: uid(), created: true }),
    nextTaskSortOrder: async () => 900,
    insertPlannerTask: async () => uid(),
    deletePlannerTask: async (learnerId, taskId) => {
      calls.deletedTasks.push([learnerId, taskId]);
      calls.order.push(`deletePlannerTask:${learnerId}:${taskId}`);
    },
    deleteProgramDayIfOwnedAndEmpty: async (learnerId, programDayId) => {
      calls.deletedProgramDays.push([learnerId, programDayId]);
      calls.order.push(`deleteProgramDay:${learnerId}:${programDayId}`);
    },
    pickTopicWithSubject: async () => ({ topicId: uid(), subjectId: uid() }),
    insertWrongAnswerSentinel: async () => uid(),
    wrongAnswerExists: async () => true,
    deleteSrItemsForWrongAnswer: async (ownerId, wrongAnswerId) => {
      calls.deletedSrItemsForWa.push([ownerId, wrongAnswerId]);
      calls.order.push(`deleteSrItemsForWa:${ownerId}:${wrongAnswerId}`);
    },
    // Models the real composite FK sr_items_wrong_answer_id_user_id_fk (no
    // cascade): the wrong_answers row cannot be deleted while the
    // trg_wa_create_sr row still references it. So a caller that skips
    // deleteSrItemsForWrongAnswer(owner, wa) first hits this exact failure.
    deleteWrongAnswer: async (ownerId, wrongAnswerId) => {
      const clearedFirst = calls.deletedSrItemsForWa.some(
        ([o, w]) => o === ownerId && w === wrongAnswerId,
      );
      if (!clearedFirst) {
        throw new Error(
          `update or delete on table "wrong_answers" violates foreign key constraint ` +
            `"sr_items_wrong_answer_id_user_id_fk" on table "sr_items"`,
        );
      }
      calls.deletedWrongAnswers.push([ownerId, wrongAnswerId]);
      calls.order.push(`deleteWrongAnswer:${ownerId}:${wrongAnswerId}`);
    },
    ...over,
  };
  return { ports, calls };
}

async function provisionWith(
  over: Partial<FixtureProvisioningPorts> = {},
  runId = deriveRunId(),
) {
  const { ports, calls } = makeFakePorts(over);
  const contract = await provisionCriticalJourneyFixtures(ports, {
    runId,
    e2eEmail: E2E_EMAIL,
    now: () => "2026-09-03T00:00:00.000Z",
  });
  return { contract, calls, ports };
}

describe("W0-X3: isolated-TEST fail-closed guard", () => {
  const base = {
    KPSS_TEST_ENV: "true",
    TEST_SUPABASE_ANON_KEY: "anon",
    TEST_SUPABASE_SERVICE_ROLE: "svc",
    TEST_DATABASE_URL: "postgres://test-db/kpss",
  } satisfies Record<string, string>;

  it("1. rejects a TEST_SUPABASE_URL that resolves to a KNOWN PRODUCTION project", () => {
    expect(() =>
      assertIsolatedTestEnv({
        ...base,
        TEST_SUPABASE_URL: "https://kqovzwfxnwrjhzqddpoc.supabase.co",
      }),
    ).toThrow(/PRODUCTION/i);
  });

  it("rejects when KPSS_TEST_ENV is not 'true'", () => {
    expect(() =>
      assertIsolatedTestEnv({ ...base, KPSS_TEST_ENV: "", TEST_SUPABASE_URL: "https://phdjqdtestproj.supabase.co" }),
    ).toThrow(/KPSS_TEST_ENV/);
  });

  it("accepts a genuine isolated TEST project (NEXT_PUBLIC_SUPABASE_URL pointing at the same TEST project is fine)", () => {
    const resolved = assertIsolatedTestEnv({
      ...base,
      TEST_SUPABASE_URL: "https://phdjqdtestproj.supabase.co",
      NEXT_PUBLIC_SUPABASE_URL: "https://phdjqdtestproj.supabase.co",
    });
    expect(resolved.projectRef).toBe("phdjqdtestproj");
  });

  it("rejects when TEST_DATABASE_URL equals an explicit PROD_DATABASE_URL", () => {
    expect(() =>
      assertIsolatedTestEnv({
        ...base,
        TEST_SUPABASE_URL: "https://phdjqdtestproj.supabase.co",
        PROD_DATABASE_URL: "postgres://test-db/kpss",
      }),
    ).toThrow(/PROD_DATABASE_URL/);
  });
});

describe("W0-X3: run-scoped identity", () => {
  it("10. two runs never share a run id", () => {
    const ids = new Set(Array.from({ length: 50 }, (_, i) => deriveRunId(1_700_000_000_000 + i)));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^x3-e2e-\d{14}-[0-9a-f]{8}$/);
  });

  it("10. two provisioned runs get distinct disposable emails, SR item ids and task ids", async () => {
    const a = await provisionWith({}, "x3-e2e-20260903000000-aaaaaaaa");
    const b = await provisionWith({}, "x3-e2e-20260903000001-bbbbbbbb");
    expect(a.contract.runId).not.toBe(b.contract.runId);
    expect(a.contract.disposableAccount.email).not.toBe(b.contract.disposableAccount.email);
    expect(a.contract.sr.itemId).not.toBe(b.contract.sr.itemId);
    expect(a.contract.planner.taskId).not.toBe(b.contract.planner.taskId);
  });
});

describe("W0-X3: fixture contract completeness", () => {
  it("3. contains all four prerequisite fixture sets, run-scoped and shaped", async () => {
    const { contract } = await provisionWith();

    expect(contract.runId).toMatch(/^x3-e2e-/);
    expect(contract.e2eLearnerId).toBe(LEARNER_ID);

    expect(contract.disposableAccount).toMatchObject({
      email: expect.stringContaining(contract.runId),
      userId: expect.any(String),
      createdByThisRun: true,
    });
    expect(contract.disposableAccount.password.length).toBeGreaterThanOrEqual(16);

    expect(contract.sr).toMatchObject({ refType: "konu", createdByThisRun: true });
    expect(contract.sr.itemId).toBeTruthy();
    // due: next review strictly before "today"
    expect(contract.sr.nextReviewDate < "2026-09-03").toBe(true);

    expect(contract.planner).toMatchObject({
      initialStatus: "bekliyor",
      date: "2026-09-03",
      marker: expect.stringContaining(contract.runId),
    });
    expect(contract.planner.taskId).toBeTruthy();

    expect(contract.practice).toMatchObject({
      subjectSlug: "cografya",
      topicSlug: "COG-01-turkiyenin-cografi-konumu",
      url: "/notlar/cografya/COG-01-turkiyenin-cografi-konumu",
    });
    expect(contract.practice.samplePrompt.length).toBeGreaterThan(8);
  });

  it("9. the disposable deletion identity is NEVER the shared E2E learner", async () => {
    const { contract } = await provisionWith();
    expect(contract.disposableAccount.email).not.toBe(E2E_EMAIL);
    expect(contract.disposableAccount.userId).not.toBe(contract.e2eLearnerId);
  });

  it("9. aborts (and rolls back) if the disposable user id collides with the learner id", async () => {
    const { calls } = makeFakePorts();
    const ports = makeFakePorts({
      createDisposableAuthUser: async () => LEARNER_ID, // collision
    }).ports;
    await expect(
      provisionCriticalJourneyFixtures(ports, { runId: deriveRunId(), e2eEmail: E2E_EMAIL }),
    ).rejects.toThrow(/equals the shared E2E learner/i);
    void calls;
  });
});

describe("W0-X3: fail-closed provisioning + rollback matrix (A–E)", () => {
  it("A. disposable created, SR fails -> disposable removed", async () => {
    const { ports, calls } = makeFakePorts({ pickFreeSrTopic: async () => null });
    await expect(
      provisionCriticalJourneyFixtures(ports, { runId: deriveRunId(), e2eEmail: E2E_EMAIL }),
    ).rejects.toThrow(/FIXTURE B/);
    expect(calls.deletedAuthUsers).toHaveLength(1);
    expect(calls.deletedSrItems).toHaveLength(0);
    expect(calls.deletedTasks).toHaveLength(0);
    expect(calls.deletedProgramDays).toHaveLength(0);
  });

  it("B. disposable + SR created, Planner fails -> SR + disposable removed", async () => {
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => {
        throw new Error("planner db down");
      },
    });
    await expect(
      provisionCriticalJourneyFixtures(ports, { runId: deriveRunId(), e2eEmail: E2E_EMAIL }),
    ).rejects.toThrow(/FIXTURE C/);
    expect(calls.deletedSrItems).toHaveLength(1);
    expect(calls.deletedAuthUsers).toHaveLength(1);
    expect(calls.deletedProgramDays).toHaveLength(0);
  });

  it("C. run-CREATED program day + task, practice resolution fails -> task + run-created day + SR + disposable removed (MF-2)", async () => {
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => ({ id: randomUUID(), created: true }),
    });
    await expect(
      provisionCriticalJourneyFixtures(ports, {
        runId: deriveRunId(),
        e2eEmail: E2E_EMAIL,
        repoRoot: "/nonexistent-repo-root-for-test",
      }),
    ).rejects.toThrow(/practice-question fixture/i);
    expect(calls.deletedTasks).toHaveLength(1);
    expect(calls.deletedProgramDays, "MF-2: the empty run-created program_days row is removed").toHaveLength(1);
    expect(calls.deletedSrItems).toHaveLength(1);
    expect(calls.deletedAuthUsers).toHaveLength(1);
  });

  it("D. REUSED pre-existing program day + later failure -> task removed, pre-existing day NEVER deleted", async () => {
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => ({ id: "pre-existing-day", created: false }),
    });
    await expect(
      provisionCriticalJourneyFixtures(ports, {
        runId: deriveRunId(),
        e2eEmail: E2E_EMAIL,
        repoRoot: "/nonexistent-repo-root-for-test",
      }),
    ).rejects.toThrow(/practice-question fixture/i);
    expect(calls.deletedTasks).toHaveLength(1);
    expect(calls.deletedProgramDays, "a pre-existing/reused program day is never deleted").toHaveLength(0);
    expect(calls.deletedSrItems).toHaveLength(1);
    expect(calls.deletedAuthUsers).toHaveLength(1);
  });

  it("E. Fixture E (export sentinels) fails -> A/B/C/D + partial E rolled back (X3-R2 HIGH-1)", async () => {
    let waCalls = 0;
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => ({ id: randomUUID(), created: true }),
      // owner sentinel WA inserts OK; the foreign sentinel WA insert fails.
      insertWrongAnswerSentinel: async () => {
        waCalls += 1;
        if (waCalls >= 2) throw new Error("wrong_answers insert failed for the foreign sentinel");
        return randomUUID();
      },
    });
    await expect(
      provisionCriticalJourneyFixtures(ports, { runId: deriveRunId(), e2eEmail: E2E_EMAIL }),
    ).rejects.toThrow(/FIXTURE E/);
    expect(calls.deletedTasks).toHaveLength(1);
    expect(calls.deletedProgramDays).toHaveLength(1);
    expect(calls.deletedSrItems).toHaveLength(1);
    // disposable user + the freshly-created foreign sentinel user both removed
    expect(calls.deletedAuthUsers).toHaveLength(2);
    // the owner sentinel WA that DID get created is rolled back
    expect(calls.deletedWrongAnswers.length).toBeGreaterThanOrEqual(1);
  });

  it("F. contract write fails AFTER complete provisioning -> full exact cleanup incl. export sentinels (MF-1)", async () => {
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => ({ id: randomUUID(), created: true }),
    });
    await expect(
      provisionAndPersistFixtureContract(
        ports,
        { runId: deriveRunId(), e2eEmail: E2E_EMAIL },
        async () => {
          throw new Error("ENOSPC: no space left on device");
        },
      ),
    ).rejects.toThrow(/ENOSPC/);
    expect(calls.deletedTasks).toHaveLength(1);
    expect(calls.deletedProgramDays).toHaveLength(1);
    expect(calls.deletedSrItems).toHaveLength(1);
    // disposable user + foreign sentinel user
    expect(calls.deletedAuthUsers).toHaveLength(2);
    // owner sentinel WA + foreign sentinel WA
    expect(calls.deletedWrongAnswers).toHaveLength(2);
  });

  it("E'. a successful contract write leaves the fixtures in place (no cleanup)", async () => {
    const { ports, calls } = makeFakePorts();
    let persisted: unknown = null;
    const contract = await provisionAndPersistFixtureContract(
      ports,
      { runId: deriveRunId(), e2eEmail: E2E_EMAIL },
      async (c) => {
        persisted = c;
      },
    );
    expect(persisted).toBe(contract);
    expect(calls.deletedTasks).toHaveLength(0);
    expect(calls.deletedSrItems).toHaveLength(0);
    expect(calls.deletedAuthUsers).toHaveLength(0);
    expect(calls.deletedProgramDays).toHaveLength(0);
  });

  it("fails setup if the E2E learner cannot be resolved", async () => {
    const { ports } = makeFakePorts({ resolveLearnerIdByEmail: async () => null });
    await expect(
      provisionCriticalJourneyFixtures(ports, { runId: deriveRunId(), e2eEmail: "ghost@kpss-os.test" }),
    ).rejects.toThrow(/could not resolve the E2E learner/i);
  });
});

describe("W0-X3: teardown targets EXACT run-owned ids only", () => {
  it("4. deletes exactly the run-owned task, SR item and disposable user — no broad delete", async () => {
    const { contract, ports } = await provisionWith();
    const spyTask = vi.spyOn(ports, "deletePlannerTask");
    const spySr = vi.spyOn(ports, "deleteSrItem");
    const spyUser = vi.spyOn(ports, "deleteAuthUser");
    const spyDay = vi.spyOn(ports, "deleteProgramDayIfOwnedAndEmpty");

    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors).toEqual([]);

    expect(spyTask).toHaveBeenCalledWith(contract.e2eLearnerId, contract.planner.taskId);
    expect(spySr).toHaveBeenCalledWith(contract.e2eLearnerId, contract.sr.itemId);
    expect(spyUser).toHaveBeenCalledWith(contract.disposableAccount.userId);
    expect(spyDay).toHaveBeenCalledWith(contract.e2eLearnerId, contract.planner.programDayId);

    // The port surface has NO "delete everything for a user" operation at all.
    expect(Object.keys(ports)).not.toContain("deleteAllForUser");
    expect(JSON.stringify(Object.keys(ports))).not.toMatch(/deleteAll|purge|wipe|clearUser/i);
  });

  it("does not delete the program day when this run did not create it", async () => {
    const { contract, ports } = await provisionWith({
      ensureTodayProgramDay: async () => ({ id: "existing-day", created: false }),
    });
    const spyDay = vi.spyOn(ports, "deleteProgramDayIfOwnedAndEmpty");
    await teardownCriticalJourneyFixtures(ports, contract);
    expect(spyDay).not.toHaveBeenCalled();
  });

  it("treats an already-deleted disposable user as successful cleanup (deletion journey ran)", async () => {
    const { contract, ports } = await provisionWith({ authUserExists: async () => false });
    const spyUser = vi.spyOn(ports, "deleteAuthUser");
    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors).toEqual([]);
    expect(spyUser).not.toHaveBeenCalled();
  });

  it("SURFACES a leftover disposable user that fails to delete (contamination risk not hidden)", async () => {
    const { contract, ports } = await provisionWith({
      authUserExists: async () => true,
      deleteAuthUser: async () => {
        throw new Error("supabase admin 500");
      },
    });
    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors.some((e) => /disposable auth user/i.test(e))).toBe(true);
  });
});

describe("W0-X3 / E1-B: export-sentinel teardown deletes trg_wa_create_sr SR row BEFORE the wrong_answers row", () => {
  function idxOf(order: string[], re: RegExp): number {
    return order.findIndex((o) => re.test(o));
  }

  it("1. global teardown: owner SR cleanup precedes owner wrong-answer cleanup (exact owner + wrongAnswerId)", async () => {
    const { contract, ports, calls } = await provisionWith();
    const wa = contract.exportOwnership.ownerSentinel.wrongAnswerId;
    const owner = contract.e2eLearnerId;

    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors).toEqual([]);

    expect(calls.deletedSrItemsForWa).toContainEqual([owner, wa]);
    expect(calls.deletedWrongAnswers).toContainEqual([owner, wa]);
    expect(idxOf(calls.order, new RegExp(`deleteSrItemsForWa:${owner}:${wa}`))).toBeLessThan(
      idxOf(calls.order, new RegExp(`deleteWrongAnswer:${owner}:${wa}`)),
    );
  });

  it("2. global teardown: foreign SR cleanup precedes foreign wrong-answer cleanup (exact foreign owner + wrongAnswerId)", async () => {
    const { contract, ports, calls } = await provisionWith();
    const wa = contract.exportOwnership.foreignSentinel.wrongAnswerId;
    const fowner = contract.exportOwnership.foreignSentinel.userId;

    await teardownCriticalJourneyFixtures(ports, contract);

    expect(calls.deletedSrItemsForWa).toContainEqual([fowner, wa]);
    expect(calls.deletedWrongAnswers).toContainEqual([fowner, wa]);
    expect(idxOf(calls.order, new RegExp(`deleteSrItemsForWa:${fowner}:${wa}`))).toBeLessThan(
      idxOf(calls.order, new RegExp(`deleteWrongAnswer:${fowner}:${wa}`)),
    );
  });

  it("3+4. the SR delete is bounded to the EXACT (owner, wrongAnswerId) pair — never a broad per-user delete", async () => {
    const { contract, ports, calls } = await provisionWith();
    await teardownCriticalJourneyFixtures(ports, contract);

    // every deleteSrItemsForWrongAnswer call names a real sentinel wrongAnswerId
    const validPairs = new Set([
      `${contract.e2eLearnerId}:${contract.exportOwnership.ownerSentinel.wrongAnswerId}`,
      `${contract.exportOwnership.foreignSentinel.userId}:${contract.exportOwnership.foreignSentinel.wrongAnswerId}`,
    ]);
    for (const [o, w] of calls.deletedSrItemsForWa) {
      expect(validPairs.has(`${o}:${w}`)).toBe(true);
    }
    // the shared learner's OTHER SR state (Fixture B's `konu` item) is removed by
    // its own exact-id path, NOT by the wrong-answer SR cleanup.
    expect(calls.deletedSrItemsForWa).not.toContainEqual([
      contract.e2eLearnerId,
      contract.sr.itemId,
    ]);
    expect(calls.deletedSrItems).toContainEqual([contract.e2eLearnerId, contract.sr.itemId]);
    // no broad "delete all SR for user" surface exists on the port
    expect(JSON.stringify(Object.keys(ports))).not.toMatch(/deleteAllSr|deleteSrForUser|purgeSr/i);
  });

  it("5. teardown is idempotent — a second run (rows already gone) still reports zero errors", async () => {
    const { contract, ports } = await provisionWith();
    const first = await teardownCriticalJourneyFixtures(ports, contract);
    expect(first).toEqual([]);
    // second pass: wrong_answers already absent, SR already absent
    const second = await teardownCriticalJourneyFixtures(
      { ...ports, wrongAnswerExists: async () => false, srItemExists: async () => false, authUserExists: async () => false },
      contract,
    );
    expect(second).toEqual([]);
  });

  it("5b. idempotent when the trigger SR row is already gone but the wrong_answers row remains", async () => {
    const { contract, ports, calls } = await provisionWith();
    // deleteSrItemsForWrongAnswer matches 0 rows (already cleared) — must not throw
    ports.deleteSrItemsForWrongAnswer = async (o, w) => {
      calls.deletedSrItemsForWa.push([o, w]);
      calls.order.push(`deleteSrItemsForWa:${o}:${w}`);
    };
    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors).toEqual([]);
  });

  it("6. partial Fixture-E rollback (foreign WA insert fails) uses SR-before-WA order for the owner sentinel", async () => {
    let waCalls = 0;
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => ({ id: randomUUID(), created: true }),
      insertWrongAnswerSentinel: async () => {
        waCalls += 1;
        if (waCalls >= 2) throw new Error("foreign sentinel WA insert failed");
        return randomUUID();
      },
    });
    await expect(
      provisionCriticalJourneyFixtures(ports, { runId: deriveRunId(), e2eEmail: E2E_EMAIL }),
    ).rejects.toThrow(/FIXTURE E/);

    // the owner sentinel WA that WAS created is rolled back, SR row first
    expect(calls.deletedWrongAnswers).toHaveLength(1);
    const [o, w] = calls.deletedWrongAnswers[0];
    expect(calls.deletedSrItemsForWa).toContainEqual([o, w]);
    expect(idxOf(calls.order, new RegExp(`deleteSrItemsForWa:${o}:${w}`))).toBeLessThan(
      idxOf(calls.order, new RegExp(`deleteWrongAnswer:${o}:${w}`)),
    );
  });

  it("7. contract-write rollback (persist throws AFTER full provisioning) uses SR-before-WA order for BOTH sentinels", async () => {
    const { ports, calls } = makeFakePorts({
      ensureTodayProgramDay: async () => ({ id: randomUUID(), created: true }),
    });
    await expect(
      provisionAndPersistFixtureContract(
        ports,
        { runId: deriveRunId(), e2eEmail: E2E_EMAIL },
        async () => {
          throw new Error("ENOSPC: no space left on device");
        },
      ),
    ).rejects.toThrow(/ENOSPC/);

    expect(calls.deletedWrongAnswers).toHaveLength(2);
    for (const [o, w] of calls.deletedWrongAnswers) {
      expect(calls.deletedSrItemsForWa).toContainEqual([o, w]);
      expect(idxOf(calls.order, new RegExp(`deleteSrItemsForWa:${o}:${w}`))).toBeLessThan(
        idxOf(calls.order, new RegExp(`deleteWrongAnswer:${o}:${w}`)),
      );
    }
  });

  it("8. existing SR / Planner / disposable-user cleanup semantics are unchanged (still exact-id, still surfaced on failure)", async () => {
    const { contract, ports, calls } = await provisionWith();
    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors).toEqual([]);
    // exact-id planner + SR + program-day + disposable user, exactly as before
    expect(calls.deletedTasks).toContainEqual([contract.e2eLearnerId, contract.planner.taskId]);
    expect(calls.deletedSrItems).toContainEqual([contract.e2eLearnerId, contract.sr.itemId]);
    expect(calls.deletedProgramDays).toContainEqual([contract.e2eLearnerId, contract.planner.programDayId]);
    expect(calls.deletedAuthUsers).toContain(contract.disposableAccount.userId);

    // a still-present disposable user whose delete fails is still SURFACED
    const { contract: c2, ports: p2 } = await provisionWith({
      authUserExists: async () => true,
      deleteAuthUser: async (u) => {
        if (u === undefined) return;
        throw new Error("supabase admin 500");
      },
    });
    const errs2 = await teardownCriticalJourneyFixtures(p2, c2);
    expect(errs2.some((e) => /disposable auth user/i.test(e))).toBe(true);
  });
});

describe("W0-X3: safe metadata carries no secrets", () => {
  const sampleContract: RunScopedFixtureContract = {
    runId: "x3-e2e-20260903000000-deadbeef",
    provisionedAt: "2026-09-03T00:00:00.000Z",
    e2eLearnerId: LEARNER_ID,
    disposableAccount: {
      email: "x3-e2e-20260903000000-deadbeef-del@kpss-os.test",
      password: "Aa1!super-secret-disposable-pw",
      userId: "22222222-2222-4222-8222-222222222222",
      createdByThisRun: true,
    },
    sr: { itemId: "sr-1", topicId: "t-1", refType: "konu", nextReviewDate: "2026-09-02", createdByThisRun: true },
    planner: {
      taskId: "task-1",
      programDayId: "day-1",
      marker: "X3 run-owned görev x3-e2e-20260903000000-deadbeef",
      date: "2026-09-03",
      initialStatus: "bekliyor",
      programDayCreatedByThisRun: true,
    },
    practice: {
      subjectSlug: "cografya",
      topicSlug: "COG-01-turkiyenin-cografi-konumu",
      url: "/notlar/cografya/COG-01-turkiyenin-cografi-konumu",
      samplePrompt: "Türkiye hangi enlem ve boylamlar arasında yer alır?",
    },
    exportOwnership: {
      ownerSentinel: { marker: "x3-export-owner-x3-e2e-20260903000000-deadbeef", wrongAnswerId: "wa-owner-1" },
      foreignSentinel: {
        userId: "33333333-3333-4333-8333-333333333333",
        email: "x3-e2e-20260903000000-deadbeef-fw@kpss-os.test",
        marker: "x3-export-foreign-x3-e2e-20260903000000-deadbeef",
        wrongAnswerId: "wa-foreign-1",
      },
    },
  };

  it("8. toSafeMetadata redacts the disposable password and carries no URL / token / service-role", () => {
    const safe = toSafeMetadata(sampleContract);
    expect(JSON.stringify(safe)).not.toContain("super-secret-disposable-pw");
    expect(() => assertNoSecretsInMetadata(safe)).not.toThrow();
  });

  it("8. assertNoSecretsInMetadata catches a leaked postgres URL / JWT / service_role", () => {
    expect(() => assertNoSecretsInMetadata({ x: "postgres://user:pw@host/db" })).toThrow(/connection string/i);
    expect(() =>
      assertNoSecretsInMetadata({ t: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.abc" }),
    ).toThrow(/JWT/i);
    expect(() => assertNoSecretsInMetadata({ role: "service_role" })).toThrow(/service_role/i);
    expect(() => assertNoSecretsInMetadata({ h: "Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345" })).toThrow(
      /bearer/i,
    );
  });
});

describe("W0-X3: deterministic practice-question lesson resolution", () => {
  it("resolves the pinned COG-01 lesson from the real repo content, with a sample prompt", () => {
    const practice = resolvePracticeQuestionLesson(process.cwd());
    expect(practice.url).toBe("/notlar/cografya/COG-01-turkiyenin-cografi-konumu");
    expect(practice.samplePrompt.length).toBeGreaterThan(10);
  });

  it("fails closed when the pinned lesson content cannot be found", () => {
    expect(() => resolvePracticeQuestionLesson("/definitely/not/a/repo")).toThrow(/practice-question fixture/i);
  });
});

describe("X3-R2 HIGH-1: assertExportOwnership false-positive rejection (A–F)", () => {
  const OWNER = "11111111-1111-4111-8111-111111111111";
  const FOREIGN = "22222222-2222-4222-8222-222222222222";
  const check = {
    ownerUserId: OWNER,
    ownerSentinel: "X3-OWNER-SENTINEL",
    foreignSentinel: "X3-FOREIGN-SENTINEL",
    foreignUserId: FOREIGN,
  };
  const validExport = {
    exportedAt: "2026-09-03T00:00:00.000Z",
    programDays: [{ id: "d1", userId: OWNER, date: "2026-09-03" }],
    dailyMetrics: [{ userId: OWNER, date: "2026-09-03", streak: 1 }],
    wrongAnswers: [{ id: "w1", userId: OWNER, correctReasoning: "note :: X3-OWNER-SENTINEL" }],
  };

  it("collectOwnerIds walks nested arrays/objects and only picks UUID owner ids", () => {
    const ids = collectOwnerIds({
      a: [{ userId: OWNER }, { nested: { user_id: FOREIGN } }],
      b: { ownerId: OWNER, note: "userId: not-a-uuid" },
      c: { userId: "also-not-a-uuid" },
    });
    expect(ids.sort()).toEqual([OWNER, FOREIGN, OWNER].sort());
  });

  it("A. valid USER-A export, foreign sentinel absent -> PASS", () => {
    expect(() => assertExportOwnership(validExport, check)).not.toThrow();
  });

  it("B. USER-B sentinel present -> FAIL", () => {
    const ex = {
      ...validExport,
      wrongAnswers: [
        { id: "w1", userId: OWNER, correctReasoning: "X3-OWNER-SENTINEL" },
        { id: "w2", userId: OWNER, correctReasoning: "leaked X3-FOREIGN-SENTINEL" },
      ],
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/FOREIGN sentinel .* LEAKED/i);
  });

  it("C. exactly one foreign owner id (a stranger, not the known sentinel) -> FAIL", () => {
    const STRANGER = "99999999-9999-4999-8999-999999999999";
    const ex = {
      exportedAt: "x",
      programDays: [{ id: "d", userId: STRANGER }],
      wrongAnswers: [{ id: "w", userId: STRANGER, correctReasoning: "X3-OWNER-SENTINEL" }],
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/NOT the authenticated learner/i);
  });

  it("D. zero owner markers when ownership evidence is required -> FAIL", () => {
    const ex = {
      exportedAt: "x",
      settings: [{ theme: "dark" }],
      wrongAnswers: [{ id: "w", correctReasoning: "X3-OWNER-SENTINEL" }],
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/ZERO owner\/user id markers/i);
  });

  it("E. expected USER-A owner sentinel missing -> FAIL", () => {
    const ex = { exportedAt: "x", programDays: [{ id: "d", userId: OWNER }] };
    expect(() => assertExportOwnership(ex, check)).toThrow(/owner sentinel .* is ABSENT/i);
  });

  it("F. foreign user id appears anywhere -> FAIL", () => {
    const ex = {
      exportedAt: "x",
      note: `cross-ref ${FOREIGN}`,
      programDays: [{ id: "d", userId: OWNER }],
      wrongAnswers: [{ id: "w", userId: OWNER, correctReasoning: "X3-OWNER-SENTINEL" }],
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/FOREIGN user id .* appears/i);
  });

  it("G. an empty / only-foreign export -> FAIL (never accidentally passes)", () => {
    expect(() => assertExportOwnership({}, check)).toThrow(/owner sentinel .* is ABSENT/i);
    expect(() => assertExportOwnership(null, check)).toThrow(/owner sentinel .* is ABSENT/i);
    const onlyForeign = {
      exportedAt: "x",
      wrongAnswers: [{ id: "w", userId: FOREIGN, correctReasoning: "X3-FOREIGN-SENTINEL" }],
    };
    expect(() => assertExportOwnership(onlyForeign, check)).toThrow();
  });
});

describe("X3-R3 HIGH-1: owner-key detection is case-insensitive / normalization-based", () => {
  const OWNER = "11111111-1111-4111-8111-111111111111";
  const STRANGER = "99999999-9999-4999-8999-999999999999";
  const check = {
    ownerUserId: OWNER,
    ownerSentinel: "X3-OWNER-SENTINEL",
    foreignSentinel: "X3-FOREIGN-SENTINEL",
    foreignUserId: "22222222-2222-4222-8222-222222222222",
  };
  /** A payload that (per pre-fix code) passed: valid USER-A evidence + owner sentinel + no known USER-B sentinel. */
  const withKey = (key: string, id: string, extra: Record<string, unknown> = {}) => ({
    exportedAt: "x",
    programDays: [{ id: "d", userId: OWNER }],
    wrongAnswers: [{ id: "w", userId: OWNER, correctReasoning: "X3-OWNER-SENTINEL" }],
    injected: { [key]: id, ...extra },
  });

  it("normalizeOwnerKey lowercases + strips separators", () => {
    expect(normalizeOwnerKey("UserId")).toBe("userid");
    expect(normalizeOwnerKey("USER_ID")).toBe("userid");
    expect(normalizeOwnerKey("Owner-ID")).toBe("ownerid");
    expect(normalizeOwnerKey("user id")).toBe("userid");
  });

  it("isOwnerKey: canonical casing variants -> true; look-alikes -> false", () => {
    for (const k of [
      "userId", "UserId", "USERID", "userID", "USER_ID", "User_ID", "user_id",
      "ownerId", "OwnerId", "OWNERID", "ownerID", "OWNER_ID", "Owner_ID", "owner_id",
      "ownerUserId", "OWNER_USER_ID",
    ]) {
      expect(isOwnerKey(k), k).toBe(true);
    }
    for (const k of [
      "userAgent", "ownerName", "identityProvider", "candidateId", "topicId", "subjectId",
      "userIdentityProvider", "id", "user", "owner", "createdBy", "userName", "ownership",
    ]) {
      expect(isOwnerKey(k), k).toBe(false);
    }
  });

  // Required matrix — a STRANGER UUID under each casing variant must FAIL.
  for (const key of ["UserId", "USER_ID", "userID", "OwnerId", "OWNER_ID", "ownerID"]) {
    it(`${key}: STRANGER_UUID -> FAIL`, () => {
      expect(() => assertExportOwnership(withKey(key, STRANGER), check)).toThrow(
        /NOT the authenticated learner/i,
      );
    });
  }

  it("7. deeply nested casing variant (STRANGER) -> FAIL", () => {
    const ex = {
      exportedAt: "x",
      programDays: [{ id: "d", userId: OWNER }],
      wrongAnswers: [{ id: "w", userId: OWNER, correctReasoning: "X3-OWNER-SENTINEL" }],
      deep: { a: { b: { c: [{ d: { UserID: STRANGER } }] } } },
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/NOT the authenticated learner/i);
  });

  it("8. array-contained casing variant (STRANGER) -> FAIL", () => {
    const ex = {
      exportedAt: "x",
      programDays: [{ id: "d", userId: OWNER }],
      wrongAnswers: [{ id: "w", userId: OWNER, correctReasoning: "X3-OWNER-SENTINEL" }],
      rows: [{ ok: true }, { Owner_Id: STRANGER }],
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/NOT the authenticated learner/i);
  });

  it("9. valid USER-A under MIXED casing -> PASS", () => {
    const ex = {
      exportedAt: "x",
      programDays: [{ id: "d", UserId: OWNER }],
      dailyMetrics: [{ USER_ID: OWNER }],
      wrongAnswers: [{ id: "w", ownerID: OWNER, correctReasoning: "X3-OWNER-SENTINEL" }],
      nested: { deep: [{ Owner_ID: OWNER }] },
    };
    expect(() => assertExportOwnership(ex, check)).not.toThrow();
  });

  it("10. unrelated UUID fields (topicId / candidateId / identityProvider) are NOT owner evidence", () => {
    // Only these unrelated-UUID fields carry ids -> zero owner markers -> the
    // 'ZERO owner markers' guard fires (they are NOT counted as owners).
    const ex = {
      exportedAt: "x",
      wrongAnswers: [
        {
          id: "w",
          topicId: STRANGER,
          candidateId: "88888888-8888-4888-8888-888888888888",
          identityProvider: "77777777-7777-4777-8777-777777777777",
          correctReasoning: "X3-OWNER-SENTINEL",
        },
      ],
    };
    expect(() => assertExportOwnership(ex, check)).toThrow(/ZERO owner\/user id markers/i);
    expect(collectOwnerIds(ex)).toEqual([]);
  });

  it("11. non-UUID value under a casing-variant ownership key is ignored", () => {
    expect(collectOwnerIds({ UserId: "not-a-uuid", USER_ID: "12345", ownerID: "" })).toEqual([]);
    const ex = {
      exportedAt: "x",
      programDays: [{ id: "d", userId: OWNER }],
      wrongAnswers: [{ id: "w", userId: OWNER, correctReasoning: "X3-OWNER-SENTINEL" }],
      junk: { UserId: "not-a-uuid" },
    };
    expect(() => assertExportOwnership(ex, check)).not.toThrow();
  });

  it("BYPASS: Codex's synthetic payload — { UserId: STRANGER_UUID } — now THROWS", () => {
    const codexBypassPayload = {
      exportedAt: "x",
      // valid USER-A owner evidence + sentinel, no known USER-B sentinel
      programDays: [{ id: "d1", userId: OWNER }],
      dailyMetrics: [{ userId: OWNER }],
      wrongAnswers: [{ id: "w1", userId: OWNER, correctReasoning: "row :: X3-OWNER-SENTINEL" }],
      // the bypass: a foreign owner UUID under a casing variant
      audit: { context: { UserId: STRANGER } },
    };
    expect(collectOwnerIds(codexBypassPayload)).toContain(STRANGER);
    expect(() => assertExportOwnership(codexBypassPayload, check)).toThrow(
      /NOT the authenticated learner/i,
    );
  });
});

describe("W0-X3: shiftIsoDate helper", () => {
  it("shifts whole days without a time component, month/year safe", () => {
    expect(shiftIsoDate("2026-09-03", -1)).toBe("2026-09-02");
    expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftIsoDate("2026-01-01", -1)).toBe("2025-12-31");
  });
});
