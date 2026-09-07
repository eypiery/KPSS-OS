import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { domainOutbox, socialPosts, socialPostLikes, studySessions } from "@/db/schema/legacy";
import { causeChainIncludes } from "@/application/safe-error";
import { claimOutboxBatch, markOutboxFailed, markOutboxProcessed } from "@/application/outbox";
import { createManualPostCore, deletePostCore } from "@/application/social/posts";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import { createCommentCore, deleteCommentCore } from "@/application/social/comments";
import { acceptFollowRequestCore, followOrRequestCore, unfollowOrCancelCore } from "@/application/social/relationships";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";
import { resolveGraph } from "../../../contracts/codegen/resolve.mjs";

/** DB-SCALE-B — transactional outbox kanıtı (takeover fazının genişletilmiş 29 senaryosu). */
let dbAvailable = false;
let userA: string;
let userB: string;
let topic: TopicFixture;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, topic] = await Promise.all([createTestAuthUser(), createTestAuthUser(), pickTopicFixtures(1).then((t) => t[0])]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  // SIRA ÖNEMLİ: önce test KULLANICILARI silinir (bu, onların social_posts/
  // likes/comments/follows/study_sessions satırlarını CASCADE ile siler —
  // bu da delete trigger'larını tetikleyip YENİ outbox satırları ÜRETİR),
  // SONRA outbox tamamen boşaltılır. Ters sırada (önce outbox, sonra
  // kullanıcı) yapılırsa, kullanıcı silmenin tetiklediği YENİ satırlar
  // outbox temizliğinden SONRA kalır — bu fazın kendi WIP denetiminde
  // keşfedilen gerçek bir hata (§4A). Yalnızca BU dosyanın test
  // kullanıcıları siliniyor — `local-dev@kpss-os.test`/Preview owner gibi
  // kalıcı temel kullanıcılara HİÇ dokunulmaz.
  await Promise.all([userA, userB].map((id) => deleteTestAuthUser(id).catch(() => {})));
  await db.delete(domainOutbox).catch(() => {});
});

async function eventsFor(aggregateType: string, aggregateId: string) {
  return db.select().from(domainOutbox).where(and(eq(domainOutbox.aggregateType, aggregateType), eq(domainOutbox.aggregateId, aggregateId)));
}

/**
 * `domain_outbox` PAYLAŞILAN bir tablodur — tam entegrasyon koşusunda
 * EŞZAMANLI çalışan DİĞER dosyaların sosyal mutasyonları da (artık her
 * mutasyonun bir trigger'ı olduğundan) satır üretir. Bir testin KENDİ
 * taze satırlarının `claimOutboxBatch`in sınırlı bir `limit`i İÇİNDE
 * KESİNLİKLE yer alacağını (sayı/kimlik bazlı) iddia etmesi gerektiğinde,
 * önce bekleyen TÜM satırları "işlenmiş" işaretleyerek kuyruğu temizler —
 * bu, BAŞKA hiçbir dosyanın outbox durumuna bağımlı OLMADIĞI için güvenlidir
 * (yalnızca BU dosya `domain_outbox`i okur/iddia eder).
 */
async function clearPendingOutboxBacklog(): Promise<void> {
  await db.update(domainOutbox).set({ processedAt: sql`now()` }).where(sql`${domainOutbox.processedAt} is null`);
}

describe("outbox — same-transaction garantisi ve temsili olaylar", () => {
  it("(1) social.post.created — kaynak mutasyon outbox olayı üretir", async () => {
    if (!dbAvailable) return skipMessage("outbox — post created event");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "outbox testi", visibility: "public" }));

    const events = await eventsFor("social_post", post.id);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("social.post.created");
    expect(events[0].actorUserId).toBe(userA);
    expect(events[0].payload).toMatchObject({ postId: post.id, userId: userA, postType: "manual", visibility: "public" });
  });

  it("(24) social.post.deleted — silme mutasyonu outbox olayı üretir", async () => {
    if (!dbAvailable) return skipMessage("outbox — post deleted event");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinecek", visibility: "public" }));
    await withRlsDb(userA, (tx) => deletePostCore(tx, userA, post.id));

    const events = await eventsFor("social_post", post.id);
    const deleted = events.find((e) => e.eventType === "social.post.deleted");
    expect(deleted).toBeDefined();
    expect(deleted!.payload).toMatchObject({ postId: post.id, userId: userA });
  });

  it("(25) social.like.created / social.like.deleted — beğeni yaşam döngüsü", async () => {
    if (!dbAvailable) return skipMessage("outbox — like created/deleted events");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "beğenilecek", visibility: "public" }));
    const aggregateId = `${post.id}:${userB}`;

    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    const created = await eventsFor("social_post_like", aggregateId);
    expect(created).toHaveLength(1);
    expect(created[0].eventType).toBe("social.like.created");
    expect(created[0].payload).toEqual({ postId: post.id, userId: userB });

    await withRlsDb(userB, (tx) => unlikePostCore(tx, userB, post.id));
    const afterUnlike = await eventsFor("social_post_like", aggregateId);
    expect(afterUnlike.map((e) => e.eventType).sort()).toEqual(["social.like.created", "social.like.deleted"]);
  });

  it("§7 — doğrudan RLS-yolu (Core fonksiyonu ATLANARAK) beğeni de outbox olayı üretir", async () => {
    if (!dbAvailable) return skipMessage("outbox — direct RLS-path mutation still fires trigger");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "doğrudan yol", visibility: "public" }));
    const aggregateId = `${post.id}:${userB}`;

    // `likePostCore` HİÇ ÇAĞRILMADAN, doğrudan INSERT — gerçek bir PostgREST/
    // Data API isteğiyle AYNI RLS yolu (S5'in AYNI ilkesi). Trigger KAYNAK
    // TABLONUN kendisinde olduğundan, uygulama kodunun hangi fonksiyonu
    // çağırdığından TAMAMEN bağımsız çalışır — bu, §7'nin "do not rely on
    // application mutation then separate event insertion" gereksinimini
    // yapısal olarak kanıtlar.
    await withRlsDb(userB, (tx) => tx.insert(socialPostLikes).values({ postId: post.id, userId: userB }));

    const events = await eventsFor("social_post_like", aggregateId);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("social.like.created");
  });

  it("(26) social.comment.created / social.comment.deleted — yorum yaşam döngüsü", async () => {
    if (!dbAvailable) return skipMessage("outbox — comment created/deleted events");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yorumlanacak", visibility: "public" }));
    const comment = await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "outbox yorumu"));

    const created = await eventsFor("social_post_comment", comment.id);
    expect(created).toHaveLength(1);
    expect(created[0].eventType).toBe("social.comment.created");
    expect(created[0].payload).toEqual({ commentId: comment.id, postId: post.id, userId: userB });

    await withRlsDb(userB, (tx) => deleteCommentCore(tx, comment.id));
    const afterDelete = await eventsFor("social_post_comment", comment.id);
    expect(afterDelete.map((e) => e.eventType).sort()).toEqual(["social.comment.created", "social.comment.deleted"]);
  });

  it("(27) social.follow.changed — takip/kabul/kaldırma HEPSİ payload.action ile ayrışır", async () => {
    if (!dbAvailable) return skipMessage("outbox — follow.changed lifecycle with action field");
    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    const aggregateId = `${userB}:${userA}`;

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    await withRlsDb(userA, (tx) => acceptFollowRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => unfollowOrCancelCore(tx, userB, userA));

    const events = await eventsFor("social_follow", aggregateId);
    expect(events.every((e) => e.eventType === "social.follow.changed")).toBe(true);
    const actions = events.map((e) => (e.payload as { action: string }).action).sort();
    expect(actions).toEqual(["created", "removed", "updated"]);
  });

  it("(28) study.session.completed — çalışma kaydı outbox olayı üretir", async () => {
    if (!dbAvailable) return skipMessage("outbox — study session completed event");
    const [inserted] = await withRlsDb(userA, (tx) =>
      tx
        .insert(studySessions)
        .values({ userId: userA, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 7, wrong: 2, blank: 1 })
        .returning({ id: studySessions.id }),
    );

    const events = await eventsFor("study_session", inserted.id);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("study.session.completed");
    expect(events[0].payload).toEqual({ studySessionId: inserted.id, userId: userA, subjectId: topic.subjectId, topicId: topic.id });
  });

  it("(28b) M9.1 — the REAL persisted outbox row conforms to the canonical neutral contract", async () => {
    if (!dbAvailable) return skipMessage("outbox — study.session.completed neutral-contract conformance");
    // Apply the real trigger (migration 0043) path, read the ACTUAL row, and
    // validate its event_type + payload against contracts/schema/. Only the
    // persisted fact is checked — no full EventEnvelope (traceId/producer/
    // version) is fabricated here (that is later Wave-1 relay work).
    const { def, registry } = await resolveGraph();
    const canonicalEventType = registry.byId.get(
      "https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json",
    )!.doc["x-contract"].eventType;
    const validatePayload = def("events/study-session-completed.v1.json", "StudySessionCompletedPayload");

    const withTopic = await withRlsDb(userA, (tx) =>
      tx.insert(studySessions).values({ userId: userA, subjectId: topic.subjectId, topicId: topic.id, questionCount: 5, correct: 5, wrong: 0, blank: 0 }).returning({ id: studySessions.id }),
    );
    const withoutTopic = await withRlsDb(userA, (tx) =>
      tx.insert(studySessions).values({ userId: userA, subjectId: topic.subjectId, questionCount: 3, correct: 1, wrong: 1, blank: 1 }).returning({ id: studySessions.id }),
    );

    for (const [{ id }, expectedTopic] of [
      [withTopic[0], topic.id],
      [withoutTopic[0], null],
    ] as const) {
      const [event] = await eventsFor("study_session", id);
      expect(event.eventType).toBe(canonicalEventType);
      expect(validatePayload(event.payload), JSON.stringify(validatePayload.errors)).toBe(true);
      expect((event.payload as { topicId: string | null }).topicId).toBe(expectedTopic);
    }
  });

  it("(2) rollback kaynak satırı VE outbox satırını BİRLİKTE geri alır", async () => {
    if (!dbAvailable) return skipMessage("outbox — rollback removes source + outbox together");

    let postId: string | undefined;
    await expect(
      db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(socialPosts)
          .values({ userId: userA, postType: "manual", caption: "geri alınacak", visibility: "public" })
          .returning({ id: socialPosts.id });
        postId = inserted.id;
        throw new Error("kasıtlı rollback");
      }),
    ).rejects.toThrow("kasıtlı rollback");

    expect(postId).toBeDefined();
    const [post] = await db.select().from(socialPosts).where(eq(socialPosts.id, postId!));
    expect(post).toBeUndefined();
    const events = await eventsFor("social_post", postId!);
    expect(events).toHaveLength(0);
  });

  it("(3) kaynak satır YALNIZCA outbox olayıyla BİRLİKTE commit olur (ayrı sayılamaz)", async () => {
    if (!dbAvailable) return skipMessage("outbox — no source commit without required event");
    // (1) testinin AYNI kanıtı, farklı açıdan: BAŞARILI HER mutasyonun outbox
    // karşılığı VARDIR — trigger AYNI transaction'da çalıştığından "satır
    // commit oldu ama olay yok" durumu Postgres transaction semantiğiyle
    // yapısal olarak İMKANSIZDIR (uygulama kodu ayrıca bir "sonra yaz" adımı
    // İÇERMEZ, bkz. `application/social/posts.ts`).
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "her zaman birlikte", visibility: "public" }));
    const [row] = await db.select().from(socialPosts).where(eq(socialPosts.id, post.id));
    expect(row).toBeDefined();
    const events = await eventsFor("social_post", post.id);
    expect(events.length).toBeGreaterThan(0);
  });

  it("(4) outbox INSERT'i (DB CHECK ihlaliyle) BAŞARISIZ olursa kaynak mutasyon SESSİZCE commit OLMAZ", async () => {
    if (!dbAvailable) return skipMessage("outbox — outbox insert failure cannot silently leave required source commit");
    // Trigger'lar SABİT, küçük payload'lar ürettiğinden normal uygulama
    // akışından `domain_outbox_payload_size_check`i (migration 0044) ihlal
    // etmek MÜMKÜN değildir — bu yüzden ihlal DOĞRUDAN, kaynak tabloya
    // yapılan GERÇEK bir mutasyonla AYNI transaction'da, elle tetiklenir.
    // Trigger'ın kendisi DEĞİL, "outbox satırı yazılamazsa transaction'ın
    // TAMAMI (kaynak satır dahil) rollback olur mu" sorusu kanıtlanır.
    let postId: string | undefined;
    await expect(
      db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(socialPosts)
          .values({ userId: userA, postType: "manual", caption: "outbox başarısızlığı testi", visibility: "public" })
          .returning({ id: socialPosts.id });
        postId = inserted.id;
        // `domain_outbox_payload_size_check` (<= 2000 bayt) BİLEREK ihlal edilir.
        const oversizedPayload = JSON.stringify({ junk: "x".repeat(3000) });
        await tx.execute(sql`
          insert into domain_outbox (event_type, aggregate_type, aggregate_id, payload)
          values ('social.post.created', 'social_post', ${postId}, ${oversizedPayload}::jsonb)
        `);
      }),
    ).rejects.toThrow();

    expect(postId).toBeDefined();
    const [post] = await db.select().from(socialPosts).where(eq(socialPosts.id, postId!));
    expect(post).toBeUndefined(); // kaynak satır da rollback oldu — "sessiz commit" YOK.
  });

  it("(4b) yinelenen (idempotent no-op) istek YİNELENEN bir outbox olayı ÜRETMEZ", async () => {
    if (!dbAvailable) return skipMessage("outbox — duplicate retry does not duplicate event");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "tekrar testi", visibility: "public" }));
    const aggregateId = `${post.id}:${userB}`;

    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id)); // gerçek INSERT
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id)); // ON CONFLICT DO NOTHING — trigger TETİKLENMEZ

    const events = await eventsFor("social_post_like", aggregateId);
    expect(events).toHaveLength(1);
  });

  it("(5) her olay kimliği benzersizdir", async () => {
    if (!dbAvailable) return skipMessage("outbox — event id unique");
    const postX = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "X", visibility: "public" }));
    const postY = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "Y", visibility: "public" }));

    const [eventX] = await eventsFor("social_post", postX.id);
    const [eventY] = await eventsFor("social_post", postY.id);
    expect(eventX.id).not.toBe(eventY.id);
  });

  it("(6a) payload sınırlı/güvenlidir (uygulama katmanı) — e-posta/internal alan yok, küçük ve sabit alan kümesi", async () => {
    if (!dbAvailable) return skipMessage("outbox — payload bounded and safe (application layer)");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "payload testi", visibility: "public" }));

    const [event] = await eventsFor("social_post", post.id);
    const payload = event.payload as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(["postId", "postType", "userId", "visibility"].sort());
    expect(payload).not.toHaveProperty("email");
    expect(payload).not.toHaveProperty("caption"); // serbest metin içeriği DEĞİL, yalnızca kararlı kimlikler/gerçekler
    expect(JSON.stringify(payload).length).toBeLessThan(500);
  });

  it("(6b) payload DB-seviyeli sınırı (domain_outbox_payload_size_check) uygulama koduna GÜVENMEZ", async () => {
    if (!dbAvailable) return skipMessage("outbox — payload DB-level bound does not rely on application code");
    // Uygulamayı TAMAMEN atlayıp doğrudan service-role'le (§4B — DB sınırı
    // yalnızca app kodu doğru davranırsa değil, HER durumda geçerli olmalı)
    // 2000 bayt sınırını aşan bir payload denenir.
    let caught: unknown;
    try {
      const oversizedPayload = JSON.stringify({ junk: "x".repeat(3000) });
      await db.execute(sql`
        insert into domain_outbox (event_type, aggregate_type, aggregate_id, payload)
        values ('study.session.completed', 'study_session', ${topic.id}, ${oversizedPayload}::jsonb)
      `);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "domain_outbox_payload_size_check")).toBe(true);
  });

  it("(7b) last_error DB-seviyeli sınırı (domain_outbox_last_error_length_check) uygulama koduna GÜVENMEZ", async () => {
    if (!dbAvailable) return skipMessage("outbox — last_error DB-level bound does not rely on application code");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "hata sınırı", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    // `markOutboxFailed` (uygulama katmanı) ZATEN 500 karaktere kırpar —
    // burada o fonksiyon BİLEREK ATLANIR, doğrudan service-role UPDATE ile
    // 501+ karakterlik bir metin denenir; DB CHECK'i BAĞIMSIZ olarak reddetmeli.
    let caught: unknown;
    try {
      await db.execute(sql`update domain_outbox set last_error = ${"x".repeat(501)} where id = ${event.id}`);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "domain_outbox_last_error_length_check")).toBe(true);
  });
});

describe("outbox — istemci erişimi tamamen engellenir", () => {
  it("(8) authenticated outbox'ı SELECT edemez", async () => {
    if (!dbAvailable) return skipMessage("outbox — client cannot SELECT");
    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizli", visibility: "public" }));

    // S5'in `social_notifications`teki `anon` durumundan FARKLI: orada RLS
    // politikası `TO authenticated` kapsamlıydı ve `anon` için hiç politika
    // eşleşmediğinden BOŞ sonuç dönüyordu. Burada `authenticated`in tablo
    // üzerinde HİÇ grant'ı yok (§13 — RLS'e varmadan tablo-seviyeli ACL
    // reddeder) — bu yüzden sonuç boş bir küme DEĞİL, doğrudan bir hatadır.
    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) => tx.select().from(domainOutbox));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });

  it("(9) authenticated outbox'a INSERT edemez", async () => {
    if (!dbAvailable) return skipMessage("outbox — client cannot INSERT");
    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) =>
        tx.insert(domainOutbox).values({
          eventType: "social.post.created",
          aggregateType: "social_post",
          aggregateId: "sahte",
          payload: {},
        }),
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });

  it("(10) authenticated outbox'ı UPDATE edemez", async () => {
    if (!dbAvailable) return skipMessage("outbox — client cannot UPDATE");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "güncellenemez", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) => tx.update(domainOutbox).set({ processedAt: sql`now()` }).where(eq(domainOutbox.id, event.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });

  it("(11) authenticated outbox'tan DELETE edemez", async () => {
    if (!dbAvailable) return skipMessage("outbox — client cannot DELETE");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinemez", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) => tx.delete(domainOutbox).where(eq(domainOutbox.id, event.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });

  it("(12) anon hiçbir erişime sahip değildir", async () => {
    if (!dbAvailable) return skipMessage("outbox — anon has no access");
    let caught: unknown;
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`set local role anon`);
        return tx.execute(sql`select * from domain_outbox`);
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });
});

describe("outbox — claim/process API (yalnızca PRIMARY, service-role)", () => {
  it("(13) varsayılan batch boyutu 50'dir (limit verilmezse)", async () => {
    if (!dbAvailable) return skipMessage("outbox — default batch size is 50");
    const rows = Array.from({ length: 60 }, () => ({
      userId: userA,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 0,
      correct: 0,
      wrong: 0,
      blank: 0,
    }));
    await db.insert(studySessions).values(rows);

    const claimed = await db.transaction((tx) => claimOutboxBatch(tx));
    expect(claimed.length).toBe(50);
  });

  it("(14) claim batch azami 200 ile sınırlıdır", async () => {
    if (!dbAvailable) return skipMessage("outbox — claim batch bounded at max 200");
    const rows = Array.from({ length: 210 }, () => ({
      userId: userA,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 0,
      correct: 0,
      wrong: 0,
      blank: 0,
    }));
    await db.insert(studySessions).values(rows);

    // Tam olarak 210 uygun (>200) satır bilindiğinden, sınır GERÇEKTEN 200'de
    // kesiliyorsa sonuç TAM 200 olmalıdır — "≤200" daha zayıf bir iddia,
    // mekanizma bozuk olup daha AZ döndürse bile yanlışlıkla geçerdi.
    const claimed = await db.transaction((tx) => claimOutboxBatch(tx, { limit: 10_000 }));
    expect(claimed.length).toBe(200);
  });

  it("(15) iki paralel worker AYNI olayı claim edemez (FOR UPDATE SKIP LOCKED)", async () => {
    if (!dbAvailable) return skipMessage("outbox — 2-worker SKIP LOCKED prevents duplicate claim");
    await db.insert(studySessions).values(
      Array.from({ length: 4 }, () => ({ userId: userA, subjectId: topic.subjectId, topicId: topic.id, questionCount: 0, correct: 0, wrong: 0, blank: 0 })),
    );

    // Zamanlamaya (sleep + Promise.all) GÜVENMEK yerine — soğuk bağlantı
    // kurulum gecikmesi A'nın TÜM döngüsünü (claim+commit) B başlamadan ÖNCE
    // bitirebilir, bu da örtüşmeyi YANLIŞLIKLA sıfıra indirip testi anlamsız
    // kılar (ampirik olarak gözlendi) — B'nin SELECT'i A'nın kilidi hâlâ AÇIKKEN
    // çalışacağını KESİN olarak garanti eden elle kontrollü bir "kapı" kullanılır.
    let resolveAClaimed!: () => void;
    const aClaimed = new Promise<void>((resolve) => { resolveAClaimed = resolve; });
    let resolveBDone!: () => void;
    const bDone = new Promise<void>((resolve) => { resolveBDone = resolve; });

    const txA = db.transaction(async (tx) => {
      const claimed = await claimOutboxBatch(tx, { limit: 2 });
      resolveAClaimed();
      await bDone; // B kendi claim'ini denemeden A COMMIT OLAMAZ.
      return claimed.map((e) => e.id);
    });

    const txB = (async () => {
      await aClaimed; // A'nın kilidi KESİNLİKLE tutuluyorken başla.
      const claimed = await db.transaction((tx) => claimOutboxBatch(tx, { limit: 2 }));
      resolveBDone();
      return claimed.map((e) => e.id);
    })();

    const [idsA, idsB] = await Promise.all([txA, txB]);
    const overlap = idsA.filter((id) => idsB.includes(id));
    expect(overlap).toHaveLength(0);
    expect(idsA.length + idsB.length).toBeGreaterThan(0);
  });

  it("(16) beş paralel worker AYNI olayları claim edemez (FOR UPDATE SKIP LOCKED, çoklu worker)", async () => {
    if (!dbAvailable) return skipMessage("outbox — 5-worker SKIP LOCKED prevents duplicate claim");
    // Toplam claim sayısı TAM 15 olmalıdır (§ tam tüketim iddiası) — bu,
    // PAYLAŞILAN tabloda DİĞER dosyaların eşzamanlı ürettiği bekleyen
    // satırlarla kırılgan olurdu; bu yüzden önce kuyruk temizlenir (yalnızca
    // BU dosya outbox durumuna bağımlıdır, bkz. `clearPendingOutboxBacklog`).
    await clearPendingOutboxBacklog();

    // 15 satır / 5 worker × limit 3 = tam olarak havuzu tüketir — hiçbir
    // worker'ın "boş" dönüp erken bitmemesi, üst-üste binmeyi daha güvenilir
    // gözlemlenebilir kılar.
    await db.insert(studySessions).values(
      Array.from({ length: 15 }, () => ({ userId: userA, subjectId: topic.subjectId, topicId: topic.id, questionCount: 0, correct: 0, wrong: 0, blank: 0 })),
    );

    const WORKER_COUNT = 5;
    const gates = Array.from({ length: WORKER_COUNT }, () => {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => { resolve = r; });
      return { promise, resolve };
    });

    // Her worker KENDİ claim'ini yapar, SONRAKİ worker'ı serbest bırakır, ve
    // TÜM worker'lar claim yapana kadar (son kapı) transaction'ını AÇIK
    // tutar — bu, N worker'ın hepsinin lock'ları GERÇEKTEN aynı anda tuttuğu
    // bir pencere garanti eder (2-worker testindeki AYNI ilke, N'e genelleştirilmiş).
    const workerPromises = Array.from({ length: WORKER_COUNT }, (_, i) =>
      db.transaction(async (tx) => {
        if (i > 0) await gates[i - 1].promise;
        const claimed = await claimOutboxBatch(tx, { limit: 3 });
        gates[i].resolve();
        if (i < WORKER_COUNT - 1) await gates[WORKER_COUNT - 1].promise;
        return claimed.map((e) => e.id);
      }),
    );

    const results = await Promise.all(workerPromises);
    const allIds = results.flat();
    const uniqueIds = new Set(allIds);
    expect(uniqueIds.size).toBe(allIds.length); // hiçbir id İKİ worker'da birden YOK.
    expect(allIds.length).toBe(15); // havuz tam olarak tüketildi, hiçbir satır atlanmadı/yinelenmedi.
  });

  it("(17) çökme kurtarma — claim edilip PROCESSED işaretlenmeden transaction geri alınırsa olay yeniden claim edilebilir kalır", async () => {
    if (!dbAvailable) return skipMessage("outbox — crash-before-process recovery");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "çökme testi", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    // `claimOutboxBatch`i sınırlı bir `limit`le çağırıp SONUÇTA bu satırın
    // olduğunu doğrulamak — (20)/(23a)deki AYNI gerekçeyle — PAYLAŞILAN
    // tabloda diğer dosyaların eşzamanlı ürettiği olaylarla kırılgan olurdu.
    // Bunun yerine, `claimOutboxBatch`in KENDİ satır-kilitleme mekanizmasıyla
    // (`FOR UPDATE SKIP LOCKED`) BİREBİR AYNI olan, yalnızca TEK bu satıra
    // hedeflenmiş bir sorgu kullanılır — parti seçimi (ORDER BY/LIMIT)
    // ZATEN test (13)/(14)/(15)/(16)da izole kanıtlanmıştır, burada test
    // edilen ŞEY o değil, "commit edilmeyen bir claim'in kilidi serbest
    // bırakıp bırakmadığı"dır.
    //
    // "Worker claim yaptıktan HEMEN SONRA, markOutboxProcessed'e ULAŞMADAN
    // çöker" senaryosu — transaction hiç COMMIT OLMADAN sonlanır (rollback),
    // bu da SKIP LOCKED'ın tuttuğu kilidi serbest bırakır. `processed_at`
    // hiçbir zaman yazılmadığından satır KALICI OLARAK işlenmiş sayılmaz.
    await expect(
      db.transaction(async (tx) => {
        const [claimed] = await tx
          .select()
          .from(domainOutbox)
          .where(and(eq(domainOutbox.id, event.id), sql`${domainOutbox.processedAt} is null`))
          .for("update", { skipLocked: true });
        expect(claimed).toBeDefined();
        throw new Error("simüle edilmiş worker çökmesi");
      }),
    ).rejects.toThrow("simüle edilmiş worker çökmesi");

    const [afterCrash] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(afterCrash.processedAt).toBeNull();

    const [reclaimed] = await db
      .select()
      .from(domainOutbox)
      .where(and(eq(domainOutbox.id, event.id), sql`${domainOutbox.processedAt} is null`))
      .for("update", { skipLocked: true });
    expect(reclaimed).toBeDefined();
    expect(reclaimed.id).toBe(event.id);
  });

  it("(18) markOutboxProcessed işaretler", async () => {
    if (!dbAvailable) return skipMessage("outbox — mark processed works");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "işlenecek", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxProcessed(tx, event.id));

    const [updated] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(updated.processedAt).not.toBeNull();
  });

  it("(19) başarısız işlem attempt_count'u artırır ve sınırlı/temizlenmiş last_error saklar", async () => {
    if (!dbAvailable) return skipMessage("outbox — failed event increments attempt_count with bounded last_error");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "başarısız", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxFailed(tx, event.id, "downstream servis zaman aşımı"));

    const [updated] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(updated.attemptCount).toBe(1);
    expect(updated.lastError).toBe("downstream servis zaman aşımı");
  });

  it("(20) başarısız olay YENİDEN denenebilir kalır (processed_at NULL)", async () => {
    if (!dbAvailable) return skipMessage("outbox — failed event remains retryable");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yeniden denenebilir", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxFailed(tx, event.id, "hata"));

    // `processed_at IS NULL` `claimOutboxBatch`nin KENDİ WHERE koşuluyla
    // birebir aynıdır — bu yüzden "yeniden denenebilir" kanıtı BUDUR. Gerçek
    // `claimOutboxBatch`i sınırlı bir `limit` ile çağırıp SONUÇTA bu satırın
    // yer aldığını doğrulamak PAYLAŞILAN tabloda (tam entegrasyon koşusunda
    // DİĞER dosyaların EŞZAMANLI ürettiği olaylarla) kırılgan olurdu — genel
    // claim mekanizmasının kendisi zaten test (14)/(15)/(16)da tam izole,
    // kontrollü veriyle kanıtlanmıştır.
    const [afterFail] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(afterFail.processedAt).toBeNull();
  });

  it("(21) retry başarısı — başarısız olay yeniden claim edilip başarıyla işlenebilir", async () => {
    if (!dbAvailable) return skipMessage("outbox — retry success full cycle");
    // `claimOutboxBatch(limit:50)`nin sonucunda BU olayın kesinlikle yer
    // aldığı iddia edildiğinden (2 kez) — PAYLAŞILAN tabloda diğer dosyaların
    // eşzamanlı ürettiği satırlarla kırılgan olmaması için önce kuyruk
    // temizlenir.
    await clearPendingOutboxBacklog();

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "retry başarısı", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    // TAM döngü: claim → fail → YENİDEN claim → process → kalıcı olarak işlenmiş.
    await db.transaction(async (tx) => {
      const claimed = await claimOutboxBatch(tx, { limit: 50 });
      expect(claimed.map((e) => e.id)).toContain(event.id);
      await markOutboxFailed(tx, event.id, "ilk deneme başarısız");
    });

    await db.transaction(async (tx) => {
      const reclaimed = await claimOutboxBatch(tx, { limit: 50 });
      expect(reclaimed.map((e) => e.id)).toContain(event.id);
      await markOutboxProcessed(tx, event.id);
    });

    const [final] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(final.processedAt).not.toBeNull();
    expect(final.attemptCount).toBe(1);
  });

  it("(22) işlenmiş olay YENİDEN claim edilmez", async () => {
    if (!dbAvailable) return skipMessage("outbox — processed event not reclaimed");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "tekrar claim edilmeyecek", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxProcessed(tx, event.id));
    const reclaimed = await db.transaction((tx) => claimOutboxBatch(tx, { limit: 50 }));
    expect(reclaimed.map((e) => e.id)).not.toContain(event.id);
  });

  it("(23a) claim/process her zaman PRIMARY (service-role db.transaction) ile çağrılır", async () => {
    if (!dbAvailable) return skipMessage("outbox — PRIMARY path documentation check");
    // Bu testin KENDİSİ zaten `db.transaction` (service-role, PRIMARY) kullanır
    // — dosyadaki TÜM claim/process çağrıları aynı yoldan gider, hiçbiri
    // `withRlsReadDb` KULLANMAZ (§8/§16, kod incelemesiyle de doğrulanabilir).
    // `claimOutboxBatch`i sınırlı bir `limit`le çağırıp SONUÇTA bu satırın
    // olduğunu doğrulamak yerine (20)deki AYNI gerekçeyle `markOutboxProcessed`
    // ile doğrudan işaretleyip TARGETED bir SELECT'le doğrulanır — PAYLAŞILAN
    // tabloda diğer dosyaların eşzamanlı ürettiği olaylardan etkilenmez.
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "primary yolu", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxProcessed(tx, event.id));

    const [updated] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(updated.processedAt).not.toBeNull();
  });

  it("(23b) okuma-yolundan (withRlsReadDb) outbox'a mutasyon REDDEDİLİR", async () => {
    if (!dbAvailable) return skipMessage("outbox — read-only path cannot mutate outbox");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "okuma yolu denemesi", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    // İki BAĞIMSIZ savunma katmanı var: (a) `authenticated`in `domain_outbox`
    // üzerinde HİÇ grant'ı yok (§13), (b) `withRlsReadDb` transaction'ı ayrıca
    // salt-okunur (DB-SCALE-A). `authenticated` zaten grant'sız olduğundan
    // Postgres genellikle "permission denied"yi "read-only transaction"tan
    // ÖNCE yükseltir — hangi katmanın önce ateşlediği DEĞİL, mutasyonun
    // KESİNLİKLE engellendiği kanıtlanır (ikisi de kabul edilebilir hata).
    let caught: unknown;
    try {
      await withRlsReadDb(userA, (tx) => markOutboxProcessed(tx, event.id));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction") || causeChainIncludes(caught, "permission denied")).toBe(true);
  });
});
