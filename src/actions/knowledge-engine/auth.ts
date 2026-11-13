import { eq } from "drizzle-orm";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { profiles } from "@/db/schema";
import { withRlsDb } from "@/db/rls-client";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { assertWriteRateLimit } from "@/lib/rate-limit";
import { withKeActor } from "@/application/ke-authoring-facts";

/**
 * Knowledge Engine Server Actions — kimlik doğrulama.
 *
 * GERÇEK Supabase Auth oturumunu kullanır (Architecture §12.1: "the same
 * session mechanism as the student app is reused"). Bu, oturumun VAR
 * OLDUĞUNU doğrular — hangi Knowledge Engine ROLÜNÜ (Governance §4) taşıdığını
 * DEĞİL (bkz. `requireKeRole` — B-1'i kapatan asıl fonksiyon budur).
 */
export async function requireAuthenticatedUser(): Promise<{ id: string; email: string | null }> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user;
}

export type AuthorizedActor = { readonly userId: string; readonly role: Role };

/**
 * P2-A (AUTHZ-02) — saf DB-rol çözümlemesi, `getAuthenticatedUser()`/
 * `cookies()`ten (Next.js istek bağlamı gerektirir, Vitest'te doğrudan
 * çağrılamaz — mevcut `requireAuthenticatedUser` de aynı nedenle yalnızca
 * `.core` testleriyle dolaylı doğrulanır) KASITLI OLARAK AYRI tutulur.
 * Bu ayrım, C-16 entegrasyon testlerinin (`__tests__/authz.integration.
 * test.ts`) GERÇEK bir userId ile GERÇEK DB rol-çözümleme davranışını
 * (NULL→fail-closed, atanmış rol→kabul, başka kullanıcının rolünü ASLA
 * okuyamama) Next.js request context'i taklit etmeden doğrudan test
 * edebilmesini sağlar.
 *
 * `withRlsDb` kullanılır (service-role `db` DEĞİL) — bu, kullanıcının
 * YALNIZCA KENDİ satırını okuyabildiğini hem uygulama hem DB (RLS
 * `select_own`, migration 0022) seviyesinde garanti eder; mevcut proje
 * genelindeki "kullanıcı-bağlamlı okuma/yazma → withRlsDb" deseniyle
 * tutarlıdır (bkz. `actions/settings.ts`). `authenticatedUserId` parametresi
 * ASLA client input DEĞİLDİR — yalnızca `requireAuthenticatedUser()`ün
 * (sunucu oturumundan) döndürdüğü değerle çağrılır.
 */
export async function resolveKeRoleForUser(authenticatedUserId: string): Promise<Role | null> {
  return withRlsDb(authenticatedUserId, async (tx) => {
    const [row] = await tx
      .select({ role: profiles.keRole })
      .from(profiles)
      .where(eq(profiles.userId, authenticatedUserId))
      .limit(1);
    return row?.role ?? null;
  });
}

/**
 * P2-A (AUTHZ-02) — B-1'i kapatan sunucu-türetilmiş kimlik+rol primitive'i.
 *
 * ÇEKİRDEK DEĞİŞMEZ: kimlik `auth.uid()`/sunucu oturumundan gelir (
 * `requireAuthenticatedUser`); ROL DB'deki `profiles.ke_role`den gelir (
 * `resolveKeRoleForUser`). `actingAs`/`proposedBy`/`approverId`/
 * `reviewerId`/`actorId` gibi alanlar hiçbir çağıranda İSTEMCİDEN kabul
 * EDİLMEZ — bu fonksiyonun döndürdüğü `{userId, role}` her zaman onların
 * yerine geçer (bkz. `governance.ts`/`review.ts`).
 *
 * Profil satırı yoksa VEYA `ke_role` NULL'sa (KPSS-OS'a kaydolan sıradan
 * bir öğrenci — ezici çoğunluk) FAIL-CLOSED throw eder: hiçbir Knowledge
 * Engine governance/review yazma işlemi rolsüz bir kimlikle YAPILAMAZ.
 */
export async function requireKeRole(): Promise<AuthorizedActor> {
  const user = await requireAuthenticatedUser();
  // PUBLIC-WRITE-RATE-LIMIT-A — TÜM KE mutation Server Action'ları bu
  // primitive'den geçer (`blocks.ts`/`concepts.ts`/`governance.ts`/... —
  // salt-okuma yolları `requireAuthenticatedUser()`de kalır, sınırlanmaz).
  // Rol DB sorgusundan ÖNCE: rolsüz bir çağıranın KE uçlarını taraması da
  // (kendi `ke_mutation` kotasından) sınırlanır, gereksiz sorgu yapılmaz.
  await assertWriteRateLimit(user.id, "ke_mutation");
  const role = await resolveKeRoleForUser(user.id);
  if (!role) {
    throw new Error("Bu işlem için Knowledge Engine rolü gerekiyor.");
  }
  return { userId: user.id, role };
}

/**
 * P2-Q (final backend sweep) — `requireKeRole()`in ÜZERİNE ince bir katman:
 * Governance §7.1 decision-authority tablosunun BELİRLİ bir faaliyet için
 * TEK bir rol adlandırdığı (ör. "İçerik kabul/ret → Reviewer") durumlarda
 * kullanılır. `requireKeRole()`ün KENDİSİ DEĞİŞMEDİ (HERHANGİ geçerli KE
 * rolünü kabul etmeye devam eder — çoğu eylem için doğru varsayılan,
 * `createBlock`/`createFactNode` vb.); bu yalnızca Governance'ın AÇIKÇA dar
 * bir rol kümesi ADLANDIRDIĞI belirli eylemler için EK bir daraltmadır. Yeni
 * bir yetkilendirme mimarisi İCAT ETMEZ — aynı `{userId, role}` primitive'ini
 * kullanır, yalnızca izin verilen rol kümesini denetler.
 */
export async function requireKeRoleAmong(allowed: readonly Role[]): Promise<AuthorizedActor> {
  const actor = await requireKeRole();
  if (!allowed.includes(actor.role)) {
    throw new Error(`Bu işlem yalnızca şu rol(ler) için izinlidir: ${allowed.join(", ")}.`);
  }
  return actor;
}

/**
 * W5-D1b (brief §7 W2-5) — actor attribution for the KE actions that emit an authoring fact but carry NO KE-role gate
 * by design (`validation.run`, `review.assert_exit`, `governance.record_audit_log`: "any producer" / audit). It is a
 * READ-ONLY lookup: unlike `requireKeRole()` it never throws for a missing role and applies no rate limit, so the
 * actions' authorization behaviour is unchanged. `authenticatedUserId` is ONLY the id `requireAuthenticatedUser()`
 * returned (never client input).
 */
export async function resolveKeActorIfAssigned(authenticatedUserId: string): Promise<AuthorizedActor | null> {
  const role = await resolveKeRoleForUser(authenticatedUserId);
  return role ? { userId: authenticatedUserId, role } : null;
}

/**
 * Runs `fn` with the KE actor bound (`withKeActor`) when the caller holds a KE role; otherwise runs it unbound, and the
 * fact recorder falls back to deriving the actor (an unresolvable part becomes the explicit sentinel with
 * `generated.actorSource = "unresolved"`, never presented as authenticated). Used ONLY by the role-less actions above;
 * every `requireKeRole()`-gated action binds its actor with `withKeActor` directly.
 */
export function withKeActorIfAssigned<T>(actor: AuthorizedActor | null, fn: () => Promise<T>): Promise<T> {
  return actor ? withKeActor(actor, fn) : fn();
}
