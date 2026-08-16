import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { profiles } from "@/db/schema";
import { skipMessage, tryConnect } from "./test-db";

/**
 * P1-Ea (migration 0022) — profiles kimlik/lifecycle temeli:
 *  - auth.users INSERT → handle_new_user() trigger → profiles INSERT (idempotent)
 *  - auth.users DELETE → profiles CASCADE
 *  - RLS: yalnızca select_own (owner-only SELECT), INSERT/UPDATE/DELETE yok
 *  - handle_new_user(): SECURITY DEFINER, boş search_path, anon/authenticated
 *    EXECUTE yetkisi yok (0022'nin manuel REVOKE bölümü)
 *
 * `auth.users` bu projede Drizzle şemasında yönetilmiyor (yalnızca FK hedefi
 * olarak salt-okunur referanslanıyor, bkz. profiles.ts) — bu yüzden test
 * fixture'ları burada doğrudan ham SQL ile auth.users'a INSERT/DELETE yapar
 * (Supabase Admin API değil — diğer tüm DB entegrasyon testleriyle aynı
 * doğrudan-Postgres deseni, RT2 ölçeğinde ağ round-trip'i olmadan).
 */
let dbAvailable = false;

async function createTestAuthUser(): Promise<string> {
  const id = randomUUID();
  await db.execute(sql`insert into auth.users (id) values (${id}::uuid)`);
  return id;
}

async function deleteTestAuthUser(id: string): Promise<void> {
  await db.execute(sql`delete from auth.users where id = ${id}::uuid`);
}

async function profileCountFor(userId: string): Promise<number> {
  const rows = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, userId));
  return rows.length;
}

describe("profiles — lifecycle (auth.users → handle_new_user trigger)", () => {
  let userId: string | null = null;

  afterEach(async () => {
    if (!dbAvailable || !userId) return;
    await deleteTestAuthUser(userId).catch(() => {});
    userId = null;
  });

  it("auth.users INSERT sonrası tam 1 profile satırı otomatik oluşur", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles lifecycle — auto-create");
      return;
    }

    userId = await createTestAuthUser();
    expect(await profileCountFor(userId)).toBe(1);

    const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    expect(row.userId).toBe(userId);
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
  });

  it("aynı user_id için yinelenen upsert (handle_new_user'ın on-conflict deseni) duplicate satır oluşturmaz", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles lifecycle — idempotent upsert");
      return;
    }

    userId = await createTestAuthUser();
    expect(await profileCountFor(userId)).toBe(1);

    // handle_new_user()'ın gövdesiyle birebir aynı upsert deseni — trigger
    // auth.users'ın kendi PK'sı yüzünden aynı satır için iki kez tetiklenemez;
    // bu, fonksiyonun içindeki `on conflict do nothing` idempotency'sini
    // doğrudan (fonksiyonu trigger dışı çağırmadan — RETURNS TRIGGER olduğu
    // için zaten mümkün değil) test eder.
    await db.insert(profiles).values({ userId }).onConflictDoNothing();
    await db.insert(profiles).values({ userId }).onConflictDoNothing();

    expect(await profileCountFor(userId)).toBe(1);
  });

  it("auth.users DELETE sonrası profiles satırı CASCADE ile silinir", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles lifecycle — cascade delete");
      return;
    }

    const id = await createTestAuthUser();
    expect(await profileCountFor(id)).toBe(1);

    await deleteTestAuthUser(id);
    expect(await profileCountFor(id)).toBe(0);
    userId = null; // zaten silindi, afterEach'in tekrar silmeye çalışmasına gerek yok
  });
});

describe("profiles — şema invariant'ları", () => {
  let userId: string | null = null;

  afterEach(async () => {
    if (!dbAvailable || !userId) return;
    await deleteTestAuthUser(userId).catch(() => {});
    userId = null;
  });

  it("var olmayan bir auth user için profiles INSERT'i FK ihlaliyle reddedilir", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles schema — FK");
      return;
    }

    await expect(db.insert(profiles).values({ userId: randomUUID() })).rejects.toThrow();
  });

  it("aynı user_id için ikinci profiles satırı PK ihlaliyle reddedilir", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles schema — PK");
      return;
    }

    userId = await createTestAuthUser();
    await expect(db.insert(profiles).values({ userId })).rejects.toThrow();
  });

  it("updated_at, satır UPDATE edildiğinde trg_set_updated_at ile yenilenir", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles schema — updated_at trigger");
      return;
    }

    userId = await createTestAuthUser();
    const [before] = await db.select({ updatedAt: profiles.updatedAt }).from(profiles).where(eq(profiles.userId, userId));

    await new Promise((r) => setTimeout(r, 20));
    // RLS'in gerektirdiği UPDATE yasağı yalnızca `authenticated` rolünü bağlar
    // (bkz. RLS bölümü) — service-role (`db`) trigger'ın kendisini test etmek
    // için burada bilerek kullanılır.
    await db.update(profiles).set({ createdAt: sql`created_at` }).where(eq(profiles.userId, userId));

    const [after] = await db.select({ updatedAt: profiles.updatedAt }).from(profiles).where(eq(profiles.userId, userId));
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
  });
});

describe("profiles — RLS (Phase1_Multiuser_Migration_Plan.md §10 deseni)", () => {
  let userA: string | null = null;
  let userB: string | null = null;

  afterEach(async () => {
    if (!dbAvailable) return;
    if (userA) await deleteTestAuthUser(userA).catch(() => {});
    if (userB) await deleteTestAuthUser(userB).catch(() => {});
    userA = null;
    userB = null;
  });

  it("public.profiles üzerinde yalnızca select_own policy'si var (başka policy yok)", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles RLS — policy inventory");
      return;
    }

    const policies = await db.execute<{ policyname: string; cmd: string }>(
      sql`select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'profiles'`,
    );
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatchObject({ policyname: "select_own", cmd: "SELECT" });

    const [rls] = await db.execute<{ relrowsecurity: boolean }>(
      sql`select relrowsecurity from pg_class where oid = 'public.profiles'::regclass`,
    );
    expect(rls.relrowsecurity).toBe(true);
  });

  it("kullanıcı yalnızca kendi profilini SELECT edebilir; başka kullanıcının profilini göremez", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles RLS — cross-user SELECT izolasyonu");
      return;
    }

    userA = await createTestAuthUser();
    userB = await createTestAuthUser();

    const ownRow = await withRlsDb(userA, (tx) => tx.select().from(profiles).where(eq(profiles.userId, userA!)));
    expect(ownRow).toHaveLength(1);

    const crossRow = await withRlsDb(userA, (tx) => tx.select().from(profiles).where(eq(profiles.userId, userB!)));
    expect(crossRow).toHaveLength(0);

    const unfiltered = await withRlsDb(userA, (tx) => tx.select().from(profiles));
    expect(unfiltered.map((r) => r.userId)).toEqual([userA]);
  });

  it("authenticated kullanıcı profiles'a INSERT yapamaz", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles RLS — INSERT reddi");
      return;
    }

    userA = await createTestAuthUser();
    await expect(
      withRlsDb(userA, (tx) => tx.insert(profiles).values({ userId: userA! }).onConflictDoNothing()),
    ).rejects.toThrow();
  });

  it("authenticated kullanıcı kendi profilini UPDATE edemez (policy yok = reddedilir)", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles RLS — UPDATE reddi");
      return;
    }

    userA = await createTestAuthUser();
    const updated = await withRlsDb(userA, (tx) =>
      tx.update(profiles).set({ createdAt: sql`created_at` }).where(eq(profiles.userId, userA!)).returning(),
    );
    expect(updated).toHaveLength(0);
  });

  it("authenticated kullanıcı kendi profilini DELETE edemez (policy yok = reddedilir)", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) {
      skipMessage("profiles RLS — DELETE reddi");
      return;
    }

    userA = await createTestAuthUser();
    const deleted = await withRlsDb(userA, (tx) => tx.delete(profiles).where(eq(profiles.userId, userA!)).returning());
    expect(deleted).toHaveLength(0);
    expect(await profileCountFor(userA)).toBe(1);
  });
});

describe("profiles — backfill/integrity (0022'nin migration-time assertion'ıyla aynı sözleşme)", () => {
  it("her auth.users satırının tam olarak bir profiles karşılığı var (missing=0, duplicate=0)", async () => {
    const dbAvailableLocal = (await tryConnect()) !== null;
    if (!dbAvailableLocal) {
      skipMessage("profiles backfill/integrity");
      return;
    }

    const [missing] = await db.execute<{ c: number }>(
      sql`select count(*)::int as c from auth.users au left join public.profiles p on p.user_id = au.id where p.user_id is null`,
    );
    expect(missing.c).toBe(0);

    const [duplicate] = await db.execute<{ c: number }>(
      sql`select count(*)::int as c from (select user_id, count(*) c from public.profiles group by user_id having count(*) > 1) d`,
    );
    expect(duplicate.c).toBe(0);
  });
});

describe("profiles — handle_new_user() security posture", () => {
  it("SECURITY DEFINER, boş search_path ve minimum execution yüzeyi ile tanımlı", async () => {
    const dbAvailableLocal = (await tryConnect()) !== null;
    if (!dbAvailableLocal) {
      skipMessage("handle_new_user security posture");
      return;
    }

    const [fn] = await db.execute<{ proname: string; security_definer: boolean; proconfig: string[] | null }>(
      sql`
        select p.proname, p.prosecdef as security_definer, p.proconfig
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'handle_new_user'
      `,
    );
    expect(fn).toBeDefined();
    expect(fn.security_definer).toBe(true);
    expect(fn.proconfig).toContain('search_path=""');

    const grants = await db.execute<{ grantee: string }>(
      sql`select (aclexplode(proacl)).grantee::regrole::text as grantee from pg_proc where proname = 'handle_new_user'`,
    );
    const grantees = grants.map((g) => g.grantee);
    expect(grantees).not.toContain("anon");
    expect(grantees).not.toContain("authenticated");
    expect(grantees).not.toContain("-"); // PUBLIC (aclexplode boş grantee'yi '-' olarak gösterir)

    const trigger = await db.execute<{ tgname: string; function_name: string }>(
      sql`select tgname, tgfoid::regproc::text as function_name from pg_trigger where tgname = 'on_auth_user_created'`,
    );
    expect(trigger).toHaveLength(1);
    expect(trigger[0].function_name).toBe("handle_new_user");
  });
});
