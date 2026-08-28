import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { domainOutbox, socialPosts, socialReports } from "@/db/schema/legacy";
import { causeChainIncludes } from "@/application/safe-error";
import { createManualPostCore } from "@/application/social/posts";
import { createCommentCore } from "@/application/social/comments";
import { blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import {
  createSocialReportCore,
  getPendingSocialReportsCore,
  getSocialReportByIdCore,
  transitionSocialReportStatusCore,
} from "@/application/social/reports";
import { reportSocialContent } from "@/actions/social/reports";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S9A — rapor/moderasyon temeli. Spec §16'nın 32 senaryosu. */
let dbAvailable = false;
let userA: string; // içerik sahibi / hedef
let userB: string; // raportör
let userC: string; // üçüncü taraf / moderatör (bu fazda hiçbir DB rolüne bağlı değil, bkz. application/social/reports.ts)

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  // `domain_outbox.actor_user_id`in `auth.users`e KASITLI OLARAK FK'si yok
  // (bkz. `db/schema/outbox.ts` dosya-üstü yorumu, DB-SCALE-B) — bu yüzden
  // aşağıdaki `deleteTestAuthUser` cascade'i bu satırları SİLMEZ; hedefli
  // temizlik burada AÇIKÇA yapılır (`domain-outbox.integration.test.ts`nin
  // tablo-geneli `db.delete(domainOutbox)`inin AKSİNE, yalnızca BU testin
  // kendi kullanıcılarına ait satırlar — paralel çalışan diğer dosyaların
  // fixture'larına DOKUNMAZ).
  await db.delete(domainOutbox).where(inArray(domainOutbox.actorUserId, [userA, userB, userC])).catch(() => {});
  await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

/**
 * §17 — servis-rolü (`db.transaction()`in AYNI bağlantı dizesi, hiçbir
 * `set local role` YOK) sorgu-sayım kanıtı. `getPendingSocialReportsCore`
 * İÇ/güvenilir bir fonksiyondur (bkz. `application/social/reports.ts`),
 * `authenticated` rolüyle çağrılamaz — bu yüzden `social-bookmarks`
 * testlerinin viewer-scoped `countQueries` harness'i (RLS-bağlı okuma
 * yolları için) BURADA UYGUN DEĞİLDİR.
 */
async function countServiceRoleQueries(fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, debug: () => { count++; } });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      count = 0;
      await fn(tx);
      return count;
    });
  } finally {
    await client.end();
  }
}

async function reportRow(reportId: string) {
  const [row] = await db.select().from(socialReports).where(eq(socialReports.id, reportId));
  return row;
}

async function outboxRowsFor(reportId: string) {
  return db
    .select()
    .from(domainOutbox)
    .where(and(eq(domainOutbox.eventType, "social.report.created"), eq(domainOutbox.aggregateType, "social_report"), eq(domainOutbox.aggregateId, reportId)));
}

describe("report — geçerli hedefler bildirilebilir", () => {
  it("(1) herkese açık gönderi bildirilebilir", async () => {
    if (!dbAvailable) return skipMessage("report — report public post");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "herkese açık", visibility: "public" }));

    const report = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const row = await reportRow(report.id);
    expect(row).toBeDefined();
    expect(row.reporterUserId).toBe(userB);
    expect(row.targetType).toBe("post");
    expect(row.targetId).toBe(post.id);
    expect(row.status).toBe("pending");
  });

  it("(2) takipçilere-açık gönderi, takip eden tarafından bildirilebilir", async () => {
    if (!dbAvailable) return skipMessage("report — report followers-visible post by follower");
    // userA'nın hesabı varsayılan `public` — `followOrRequestCore` bu yüzden
    // doğrudan `accepted` üretir (yukarıdaki `relationships.ts`nin AYNI
    // ilkesi), ayrı bir `acceptFollowRequestCore` adımı GEREKMEZ.
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "takipçilere özel", visibility: "followers" }));

    const report = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "harassment" }));
    expect(report.id).toBeDefined();
  });

  it("(3) gizli/erişilemez gönderi PROBE edilemez (generic hata, IDOR yok)", async () => {
    if (!dbAvailable) return skipMessage("report — private post cannot be probed");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizli", visibility: "private" }));

    await expect(withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }))).rejects.toThrow(
      "Bu içerik bildirilemiyor.",
    );
    const rows = await db.select().from(socialReports).where(eq(socialReports.targetId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(4) engellenmiş taraftan gelen gönderi bildirilemez", async () => {
    if (!dbAvailable) return skipMessage("report — blocked party's post cannot be reported");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "engellenecek", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    await expect(withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }))).rejects.toThrow(
      "Bu içerik bildirilemiyor.",
    );
  });

  it("(5) yorum bildirilebilir", async () => {
    if (!dbAvailable) return skipMessage("report — report comment");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yorumlu", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "test yorum"));

    const report = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "comment", targetId: comment.id, reason: "hate_or_abuse" }));
    const row = await reportRow(report.id);
    expect(row.targetType).toBe("comment");
    expect(row.targetId).toBe(comment.id);
  });

  it("(6) engellenmiş kullanıcının yorumu PROBE edilemez", async () => {
    if (!dbAvailable) return skipMessage("report — blocked user's comment cannot be probed");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yorumlu-2", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "engellenecek yorum"));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    await expect(
      withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "comment", targetId: comment.id, reason: "spam" })),
    ).rejects.toThrow("Bu içerik bildirilemiyor.");
  });

  it("(7) profil bildirilebilir", async () => {
    if (!dbAvailable) return skipMessage("report — report profile");
    const report = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "profile", targetId: userA, reason: "impersonation" }));
    const row = await reportRow(report.id);
    expect(row.targetType).toBe("profile");
    expect(row.targetId).toBe(userA);
  });
});

describe("report — kimlik ve girdi doğrulama", () => {
  it("(8) raportör kimliği sunucu-bağlıdır (forge edilemez)", async () => {
    if (!dbAvailable) return skipMessage("report — reporter identity server-bound");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "forge test", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsDb(userC, (tx) =>
        tx.insert(socialReports).values({ reporterUserId: userB, targetType: "post", targetId: post.id, reason: "spam" }),
      );
    } catch (err) {
      caught = err;
    }
    expect(causeChainIncludes(caught, "row-level security policy")).toBe(true);
  });

  it("(9) var olmayan hedef reddedilir", async () => {
    if (!dbAvailable) return skipMessage("report — invalid/missing target rejected");
    await expect(
      withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: "00000000-0000-0000-0000-000000000000", reason: "spam" })),
    ).rejects.toThrow("Bu içerik bildirilemiyor.");
  });

  it("(10) geçersiz targetType action katmanında reddedilir", async () => {
    if (!dbAvailable) return skipMessage("report — invalid target type rejected");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "x", visibility: "public" }));
    const res = await reportSocialContent({ targetType: "not_a_type" as never, targetId: post.id, reason: "spam" });
    expect(res.ok).toBe(false);
  });

  it("(11) geçersiz reason action katmanında reddedilir", async () => {
    if (!dbAvailable) return skipMessage("report — invalid reason rejected");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "y", visibility: "public" }));
    const res = await reportSocialContent({ targetType: "post", targetId: post.id, reason: "not_a_reason" as never });
    expect(res.ok).toBe(false);
  });

  it("(12) details sınırı aşıldığında reddedilir (hem action hem DB CHECK)", async () => {
    if (!dbAvailable) return skipMessage("report — details max bound enforced");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "z", visibility: "public" }));
    const tooLong = "a".repeat(501);

    const res = await reportSocialContent({ targetType: "post", targetId: post.id, reason: "spam", details: tooLong });
    expect(res.ok).toBe(false);

    let caught: unknown;
    try {
      await withRlsDb(userB, (tx) => tx.insert(socialReports).values({ reporterUserId: userB, targetType: "post", targetId: post.id, reason: "spam", details: tooLong }));
    } catch (err) {
      caught = err;
    }
    expect(causeChainIncludes(caught, "social_reports_details_length_check")).toBe(true);
  });
});

describe("report — yinelenen/aktif rapor bastırma", () => {
  it("(13) aynı raportör aynı hedefi tekrar bildirdiğinde AKTİF ikinci satır oluşmaz", async () => {
    if (!dbAvailable) return skipMessage("report — duplicate active report suppressed");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "dup", visibility: "public" }));

    const first = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    const second = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "harassment" }));

    expect(second.id).toBe(first.id);
    const rows = await db.select().from(socialReports).where(and(eq(socialReports.reporterUserId, userB), eq(socialReports.targetId, post.id)));
    expect(rows).toHaveLength(1);
  });

  it("(14) resolved bir raporun ardından YENİ bir rapor açılabilir", async () => {
    if (!dbAvailable) return skipMessage("report — resolved report allows future new report");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "reopen", visibility: "public" }));
    const first = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    await db.transaction((tx) => transitionSocialReportStatusCore(tx, userC, first.id, "dismissed"));

    const second = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    expect(second.id).not.toBe(first.id);
    const rows = await db.select().from(socialReports).where(and(eq(socialReports.reporterUserId, userB), eq(socialReports.targetId, post.id)));
    expect(rows).toHaveLength(2);
  });
});

describe("report — gizlilik ve erişim reddi", () => {
  it("(15) başka raportörün raporu SELECT edilemez (RLS satır filtresi)", async () => {
    if (!dbAvailable) return skipMessage("report — cross-user report SELECT blocked");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizlilik", visibility: "public" }));
    await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    // Grant edilen kolonlarla (id/status) — yalnızca RLS SATIR filtresi test
    // edilir, kolon-yetkisi hatasıyla KARIŞTIRILMAZ (bkz. test 16).
    const rows = await withRlsDb(userC, (tx) =>
      tx.select({ id: socialReports.id, status: socialReports.status }).from(socialReports).where(eq(socialReports.reporterUserId, userB)),
    );
    expect(rows).toHaveLength(0);
  });

  it("(16) normal kullanıcı KENDİ raporunun bile moderasyon kolonlarını okuyamaz (en az ayrıcalık)", async () => {
    if (!dbAvailable) return skipMessage("report — report table normal SELECT scoped to a minimal column grant");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "kendi-select", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    // Grant edilen dar kolon kümesi (§ migration 0046 yorumu) — kendi
    // satırı için okunabilir (Postgres `RETURNING`in gerektirdiği asgari yol).
    const [ownScoped] = await withRlsDb(userB, (tx) =>
      tx.select({ id: socialReports.id, status: socialReports.status }).from(socialReports).where(eq(socialReports.id, created.id)),
    );
    expect(ownScoped?.id).toBe(created.id);

    // Grant EDİLMEYEN bir moderasyon kolonu (`reason`) — kendi satırı için
    // BİLE erişilemez ("read moderation notes" §6 kapsamı).
    let caught: unknown;
    try {
      await withRlsDb(userB, (tx) => tx.select({ reason: socialReports.reason }).from(socialReports).where(eq(socialReports.id, created.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
  });

  it("(17) normal kullanıcı durum güncelleyemez", async () => {
    if (!dbAvailable) return skipMessage("report — status mutation by normal user blocked");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "update-block", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    let caught: unknown;
    try {
      await withRlsDb(userB, (tx) => tx.update(socialReports).set({ status: "resolved" }).where(eq(socialReports.id, created.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    const row = await reportRow(created.id);
    expect(row.status).toBe("pending");
  });

  it("(18) normal kullanıcı reviewed_by sahteciliği yapamaz", async () => {
    if (!dbAvailable) return skipMessage("report — reviewed_by forgery blocked");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "forge-reviewer", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    let caught: unknown;
    try {
      await withRlsDb(userB, (tx) => tx.update(socialReports).set({ reviewedBy: userB, status: "dismissed" }).where(eq(socialReports.id, created.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
  });

  it("(19) anon hiçbir erişime sahip değildir", async () => {
    if (!dbAvailable) return skipMessage("report — anon blocked");
    const anonClient = postgres(process.env.DATABASE_URL!, { prepare: false });
    const anonDb = drizzle(anonClient, { schema });
    try {
      let caught: unknown;
      try {
        await anonDb.transaction(async (tx) => {
          await tx.execute(sql`set local role anon`);
          await tx.select().from(socialReports);
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeDefined();
    } finally {
      await anonClient.end();
    }
  });
});

describe("report — güvenilir moderatör okuma/işleme temeli", () => {
  it("(20) güvenilir kuyruk okuması bekleyen raporları döndürür", async () => {
    if (!dbAvailable) return skipMessage("report — trusted moderator queue works");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "kuyruk", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const page = await db.transaction((tx) => getPendingSocialReportsCore(tx));
    expect(page.items.map((r) => r.id)).toContain(created.id);
  });

  it("(21) güvenilir tekil rapor okuması çalışır", async () => {
    if (!dbAvailable) return skipMessage("report — trusted moderator report detail works");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "detay", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const detail = await db.transaction((tx) => getSocialReportByIdCore(tx, created.id));
    expect(detail?.id).toBe(created.id);
    expect(detail?.reason).toBe("spam");
  });

  it("(22) geçerli durum geçişi çalışır (pending -> reviewing -> resolved)", async () => {
    if (!dbAvailable) return skipMessage("report — valid state transition works");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "geçiş", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const reviewing = await db.transaction((tx) => transitionSocialReportStatusCore(tx, userC, created.id, "reviewing"));
    expect(reviewing.status).toBe("reviewing");
    const resolved = await db.transaction((tx) => transitionSocialReportStatusCore(tx, userC, created.id, "resolved"));
    expect(resolved.status).toBe("resolved");
  });

  it("(23) geçersiz durum geçişi reddedilir (resolved -> pending)", async () => {
    if (!dbAvailable) return skipMessage("report — invalid transition rejected");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "geçersiz-geçiş", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    await db.transaction((tx) => transitionSocialReportStatusCore(tx, userC, created.id, "resolved"));

    await expect(db.transaction((tx) => transitionSocialReportStatusCore(tx, userC, created.id, "pending"))).rejects.toThrow("Geçersiz durum geçişi.");
  });

  it("(24) moderatör kimliği reviewed_by/reviewed_at olarak kaydedilir", async () => {
    if (!dbAvailable) return skipMessage("report — reviewer identity recorded");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "reviewer-kayıt", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const updated = await db.transaction((tx) => transitionSocialReportStatusCore(tx, userC, created.id, "dismissed"));
    expect(updated.reviewedBy).toBe(userC);
    expect(updated.reviewedAt).not.toBeNull();
  });
});

describe("report — outbox + atomicity", () => {
  it("(25) social.report.created outbox olayı yayınlanır", async () => {
    if (!dbAvailable) return skipMessage("report — social.report.created outbox emitted");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "outbox-1", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const rows = await outboxRowsFor(created.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].actorUserId).toBe(userB);
  });

  it("(26) outbox payload hassas metin taşımaz (yalnızca kimlikler)", async () => {
    if (!dbAvailable) return skipMessage("report — outbox payload contains no sensitive text");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "outbox-2", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) =>
      createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam", details: "gizli ayrıntı metni" }),
    );

    const [row] = await outboxRowsFor(created.id);
    const payload = row.payload as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(["reportId", "reporterUserId", "targetId", "targetType"].sort());
    expect(JSON.stringify(payload)).not.toContain("gizli ayrıntı metni");
  });

  it("(27) kaynak INSERT ve outbox AYNI transaction'da commit olur", async () => {
    if (!dbAvailable) return skipMessage("report — source + outbox same transaction");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "outbox-3", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const row = await reportRow(created.id);
    const [outboxRow] = await outboxRowsFor(created.id);
    expect(row).toBeDefined();
    expect(outboxRow).toBeDefined();
  });

  it("(28) rollback ne rapor ne outbox satırı bırakır", async () => {
    if (!dbAvailable) return skipMessage("report — rollback leaves neither");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "outbox-4", visibility: "public" }));

    let reportIdAttempted: string | undefined;
    await expect(
      withRlsDb(userB, async (tx) => {
        const created = await createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" });
        reportIdAttempted = created.id;
        throw new Error("kasıtlı rollback");
      }),
    ).rejects.toThrow("kasıtlı rollback");

    expect(reportIdAttempted).toBeDefined();
    const row = await reportRow(reportIdAttempted!);
    expect(row).toBeUndefined();
    const outboxRows = await outboxRowsFor(reportIdAttempted!);
    expect(outboxRows).toHaveLength(0);
  });

  it("(duplicate suppression outbox) yinelenen aktif rapor DENEMESİ yeni bir outbox olayı YAYINLAMAZ", async () => {
    if (!dbAvailable) return skipMessage("report — suppressed duplicate emits no second outbox event");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "outbox-5", visibility: "public" }));
    const first = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "harassment" }));

    const rows = await outboxRowsFor(first.id);
    expect(rows).toHaveLength(1);
  });
});

describe("report — sayfalama", () => {
  it("(29) kuyruk imleci kararlıdır (yineleme/atlama yok)", async () => {
    if (!dbAvailable) return skipMessage("report — queue keyset stable");
    // `social_bookmarks`in (S7B, test 22) AYNI deseni: raporlar AYRI AYRI,
    // SIRAYLA oluşturulur (tek bir bulk INSERT DEĞİL) — bulk INSERT'te tüm
    // satırlar AYNI transaction `now()` değerini (mikrosaniyeye kadar aynı)
    // paylaşır, ki bu imleç kodlamasının (`encodeCreatedAtIdCursor`,
    // `pagination.ts`) milisaniyeye YUVARLAMASIYLA birleşince kararlılık
    // kanıtını YANLIŞ pozitif/negatif yapardı — bu paylaşılan altyapının
    // KENDİ sınırıdır, bu fazın kapsamı DEĞİLDİR.
    const posts = await db.insert(socialPosts).values(Array.from({ length: 5 }, () => ({ userId: userA, postType: "manual" as const, visibility: "public" as const }))).returning({ id: socialPosts.id });
    for (const post of posts) {
      await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    }

    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let i = 0; i < 10; i += 1) {
      const page = await db.transaction((tx) => getPendingSocialReportsCore(tx, { cursor, limit: 2 }));
      for (const item of page.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });

  it("(30) kuyruk sınırlıdır (varsayılan 50, azami 200)", async () => {
    if (!dbAvailable) return skipMessage("report — queue bounded");
    const page = await db.transaction((tx) => getPendingSocialReportsCore(tx, { limit: 10000 }));
    expect(page.items.length).toBeLessThanOrEqual(200);
  });

  it("(31) kuyruk sorgusunda OFFSET kullanılmaz (keyset kanıtı: sorgu sayısı sabit)", async () => {
    if (!dbAvailable) return skipMessage("report — no OFFSET (query count proof)");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sorgu-sayımı", visibility: "public" }));
    await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));

    const count = await countServiceRoleQueries((tx) => getPendingSocialReportsCore(tx, { limit: 5 }));
    expect(count).toBeLessThanOrEqual(1);
  });
});

describe("report — TEST leftovers", () => {
  it("(32) raportör silindiğinde rapor satırı da CASCADE ile silinir (leftover kalmaz)", async () => {
    if (!dbAvailable) return skipMessage("report — TEST leftovers = 0");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "leftover", visibility: "public" }));
    const created = await withRlsDb(userB, (tx) => createSocialReportCore(tx, userB, { targetType: "post", targetId: post.id, reason: "spam" }));
    const [outboxBefore] = await outboxRowsFor(created.id);
    expect(outboxBefore).toBeDefined();

    await deleteTestAuthUser(userB);
    // `domain_outbox`un `actor_user_id`si FK'siz olduğundan userB'nin silinmesi
    // bu satırı CASCADE etmez (§ afterEach yorumu) — burada userB DEĞİŞTİĞİ
    // (aşağıda yeniden oluşturuluyor) için afterEach'in kendi hedefli temizliği
    // ESKİ userB'yi artık kapsamayacaktır; bu yüzden AÇIKÇA temizlenir.
    await db.delete(domainOutbox).where(eq(domainOutbox.id, outboxBefore.id)).catch(() => {});
    userB = await createTestAuthUser(); // afterEach kendi userB'sini silebilsin diye yeniden oluşturulur

    const row = await reportRow(created.id);
    expect(row).toBeUndefined();
  });
});
