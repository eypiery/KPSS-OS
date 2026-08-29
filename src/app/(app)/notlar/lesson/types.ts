import type { ReactNode } from "react";

/**
 * Görsel "ders sayfası" içerik şeması — ÖĞRETMEN ANLATIMI modeli.
 *
 * Bilgiler paralel/kategorize kutular (infografik) DEĞİL, dikey bir
 * ÖĞRETİM ZİNCİRİDİR: her `LessonSection` bir önceki bölümün kurduğu bilgiyi
 * temel alır (`bridge` alanı bunu açıkça söyler) ve `miniConclusion` bir
 * sonrakinin temelini kurar. Bu zincir `pattern` ne olursa olsun KORUNUR —
 * pattern yalnızca aynı bilgilerin SUNUM SIRASINI değiştirir (bkz. aşağı).
 *
 * Bu şema tamamen elle doldurulur (auto-derive edilmez); diyagramlar ve
 * pedagojik sıra konuya özgüdür (bkz. `content/*.ts`).
 */
export type LessonHero = {
  title: string;
  oneLiner: string;
  /** Gerçek ## KPSS Önemi alanından; fabrike edilmiş bir "% çıkma oranı" DEĞİL. */
  importance: "Yüksek" | "Orta" | "Düşük";
};

export type ClassificationCard = {
  title: string;
  description: string;
  diagram?: ReactNode;
};

export type ClassificationGroup = {
  groupTitle: string;
  cards: ClassificationCard[];
};

export type MiniExample = {
  prompt: string;
  /** Kısa, tek karta sığan adımlar — büyük ayrı kutular değil. */
  solutionLines: string[];
  answer: string;
};

export type SectionWarning = {
  /** kırmızı = sık hata/karıştırılan, mor = ipucu — bölümün İÇİNDE, ilgili yerde. */
  color: "red" | "purple";
  text: string;
};

/**
 * Bir bölümün ANLATIM ŞEKLİ. Amaç, 11+ bölümün aynı kalıbı tekrar tekrar
 * göstermesini önlemek (görev talimatı: "öğrenci aynı template'i tekrar
 * tekrar görmemeli"). Alan opsiyoneldir; yoksa `rule-first` (klasik akış)
 * kullanılır — geriye dönük uyumlu, sıfır maliyetli varsayılan.
 *
 * - rule-first: Kural → Neden → Görsel → Örnek (klasik, tanımsal içerik için)
 * - discovery: Görsel/Örnek önce sorulur (tahmin ettirilir) → Kural keşif olarak açıklanır
 * - misconception: Yanlış cevap önce gösterilir → neden yanlış → doğrusu (Kural)
 * - worked-question: Gerçek KPSS tarzı soru önce çözülür → Kural, o çözümün genellemesi olarak açıklanır
 *
 * Aynı pattern art arda 2'den fazla bölümde KULLANILMAMALIDIR (bkz. içerik
 * dosyalarındaki sıralama yorumu) — bu bir derleme kısıtı değil, yazım
 * kuralıdır.
 */
export type LessonPattern = "rule-first" | "discovery" | "misconception" | "worked-question";

/** Yalnızca `pattern: "misconception"` bölümlerinde kullanılır. */
export type MisconceptionBlock = {
  /** Öğrencinin makul ama YANLIŞ cevabı — düz ifade, uzun değil. */
  wrongAnswer: string;
  /** Neden yanlış — kısa (1-2 cümle). */
  whyWrong: string;
};

/**
 * Her bölümün sonunda TEK, ÇOK KISA (20-30 saniyede çözülür) soru.
 * Soru bankası DEĞİLDİR — puanlama/doğru-yanlış takibi yoktur, yalnızca
 * cevaba geçmeden önce aktif düşünmeyi zorlayan bir duraktır.
 */
export type MiniChallenge = {
  question: string;
  answer: string;
};

/** İçeriğin TÜRÜNÜ etiketler (kullanıcıyı değil) — sade, kapalı küme. */
export type SectionBadge = "kpss-sik" | "temel-kural" | "en-cok-karistirilan" | "ezber-mantik";

export type LessonSection = {
  step: number;
  title: string;
  /** Varsayılan "rule-first". Bkz. yukarıdaki `LessonPattern` açıklaması. */
  pattern?: LessonPattern;
  /** "Bunu bilerek..." — bir önceki bölümden bu bölüme köprü cümlesi. İlk bölümde yok. */
  bridge?: string;
  /** KURAL — kısa, net, tek cümlelik hüküm. */
  rule: string;
  /** NEDEN? — kısa nedensel adımlar (tek akan paragraf DEĞİL, her biri ≤ ~15 kelime). */
  why: string[];
  /** Bu bölümün kuralını/nedenini ÖĞRETEN diyagram — dekoratif değil. */
  diagram: ReactNode;
  diagramCaption?: string;
  /** Yalnızca sınıflandırma bölümünde: kural bu kartlarla somutlaşır. */
  classificationGrid?: ClassificationGroup[];
  example?: MiniExample;
  /** Yalnızca `pattern: "misconception"` ile birlikte kullanılır. */
  misconception?: MisconceptionBlock;
  warning?: SectionWarning;
  /** 0-2 rozet; içerik türünü sinyaller (bkz. `SectionBadge`). */
  badges?: SectionBadge[];
  /** MİNİ SONUÇ — "Bunu öğrendik" cümlesi, bir sonraki bölümün temeli. */
  miniConclusion: string;
  /** Bölüm sonu — tek, çok kısa soru (bkz. `MiniChallenge`). */
  miniChallenge?: MiniChallenge;
};

export type LessonContent = {
  hero: LessonHero;
  /**
   * v1.2 — opsiyonel, ders-diline-özgü "30 saniyelik iskelet" görseli
   * (ör. Tarih'te tam zaman çizelgesi, Coğrafya'da bölge renkli Türkiye
   * haritası). Hero'nun hemen altında, TopicMap'ten ÖNCE render edilir.
   * Alan yoksa hiçbir şey render edilmez — geriye dönük tam uyumlu.
   */
  overviewDiagram?: ReactNode;
  sections: LessonSection[];
  /** Sayfa sonu — tüm zincirin 1 dakikalık tekrarı. */
  finalSummary: string[];
};
