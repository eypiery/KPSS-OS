import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { config } from "dotenv";
import { resolveTestEnvironment } from "../src/db/__tests__/test-env";

config({ path: ".env.test.local" });
config({ path: ".env.test" });

async function main() {
  const env = resolveTestEnvironment();
  console.log(`Applying migrations to isolated TEST DB: ${env.projectRef}`);

  const sql = postgres(env.databaseUrl, { max: 1 });

  const migrationFile = path.resolve("./src/db/migrations/0050_ai_coach_foundation.sql");
  const content = fs.readFileSync(migrationFile, "utf-8");

  // Execute statements
  const statements = content
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    try {
      await sql.unsafe(stmt);
      console.log(`Executed statement ${i + 1}/${statements.length}`);
    } catch (err: unknown) {
      const isExisting =
        (err as { code?: string })?.code === "42P07" ||
        (err instanceof Error && err.message.includes("already exists"));
      if (isExisting) {
        console.log(`Statement ${i + 1} skipped (already exists).`);
      } else {
        console.error(`Error on statement ${i + 1}:`, err);
        throw err;
      }
    }
  }

  console.log("Migration 0050 applied to TEST database successfully.");
  await sql.end();
}

main().catch((err) => {
  console.error("Failed to migrate test DB:", err);
  process.exit(1);
});
