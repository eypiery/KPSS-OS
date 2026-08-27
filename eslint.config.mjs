import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

/**
 * P1-A / P1-A.1 mimari sınır — Bölüm 4/8 (Phase1_Multiuser_Migration_Plan.md):
 * `domain/` ve `application/` Next.js/React/Supabase-client'a bağımlı
 * olamaz, `"use server"` yüzeyine dahil olamaz, `server-only` gibi
 * bundler/framework-özgü marker paketlerini bilemez (P1-A.1 — bu koruma
 * gerçek framework sınırında: `actions/**`'in `"use server"` direktifinde,
 * Route Handler/Server Component'in kendi doğasında, ve `db/client.ts`/
 * `db/rls-client.ts`/`db/pg-client.ts`'in kendi `server-only`
 * işaretlerinde zaten var). `domain/` ayrıca DB/Drizzle implementation
 * detail'ı da bilemez (application bilebilir — Drizzle transaction/schema,
 * bu iki katman için "port" niteliğindedir; application persistence-
 * bağımsız DEĞİLDİR, yalnızca framework-bağımsızdır — bkz. P1-A.1 raporu
 * "Dependency Model"). `@/db/schema/*` bilinçli olarak bloke edilmedi:
 * bazı alt modülleri (ör. `taxonomies.ts`) Drizzle içermeyen saf sabitlerdir
 * ve `domain/workbook.ts` bunlara zaten meşru şekilde bağımlıdır.
 */
const useServerDirectiveRule = {
  selector: "Program > ExpressionStatement:first-child > Literal[value='use server']",
  message:
    'domain/application katmanı Next.js Server Action yüzeyine ("use server") dahil olamaz (mimari sınır — P1-A).',
};

const frameworkRestrictedImports = (extra = []) => [
  "error",
  {
    paths: [
      "react",
      "react-dom",
      "server-only",
      "@supabase/supabase-js",
      "@supabase/ssr",
      "@/lib/supabase/server",
      "@/lib/supabase/middleware",
      "@/lib/supabase/client",
      ...extra,
    ].map((name) => ({
      name,
      message: "domain/application katmanı Next.js/Supabase client'a/bundler marker'ına bağımlı olamaz (mimari sınır — P1-A/P1-A.1).",
    })),
    patterns: [
      {
        group: ["next", "next/*"],
        message: "domain/application katmanı Next.js'e bağımlı olamaz (mimari sınır — P1-A).",
      },
    ],
  },
];

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      ".agents/**",
      ".claude/**",
      "out/**",
      "build/**",
      "dist/**",
      "**/dist/**",
      "design-lab/**",
      "scripts-tmp-*.js",
      "next-env.d.ts",
    ],
  },
  {
    // Yalnızca P1-A kapsamındaki KPSS learning domain dosyaları (net.ts,
    // sr.ts, mastery.ts, discipline.ts, carryover.ts, report.ts,
    // insight-rules.ts, photo-path.ts, workbook.ts + testleri).
    // `src/domain/knowledge-engine/**` KASITLI OLARAK HARİÇ — o, ayrı ve
    // önceden var olan bir bounded context (içerik-üretim governance);
    // `@/db/client` gibi importları zaten meşru ve bu sprintin kapsamı
    // dışında (bkz. P1-A raporu).
    files: ["src/domain/*.ts", "src/domain/__tests__/*.ts"],
    rules: {
      "no-restricted-imports": frameworkRestrictedImports([
        "drizzle-orm",
        "@/db/client",
        "@/db/rls-client",
        "@/db/pg-client",
      ]),
      "no-restricted-syntax": ["error", useServerDirectiveRule],
    },
  },
  {
    files: ["src/application/**/*.ts", "src/application/**/*.tsx"],
    rules: {
      "no-restricted-imports": frameworkRestrictedImports(),
      "no-restricted-syntax": ["error", useServerDirectiveRule],
    },
  },
];

export default eslintConfig;
