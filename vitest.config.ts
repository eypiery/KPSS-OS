import path from "node:path";
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      // `server-only`, Next.js build bağlamı dışında (Vitest/Node) kasıtlı
      // hata fırlatır; test ortamında no-op shim'e yönlendiriyoruz.
      "server-only": path.resolve(__dirname, "src/test/server-only-mock.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/test/vitest-setup.ts"],
    // DB'ye bağlanan entegrasyon testleri gerçek bir Supabase projesi
    // gerektirir; tek tek dosyalar DATABASE_URL erişilemezse zarifçe atlar.
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
