import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  // `tsconfig.json` → `jsx: "preserve"` (Next.js derleyicisi kendi dönüşümünü
  // yapar). Vite bu ayarı gördüğünde `.tsx` dosyalarını ham JSX olarak
  // bırakır ve Node'da parse hatası verir. TEST bağlamında (ve yalnızca
  // burada) otomatik JSX dönüşümünü açıyoruz — böylece `.tsx` içeren modül
  // grafiklerine dokunan saf mantık testleri (ör. oyun içerik sadakati
  // testi, ders içeriğini `content/*.ts` → `diagrams/*.tsx` üzerinden
  // yükler) çalışabilir. Uygulama derlemesi bundan ETKİLENMEZ.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      // `server-only`, Next.js build bağlamı dışında (Vitest/Node) kasıtlı
      // hata fırlatır; test ortamında no-op shim'e yönlendiriyoruz.
      "server-only": path.resolve(__dirname, "src/test/server-only-mock.ts"),
      "@kpss/contracts": path.resolve(__dirname, "packages/contracts/src/index.ts"),
      "@kpss/service-core": path.resolve(__dirname, "packages/service-core/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "packages/**/*.test.ts", "services/**/*.test.ts"],
    // Red Team C-07 — entegrasyon testleri (`*.integration.test.ts`) ayrı
    // bir config'e taşındı (`vitest.integration.config.ts`) ve YALNIZCA
    // merkezi TEST-ortam guard'ı geçtikten sonra çalışır. Bu, varsayılan
    // config'in (bu dosya — `npm test`/`test:unit`) Supabase'e HİÇ
    // dokunmamasını garanti eder.
    // `configDefaults.exclude` (özellikle `**/node_modules/**`) korunuyor:
    // `include` içindeki `services/**` / `packages/**` glob'ları, workspace
    // paketlerinin kendi `node_modules/` ağaçlarındaki üçüncü parti test
    // dosyalarını (ör. `zod`) toplamamalı.
    exclude: [...configDefaults.exclude, "**/*.integration.test.ts"],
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
