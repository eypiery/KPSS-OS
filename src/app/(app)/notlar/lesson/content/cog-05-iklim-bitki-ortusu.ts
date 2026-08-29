import {
  AkdenizClimateMapDiagram,
  ClimateFactorsDiagram,
  ClimateOverviewMapDiagram,
  FinalClimateMapWorkedDiagram,
  KaradenizClimateMapDiagram,
  KaradenizVsAkdenizRainfallTrapDiagram,
  KarasalClimateMapDiagram,
  MakiVsBozkirTrapDiagram,
  MarmaraTransitionMapDiagram,
  MoistureGradientMapDiagram,
} from "../diagrams/cog-05-iklim-bitki-ortusu-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-05-iklim-bitki-ortusu.md'den elle türetildi (bilgi kaybı yok).
 * Premium Lesson Standard v1.2 — Coğrafya "HARİTA" dersidir: her bölüm
 * gerçek bir Türkiye haritası parçası üzerinden anlatılır, "why" metinleri
 * kısa tutulur (harita zaten öğretir, metin yalnızca doğrular). Sayfa başı
 * `overviewDiagram` 30 saniyede tüm iklim-bitki örtüsü dağılımını gösterir.
 * Pattern sırası: rule-first(1) → discovery(2) → discovery(3) →
 * misconception(4) → rule-first(5) → rule-first(6) → misconception(7) →
 * rule-first(8) → worked-question(9) — art arda en fazla 2 aynı pattern
 * (2,3 ve 5,6).
 */
export const cog05IklimBitkiOrtusuLesson: LessonContent = {
  hero: {
    title: "Türkiye'de İklim ve Bitki Örtüsü",
    oneLiner: "Haritaya bak: kıyı nemli, iç kesim kurak — her renk bir iklimi, her iklim bir bitki örtüsünü doğurur.",
    importance: "Yüksek",
  },
  overviewDiagram: ClimateOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "İklim Elemanları: Nem Kıyıdan İçeri Nasıl Azalır?",
      pattern: "rule-first",
      rule: "Sıcaklık YÜKSELTİ ve ENLEM arttıkça azalır; yağış ise DENİZDEN uzaklaştıkça azalır.",
      why: [
        "Her 100 metrede sıcaklık ~0,5°C düşer.",
        "Dağın rüzgâra bakan (denize dönük) yamacı daha yağışlıdır.",
      ],
      diagram: MoistureGradientMapDiagram(),
      diagramCaption: "Kıyı nemli, iç kesim kurak — yükseldikçe sıcaklık azalır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Sıcaklık yükseltiyle nasıl değişir?",
        solutionLines: ["Her 100 metrede belli bir oranda düşer."],
        answer: "Yükseldikçe azalır (yaklaşık her 100 metrede 0,5°C).",
      },
      miniConclusion: "Kıyı nemli, iç kesim kurak. Şimdi haritada en nemli kıyıya, Karadeniz'e bakalım.",
      miniChallenge: {
        question: "Denizden uzaklaştıkça yağış nasıl değişir?",
        answer: "Azalır.",
      },
    },
    {
      step: 2,
      title: "Keşif: Karadeniz Kıyısında Ne Yetişir?",
      pattern: "discovery",
      bridge: "Haritada en üstteki yeşil şerit — her mevsim yağış alan bir kıyı. Burada ne yetişir dersin?",
      rule: "KARADENİZ İKLİMİ her mevsim yağışlıdır (kurak mevsim YOK); doğal bitki örtüsü ORMANDIR.",
      why: [
        "Yaz-kış fark etmeksizin sürekli yağış, gür ormanı besler.",
        "Kıyıda kışlar ılık, yazlar serin geçer.",
      ],
      diagram: KaradenizClimateMapDiagram(),
      diagramCaption: "Karadeniz kıyısı → her mevsim yağışlı → orman.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Karadeniz ikliminin doğal bitki örtüsü nedir?",
        solutionLines: ["Bu iklimde kurak bir mevsim yoktur."],
        answer: "Orman (gür ormanlar).",
      },
      miniConclusion: "Her mevsim yağış → orman. Şimdi haritanın batı-güney kıyısına, Akdeniz'e bakalım.",
      miniChallenge: {
        question: "Karadeniz ikliminde kurak bir mevsim var mıdır?",
        answer: "Hayır, her mevsim yağışlıdır.",
      },
    },
    {
      step: 3,
      title: "Keşif: Akdeniz-Ege Kıyısında Ne Yetişir?",
      pattern: "discovery",
      bridge: "Bu kıyıda yaz kurak, kış yağışlı — bu farklı ritim hangi bitkiyi besler?",
      rule: "AKDENİZ İKLİMİ yazın sıcak-kurak, kışın ılık-yağışlıdır; doğal bitki örtüsü MAKİ (+ kızılçam ormanları)dır.",
      why: [
        "Maki, yazın kuraklığına dayanabilen kısa boylu bir çalıdır.",
        "Akdeniz, Ege ve Güney Marmara kıyılarında görülür.",
      ],
      diagram: AkdenizClimateMapDiagram(),
      diagramCaption: "Akdeniz-Ege kıyısı → yaz kurak/kış yağışlı → maki.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Maki nedir?",
        solutionLines: ["Bu bitki örtüsü yazın kuraklığına dayanır."],
        answer: "Akdeniz ikliminin doğal bitki örtüsü olan, kuraklığa dayanıklı kısa boylu çalı topluluğu.",
      },
      miniConclusion: "Yaz kurak/kış yağışlı → maki. Şimdi maki ile bozkırın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Akdeniz iklimi hangi kıyılarda görülür?",
        answer: "Akdeniz, Ege ve Güney Marmara kıyılarında.",
      },
    },
    {
      step: 4,
      title: "Maki vs Bozkır",
      pattern: "misconception",
      bridge: "İkisi de 'kurak bitki örtüsü' gibi düşünülür — aynı şey mi?",
      rule: "MAKİ (Akdeniz, çalı, kışı ılık-yağışlı) ile BOZKIR (karasal, ot, kışı soğuk-karlı) FARKLI bitki örtüleridir.",
      why: [
        "Maki bir ÇALI'dır; bozkır kısa boylu OT topluluğudur.",
        "Maki kıyıda, bozkır iç kesimde görülür.",
      ],
      diagram: MakiVsBozkirTrapDiagram(),
      diagramCaption: "Maki (Akdeniz, çalı) vs Bozkır (karasal, ot).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Maki ve bozkır aynı iklimin, kurak bir iklimin bitki örtüsüdür.\"",
        whyWrong: "Maki AKDENİZ ikliminin (kışı ılık-yağışlı) çalısıdır; bozkır ise KARASAL iklimin (kışı soğuk-karlı) otudur. İkisi de kuraklığa dayanıklı olsa da farklı iklimlere, farklı bitki türlerine (çalı/ot) aittir.",
      },
      example: {
        prompt: "Karasal iklimin doğal bitki örtüsü nedir?",
        solutionLines: ["Bu bitki örtüsü ot topluluğudur, çalı değil."],
        answer: "Bozkır (step).",
      },
      miniConclusion: "Maki çalı-kıyı, bozkır ot-iç kesim. Şimdi haritada bozkırın yayıldığı karasal iklime bakalım.",
      miniChallenge: {
        question: "Maki bir çalı mıdır, ot mudur?",
        answer: "Çalıdır.",
      },
    },
    {
      step: 5,
      title: "Karasal İklim: İç Kesimlerin Bozkırı",
      pattern: "rule-first",
      bridge: "Haritanın büyük kırmızı iç bölgesi — kıyıdan uzak, dağlarla çevrili.",
      rule: "KARASAL İKLİM yazın sıcak-kurak, kışın soğuk-karlıdır; İç Anadolu ve Doğu Anadolu'da görülür; doğal bitki örtüsü BOZKIRDIR (step).",
      why: [
        "Yaz-kış ve gece-gündüz sıcaklık farkı fazladır.",
        "Kıyı dağları nemin içeri girmesini engeller.",
      ],
      diagram: KarasalClimateMapDiagram(),
      diagramCaption: "İç Anadolu + Doğu Anadolu → yaz kurak/kış karlı → bozkır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Karasal iklimi diğerlerinden ayıran temel özellik nedir?",
        solutionLines: ["Bu özellik sıcaklık farkıyla ilgilidir."],
        answer: "Yaz-kış ve gece-gündüz arası sıcaklık farkının fazla olması.",
      },
      miniConclusion: "İç kesim kurak-soğuk → bozkır. Şimdi haritanın küçük geçiş köşesine, Marmara'ya bakalım.",
      miniChallenge: {
        question: "Karasal iklim Türkiye'nin hangi bölgelerinde görülür?",
        answer: "İç Anadolu ve Doğu Anadolu'da.",
      },
    },
    {
      step: 6,
      title: "Marmara: Geçiş İklimi",
      pattern: "rule-first",
      bridge: "Haritanın kuzeybatı köşesi üç ikliminde tam ortasında kalıyor.",
      rule: "MARMARA İKLİMİ, Karadeniz, Akdeniz ve karasal iklimler ARASINDA bir GEÇİŞ özelliği gösterir.",
      why: [
        "Ne tam Karadeniz kadar yağışlı, ne tam karasal kadar kuraktır.",
        "Bitki örtüsü de karışıktır (orman-bozkır arası).",
      ],
      diagram: MarmaraTransitionMapDiagram(),
      diagramCaption: "Marmara → üç iklim arası geçiş bölgesi.",
      example: {
        prompt: "Marmara ikliminin özelliği nedir?",
        solutionLines: ["Bu iklim tek bir tipe ait değildir."],
        answer: "Karadeniz, Akdeniz ve karasal iklimler arasında geçiş özelliği göstermesi.",
      },
      miniConclusion: "Marmara üç iklimin arasında kalır. Şimdi Karadeniz ile Akdeniz'in yağış ritmi karışıklığına bakalım.",
      miniChallenge: {
        question: "Marmara iklimi hangi iklimler arasında geçiş gösterir?",
        answer: "Karadeniz, Akdeniz ve karasal iklimler arasında.",
      },
    },
    {
      step: 7,
      title: "Karadeniz vs Akdeniz: Yağış Ritmi",
      pattern: "misconception",
      bridge: "İkisi de kıyı iklimi — yağış ritimleri de aynı mı?",
      rule: "KARADENİZ her mevsim yağışlıdır (yaz dahil); AKDENİZ ise yazın KURAKTIR, yağış kışa toplanır.",
      why: [
        "Yaz ayı yağışlıysa Karadeniz, kuraksa Akdeniz'dir.",
        "Bu fark yağış grafiği sorularında test edilir.",
      ],
      diagram: KaradenizVsAkdenizRainfallTrapDiagram(),
      diagramCaption: "Karadeniz (her mevsim yağışlı) vs Akdeniz (yazı kurak).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Karadeniz ve Akdeniz iklimleri aynı yağış ritmine sahiptir, ikisi de kıyı iklimidir.\"",
        whyWrong: "Karadeniz ikliminde YAZ DA YAĞIŞLIDIR (kurak mevsim yok). Akdeniz ikliminde ise YAZ KURAKTIR, yağış kışa toplanır. Ayırt eden şey kıyı olmaları değil, yazın yağışlı mı kurak mı olduğudur.",
      },
      example: {
        prompt: "Yağış grafiğinde 'yaz kurak, kış yağışlı' deseni hangi iklimi gösterir?",
        solutionLines: ["Bu iklimde yağış kışa toplanır."],
        answer: "Akdeniz iklimini.",
      },
      miniConclusion: "Yazın yağışlı mı kurak mı olduğu iklimi ayırt eder. Şimdi Türkiye iklimini şekillendiren genel etkenlere bakalım.",
      miniChallenge: {
        question: "Hangi iklimde yaz ayları da yağışlıdır?",
        answer: "Karadeniz iklimi.",
      },
    },
    {
      step: 8,
      title: "Türkiye İklimini Etkileyen Faktörler",
      pattern: "rule-first",
      bridge: "Haritadaki bu dört farklı iklimi ne belirliyor?",
      rule: "Türkiye iklimini MATEMATİK KONUM (orta kuşak), ÖZEL KONUM (üç tarafı deniz), YÜKSELTİ (doğuya artar) ve DAĞLARIN KIYIYA PARALEL UZANIŞI birlikte belirler.",
      why: [
        "Kıyıya paralel dağlar nemin iç kesime girmesini engeller.",
        "Bu yüzden iç kesimler kıyılardan çok daha karasaldır.",
      ],
      diagram: ClimateFactorsDiagram(),
      diagramCaption: "Konum + yükselti + dağların uzanışı → iklim çeşitliliği.",
      example: {
        prompt: "Türkiye'de dağların kıyıya paralel uzanmasının iklime etkisi nedir?",
        solutionLines: ["Bu etki nemin hareketiyle ilgilidir."],
        answer: "Denizden gelen nemin iç kesimlere girmesini engeller (iç bölgeler daha karasal olur).",
      },
      miniConclusion: "Konum, yükselti ve dağlar birlikte iklimi şekillendirir. Şimdi tüm haritayı ve yağış grafiğini birlikte test edelim.",
      miniChallenge: {
        question: "Yükselti doğuya doğru nasıl değişir?",
        answer: "Artar (bu yüzden doğuda sıcaklık daha düşüktür).",
      },
    },
    {
      step: 9,
      title: "Genel Harita ve Yağış Grafiği Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki 4 rengi 4 bitki örtüsüyle eşleştirebilir misin?",
      rule: "İklim-bitki örtüsü eşleştirmesi bu konunun ÇEKİRDEĞİDİR: Karadeniz→orman, Akdeniz→maki, karasal→bozkır, Marmara→geçiş.",
      why: [
        "Yağış grafiğinde yaz kurak → Akdeniz, her mevsim yağışlı → Karadeniz.",
        "Renk + bitki örtüsü eşleşmesi haritada tek bakışta okunur.",
      ],
      diagram: FinalClimateMapWorkedDiagram(),
      diagramCaption: "Karadeniz→orman, Akdeniz→maki, karasal→bozkır, Marmara→geçiş.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Yıllık yağış az, yaz kurak, kış soğuk-karlı bir yerin iklimi ve bitki örtüsü nedir?",
        solutionLines: ["Bu iklim iç kesimlere özgüdür."],
        answer: "Karasal iklim; bitki örtüsü bozkırdır.",
      },
      miniConclusion: "Türkiye'de İklim ve Bitki Örtüsü konusunu tamamladın! Haritadaki her rengin bir iklimi, her iklimin bir bitki örtüsünü doğurduğunu gördün.",
      miniChallenge: {
        question: "Hangi iklim tipi 'geçiş' özelliği gösterir?",
        answer: "Marmara iklimi.",
      },
    },
  ],
  finalSummary: [
    "Sıcaklık yükselti ve enlemle azalır; yağış denizden uzaklaştıkça azalır — kıyı nemli, iç kesim kuraktır.",
    "Karadeniz iklimi her mevsim yağışlıdır → orman; Akdeniz-Ege ikliminde yaz kurak, kış yağışlıdır → maki (+kızılçam).",
    "Karasal iklim (İç/Doğu Anadolu) yazı kurak, kışı soğuk-karlıdır → bozkır (step); Marmara ise üç iklim arası geçiştir.",
    "Maki bir çalı (Akdeniz, kıyı), bozkır bir ot topluluğudur (karasal, iç kesim) — karıştırılmamalıdır.",
    "İklimi konum, yükselti ve kıyıya paralel uzanan dağlar birlikte belirler; bu dağlar nemin iç kesime girmesini engeller.",
  ],
};
