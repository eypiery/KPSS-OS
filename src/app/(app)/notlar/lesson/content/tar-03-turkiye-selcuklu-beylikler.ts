import {
  AnatolianBeyliksDiagram,
  FinalChronologyWorkedDiagram,
  KaramanogluTurkishTrapDiagram,
  KosedagDiscoveryDiagram,
  KosedagVsMalazgirtTrapDiagram,
  MalazgirtVsMiryokefalonTrapDiagram,
  SelcukluBeyliklerMasterTimelineDiagram,
  TradeAndEconomyDiagram,
  TurklesmeTwoStagesDiagram,
  TurkiyeSelcukluFoundingDiagram,
} from "../diagrams/turkiye-selcuklu-beylikler-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-03-turkiye-selcuklu-beylikler.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (Türkleşme, Türkiye Selçuklu, Beylikler) 9 bölümle işlendi.
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * rule-first(4) → discovery(5) → misconception(6) → rule-first(7) →
 * misconception(8) → worked-question(9) — art arda en fazla 2 aynı
 * pattern (3,4).
 */
export const tar03TurkiyeSelcukluBeyliklerLesson: LessonContent = {
  hero: {
    title: "Türkiye Selçuklu Devleti ve Beylikler",
    oneLiner:
      "Anadolu bir günde değil, iki aşamada Türkleşti — her savaş bu sürecin farklı bir adımına işaret eder ve birbirinin yerine kullanılamaz.",
    importance: "Düşük",
  },
  overviewDiagram: SelcukluBeyliklerMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Anadolu'nun Türkleşmesi: İki Aşama",
      pattern: "rule-first",
      rule: "Anadolu'nun Türkleşmesi İKİ AŞAMADA gerçekleşmiştir: 1071 Malazgirt Savaşı Anadolu'nun KAPISINI açmış (ilk beylikler: Danişmentli, Saltuklu, Mengücekli, Artuklu), 1176 Miryokefalon Savaşı ise Anadolu'yu KESİN Türk yurdu yapmıştır.",
      why: [
        "Malazgirt zaferi Türk boylarının Anadolu'ya akınını açtı.",
        "Miryokefalon (1176) ile Anadolu geri alınamaz Türk yurdu oldu.",
      ],
      diagram: TurklesmeTwoStagesDiagram(),
      diagramCaption: "1071 Malazgirt (kapı açıldı) → 1176 Miryokefalon (yurt kesinleşti) — iki aşamalı süreç.",
      badges: ["temel-kural"],
      example: {
        prompt: "Malazgirt sonrası kurulan ilk Türk beyliklerinden biri hangisidir?",
        solutionLines: ["Bu beylikler Miryokefalon'dan önce, ilk dönemde kurulmuştur."],
        answer: "Danişmentliler, Saltuklular, Mengücekliler veya Artuklular.",
      },
      miniConclusion: "Türkleşme Malazgirt ile başlar, Miryokefalon ile kesinleşir. Şimdi bu iki savaşın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Anadolu'nun kesin Türk yurdu olduğunu kabul ettiren savaş hangisidir?",
        answer: "Miryokefalon Savaşı (1176).",
      },
    },
    {
      step: 2,
      title: "Malazgirt vs Miryokefalon",
      pattern: "misconception",
      bridge: "İkisi de Bizans'a karşı kazanılan zaferler — aynı sonucu mu doğurdular?",
      rule: "Malazgirt (1071) Anadolu'nun kapısını AÇAR; Miryokefalon (1176) ise bu açılışı KESİNLEŞTİRİR. Biri BAŞLANGIÇ, diğeri KALICILIK aşamasıdır.",
      why: [
        "Malazgirt sonrası Anadolu henüz kesin Türk yurdu sayılmıyordu.",
        "Miryokefalon, Bizans'ın geri alma umudunu kesin bitirdi.",
      ],
      diagram: MalazgirtVsMiryokefalonTrapDiagram(),
      diagramCaption: "Malazgirt (açar, 1071) vs Miryokefalon (kesinleştirir, 1176) — iki farklı aşama.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Anadolu'nun kesin Türk yurdu olması da Malazgirt Savaşı ile gerçekleşmiştir.\"",
        whyWrong: "Malazgirt (1071) yalnızca Anadolu'nun KAPISINI açmıştır; kesin Türk yurdu oluşu 1176'daki Miryokefalon Savaşı'yla gerçekleşmiştir. İkisi Türkleşmenin farklı aşamalarıdır.",
      },
      example: {
        prompt: "Miryokefalon Savaşı kimler arasında olmuştur?",
        solutionLines: ["Bu savaşın hükümdarı Malazgirt'teki Alparslan değildir."],
        answer: "II. Kılıç Arslan (Selçuklu) ile Bizans arasında.",
      },
      miniConclusion: "Malazgirt açar, Miryokefalon kesinleştirir. Şimdi bu sürecin devletine, Türkiye Selçuklu'ya bakalım.",
      miniChallenge: {
        question: "Malazgirt ile Miryokefalon savaşlarının Anadolu açısından farkı nedir?",
        answer: "Malazgirt kapıyı açmış (Türkleşme başlamış), Miryokefalon kesin Türk yurdu yapmıştır (kesinleşmiş).",
      },
    },
    {
      step: 3,
      title: "Türkiye Selçuklu Devleti: Kuruluş ve Parlak Dönem",
      pattern: "rule-first",
      bridge: "Anadolu Türkleşirken, burada kurulan devlet hangisiydi?",
      rule: "Türkiye (Anadolu) Selçuklu Devleti'ni Süleyman Şah (Kutalmışoğlu) kurmuştur; başkent önce İZNİK, sonra KONYA olmuştur. Devletin en parlak dönemi I. ALÂEDDİN KEYKUBAD zamanıdır.",
      why: [
        "Başkent değişimi Haçlı seferlerinin baskısıyla ilgilidir.",
        "Keykubad döneminde Mevlana, Hacı Bektaş Veli de yetişmiştir.",
      ],
      diagram: TurkiyeSelcukluFoundingDiagram(),
      diagramCaption: "Süleyman Şah kurdu; başkent İznik→Konya; en parlak dönem I. Alâeddin Keykubad.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye Selçuklusunun başkentleri sırasıyla nelerdir?",
        solutionLines: ["Değişimin nedeni Haçlı seferlerinin baskısıdır."],
        answer: "Önce İznik, sonra Konya.",
      },
      miniConclusion: "Süleyman Şah kurdu, I. Alâeddin Keykubad döneminde devlet zirveye ulaştı. Şimdi bu parlak dönemin ekonomik temeline bakalım.",
      miniChallenge: {
        question: "Türkiye Selçuklusunun en parlak dönemi hangi hükümdar zamanıdır?",
        answer: "I. Alâeddin Keykubad.",
      },
    },
    {
      step: 4,
      title: "Ekonomi ve Ticaret",
      pattern: "rule-first",
      bridge: "Bu parlak dönemin ekonomik gücü nereden geliyordu?",
      rule: "Türkiye Selçuklusu, KERVANSARAYLARLA ticaret yollarını güvenli hâle getirmiş, Sinop-Antalya limanlarıyla İLK DENİZ TİCARETİNİ başlatmış ve tüccarların zararını devletin karşıladığı bir tür KERVAN SİGORTASI uygulamıştır.",
      why: [
        "Kervansaraylar ticaret yollarının güvenliğini artırmıştır.",
        "Sinop-Antalya limanları Akdeniz-Karadeniz ticaretini açtı.",
      ],
      diagram: TradeAndEconomyDiagram(),
      diagramCaption: "Kervansaraylar, Sinop-Antalya limanları (deniz ticareti), kervan sigortası.",
      example: {
        prompt: "Türkiye Selçuklusunda tüccarların zararını devletin karşıladığı uygulamaya ne denebilir?",
        solutionLines: ["Bu, modern sigorta kavramının bir öncülüdür."],
        answer: "Bir tür kervan (devlet) sigortası.",
      },
      miniConclusion: "Kervansaray, deniz ticareti ve kervan sigortası bu dönemin ekonomik gücünü açıklar. Şimdi bu gücün Kösedağ'da nasıl kırıldığını keşfedelim.",
      miniChallenge: {
        question: "Türkiye Selçuklusunun ilk deniz ticaretine başladığı limanlar hangileridir?",
        answer: "Sinop ve Antalya.",
      },
    },
    {
      step: 5,
      title: "Keşif: Kösedağ Savaşı'nın Sonucu Nedir?",
      pattern: "discovery",
      bridge: "Güçlü bir Selçuklu devleti, Moğollara yenilince Anadolu'nun kaderi nasıl değişti?",
      rule: "1243 Kösedağ Savaşı'nda Moğollar (İlhanlılar), Türkiye Selçuklusunu yenmiştir; bu yenilgiyle devlet MOĞOL EGEMENLİĞİNE girmiş, DAĞILMA sürecine girmiş ve Anadolu'da yeniden BEYLİKLER dönemi başlamıştır.",
      why: [
        "Kösedağ yenilgisi Selçuklu'yu Moğollara bağımlı yaptı.",
        "Merkez zayıflayınca yerel beyler bağımsızlaşmaya başladı.",
      ],
      diagram: KosedagDiscoveryDiagram(),
      diagramCaption: "Kösedağ (1243, Moğol-Selçuklu) → Moğol egemenliği + yeni beylikler dönemi.",
      example: {
        prompt: "Kösedağ Savaşı sonrası Anadolu'da hangi dönem yeniden başlamıştır?",
        solutionLines: ["Merkezi otoritenin zayıflaması yerel güçleri öne çıkarmıştır."],
        answer: "Beylikler dönemi (II. Beylikler Dönemi).",
      },
      miniConclusion: "Kösedağ, Selçuklu'yu dağıtıp yeni beylikler dönemini başlatan yenilgidir. Şimdi bu savaşın Malazgirt ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Kösedağ Savaşı (1243) kimler arasında olmuş ve sonucu ne olmuştur?",
        answer: "Moğollar (İlhanlılar) ile Türkiye Selçuklusu arasında; Selçuklu Moğol egemenliğine girip dağılma sürecine girmiştir.",
      },
    },
    {
      step: 6,
      title: "Kösedağ vs Malazgirt",
      pattern: "misconception",
      bridge: "İkisi de Selçuklu tarihinde büyük bir savaş — ama sonuçları aynı yönde mi?",
      rule: "Malazgirt (1071, Bizans'a karşı) Anadolu'yu Türklere AÇAN bir zaferdir; Kösedağ (1243, Moğollara karşı) ise Türkiye Selçuklusunu DAĞITAN bir yenilgidir. Sonuçları TAM TERSİDİR.",
      why: [
        "Malazgirt bir ZAFERDİR — Anadolu'yu Türklere açar.",
        "Kösedağ bir YENİLGİDİR — var olan devleti dağıtır.",
      ],
      diagram: KosedagVsMalazgirtTrapDiagram(),
      diagramCaption: "Malazgirt (zafer, açılış) vs Kösedağ (yenilgi, dağılma) — zıt sonuçlar.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Kösedağ Savaşı da Malazgirt gibi Anadolu'yu Türklere açan bir zaferdir.\"",
        whyWrong: "Kösedağ (1243) bir YENİLGİDİR; Türkiye Selçuklusunu Moğol egemenliğine sokmuş ve devletin dağılmasına yol açmıştır. Anadolu'yu açan zafer Malazgirt'tir (1071), Kösedağ değil.",
      },
      example: {
        prompt: "Hangi savaş Türkiye Selçuklusunun dağılma sürecini başlatmıştır?",
        solutionLines: ["Bu savaşın rakibi Moğollardır, Bizans değil."],
        answer: "Kösedağ Savaşı (1243).",
      },
      miniConclusion: "Malazgirt açılış zaferi, Kösedağ dağılma yenilgisidir. Şimdi Kösedağ sonrası kurulan beyliklere bakalım.",
      miniChallenge: {
        question: "Kösedağ Savaşı'nda Türkiye Selçuklusunu kim yenmiştir?",
        answer: "Moğollar (İlhanlılar).",
      },
    },
    {
      step: 7,
      title: "Anadolu Beylikleri (II. Beylikler Dönemi)",
      pattern: "rule-first",
      bridge: "Kösedağ sonrası Anadolu'da hangi beylikler kuruldu?",
      rule: "Kösedağ sonrası Osmanlılar, Karamanoğulları, Germiyanoğulları, Aydınoğulları gibi beylikler kurulmuştur. OSMANLI BEYLİĞİ, bu beyliklerden biriyken zamanla büyüyüp bir devlete/imparatorluğa dönüşmüştür.",
      why: [
        "Merkezi otorite çökünce uç beyleri bağımsızlaştı.",
        "Osmanlı da bu beyliklerden biriydi, ayrı doğmadı.",
      ],
      diagram: AnatolianBeyliksDiagram(),
      diagramCaption: "Kösedağ sonrası: Osmanlı, Karamanoğulları, Germiyanoğulları, Aydınoğulları — Osmanlı bunlardan biriydi.",
      badges: ["temel-kural"],
      example: {
        prompt: "Osmanlı Beyliği bağımsız bir devlet olarak mı yoksa bir beylik olarak mı ortaya çıkmıştır?",
        solutionLines: ["Kösedağ sonrası kurulan diğer beyliklerle aynı süreçte doğmuştur."],
        answer: "Bir beylik olarak; zamanla büyüyüp devlete dönüşmüştür.",
      },
      miniConclusion: "Osmanlı, Kösedağ sonrası kurulan beyliklerden biridir. Şimdi bu dönemin en sık sorulan kültür olayına, Karamanoğlu'nun Türkçe kararına bakalım.",
      miniChallenge: {
        question: "Kösedağ sonrası kurulan beyliklerden ikisini say.",
        answer: "Örnek: Karamanoğulları ve Germiyanoğulları (veya Osmanlı, Aydınoğulları).",
      },
    },
    {
      step: 8,
      title: "Karamanoğlu Türkçe Kararı vs Karahanlı Türkçe Kullanımı",
      pattern: "misconception",
      bridge: "Türkçeyi resmî dil yapan tek olay Karahanlı'daki mıydı?",
      rule: "Karamanoğlu Mehmet Bey, 1277'de Türkçeyi resmî dil İLAN ETMİŞTİR; bu, Karahanlıların (840 civarı) Türkçeyi resmî dil olarak KULLANMASINDAN farklı, AYRI bir dönem ve devlete ait karardır.",
      why: [
        "Karahanlılar Türkçeyi zaten resmî dil olarak kullanıyordu.",
        "Karamanoğlu kararı çok daha sonra, Beylikler döneminde geldi.",
      ],
      diagram: KaramanogluTurkishTrapDiagram(),
      diagramCaption: "Karahanlı (840, Türkçe zaten resmî dil) vs Karamanoğlu Mehmet Bey (1277, yeni ilan) — ayrı dönemler.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Türkçeyi resmî dil ilan eden ilk ve tek Türk devleti Karamanoğullarıdır.\"",
        whyWrong: "Türkçe, çok daha önce Karahanlılar döneminde de resmî dil olarak kullanılmıştır. Karamanoğlu Mehmet Bey'in 1277'deki kararı, Anadolu Beylikleri döneminde alınmış AYRI bir karardır; \"ilk\" unvanı Karahanlılara aittir.",
      },
      example: {
        prompt: "Karamanoğlu Mehmet Bey'in Türkçe kararı hangi tarihte ve hangi dönemde alınmıştır?",
        solutionLines: ["Bu dönem Kösedağ sonrası Anadolu Beylikleri dönemidir."],
        answer: "1277; Anadolu Beylikleri (II. Beylikler) döneminde.",
      },
      miniConclusion: "Karahanlı ve Karamanoğlu kararları farklı dönemlere ait iki ayrı Türkçe olayıdır. Şimdi tüm bu kronolojik zinciri bir arada test edelim.",
      miniChallenge: {
        question: "Türkçeyi resmî dil ilan eden Karamanoğlu beyinin adı nedir?",
        answer: "Karamanoğlu Mehmet Bey (1277).",
      },
    },
    {
      step: 9,
      title: "Genel Kronoloji Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Malazgirt'ten Karamanoğlu'na kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Bu konunun tüm olayları KRONOLOJİK bir zincir oluşturur: her tarih Anadolu'nun Türkleşme sürecinde FARKLI bir aşamayı temsil eder.",
      why: [
        "1071 Malazgirt açtı, 1176 Miryokefalon kesinleştirdi.",
        "1243 Kösedağ dağıttı, 1277 Karamanoğlu Türkçeyi ilan etti.",
      ],
      diagram: FinalChronologyWorkedDiagram(),
      diagramCaption: "1071 Malazgirt → 1176 Miryokefalon → 1243 Kösedağ → 1277 Karamanoğlu — kronolojik zincir.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Anadolu'nun Türkleşme sürecinde \"açılış\", \"kesinleşme\" ve \"dağılma\" aşamalarına karşılık gelen savaşlar hangileridir?",
        solutionLines: ["Her aşama farklı bir savaşa/tarihe karşılık gelir."],
        answer: "Açılış: Malazgirt (1071); kesinleşme: Miryokefalon (1176); dağılma: Kösedağ (1243).",
      },
      miniConclusion: "Türkiye Selçuklu Devleti ve Beylikler konusunu tamamladın! Malazgirt'ten Miryokefalon'a, Kösedağ'dan Karamanoğlu'na kadar tüm kronolojik zinciri kurdun — her savaşın FARKLI bir aşamaya ait olduğunu gördün.",
      miniChallenge: {
        question: "Türkiye Selçuklusu hangi savaşla dağılma sürecine girmiştir?",
        answer: "Kösedağ Savaşı (1243).",
      },
    },
  ],
  finalSummary: [
    "Anadolu'nun Türkleşmesi iki aşamalıdır: Malazgirt (1071) kapıyı açar, Miryokefalon (1176, II. Kılıç Arslan) kesin Türk yurdu yapar.",
    "Türkiye Selçuklu Devleti'ni Süleyman Şah kurmuş, başkent İznik'ten Konya'ya taşınmış, en parlak dönem I. Alâeddin Keykubad zamanı olmuştur.",
    "Ekonomide kervansaraylar, Sinop-Antalya limanlarıyla ilk deniz ticareti ve kervan sigortası öne çıkar.",
    "1243 Kösedağ Savaşı'nda Moğollara yenilen Türkiye Selçuklusu dağılma sürecine girmiş, Anadolu'da II. Beylikler Dönemi başlamıştır (Kösedağ ≠ Malazgirt: biri dağıtır, diğeri açar).",
    "Kösedağ sonrası kurulan beylikler arasında Osmanlı da vardır — Osmanlı bağımsız değil, bir beylik olarak ortaya çıkmıştır.",
    "Karamanoğlu Mehmet Bey 1277'de Türkçeyi resmî dil ilan etmiştir; bu, Karahanlıların çok daha önceki Türkçe kullanımından ayrı bir olaydır.",
  ],
};
