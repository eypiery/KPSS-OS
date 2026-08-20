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
    // Red Team C-07 — entegrasyon testleri (`*.integration.test.ts`) ayrı
    // bir config'e taşındı (`vitest.integration.config.ts`) ve YALNIZCA
    // merkezi TEST-ortam guard'ı geçtikten sonra çalışır. Bu, varsayılan
    // config'in (bu dosya — `npm test`/`test:unit`) Supabase'e HİÇ
    // dokunmamasını garanti eder.
    exclude: ["**/*.integration.test.ts"],
    setupFiles: ["./src/test/vitest-setup.ts"],
    // DB'ye bağlanan entegrasyon testleri gerçek bir Supabase projesi
    // gerektirir; tek tek dosyalar DATABASE_URL erişilemezse zarifçe atlar.
    // S4-A ile cron'un adım 5'i (içgörü) her `runFullNightlyClosing`
    // koşusuna konu/ders başına ek round-trip'ler ekledi; gerçek ağ üzerinde
    // gözlemlenen süre değişkenliği (bazı koşularda tek çağrı bile 15 sn'yi
    // aşabiliyor) nedeniyle varsayılan eşik 30 sn'ye yükseltildi — birim
    // testleri neredeyse anlık olduğundan bu, onları etkilemez.
    testTimeout: 30_000,
    hookTimeout: 20_000,
  },
});
