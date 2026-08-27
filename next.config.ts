import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bölüm 23.2 — bundle boyutu: yalnızca gerçekten kullanılan alt-modülleri
  // paketler (barrel dosyası üzerinden tree-shake edilemeyen kısımları önler).
  experimental: {
    optimizePackageImports: ["recharts", "lucide-react"],
  },
  // Çalışma Notlarım (S5): `docs/content/**` dinamik `fs.readFileSync` ile
  // okunuyor (statik import yok), bu yüzden Next'in dosya izleme analizi bu
  // dosyaları otomatik algılayamaz. Vercel'de eksik dosya (ENOENT) riskini
  // önlemek için ilgili rota segmentlerine elle dahil ediliyor.
  outputFileTracingIncludes: {
    "/notlar/**/*": ["docs/content/**/*.md"],
  },
  /**
   * Red Team Wave 2 — C-11. Temel HTTP güvenlik header'ları.
   *
   * KAPSAM KARARI (bilinçli): burada TAM bir `Content-Security-Policy`
   * YOKTUR — yalnızca `frame-ancestors`. Gerekçe, uygulamanın gerçek
   * origin/runtime envanteri çıkarılarak verildi:
   *   - Next.js App Router, nonce altyapısı olmadan inline bootstrap
   *     script'leri yayar → `script-src` için `'unsafe-inline'` gerekirdi,
   *     bu da enforced bir CSP'nin XSS değerini büyük ölçüde yok eder.
   *   - `maplibre-gl` blob tabanlı Web Worker + WASM kullanır →
   *     `worker-src blob:` ve `wasm-unsafe-eval` gerekir.
   *   - Canlı dış origin'ler: Supabase (Auth/Storage), `api.maptiler.com`,
   *     `tiles.openfreemap.org`. (Google Fonts DEĞİL — `next/font/google`
   *     fontları build sırasında indirip kendi origin'imizden servis eder.)
   * Bunların hepsini kapsayan "çalışan" bir politika, `'unsafe-inline'`
   * içerdiği için güvenlik tiyatrosu olurdu. Gerçek CSP nonce/hash
   * altyapısı + sabit production domain gerektirir → PRE-LAUNCH işi olarak
   * `docs/security/KPSS_OS_Security_Invariants.md` Backlog'una yazıldı.
   *
   * Aşağıdakiler ise EKSİKSİZ ve enforced: `frame-ancestors 'none'` tek
   * başına tam bir clickjacking politikasıdır (kısmi/bozuk değil) ve
   * uygulama hiçbir yerde iframe'e gömülmediği için hiçbir davranışı
   * kırmaz. `X-Frame-Options` eski tarayıcılar için ikinci hattır.
   * `Permissions-Policy` yalnızca GERÇEKTEN kullanılmayan yetenekleri
   * kapatır (kod tabanında `geolocation`/`getUserMedia`/kamera/mikrofon
   * kullanımı olmadığı repo taramasıyla doğrulandı).
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return config;
  },
};

export default nextConfig;
