import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import { pgClient } from "./pg-client";
import * as schema from "./schema";

/**
 * Service-role Drizzle bağlantısı — Supabase pooled Postgres (Bölüm 12.5,
 * "Drizzle... yalnızca sunucuda çalışır"). RLS'i bypass eder; bu nedenle
 * yalnızca cron (RT2-07) ve migration/seed script'lerinde kullanılır.
 * Kullanıcı-bağlamlı server action'lar `rls-client.ts`'teki `withRlsDb`'yi kullanır.
 */
export const db = drizzle(pgClient, { schema });

export type Database = typeof db;
