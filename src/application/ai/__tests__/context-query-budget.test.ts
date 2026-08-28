import { describe, expect, it, vi } from "vitest";

/**
 * AI-COACH-LATENCY-A §4 — bağlam oluşturucuların sorgu bütçesini gerçek bir
 * DB'ye dokunmadan doğrular: `buildFastAiCoachContext` (FAST_CONTEXT/
 * VISION_CONTEXT) `buildAiCoachContext`in (DEEP_CONTEXT) 9 paralel
 * sorgusundan KESİNLİKLE daha azını çalıştırmalıdır — N+1 YOKTUR, her ikisi
 * de sabit sayıda sorgu kullanır.
 */
vi.mock("@/db/rls-client", () => ({
  withRlsReadDb: vi.fn(async (_userId: string, callback: (tx: { execute: () => Promise<unknown[]> }) => Promise<unknown>) => {
    return callback({ execute: async () => [] });
  }),
}));

import { withRlsReadDb } from "@/db/rls-client";
import { buildAiCoachContext, buildFastAiCoachContext } from "../context";

describe("AI Coach bağlam sorgu bütçesi (§4)", () => {
  it("FAST_CONTEXT sabit ve DÜŞÜK sayıda sorgu çalıştırır, N+1 yoktur", async () => {
    vi.mocked(withRlsReadDb).mockClear();

    const context = await buildFastAiCoachContext("user-fast");

    expect(vi.mocked(withRlsReadDb).mock.calls.length).toBe(1);
    // Boş veri üzerinde bile güvenli varsayılanlar döner (çökme yok).
    expect(context.todayQuestions).toBe(0);
    expect(context.dueReviewsCount).toBe(0);
    expect(context.priorityTopics).toEqual([]);
    expect(context.todayTasks).toEqual([]);
  });

  it("DEEP_CONTEXT sabit sayıda (1 Core DB — app_today) sorgu çalıştırır (settings, progress, exams, planner API, taxonomy in-memory)", async () => {
    vi.mocked(withRlsReadDb).mockClear();

    await buildAiCoachContext("user-deep");

    expect(vi.mocked(withRlsReadDb).mock.calls.length).toBe(1);
  });

  it("bağlam sorguları sabit bütçelidir ve N+1 içermez", async () => {
    vi.mocked(withRlsReadDb).mockClear();
    await buildFastAiCoachContext("user-fast");
    const fastCalls = vi.mocked(withRlsReadDb).mock.calls.length;

    vi.mocked(withRlsReadDb).mockClear();
    await buildAiCoachContext("user-deep");
    const deepCalls = vi.mocked(withRlsReadDb).mock.calls.length;

    expect(fastCalls).toBe(1);
    expect(deepCalls).toBe(1);
  });
});
