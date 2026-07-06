import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

/**
 * Service-role Drizzle bağlantısı — Supabase pooled Postgres (Bölüm 12.5,
 * "Drizzle... yalnızca sunucuda çalışır"). RLS'i bypass eder; bu nedenle
 * yalnızca cron (RT2-07) ve migration/seed script'lerinde kullanılır.
 * Kullanıcı-bağlamlı server action'lar `rls-client.ts`'teki `withRlsDb`'yi kullanır.
 */
const client = postgres(env.DATABASE_URL, { prepare: false });

export const db = drizzle(client, { schema });

export type Database = typeof db;
