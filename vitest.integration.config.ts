import path from "node:path";
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * Red Team C-07 — entegrasyon testleri için AYRI config. Yalnızca
 * `*.integration.test.ts` dosyalarını içerir ve `vitest-setup.integration.ts`
 * (merkezi TEST-ortam guard'ı, bkz. `src/db/__tests__/test-env.ts`) her
 * dosyadan ÖNCE çalışır. `npm run test`/`test:unit` bu config'i KULLANMAZ —
 * birim testleri Supabase'e hiç dokunmaz (bkz. `vitest.config.ts`).
 */
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      "server-only": path.resolve(__dirname, "src/test/server-only-mock.ts"),
      "@kpss/contracts": path.resolve(__dirname, "packages/contracts/src/index.ts"),
      "@kpss/service-core": path.resolve(__dirname, "packages/service-core/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    setupFiles: ["./src/test/vitest-setup.ts", "./src/test/vitest-setup.integration.ts"],
    testTimeout: 45_000,
    hookTimeout: 25_000,
    maxWorkers: 2,
    fileParallelism: true,
  },
});
