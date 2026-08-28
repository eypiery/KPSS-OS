import { eq } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { topics } from "@/db/schema";
import { userTopicProgress } from "@/db/schema/legacy";

/**
 * Bölüm 6.5, RT2-09 — konu tamamlama use-case'i: kullanıcının kendi
 * `user_topic_progress` satırında `is_completed` false→true. `trg_topic_
 * create_sr` (migration 0018) bunu otomatik tetikleyip bir "konu" SR
 * maddesi açar (aktif madde zaten varsa idempotent, tekrar oluşturmaz) —
 * burada yeni kod gerekmez, yalnızca sütunu değiştirir.
 *
 * P1-B: `topics` artık GLOBAL KATALOG olduğundan bu fonksiyon global
 * satırı asla değiştirmez — yalnızca `user_topic_progress`'te upsert yapar
 * (satır yoksa oluşturur, varsa `is_completed=true`'ya çeker). "Konu var mı"
 * kontrolü hâlâ global `topics`'e karşı yapılır (sahiplik kontrolü değil,
 * yalnızca gerçek bir topic_id olduğunun doğrulanması).
 */
export async function setTopicCompletedCore(
  tx: RlsTx,
  userId: string,
  topicId: string,
): Promise<void> {
  const [existing] = await tx.select({ id: topics.id }).from(topics).where(eq(topics.id, topicId));
  if (!existing) throw new Error("Konu bulunamadı.");

  await tx
    .insert(userTopicProgress)
    .values({ userId, topicId, isCompleted: true })
    .onConflictDoUpdate({
      target: [userTopicProgress.userId, userTopicProgress.topicId],
      set: { isCompleted: true },
    });
}
