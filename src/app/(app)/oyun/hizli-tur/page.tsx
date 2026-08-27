import type { Metadata } from "next";
import { describeScope, getCatalog } from "../content-source";
import type { RunScope } from "../engine/types";
import { HizliTurClient } from "./hizli-tur-client";
import "../oyun.css";

export const metadata: Metadata = {
  title: "Hızlı Tur",
  description: "10 soruluk hızlı bilgi turu — gerçek KPSS çalışma notlarından.",
};

/**
 * Hızlı Tur rotası.
 *
 * Sunucu yalnızca KATALOĞU (hangi ders/konuda kaç oynanabilir soru var)
 * hazırlar; soruların kendisi tur başlarken `startRun` server action'ıyla
 * gelir. Böylece sayfa yükü küçük kalır ve soru seçimi tek bir kimlik
 * doğrulanmış giriş noktasından geçer.
 *
 * Kabuk: bu rota `immersive-routes` listesindedir — kenar çubuğu, üst çubuk
 * ve mobil sekme çubuğu render EDİLMEZ. Oyun ekranı dashboard kromu
 * taşımamalıdır; çıkış, oyunun kendi kontrolündedir.
 */
export default async function HizliTurPage({
  searchParams,
}: {
  searchParams: Promise<{ ders?: string; konu?: string }>;
}) {
  const { ders, konu } = await searchParams;
  const catalog = getCatalog();

  const scope = resolveScope(catalog, ders, konu);

  return (
    <HizliTurClient catalog={catalog} initialScope={scope} initialScopeLabel={describeScope(scope)} />
  );
}

/** URL'den gelen kapsam yalnızca KATALOGDA gerçekten varsa kabul edilir. */
function resolveScope(
  catalog: ReturnType<typeof getCatalog>,
  subjectSlug: string | undefined,
  topicSlug: string | undefined,
): RunScope {
  const subject = catalog.subjects.find((entry) => entry.slug === subjectSlug);
  if (!subject) return { mode: "karisik" };

  const topic = subject.topics.find((entry) => entry.slug === topicSlug);
  if (topic) return { mode: "konu", subjectSlug: subject.slug, topicSlug: topic.slug };

  return { mode: "ders", subjectSlug: subject.slug };
}
