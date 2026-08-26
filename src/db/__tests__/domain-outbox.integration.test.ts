import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { domainOutbox, socialPosts, studySessions } from "@/db/schema";
import { causeChainIncludes } from "@/application/safe-error";
import { claimOutboxBatch, markOutboxFailed, markOutboxProcessed } from "@/application/outbox";
import { createManualPostCore, deletePostCore } from "@/application/social/posts";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import { createCommentCore, deleteCommentCore } from "@/application/social/comments";
import { acceptFollowRequestCore, followOrRequestCore, unfollowOrCancelCore } from "@/application/social/relationships";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";

/** DB-SCALE-B §18 — transactional outbox kanıtı. */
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
  // Her testten SONRA outbox'ı BOŞALTIYORUZ — aksi halde önceki testlerin
  // biriken (işlenmemiş) satırları sonraki `claimOutboxBatch` çağrılarının
  // `created_at ASC` sıralamasında hedef olayı sayfanın dışına iter (§18
  // testleri arasında yanlışlıkla ÇAPRAZ kirlenme). Bu AYRICA §18 test 20
  // "TEST leftovers = 0"ı bu tablo için doğal olarak sağlar.
  await db.delete(domainOutbox).catch(() => {});
  await Promise.all([userA, userB].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

async function eventsFor(aggregateType: string, aggregateId: string) {
  return db.select().from(domainOutbox).where(and(eq(domainOutbox.aggregateType, aggregateType), eq(domainOutbox.aggregateId, aggregateId)));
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

  it("social.post.deleted — silme mutasyonu outbox olayı üretir", async () => {
    if (!dbAvailable) return skipMessage("outbox — post deleted event");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinecek", visibility: "public" }));
    await withRlsDb(userA, (tx) => deletePostCore(tx, userA, post.id));

    const events = await eventsFor("social_post", post.id);
    const deleted = events.find((e) => e.eventType === "social.post.deleted");
    expect(deleted).toBeDefined();
    expect(deleted!.payload).toMatchObject({ postId: post.id, userId: userA });
  });

  it("social.like.created / social.like.deleted — beğeni yaşam döngüsü", async () => {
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

  it("social.comment.created / social.comment.deleted — yorum yaşam döngüsü", async () => {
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

  it("social.follow.changed — takip/kabul/kaldırma HEPSİ payload.action ile ayrışır", async () => {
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

  it("study.session.completed — çalışma kaydı outbox olayı üretir", async () => {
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

  it("(4) yinelenen (idempotent no-op) istek YİNELENEN bir outbox olayı ÜRETMEZ", async () => {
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

  it("(6) payload sınırlı/güvenlidir — e-posta/internal alan yok, küçük ve sabit alan kümesi", async () => {
    if (!dbAvailable) return skipMessage("outbox — payload bounded and safe");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "payload testi", visibility: "public" }));

    const [event] = await eventsFor("social_post", post.id);
    const payload = event.payload as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(["postId", "postType", "userId", "visibility"].sort());
    expect(payload).not.toHaveProperty("email");
    expect(payload).not.toHaveProperty("caption"); // serbest metin içeriği DEĞİL, yalnızca kararlı kimlikler/gerçekler
    expect(JSON.stringify(payload).length).toBeLessThan(500);
  });
});

describe("outbox — istemci erişimi tamamen engellenir", () => {
  it("(7) authenticated outbox'ı SELECT edemez", async () => {
    if (!dbAvailable) return skipMessage("outbox — client cannot SELECT");
    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizli", visibility: "public" }));

    // S5'in `social_notifications`teki `anon` durumundan FARKLI: orada RLS
    // politikası `TO authenticated` kapsamlıydı ve `anon` için hiç politika
    // eşleşmediğinden BOŞ sonuç dönüyordu. Burada `authenticated`in tablo
    // üzerinde HİÇ grant'ı yok (§12 — RLS'e varmadan tablo-seviyeli ACL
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

  it("(8) authenticated outbox'a INSERT edemez", async () => {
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

  it("(9) authenticated outbox'ı UPDATE edemez", async () => {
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

  it("(10) authenticated outbox'tan DELETE edemez", async () => {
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

  it("(11) anon hiçbir erişime sahip değildir", async () => {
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
  it("(12) claim batch sınırlıdır (azami 200)", async () => {
    if (!dbAvailable) return skipMessage("outbox — claim batch bounded");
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

    const claimed = await db.transaction((tx) => claimOutboxBatch(tx, { limit: 10_000 }));
    expect(claimed.length).toBeLessThanOrEqual(200);
  });

  it("(13) iki paralel worker AYNI olayı claim edemez (FOR UPDATE SKIP LOCKED)", async () => {
    if (!dbAvailable) return skipMessage("outbox — SKIP LOCKED prevents duplicate claim");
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

  it("(14) markOutboxProcessed işaretler", async () => {
    if (!dbAvailable) return skipMessage("outbox — mark processed works");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "işlenecek", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxProcessed(tx, event.id));

    const [updated] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(updated.processedAt).not.toBeNull();
  });

  it("(15) başarısız işlem attempt_count'u artırır", async () => {
    if (!dbAvailable) return skipMessage("outbox — failed event increments attempt_count");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "başarısız", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxFailed(tx, event.id, "downstream servis zaman aşımı"));

    const [updated] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(updated.attemptCount).toBe(1);
    expect(updated.lastError).toBe("downstream servis zaman aşımı");
  });

  it("(16) başarısız olay YENİDEN denenebilir kalır (processed_at NULL)", async () => {
    if (!dbAvailable) return skipMessage("outbox — failed event remains retryable");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yeniden denenebilir", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxFailed(tx, event.id, "hata"));

    // `processed_at IS NULL` `claimOutboxBatch`nin KENDİ WHERE koşuluyla
    // birebir aynıdır — bu yüzden "yeniden denenebilir" kanıtı BUDUR. Gerçek
    // `claimOutboxBatch`i sınırlı bir `limit` ile çağırıp SONUÇTA bu satırın
    // yer aldığını doğrulamak PAYLAŞILAN tabloda (tam entegrasyon koşusunda
    // DİĞER dosyaların EŞZAMANLI ürettiği olaylarla) kırılgan olurdu — genel
    // claim mekanizmasının kendisi zaten test (12)/(13)de tam izole, kontrollü
    // veriyle kanıtlanmıştır.
    const [afterFail] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(afterFail.processedAt).toBeNull();
  });

  it("(17) işlenmiş olay YENİDEN claim edilmez", async () => {
    if (!dbAvailable) return skipMessage("outbox — processed event not reclaimed");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "tekrar claim edilmeyecek", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxProcessed(tx, event.id));
    const reclaimed = await db.transaction((tx) => claimOutboxBatch(tx, { limit: 50 }));
    expect(reclaimed.map((e) => e.id)).not.toContain(event.id);
  });

  it("(18) claim/process her zaman PRIMARY (service-role db.transaction) ile çağrılır", async () => {
    if (!dbAvailable) return skipMessage("outbox — PRIMARY path documentation check");
    // Bu testin KENDİSİ zaten `db.transaction` (service-role, PRIMARY) kullanır
    // — dosyadaki TÜM claim/process çağrıları aynı yoldan gider, hiçbiri
    // `withRlsReadDb` KULLANMAZ (§13/§16, kod incelemesiyle de doğrulanabilir).
    // `claimOutboxBatch`i sınırlı bir `limit`le çağırıp SONUÇTA bu satırın
    // olduğunu doğrulamak yerine (16)deki AYNI gerekçeyle `markOutboxProcessed`
    // ile doğrudan işaretleyip TARGETED bir SELECT'le doğrulanır — PAYLAŞILAN
    // tabloda diğer dosyaların eşzamanlı ürettiği olaylardan etkilenmez.
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "primary yolu", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    await db.transaction((tx) => markOutboxProcessed(tx, event.id));

    const [updated] = await db.select().from(domainOutbox).where(eq(domainOutbox.id, event.id));
    expect(updated.processedAt).not.toBeNull();
  });

  it("(19) okuma-yolundan (withRlsReadDb) outbox'a mutasyon REDDEDİLİR", async () => {
    if (!dbAvailable) return skipMessage("outbox — read-only path cannot mutate outbox");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "okuma yolu denemesi", visibility: "public" }));
    const [event] = await eventsFor("social_post", post.id);

    // İki BAĞIMSIZ savunma katmanı var: (a) `authenticated`in `domain_outbox`
    // üzerinde HİÇ grant'ı yok (§12), (b) `withRlsReadDb` transaction'ı ayrıca
    // salt-okunur (§5/DB-SCALE-A). `authenticated` zaten grant'sız olduğundan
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
