import type { Metadata } from "next";
import { getGameCatalog } from "../catalog";
import { describeScope, resolveScope } from "../scope";
import { HizliTurClient } from "./hizli-tur-client";
import "../oyun.css";

export const metadata: Metadata = {
  title: "Hızlı Tur",
  description: "10 soruluk hızlı bilgi turu — gerçek KPSS çalışma notlarından.",
};

/**
 * Hızlı Tur rotası.
 *
 * Sunucu yalnızca KATALOĞU (hangi ders/konuda kaç soru var) hazırlar.
 * Soruların kendisi tur başlarken Game API'den gelir
 * (`POST /v1/sessions`) ve cevap anahtarı İÇERMEZ; bu sayfa hiçbir zaman
 * soru metni veya doğru şık taşımaz.
 *
 * Kabuk: bu rota `immersive-routes` listesindedir — kenar çubuğu, üst
 * çubuk ve mobil sekme çubuğu render EDİLMEZ.
 */
export default async function HizliTurPage({
  searchParams,
}: {
  searchParams: Promise<{ ders?: string; konu?: string }>;
}) {
  const { ders, konu } = await searchParams;
  const catalog = await getGameCatalog();
  const scope = resolveScope(catalog, ders, konu);

  return (
    <HizliTurClient
      catalog={catalog}
      initialScope={scope}
      initialScopeLabel={describeScope(catalog, scope)}
    />
  );
}
