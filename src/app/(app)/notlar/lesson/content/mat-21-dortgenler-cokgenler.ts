import {
  DeltoidDiagram,
  DiagonalPropertiesTrapDiagram,
  ExteriorAngleSumDiagram,
  ParallelogramRectangleDiagram,
  PolygonInteriorAngleSumDiagram,
  QuadrilateralHierarchyDiagram,
  RegularPolygonDiagram,
  SquareRhombusDiagram,
  TrapezoidAreaDiagram,
} from "../diagrams/dortgenler-cokgenler-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-21-dortgenler-cokgenler.md'den elle türetildi (bilgi kaybı yok).
 * 2 alt konu (21.1 Özel Dörtgenler, 21.2 Çokgenler).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * discovery(4) → rule-first(5) → misconception(6) → worked-question(7) →
 * rule-first(8) → worked-question(9) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat21DortgenlerCokgenlerLesson: LessonContent = {
  hero: {
    title: "Dörtgenler ve Çokgenler",
    oneLiner:
      "MAT-20'deki üçgen mantığının çokgenlere ve özel dörtgenlere genişlemesi. Sabit dış açı toplamından köşegen özelliklerine, yamuk alanından dörtgen hiyerarşisine kadar istikrarlı bir alan-çevre konusu.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Çokgen İç Açı Toplamı",
      pattern: "rule-first",
      rule: "n kenarlı dışbükey bir çokgenin iç açıları toplamı (n−2)·180°'dir. Her dörtgenin iç açıları toplamı da bu formülden 360° çıkar.",
      why: [
        "Bir çokgen, bir köşesinden çizilen köşegenlerle (n−2) tane üçgene bölünebilir.",
        "Her üçgenin iç açıları toplamı 180° olduğundan, toplam iç açı (n−2) tane 180°'nin toplamıdır.",
        "Dörtgende n=4 olduğundan (4−2)·180=360° çıkar; bu, dörtgenler için özel bir durumdur.",
      ],
      diagram: PolygonInteriorAngleSumDiagram(),
      diagramCaption: "Beşgen bir köşeden 3 üçgene bölünür: 3×180°=(5−2)·180°=540°.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir altıgenin (n=6) iç açıları toplamı kaç derecedir?",
        solutionLines: ["(6−2)·180"],
        answer: "720°.",
      },
      miniConclusion: "İç açı toplamı, çokgeni üçgenlere bölme mantığından gelir. Şimdi dış açıların bu artışa uyup uymadığına bakalım.",
      miniChallenge: {
        question: "Bir yedigenin iç açıları toplamı kaç derecedir?",
        answer: "900° ((7−2)·180).",
      },
    },
    {
      step: 2,
      title: "Dış Açı Toplamı Sabitliği",
      pattern: "misconception",
      bridge: "İç açı toplamı kenar sayısı arttıkça büyüyordu — dış açı toplamı da aynı şekilde büyür mü?",
      rule: "Herhangi bir dışbükey çokgenin dış açıları toplamı KENAR SAYISINDAN BAĞIMSIZ olarak DAİMA 360°'dir.",
      why: [
        "Bir çokgenin etrafında dönerken, her köşede dış açı kadar yön değiştirilir.",
        "Çokgeni tam bir tur tamamlayarak dolaşmak, toplamda tam bir dönüş (360°) yapmak anlamına gelir.",
        "Bu geometrik gerçek, kenar sayısından tamamen bağımsızdır — üçgende de ongende de dış açı toplamı 360°'dir.",
      ],
      diagram: ExteriorAngleSumDiagram(),
      diagramCaption: "Dış açı toplamı her çokgende 360°'dir; yalnızca iç açı toplamı kenar sayısıyla değişir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İç açı toplamı kenar sayısı arttıkça büyüdüğüne göre dış açı toplamı da büyümelidir.\"",
        whyWrong: "Dış açı toplamı her zaman 360°'de sabittir; kenar sayısından etkilenmez. Yalnızca iç açı toplamı (n−2)·180° formülüyle kenar sayısına bağlı olarak değişir.",
      },
      example: {
        prompt: "Bir ongenin (10 kenarlı) dış açıları toplamı kaç derecedir?",
        solutionLines: ["Dış açı toplamı her zaman sabittir."],
        answer: "360°.",
      },
      miniConclusion: "Dış açı toplamı her zaman 360°'dir, iç açı toplamı değişkendir. Şimdi düzgün çokgende bir tek açının nasıl bulunduğuna bakalım.",
      miniChallenge: {
        question: "Bir üçgenin dış açıları toplamı kaç derecedir?",
        answer: "360° (her çokgende sabit).",
      },
    },
    {
      step: 3,
      title: "Düzgün Çokgende İç/Dış Açı ve Köşegen Sayısı",
      pattern: "rule-first",
      bridge: "Bir çokgenin TOPLAM açısını değil, TEK bir açısını bulmak istersek toplam kaça bölünür?",
      rule: "Düzgün n-genin bir iç açısı (n−2)·180/n, bir dış açısı 360/n'dir. Köşegen sayısı ise n(n−3)/2 formülüyle bulunur.",
      why: [
        "Düzgün çokgende tüm iç açılar birbirine eşit olduğundan, toplam iç açı n köşeye eşit bölünür.",
        "Aynı mantıkla toplam dış açı (360°) da n köşeye eşit bölünerek tek bir dış açı bulunur.",
        "Köşegen sayısında ise her köşeden kendisi ve iki komşusu HARİÇ (n−3) köşegen çizilebilir; bu n köşe için tekrarlanıp çift sayım (her köşegenin iki ucu) düzeltilerek 2'ye bölünür.",
      ],
      diagram: RegularPolygonDiagram(),
      diagramCaption: "Bir iç açı=(n−2)·180/n; bir dış açı=360/n; köşegen sayısı=n(n−3)/2.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Düzgün bir altıgenin bir iç açısı ve köşegen sayısı kaçtır?",
        solutionLines: ["İç açı: (6−2)·180/6=120°", "Köşegen: 6·3/2"],
        answer: "İç açı 120°, köşegen sayısı 9.",
      },
      miniConclusion: "Toplam formülleri n'e bölününce 'bir tanesi' bulunur. Şimdi genel dörtgenlerden özel dörtgenlere, paralelkenar ve dikdörtgene geçelim.",
      miniChallenge: {
        question: "Düzgün bir beşgenin bir dış açısı kaç derecedir?",
        answer: "72° (360/5).",
      },
    },
    {
      step: 4,
      title: "Paralelkenar ve Dikdörtgen",
      pattern: "discovery",
      bridge: "Karşılıklı kenarları paralel ve eşit olan bir dörtgenin köşegenlerinin nasıl davrandığını tahmin etmeye çalış.",
      rule: "Paralelkenarda karşılıklı kenarlar paralel ve eşittir, karşılıklı açılar eştir, köşegenler BİRBİRİNİ ORTALAR (alan=taban×yükseklik). Dikdörtgen ise tüm açıları 90° olan ve köşegenleri EŞİT olan özel bir paralelkenardır (alan=uzun kenar×kısa kenar).",
      why: [
        "Paralelkenarda karşılıklı kenarların paralel olması, köşegenlerin kesişim noktasında simetrik olarak bölünmesine yol açar (birbirini ortalar).",
        "Dikdörtgen, paralelkenarın tüm açılarının 90° olduğu özel bir hâlidir; bu ek kısıtlama köşegenleri de EŞİT uzunlukta yapar.",
        "Dikdörtgenin alanı, iki dik kenarının çarpımıdır çünkü yükseklik zaten kenarlardan biriyle çakışır.",
      ],
      diagram: ParallelogramRectangleDiagram(),
      diagramCaption: "Paralelkenar: alan=taban×yükseklik. Dikdörtgen: açılar 90°, köşegenler eşit, alan=a×b.",
      example: {
        prompt: "Tabanı 8 cm, yüksekliği 5 cm olan bir paralelkenarın alanı kaç cm²'dir?",
        solutionLines: ["8×5"],
        answer: "40 cm².",
      },
      miniConclusion: "Dikdörtgen, köşegenleri eşit olan özel bir paralelkenardır. Şimdi kenarları da eşit olan iki özel dörtgene, kare ve eşkenar dörtgene bakalım.",
      miniChallenge: {
        question: "Kenarları 6 cm ve 4 cm olan bir dikdörtgenin alanı kaç cm²'dir?",
        answer: "24 cm² (6×4).",
      },
    },
    {
      step: 5,
      title: "Kare ve Eşkenar Dörtgen",
      pattern: "rule-first",
      bridge: "Dikdörtgende kenarlar da eşitse ne olur? Ya da açılar 90° olmadan kenarlar eşit kalırsa?",
      rule: "Kare: tüm kenarlar eşit VE tüm açılar 90°'dir (alan=kenar², köşegen=kenar·√2). Eşkenar dörtgen (rombus): tüm kenarlar eşittir ama açılar 90° OLMAK ZORUNDA DEĞİLDİR (alan=köşegenlerin çarpımı/2).",
      why: [
        "Kare, hem dikdörtgenin (90° açı) hem eşkenar dörtgenin (eşit kenar) özelliklerini birlikte taşır.",
        "Eşkenar dörtgende yalnızca kenarların eşit olması garanti edilir; açılar 90°'den farklı olabilir (eğik bir görünüm alabilir).",
        "Eşkenar dörtgenin köşegenleri her zaman dik kesiştiğinden, alanı taban×yükseklik yerine pratik olarak köşegen çarpımı/2 ile hesaplanır.",
      ],
      diagram: SquareRhombusDiagram(),
      diagramCaption: "Kare: kenar eşit + açı 90°, alan=kenar². Eşkenar dörtgen: kenar eşit, açı serbest, alan=köşegen çarpımı/2.",
      badges: ["temel-kural"],
      example: {
        prompt: "Köşegenleri 6 cm ve 8 cm olan bir eşkenar dörtgenin alanı kaç cm²'dir?",
        solutionLines: ["6×8/2"],
        answer: "24 cm².",
      },
      miniConclusion: "Kare açı+kenar şartını, eşkenar dörtgen yalnız kenar şartını taşır. Şimdi köşegen özelliklerinin hangi dörtgende hangi biçimde olduğuna netlik getirelim.",
      miniChallenge: {
        question: "Kenarı 5 cm olan bir karenin köşegeni kaç cm'dir?",
        answer: "5√2 cm.",
      },
    },
    {
      step: 6,
      title: "Köşegen Özellikleri: Eşit vs Dik",
      pattern: "misconception",
      bridge: "'Köşegenleri eşit olan dörtgenler' ile 'köşegenleri dik kesişen dörtgenler' aynı grup mudur?",
      rule: "Köşegenleri EŞİT olan dörtgenler: dikdörtgen ve kare. Köşegenleri DİK kesişen dörtgenler: eşkenar dörtgen, kare ve deltoid. Kare TEK BAŞINA hem eşit hem dik köşegen özelliğini taşır.",
      why: [
        "Eşitlik ve diklik birbirinden bağımsız iki farklı geometrik özelliktir; biri diğerini gerektirmez.",
        "Dikdörtgende köşegenler eşittir ama (kare olmadıkça) dik kesişmez; eşkenar dörtgende köşegenler diktir ama (kare olmadıkça) eşit değildir.",
        "Kare, hem dikdörtgen hem eşkenar dörtgen olduğundan, bu iki özelliği (eşitlik VE diklik) AYNI ANDA taşıyan tek dörtgendir.",
      ],
      diagram: DiagonalPropertiesTrapDiagram(),
      diagramCaption: "Eşit köşegen: dikdörtgen, kare. Dik köşegen: eşkenar dörtgen, kare, deltoid. Kare ikisini birden taşır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir dörtgenin köşegenleri dik kesişiyorsa mutlaka eşit uzunluktadır da, çünkü ikisi birlikte gelir.\"",
        whyWrong: "Diklik ve eşitlik bağımsız özelliklerdir. Eşkenar dörtgende köşegenler diktir ama genellikle eşit DEĞİLDİR; yalnızca karede her iki özellik birlikte bulunur.",
      },
      example: {
        prompt: "Bir eşkenar dörtgenin köşegenleri her zaman eşit midir?",
        solutionLines: ["Eşkenar dörtgende yalnızca kenarlar eşittir."],
        answer: "Hayır, köşegenler dik kesişir ama eşit olmak zorunda değildir.",
      },
      miniConclusion: "Eşitlik ve diklik farklı özelliklerdir, yalnız karede ikisi birleşir. Şimdi yalnızca bir çift kenarı paralel olan yamuğa bakalım.",
      miniChallenge: {
        question: "Bir dikdörtgenin köşegenleri her zaman dik midir?",
        answer: "Hayır, (kare olmadıkça) dik kesişmez.",
      },
    },
    {
      step: 7,
      title: "Yamuk Alanı",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: yalnızca bir çift kenarı paralel olan bir yamuğun alanı nasıl bulunur?",
      rule: "Yamukta yalnızca BİR ÇİFT kenar paralel'dir. Alan = (a+c)·h/2 (a ve c: paralel kenarlar, h: bu kenarlara olan dik uzaklık — yükseklik).",
      why: [
        "Yamuk, iki paralel kenarı farklı uzunlukta olan bir dörtgendir; bu iki kenarın toplamı formülün payını oluşturur.",
        "Yükseklik (h), paralel kenarlar arasındaki DİK uzaklıktır; yan (paralel olmayan) kenarların uzunluğu ile karıştırılmamalıdır.",
        "Formül, paralel kenarların ortalamasını taban kabul edip yükseklikle çarpmaya dayanır: (a+c)/2 × h.",
      ],
      diagram: TrapezoidAreaDiagram(),
      diagramCaption: "Alan=(a+c)·h/2; yan kenarlar (paralel olmayanlar) formüle girmez.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Paralel kenarları 6 cm ve 10 cm, yüksekliği 4 cm olan bir yamuğun alanı kaç cm²'dir?",
        solutionLines: ["(6+10)×4/2"],
        answer: "32 cm².",
      },
      miniConclusion: "Yamuk alanında yalnızca paralel kenarlar ve dik yükseklik kullanılır. Şimdi kenarları ikişer ikişer eşit olan deltoide bakalım.",
      miniChallenge: {
        question: "Paralel kenarları 4 cm ve 8 cm, yüksekliği 3 cm olan bir yamuğun alanı kaç cm²'dir?",
        answer: "18 cm² ((4+8)×3/2).",
      },
    },
    {
      step: 8,
      title: "Deltoid",
      pattern: "rule-first",
      bridge: "Eşkenar dörtgende dört kenar da eşitti — ya yalnızca komşu kenar çiftleri eşitse?",
      rule: "Deltoid: iki çift ARDIŞIK (komşu) kenarı eşit olan dörtgendir. Köşegenleri dik kesişir; alanı köşegenlerin çarpımının yarısıdır (eşkenar dörtgen ve kare ile aynı alan mantığı).",
      why: [
        "Deltoidde eşit kenarlar KARŞILIKLI değil, ARDIŞIK (yan yana) konumdadır — bu, eşkenar dörtgenden temel farkıdır.",
        "Bu ardışık eşitlik yapısı, köşegenlerin yine dik kesişmesini garanti eder.",
        "Köşegenler dik kesiştiğinden, alan hesaplama mantığı eşkenar dörtgen ve kareyle aynıdır: köşegen çarpımı/2.",
      ],
      diagram: DeltoidDiagram(),
      diagramCaption: "Deltoid: iki çift ardışık kenar eşit, köşegenler dik → alan=köşegen çarpımı/2.",
      example: {
        prompt: "Köşegenleri 10 cm ve 12 cm olan bir deltoidin alanı kaç cm²'dir?",
        solutionLines: ["10×12/2"],
        answer: "60 cm².",
      },
      miniConclusion: "Deltoidde ardışık kenarlar eşittir, köşegenler yine dik kesişir. Son olarak tüm bu dörtgenlerin birbiriyle ilişkisini gösteren hiyerarşiye bakalım.",
      miniChallenge: {
        question: "Deltoidde eşit kenarlar karşılıklı mıdır, ardışık mıdır?",
        answer: "Ardışık (komşu) kenarlardır.",
      },
    },
    {
      step: 9,
      title: "Dörtgen Hiyerarşisi",
      pattern: "worked-question",
      bridge: "Son olarak bir KPSS sorusunu çözelim: 'Her kare dikdörtgendir' önermesi doğru mudur, tersi de doğru mudur?",
      rule: "Kare, HEM dikdörtgen HEM eşkenar dörtgendir; ikisi de paralelkenardır. Hiyerarşi özelden genele okunur: kare ⊂ (dikdörtgen ∩ eşkenar dörtgen) ⊂ paralelkenar.",
      why: [
        "Kare, dikdörtgenin (90° açı) şartını sağladığından her kare aynı zamanda bir dikdörtgendir.",
        "Kare, eşkenar dörtgenin (eşit kenar) şartını da sağladığından her kare aynı zamanda bir eşkenar dörtgendir.",
        "Ancak bu ilişki TEK YÖNLÜDÜR: her dikdörtgen kare değildir (açıları 90° olsa da kenarları eşit olmayabilir).",
      ],
      diagram: QuadrilateralHierarchyDiagram(),
      diagramCaption: "Kare ⊂ (Dikdörtgen ∩ Eşkenar Dörtgen) ⊂ Paralelkenar — ilişki tek yönlüdür.",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Her kare dikdörtgendir\" ve \"her dikdörtgen karedir\" önermelerinden hangisi doğrudur?",
        solutionLines: ["Kare, dikdörtgenin tüm şartlarını sağlar", "Ama dikdörtgen kare şartını (eşit kenar) sağlamak zorunda değildir"],
        answer: "Yalnızca ilki (\"her kare dikdörtgendir\") doğrudur.",
      },
      miniConclusion: "Dörtgenler ve Çokgenler konusunu tamamladın! Çokgen iç/dış açı formüllerinden özel dörtgenlerin alan ve köşegen özelliklerine, yamuk ve deltoidden dörtgen hiyerarşisine kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "\"Her eşkenar dörtgen karedir\" önermesi doğru mudur?",
        answer: "Hayır — eşkenar dörtgenin açıları 90° olmak zorunda değildir.",
      },
    },
  ],
  finalSummary: [
    "İç açı toplamı: (n−2)·180°. Dış açı toplamı: her zaman 360° (kenar sayısından bağımsız).",
    "Düzgün çokgende bir iç açı=(n−2)·180/n, bir dış açı=360/n, köşegen sayısı=n(n−3)/2.",
    "Paralelkenar: alan=taban×yükseklik. Dikdörtgen: köşegenler eşit, alan=a×b.",
    "Kare: kenar eşit+açı 90°, alan=kenar². Eşkenar dörtgen: kenar eşit, alan=köşegen çarpımı/2.",
    "Köşegenler eşit: dikdörtgen, kare. Köşegenler dik: eşkenar dörtgen, kare, deltoid.",
    "Yamuk alanı=(paralel kenarlar toplamı)×h/2; yan kenarlar formüle girmez.",
    "Deltoid: iki çift ardışık kenar eşit, köşegenler dik, alan=köşegen çarpımı/2.",
    "Hiyerarşi: kare ⊂ (dikdörtgen ∩ eşkenar dörtgen) ⊂ paralelkenar (tek yönlü).",
  ],
};
