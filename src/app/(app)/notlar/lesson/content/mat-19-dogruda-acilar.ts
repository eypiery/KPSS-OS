import {
  AngleBisectorVsMedianDiagram,
  AngleTypesDiagram,
  ClockAngleDiagram,
  ComplementarySupplementaryDiagram,
  ComplementSupplementTrapDiagram,
  CorrespondingVsInteriorTrapDiagram,
  ParallelLinesTransversalDiagram,
  VerticalAdjacentAnglesDiagram,
  ZigzagRuleDiagram,
} from "../diagrams/dogruda-acilar-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-19-dogruda-acilar.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → discovery(5) → misconception(6) → worked-question(7) →
 * misconception(8) → worked-question(9) — art arda en fazla 2 aynı pattern (1,2).
 */
export const mat19DogrudaAcilarLesson: LessonContent = {
  hero: {
    title: "Doğruda ve Açılar",
    oneLiner:
      "Geometri bloğunun giriş konusu. Açı türlerinden paralel doğrularda Z/F kuralına, zigzag tekniğinden açıortaya kadar tüm geometri konularının temel dilini kurar.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Açı Türleri",
      pattern: "rule-first",
      rule: "Açı, bir noktadan çıkan iki ışının oluşturduğu şekildir ve derece ile ölçülür. Dar açı 0°–90° arası, dik açı tam 90°, geniş açı 90°–180° arası, doğru açı 180°, tam açı 360°'dir.",
      why: [
        "Açının büyüklüğü, iki ışın arasındaki açıklığı derece cinsinden ifade eder.",
        "Bu beş kategori, herhangi bir açının büyüklüğünü hızlıca sınıflandırmayı sağlar.",
        "Doğru açı (180°) bir doğru parçası gibi görünür, tam açı (360°) ise bir noktanın etrafını tamamen sarar.",
      ],
      diagram: AngleTypesDiagram(),
      diagramCaption: "Dar (0°–90°), Dik (90°), Geniş (90°–180°), Doğru (180°), Tam (360°).",
      badges: ["temel-kural"],
      example: {
        prompt: "110° ölçüsündeki bir açı hangi türdendir?",
        solutionLines: ["90° ile 180° arasında"],
        answer: "Geniş açı.",
      },
      miniConclusion: "Açılar ölçülerine göre beş temel türe ayrılır. Şimdi iki açının birlikte oluşturduğu özel ilişkilere bakalım.",
      miniChallenge: {
        question: "180° ölçüsündeki bir açı hangi türdendir?",
        answer: "Doğru açı.",
      },
    },
    {
      step: 2,
      title: "Tümler ve Bütünler Açılar",
      pattern: "rule-first",
      bridge: "İki açı bir araya geldiğinde bazen 90°, bazen 180° tamamlar — bu iki ilişkiye isim verelim.",
      rule: "Ölçüleri toplamı 90° olan iki açıya TÜMLER açılar denir. Ölçüleri toplamı 180° olan iki açıya BÜTÜNLER açılar denir.",
      why: [
        "Tümler açılar bir dik açıyı (90°) iki parçaya böler; her parça diğerinin 'tümleyicisi'dir.",
        "Bütünler açılar ise bir doğru açıyı (180°) iki parçaya böler.",
        "Bu iki tanım, sonraki tüm açı hesaplarının (paralel doğrular dahil) temel yapı taşıdır.",
      ],
      diagram: ComplementarySupplementaryDiagram(),
      diagramCaption: "Tümler: a+b=90° (örn. 30°,60°). Bütünler: a+b=180° (örn. 110°,70°).",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir açının ölçüsü 35° ise bütünler açısı kaçtır?",
        solutionLines: ["180−35"],
        answer: "145°.",
      },
      miniConclusion: "Tümler 90°'yi, bütünler 180°'yi tamamlar. Şimdi bu iki kavramın en sık karıştırıldığı noktaya bakalım.",
      miniChallenge: {
        question: "Bir açının ölçüsü 20° ise tümler açısı kaçtır?",
        answer: "70° (90−20).",
      },
    },
    {
      step: 3,
      title: "Tümler vs Bütünler Karışıklığı",
      pattern: "misconception",
      bridge: "40° ölçüsündeki bir açının tümler açısını bulurken, 90'dan mı yoksa 180'den mi çıkarılır?",
      rule: "Tümler açı sorulduğunda 90°'DEN, bütünler açı sorulduğunda 180°'DEN çıkarılır; bu iki işlemin karıştırılması en klasik açı hatasıdır.",
      why: [
        "Tümler kelimesi 90°'ye tamamlamayı, bütünler kelimesi 180°'ye tamamlamayı ifade eder.",
        "40°'nin tümleri 90−40=50° iken, bütünleri 180−40=140°'dir — bu iki sonuç birbirinden çok farklıdır.",
        "Yanlış referans (180 yerine 90, ya da tam tersi) kullanmak sonucu tamamen değiştirir.",
      ],
      diagram: ComplementSupplementTrapDiagram(),
      diagramCaption: "40°'nin tümleri: 90−40=50°. Bütünleri: 180−40=140°. İkisi farklıdır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Tümler ve bütünler aynı anlama gelir, ikisi de bir açıyı 'tamamlayan' açıdır, hangi sayıdan çıkarıldığı önemli değil.\"",
        whyWrong: "Tümler açı 90°'den, bütünler açı 180°'den hesaplanır. 40° için tümler 50°, bütünler ise 140°'dir — bu iki değer birbirinden tamamen farklıdır, karıştırılmamalıdır.",
      },
      example: {
        prompt: "65° ölçüsündeki bir açının hem tümler hem bütünler açısı kaçtır?",
        solutionLines: ["Tümler: 90−65=25°", "Bütünler: 180−65=115°"],
        answer: "Tümler 25°, bütünler 115°.",
      },
      miniConclusion: "Tümler 90'dan, bütünler 180'den çıkarılır. Şimdi iki doğru kesiştiğinde oluşan açılara bakalım.",
      miniChallenge: {
        question: "50° ölçüsündeki bir açının bütünler açısı kaçtır?",
        answer: "130° (180−50).",
      },
    },
    {
      step: 4,
      title: "Ters Açılar ve Komşu Açılar",
      pattern: "rule-first",
      bridge: "İki doğru bir noktada kesişince dört açı oluşur — bunlar arasındaki ilişki nedir?",
      rule: "İki doğru kesiştiğinde oluşan karşılıklı (TERS) açılar birbirine EŞİTTİR. Ortak kenarı paylaşan KOMŞU açılar ise bir doğru üzerinde olduklarından BÜTÜNLERDİR (toplam 180°).",
      why: [
        "İki doğrunun kesişmesi, biri diğerinin aynadaki yansıması gibi duran iki çift açı oluşturur; bu çiftler (ters açılar) eşittir.",
        "Yan yana duran (komşu) iki açı ise bir doğru parçası oluşturduğundan toplamları 180° olmak zorundadır.",
        "Bu iki ilişki (ters=eşit, komşu=bütünler), kesişen doğru sorularının temel aracıdır.",
      ],
      diagram: VerticalAdjacentAnglesDiagram(),
      diagramCaption: "Ters açılar (a-a, b-b) eşittir; komşu açılar (a-b) bütünlerdir (180°).",
      example: {
        prompt: "İki doğru kesişiyor; açılardan biri 70° ise ona ters olan açı kaç derecedir?",
        solutionLines: ["Ters açılar eşittir."],
        answer: "70°.",
      },
      miniConclusion: "Ters açılar eşit, komşu açılar bütünlerdir. Şimdi bu ilişkilerin paralel doğrularda nasıl genişlediğine bakalım.",
      miniChallenge: {
        question: "İki doğru kesişiyor, bir açı 110° ise komşu açısı kaç derecedir?",
        answer: "70° (180−110).",
      },
    },
    {
      step: 5,
      title: "Paralel Doğrular ve Kesen",
      pattern: "discovery",
      bridge: "İki paralel doğru bir kesenle kesilince kaç farklı açı ilişkisi oluşur dersin? F ve Z harflerini gözünde canlandırmayı dene.",
      rule: "Paralel iki doğru bir kesenle kesildiğinde: YÖNDEŞ açılar (F biçimi) EŞİTTİR, İÇ/DIŞ TERS açılar (Z biçimi) EŞİTTİR, İÇ YAN açılar (kesenin aynı tarafında, paralellerin arasında) BÜTÜNLERDİR (180°).",
      why: [
        "Yöndeş açılar, kesenin aynı tarafında ve her iki paralel doğruda AYNI konumda bulunur; bu yüzden eşittir.",
        "İç ters açılar, paralellerin arasında ve kesenin KARŞI taraflarında bulunur; Z şeklini andırdıkları için Z kuralı denir.",
        "İç yan açılar ise paralellerin arasında ve kesenin AYNI tarafında bulunur; bunlar bir doğru üzerindeymiş gibi davranarak bütünler olur.",
      ],
      diagram: ParallelLinesTransversalDiagram(),
      diagramCaption: "Yöndeş (F) eşit; iç ters (Z) eşit; iç yan bütünler (180°).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Paralel iki doğruyu kesen bir doğrultuda bir açı 65° ise, ona yöndeş olan açı kaç derecedir?",
        solutionLines: ["Yöndeş açılar eşittir."],
        answer: "65°.",
      },
      miniConclusion: "Yöndeş ve ters açılar eşit, iç yan açılar bütünlerdir. Şimdi bu üç ilişkinin hangisinin eşit hangisinin bütünler olduğuna netlik getirelim.",
      miniChallenge: {
        question: "Paralel iki doğruda bir iç ters açı 80° ise diğeri kaç derecedir?",
        answer: "80° (iç ters açılar eşittir).",
      },
    },
    {
      step: 6,
      title: "Yöndeş vs İç Yan Karışıklığı",
      pattern: "misconception",
      bridge: "Paralel doğrularda hangi açı çifti eşit, hangisi 180° yapıyordu? Bu ikisi sıkça karıştırılır.",
      rule: "Yöndeş açılar EŞİTTİR; iç yan açılar ise BÜTÜNLERDİR (180°). Bu iki farklı ilişkiyi karıştırıp ikisine de 'eşittir' ya da ikisine de '180°' dememek gerekir.",
      why: [
        "Yöndeş açılar, doğruların AYNI konumunda bulunduğundan, sanki biri diğerinin kopyası gibi eşittir.",
        "İç yan açılar ise paralellerin ARASINDA ve kesenin aynı tarafında bulunduğundan, bir doğru üzerindeymiş gibi 180° tamamlar.",
        "Bu iki farklı geometrik konum, iki farklı sayısal ilişkiye (eşitlik vs bütünlerlik) yol açar.",
      ],
      diagram: CorrespondingVsInteriorTrapDiagram(),
      diagramCaption: "Yöndeş (F) → eşit. İç yan → bütünler (180°). Konumları farklı olduğundan ilişkileri de farklıdır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Paralel doğrularda kesenin oluşturduğu tüm açı çiftleri birbirine eşittir, çünkü doğrular paralel.\"",
        whyWrong: "Yalnızca yöndeş ve iç/dış ters açı çiftleri eşittir. İç yan açılar (paralellerin arasında, kesenin aynı tarafında) EŞİT DEĞİL, BÜTÜNLERDİR (toplamı 180°).",
      },
      example: {
        prompt: "Paralel iki doğruda bir iç yan açı 120° ise diğer iç yan açı kaç derecedir?",
        solutionLines: ["İç yan açılar bütünlerdir: 180−120"],
        answer: "60°.",
      },
      miniConclusion: "Yöndeş/ters eşit, iç yan bütünlerdir. Şimdi paralel doğrular arasında kırık bir çizgi olduğunda kullanılan tekniğe bakalım.",
      miniChallenge: {
        question: "Paralel iki doğruda bir yöndeş açı 55° ise diğeri kaç derecedir?",
        answer: "55° (yöndeş açılar eşittir).",
      },
    },
    {
      step: 7,
      title: "Zigzag Kuralı",
      pattern: "worked-question",
      bridge: "Paralel iki doğru arasında düz bir kesen değil de kırık (zigzag) bir çizgi varsa, açılar nasıl hesaplanır?",
      rule: "Paralel doğrular arasındaki kırık çizgi sorularında, KIRILMA NOKTASINDAN paralellere bir yardımcı paralel çizilir; açılar bu yeni paralel üzerinden taşınır (zigzag kuralı: bir yöndeki açılar toplamı diğer yöndeki açılar toplamına eşittir).",
      why: [
        "Kırık bir çizgi doğrudan yöndeş/ters açı kuralına uymadığından, kırılma noktasından bir yardımcı paralel çizmek gerekir.",
        "Bu yardımcı paralel, kırık çizgiyi iki ayrı düz kesene böler ve her biri için bilinen açı kuralları uygulanabilir hâle gelir.",
        "Sonuç olarak, bir tarafa bakan açıların toplamı diğer tarafa bakan açıların toplamına eşit çıkar.",
      ],
      diagram: ZigzagRuleDiagram(),
      diagramCaption: "Kırılma noktasından yardımcı paralel çizilir; açılar bu paralel üzerinden taşınır.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Paralel iki doğru arasında kırık bir çizgide üstteki açı 30°, alttaki açı 40° ise kırılma noktasındaki açı kaç derecedir?",
        solutionLines: ["Yardımcı paralel çizilir", "30°+40° zigzag kuralıyla taşınır"],
        answer: "70° (30°+40°).",
      },
      miniConclusion: "Kırık çizgide kırılma noktasından paralel çizmek şarttır, doğrudan eşitleme yapılmaz. Son olarak açıortay ile kenarortayın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Zigzag kuralında kırılma noktasından ne çizilir?",
        answer: "Verilen paralellere bir yardımcı paralel doğru.",
      },
    },
    {
      step: 8,
      title: "Açıortay vs Kenarortay",
      pattern: "misconception",
      bridge: "Bir açıyı ikiye bölen ışın ile bir üçgende kenarı ikiye bölen doğru parçası aynı şey midir?",
      rule: "Açıortay bir AÇIYI iki eş parçaya böler. Kenarortay ise (üçgende) bir KENARI iki eş parçaya böler — bu ikisi FARKLI kavramlardır ve birbirinin yerine geçmez.",
      why: [
        "Açıortay, bir köşeden çıkan ve açının iç bölgesini iki eşit açıya ayıran bir ışındır.",
        "Kenarortay ise bir üçgende bir köşeden karşı kenarın ORTA NOKTASINA giden bir doğru parçasıdır.",
        "Açıortayın böldüğü şey açıdır (açı ölçüsü); kenarortayın böldüğü şey ise bir kenarın uzunluğudur — ikisi asla karıştırılmamalıdır.",
      ],
      diagram: AngleBisectorVsMedianDiagram(),
      diagramCaption: "Açıortay: açıyı iki eş parçaya böler. Kenarortay: kenarı iki eş parçaya böler.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Açıortay çizildiğinde karşı kenar da otomatik olarak iki eşit parçaya bölünür.\"",
        whyWrong: "Açıortay yalnızca AÇIYI iki eşit parçaya böler; karşı kenarı eşit parçalara bölmesi gerekmez (bu ancak özel durumlarda, örneğin ikizkenar üçgende, gerçekleşir). Kenarı eşit bölen doğru parçası kenarortaydır.",
      },
      example: {
        prompt: "Bir açının açıortayı çizildiğinde, oluşan iki açı arasındaki ilişki nedir?",
        solutionLines: ["Açıortay tanımı gereği"],
        answer: "İki açı birbirine eşittir.",
      },
      miniConclusion: "Açıortay açıyı, kenarortay kenarı böler — bu ayrım üçgenler konusunda da kritik olacak. Son olarak açı hesabının özel bir uygulaması olan saat problemine bakalım.",
      miniChallenge: {
        question: "Bir üçgende bir köşeden karşı kenarın orta noktasına çizilen doğru parçasının adı nedir?",
        answer: "Kenarortay.",
      },
    },
    {
      step: 9,
      title: "Saat Probleminde Açı",
      pattern: "worked-question",
      bridge: "Son olarak açı hesabının özel bir KPSS uygulamasına bakalım: saatin akrep ve yelkovanı arasındaki açı nasıl bulunur?",
      rule: "Yelkovan dakikada 6° döner (360°/60 dakika); akrep ise dakikada 0,5° döner (360°/720 dakika, çünkü 12 saatte bir tam tur atar). İki ibre arasındaki açı, hız FARKI kullanılarak hesaplanır.",
      why: [
        "Yelkovan 60 dakikada tam turu (360°) attığından, her dakika 360/60=6° hareket eder.",
        "Akrep ise 12 saatte (720 dakika) tam turu attığından, her dakika 360/720=0,5° hareket eder.",
        "İki ibrenin göreli hızı 6−0,5=5,5°/dakikadır; belirli bir dakikadaki açı bu hızla hesaplanır.",
      ],
      diagram: ClockAngleDiagram(),
      diagramCaption: "Yelkovan: 6°/dk. Akrep: 0,5°/dk. Aradaki açı, göreli hız (5,5°/dk) ile hesaplanır.",
      example: {
        prompt: "Saat tam 3:00'te akrep ile yelkovan arasındaki açı kaç derecedir?",
        solutionLines: ["Yelkovan 12'de, akrep 3'te", "Saat başına 30° (360°/12)"],
        answer: "90° (3 saat dilimi × 30°).",
      },
      miniConclusion: "Doğruda ve Açılar konusunu tamamladın! Açı türlerinden tümler-bütünlere, paralel doğrulardan zigzag kuralına ve saat probleminden açıortaya kadar tüm zinciri kurdun — bu araçlar artık üçgenler konusunun temelini oluşturuyor.",
      miniChallenge: {
        question: "Saat tam 6:00'da akrep ile yelkovan arasındaki açı kaç derecedir?",
        answer: "180° (6 saat dilimi × 30°, doğru açı).",
      },
    },
  ],
  finalSummary: [
    "Açı türleri: dar (0°–90°), dik (90°), geniş (90°–180°), doğru (180°), tam (360°).",
    "Tümler açılar toplamı 90°, bütünler açılar toplamı 180°'dir.",
    "Kesişen doğrularda ters açılar eşit, komşu açılar bütünlerdir.",
    "Paralel+kesende: yöndeş (F) eşit, iç/dış ters (Z) eşit, iç yan açılar bütünlerdir.",
    "Kırık çizgide (zigzag) kırılma noktasından yardımcı paralel çizilerek açı taşınır.",
    "Açıortay açıyı, kenarortay (üçgende) kenarı iki eş parçaya böler — farklı kavramlardır.",
    "Saatte yelkovan dakikada 6°, akrep dakikada 0,5° döner; aradaki açı hız farkıyla hesaplanır.",
  ],
};
