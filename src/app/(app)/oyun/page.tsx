import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Flame, Play, Target } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getGameCatalog } from "./catalog";
import { RUN_LENGTH } from "./engine/types";
import { UPCOMING_MODES } from "./hub-modes";
import "./oyun.css";

export const metadata: Metadata = {
  title: "Oyun Merkezi",
  description: "Çalıştığın konuları oyunla pekiştir.",
};

/**
 * OYUN MERKEZİ.
 *
 * Bu bir analitik paneli DEĞİLDİR: KPI kartı, grafik ve tablo yoktur.
 * Sayfanın tek işi oyuncuyu üç saniyede oyuna sokmaktır — bu yüzden
 * kompozisyon tek bir büyük davete (Hızlı Tur) ve onun altındaki hızlı ders
 * kısayollarına indirgenmiştir.
 *
 * Gösterilen sayılar GERÇEKTİR ve Game API'nin soru aldığı AYNI otoriteden
 * (Content API) okunur — böylece burada yazan sayı ile turun gerçekten
 * bulabildiği soru sayısı ayrışamaz. İçerik servisi kapalıysa sayfa
 * ÇÖKMEZ: sayılar gizlenir ve durum açıkça yazılır (Core, Sosyal ve AI
 * akışları bundan etkilenmez).
 */
export default async function OyunPage() {
  const catalog = await getGameCatalog();
  const topicCount = catalog?.subjects.reduce((total, subject) => total + subject.topics.length, 0) ?? 0;

  return (
    <div className="app-page flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <p className="app-eyebrow">Oyun Merkezi</p>
        <h1 className="app-page-heading">Bugünkü serini başlat.</h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Çalıştığın konuların kendi soruları, tur tur karşına gelir. Üst üste doğru bildikçe seri büyür — ve
          yanıldığın yerde konunun kendi açıklaması seni bekler.
        </p>
      </header>

      {/* Öne çıkan mod — sayfanın tek ağırlık merkezi. */}
      <section className="oyun-hero" aria-labelledby="oyun-featured">
        <div className="flex flex-col gap-7">
          <div className="oyun-hero-track" aria-hidden>
            {Array.from({ length: RUN_LENGTH }, (_, i) => (
              <span key={i} style={{ "--oyun-index": i } as React.CSSProperties} />
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-[var(--spectrum-play)]">
              <Flame className="size-3.5" aria-hidden />
              Oynanabilir
            </p>
            <h2 id="oyun-featured" className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
              Hızlı Tur
            </h2>
            <p className="max-w-xl text-sm leading-6 text-muted-foreground">
              {RUN_LENGTH} soru, yaklaşık üç dakika. Seri büyüdükçe her doğru daha çok puan getirir; yanlış
              cevap seriyi sıfırlar ama puanını düşürmez.
            </p>
          </div>

          {catalog ? (
            <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Soru havuzu</dt>
                <dd className="text-lg font-semibold tabular-nums">{catalog.totalItems}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Konu</dt>
                <dd className="text-lg font-semibold tabular-nums">{topicCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Ders</dt>
                <dd className="text-lg font-semibold tabular-nums">{catalog.subjects.length}</dd>
              </div>
            </dl>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              İçerik servisine şu an ulaşılamıyor; yeni tur başlatılamıyor. Çalışma notların, programın ve
              tekrarların etkilenmedi.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {/*
              Gezinme bağlantısı — `Button` DEĞİL, `buttonVariants` + `Link`.
              Base UI'ın `Button`u varsayılan olarak native <button> bekler
              (`nativeButton`); içine bir <a> render etmek konsola uyarı
              basar ve `nativeButton={false}` ile susturmak da doğru değildir:
              o zaman gezinen bir bağlantı ekran okuyucuya "buton" diye
              duyurulur. Bu desen zaten projede kullanılıyor (bkz.
              `notlar/[ders]/[konu]/page.tsx`).
            */}
            <Link
              href="/oyun/hizli-tur"
              data-primary-action
              className={cn(buttonVariants({ size: "lg" }), "min-h-12 px-6 text-base")}
            >
              <Play className="size-4" aria-hidden />
              Karışık başla
            </Link>
            <span className="text-xs text-muted-foreground">veya bir dersten:</span>
            <div className="flex flex-wrap gap-2">
              {(catalog?.subjects ?? []).map((subject) => (
                <Link
                  key={subject.slug}
                  href={`/oyun/hizli-tur?ders=${subject.slug}`}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--app-line)] bg-[var(--app-surface)] px-3.5 text-sm text-foreground transition-colors hover:border-[var(--spectrum-play)] hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] sm:min-h-9"
                >
                  {subject.label}
                  <span className="text-xs tabular-nums text-muted-foreground">{subject.itemCount}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="oyun-upcoming">
        <h2 id="oyun-upcoming" className="app-eyebrow">
          Yakında
        </h2>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {UPCOMING_MODES.map((mode) => {
            const Icon = mode.icon;
            return (
              <li key={mode.name} className="oyun-mode-soon flex items-start gap-3">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                    {mode.name}
                    <span className="rounded-full border border-[var(--app-line)] bg-[var(--app-surface)] px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                      Yakında
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{mode.hint}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-3 border-t border-[var(--app-line)] pt-6 text-sm text-muted-foreground">
        <p className="flex items-start gap-2">
          <BookOpen className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Sorular Çalışma Notlarım&apos;daki gerçek konu içeriğinden gelir; oyun için ayrı bir soru bankası
            kullanılmaz.{" "}
            <Link
              href="/notlar"
              className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              Notlara git
            </Link>
          </span>
        </p>
        <p className="flex items-start gap-2">
          <Target className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Oyun sonuçları bu aşamada kaydedilmiyor; puanlar oturum boyunca geçerlidir.</span>
        </p>
      </section>
    </div>
  );
}
