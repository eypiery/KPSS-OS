import {
  AcuteIcon,
  AngleSideComparisonDiagram,
  AngleSumProofDiagram,
  AreaHalfRectangleDiagram,
  EquilateralIcon,
  ExteriorAngleDiagram,
  IsoscelesIcon,
  MedianDiagram,
  ObtuseIcon,
  PythagoreanSquaresDiagram,
  RightAngleIcon,
  ScaleneIcon,
  SimilarityAreaScalingDiagram,
  SpecialTrianglesDiagram,
  TriangleBasicDiagram,
  TriangleInequalityDiagram,
} from "../diagrams/triangle-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-20-ucgenler.md'den elle türetildi (bilgi kaybı yok — kaynağın Ham
 * Not/Çalışma Notu/Konu Özeti/Karıştırılan Bilgiler/Dikkat Edilecek
 * Noktalar bölümlerindeki HER olgu aşağıdaki zincirin bir halkasına
 * yerleştirildi).
 *
 * PATTERN SIRASI (bilinçli, aynı pattern art arda 2'den fazla kullanılmaz):
 * rule-first(1) → discovery(2) → misconception(3) → worked-question(4) →
 * rule-first(5) → discovery(6) → rule-first(7) → misconception(8) →
 * worked-question(9) → misconception(10) → rule-first(11)
 */
export const mat20UcgenlerLesson: LessonContent = {
  hero: {
    title: "Üçgenler",
    oneLiner:
      "Bu sayfa üçgeni sıfırdan, adım adım öğretir: her yeni kural bir öncekinden doğar. Sonunda üçgenler konusunu bir bütün olarak kavramış olacaksın.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Üçgenin Temel Elemanları",
      pattern: "rule-first",
      rule:
        "Bir üçgenin 3 köşesi ve 3 kenarı vardır. Köşeler büyük harfle (A, B, C), her köşenin TAM KARŞISINDAKİ kenar ise o köşenin küçük harfiyle gösterilir (a, b, c).",
      why: [
        "Bu bir isimlendirme anlaşmasıdır, kural değil.",
        "Ama önemlidir — bundan sonraki HER kural bu harflerle yazılacak.",
      ],
      diagram: TriangleBasicDiagram(),
      diagramCaption: "A köşesinin karşısında a kenarı, B'nin karşısında b, C'nin karşısında c vardır.",
      example: {
        prompt: "Üçgende b kenarı hangi köşenin tam karşısındadır?",
        solutionLines: ["İsimlendirme kuralı: küçük harf, aynı büyük harfli köşenin karşısındadır."],
        answer: "Cevap: B köşesinin karşısında.",
      },
      miniConclusion: "Köşe = büyük harf, karşı kenar = aynı harfin küçüğü. Şimdi köşelerdeki açılara bakalım.",
      miniChallenge: {
        question: "C köşesinin karşısındaki kenar hangi harfle gösterilir?",
        answer: "c (küçük harf).",
      },
    },
    {
      step: 2,
      title: "İç Açılar Toplamı (180°)",
      pattern: "discovery",
      bridge: "Az önce köşeleri (A, B, C) tanıdık — şimdi o köşelerdeki açılara (α, β, γ) bakalım.",
      rule: "Bir üçgenin üç iç açısının toplamı HER ZAMAN 180°'dir: α + β + γ = 180°.",
      why: [
        "Üçgenin üç köşesini kopar, yan yana diz.",
        "Üç açı birleşince tam bir DÜZ ÇİZGİ oluşturur.",
        "Düz çizgi 180° olduğuna göre, toplam her zaman 180°'dir.",
      ],
      diagram: AngleSumProofDiagram(),
      diagramCaption: "Üç köşe kopyalanıp yan yana dizilince düz bir çizgi (180°) oluşur.",
      badges: ["temel-kural"],
      example: {
        prompt: "İki açısı 70° ve 60° olan üçgende üçüncü açı kaçtır?",
        solutionLines: ["α + β + γ = 180°", "70° + 60° + γ = 180°"],
        answer: "Cevap: γ = 50°.",
      },
      miniConclusion: "α+β+γ=180° — üçgenlerin en temel kuralı. Bundan sonraki her şey bu kuraldan doğacak.",
      miniChallenge: {
        question: "Bir üçgende iki açı 90° ve 45°'dir. Üçüncü açı kaçtır?",
        answer: "45° (180−90−45).",
      },
    },
    {
      step: 3,
      title: "Dış Açı Kuralı",
      pattern: "misconception",
      bridge: "180° kuralını bilerek, şimdi üçgenin DIŞINA, bir kenarı uzattığımızda oluşan açıya bakalım.",
      rule: "Bir dış açı, kendisine KOMŞU OLMAYAN diğer iki iç açının toplamına eşittir.",
      why: [
        "Dış açı + komşu iç açı → bir doğru oluşturur (toplamları 180°).",
        "Kural 2'den: üç iç açının toplamı da 180°.",
        "Aynı 180°'den aynı açıyı çıkarınca → dış açı = uzak iki iç açı.",
      ],
      diagram: ExteriorAngleDiagram(),
      diagramCaption: "Dış açı, kendisine uzak olan α ve β açılarının toplamı kadardır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer:
          "\"İç açılar 50°, 70°, 60°. C'deki dış açı, en yakınındaki iç açı olan 60° olmalı.\"",
        whyWrong:
          "Dış açı, kendisine KOMŞU olan iç açının kendisi değildir — onunla birlikte 180° tamamlar. Dış açının değeri, ona UZAK olan iki iç açının (50°+70°=120°) toplamıdır.",
      },
      example: {
        prompt: "İç açılardan ikisi 50° ve 70° ise, bunlara komşu olmayan dış açı kaçtır?",
        solutionLines: ["Dış açı = uzak iki iç açının toplamı", "= 50° + 70°"],
        answer: "Cevap: 120°.",
      },
      miniConclusion: "Dış açı = uzak iki iç açının toplamı. Şimdi açı ile kenar arasındaki ilişkiye geçelim.",
      miniChallenge: {
        question: "İç açılar 80° ve 60° ise, bunlara uzak dış açı kaçtır?",
        answer: "140° (80+60).",
      },
    },
    {
      step: 4,
      title: "Büyük Açı ↔ Büyük Kenar",
      pattern: "worked-question",
      bridge: "Açıları öğrendik — peki büyük bir açı, karşısındaki kenarı nasıl etkiler?",
      rule: "Bir üçgende, açısı büyük olan köşenin karşısındaki kenar da büyüktür (ve tam tersi).",
      why: [
        "Bir açı ne kadar 'geniş açılırsa', karşısındaki kenar o açıyı kapatmak için o kadar uzamalıdır.",
        "En küçük açının karşısı → en kısa kenar. En büyük açının karşısı → en uzun kenar.",
      ],
      diagram: AngleSideComparisonDiagram(),
      diagramCaption: "Küçük açının karşısı kısa kenar, büyük açının karşısı uzun kenardır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir üçgenin açıları 40°, 60°, 80°. En uzun kenar hangi açının karşısındadır?",
        solutionLines: ["En büyük açı 80°'dir."],
        answer: "Cevap: En uzun kenar, 80°'nin karşısındadır.",
      },
      miniConclusion:
        "Büyük açı ⟷ büyük kenar. Bu kural, birazdan öğreneceğin üçgen eşitsizliğinin ve ikizkenar üçgenin temelidir.",
      miniChallenge: {
        question: "Bir üçgende en küçük açı 30° ise, en kısa kenar hangi açının karşısındadır?",
        answer: "30°'nin karşısındaki kenar.",
      },
    },
    {
      step: 5,
      title: "Üçgen Eşitsizliği",
      pattern: "rule-first",
      bridge: "Kenarlar birbirini nasıl sınırlar? Üç çubukla üçgen kurmayı deneyelim.",
      rule:
        "Bir kenar, diğer iki kenarın farkının mutlak değerinden BÜYÜK, toplamından KÜÇÜK olmalıdır: |b−c| < a < b+c.",
      why: [
        "Üçüncü kenar çok KISA olursa uçlar birleşemez (açık kalır).",
        "Çok UZUN olursa yine birleşemez (üst üste biner).",
        "Bu ikisi arasındaki bir uzunlukta uçlar tam birleşir ve üçgen oluşur.",
      ],
      diagram: TriangleInequalityDiagram(),
      diagramCaption: "Üçüncü kenar çok kısa ya da çok uzun olursa üçgen kapanmaz.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Kenarları 5 ve 8 olan bir üçgende üçüncü kenar (x) kaç FARKLI TAM SAYI değer alabilir?",
        solutionLines: ["|8−5| < x < 8+5", "3 < x < 13 → x = 4, 5, ..., 12"],
        answer: "Cevap: 9 farklı tam sayı değeri.",
      },
      warning: {
        color: "purple",
        text: "Tam sayı sayısı, AÇIK aralıktaki (uçlar HARİÇ) tam sayılar sayılarak bulunur.",
      },
      miniConclusion:
        "|b−c| < a < b+c. Artık kenar-açı ilişkilerini biliyoruz — sırada üçgenleri sınıflandırmak var.",
      miniChallenge: {
        question: "Kenarları 4 ve 10 olan üçgende üçüncü kenar x için hangi aralık geçerlidir?",
        answer: "6 < x < 14.",
      },
    },
    {
      step: 6,
      title: "Üçgen Türleri",
      pattern: "discovery",
      bridge: "Şimdi öğrendiğimiz kenar ve açı kurallarını kullanarak üçgenleri sınıflandıralım.",
      rule: "Üçgenler KENARLARINA göre (eşkenar / ikizkenar / çeşitkenar) ve AÇILARINA göre (dar / dik / geniş) sınıflandırılır.",
      why: [
        "Eşkenarda üç kenar eşitse, Kural 4'ten üç açı da eşit olmalı.",
        "Toplamları 180° (Kural 2) → her açı 180°/3 = 60°.",
        "İkizkenarda iki kenar eşitse, karşılarındaki iki açı da eşittir (taban açıları).",
      ],
      diagram: TriangleBasicDiagram(),
      diagramCaption: "Aynı harf sistemi burada da geçerli — sınıflandırma bu isimlere dayanır.",
      classificationGrid: [
        {
          groupTitle: "Kenarlarına Göre",
          cards: [
            { title: "Eşkenar", description: "3 kenar eşit → tüm açılar 60°.", diagram: EquilateralIcon() },
            { title: "İkizkenar", description: "2 kenar eşit → taban açıları eşit.", diagram: IsoscelesIcon() },
            { title: "Çeşitkenar", description: "Tüm kenarlar farklı.", diagram: ScaleneIcon() },
          ],
        },
        {
          groupTitle: "Açılarına Göre",
          cards: [
            { title: "Dar Açılı", description: "Tüm açılar 90°'den küçük.", diagram: AcuteIcon() },
            { title: "Dik Açılı", description: "Bir açı tam 90°.", diagram: RightAngleIcon() },
            { title: "Geniş Açılı", description: "Bir açı 90°'den büyük.", diagram: ObtuseIcon() },
          ],
        },
      ],
      example: {
        prompt: "Bir ikizkenar üçgende tepe açısı 40° ise taban açıları kaçar derecedir?",
        solutionLines: ["Taban açıları eşit: 2×taban + 40° = 180°", "taban = (180°−40°)/2"],
        answer: "Cevap: 70°.",
      },
      miniConclusion:
        "Eşkenar → tüm açılar 60°. İkizkenar → taban açıları eşit. Dik üçgende bir açı tam 90°'dir — sıradaki konumuz bu özel üçgen.",
      miniChallenge: {
        question: "Üç açısı da 60° olan bir üçgen, kenarlarına göre hangi türdendir?",
        answer: "Eşkenar üçgen.",
      },
    },
    {
      step: 7,
      title: "Dik Üçgen ve Pisagor Teoremi",
      pattern: "rule-first",
      bridge: "Az önce tanıdığımız DİK üçgende çok özel bir kenar ilişkisi vardır.",
      rule:
        "Dik üçgende, dik açının karşısındaki en uzun kenara HİPOTENÜS denir ve a² + b² = c² (Pisagor Teoremi) geçerlidir.",
      why: [
        "Her kenar üzerine bir kare çizilirse...",
        "İki dik kenarın karelerinin (a² ve b²) alanları toplanır...",
        "...ve bu toplam, hipotenüsün karesinin (c²) alanına tam eşit çıkar.",
      ],
      diagram: PythagoreanSquaresDiagram(),
      diagramCaption: "a² + b² alanı, c² alanına eşittir.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Dik üçgende a=3, b=4 ise hipotenüs c kaçtır?",
        solutionLines: ["c² = a² + b²", "c² = 3² + 4² = 9 + 16 = 25"],
        answer: "Cevap: c = √25 = 5.",
      },
      warning: {
        color: "purple",
        text: "6-8-10 da bir Pisagor üçlüsüdür (3-4-5'in 2 katı). Diğer sık üçlüler: 5-12-13, 8-15-17.",
      },
      miniConclusion: "a²+b²=c². Şimdi bu formülü iki özel açı durumuna uygulayalım.",
      miniChallenge: {
        question: "a=6, b=8 ise hipotenüs c kaçtır?",
        answer: "10 (6-8-10, 3-4-5'in 2 katı).",
      },
    },
    {
      step: 8,
      title: "Özel Dik Üçgenler (30-60-90 ve 45-45-90)",
      pattern: "misconception",
      bridge: "Pisagor'u, iki sık çıkan özel açı durumuna uygulayalım.",
      rule:
        "45-45-90 üçgeninde iki dik kenar eşittir (x, x), hipotenüs x√2'dir. 30-60-90 üçgeninde kenarlar x, x√3, 2x'tir (30° karşısı en kısa kenar, hipotenüsün yarısı).",
      why: [
        "45-45-90 aslında bir İKİZKENAR dik üçgendir (Kural 6: eşit açı → eşit kenar).",
        "Pisagor'u x ve x için uygularsak: x²+x²=hipotenüs² → hipotenüs=x√2.",
        "30-60-90'da ise Kural 4'ten (küçük açı-küçük kenar): en kısa kenar en küçük açının (30°) karşısındadır.",
      ],
      diagram: SpecialTrianglesDiagram(),
      diagramCaption: "30-60-90: x, x√3, 2x · 45-45-90: x, x, x√2.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer:
          "\"30-60-90 üçgeninde en kısa kenar, 60°'nin karşısındaki kenardır — çünkü 60° 90°'ye daha yakın değil.\"",
        whyWrong:
          "En kısa kenar her zaman EN KÜÇÜK açının (30°) karşısındadır, açının 90°'ye 'yakınlığıyla' ilgisi yoktur. Küçük açı → küçük kenar kuralı (Kural 4) burada da geçerlidir.",
      },
      example: {
        prompt: "45-45-90 üçgeninde dik kenar 5 ise hipotenüs kaçtır?",
        solutionLines: ["hipotenüs = x√2, x=5"],
        answer: "Cevap: 5√2.",
      },
      miniConclusion: "45-45-90 → x,x,x√2 · 30-60-90 → x,x√3,2x. Şimdi üçgenin kapladığı alanı hesaplayalım.",
      miniChallenge: {
        question: "30-60-90 üçgeninde hipotenüs 10 ise en kısa kenar kaçtır?",
        answer: "5 (hipotenüsün yarısı).",
      },
    },
    {
      step: 9,
      title: "Alan",
      pattern: "worked-question",
      bridge: "Şimdi üçgenin kapladığı yüzeyi, yani alanını hesaplayalım.",
      rule: "Üçgenin alanı = (taban × yükseklik) / 2.",
      why: [
        "Bir dikdörtgeni köşegeniyle ikiye kesersen, iki eşit üçgen elde edersin.",
        "Yani her üçgen, aynı taban ve yükseklikteki dikdörtgenin TAM YARISIDIR.",
      ],
      diagram: AreaHalfRectangleDiagram(),
      diagramCaption: "Üçgen, aynı taban-yükseklikteki dikdörtgenin tam yarısıdır.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Kenarı a olan eşkenar üçgende alan neden a²√3/4'tür?",
        solutionLines: [
          "Yüksekliği Pisagor'la bul: h² + (a/2)² = a² → h = a√3/2",
          "Alan = taban×yükseklik/2 = a × (a√3/2) / 2",
        ],
        answer: "Cevap: a²√3/4 (Pisagor'dan türetildi).",
      },
      warning: {
        color: "purple",
        text: "Dik üçgende iki dik kenar zaten taban ve yükseklik olduğundan, alan = dik kenarların çarpımı / 2 olur. Ama yükseklik daima SEÇİLEN tabana ait olmalıdır.",
      },
      miniConclusion: "Alan = taban×yükseklik/2; eşkenarda a²√3/4'e sadeleşir. Son olarak benzer üçgenlere bakalım.",
      miniChallenge: {
        question: "Taban 10, yükseklik 6 olan üçgenin alanı kaçtır?",
        answer: "30 (10×6/2).",
      },
    },
    {
      step: 10,
      title: "Benzerlik",
      pattern: "misconception",
      bridge: "Az önce alan formülünü öğrendik — şimdi aynı şekle sahip ama farklı büyüklükteki üçgenlere bakalım.",
      rule: "İki açısı eşit (AA) olan iki üçgen BENZERDİR: kenarları k oranıyla, ALANLARI ise k² oranıyla büyür.",
      why: [
        "Benzer üçgende hem taban hem yükseklik k katına çıkar.",
        "Kural 9'daki alan formülü taban×yükseklik/2 olduğundan...",
        "...iki boyut da k kat büyüyünce alan k×k = k² kat büyür.",
      ],
      diagram: SimilarityAreaScalingDiagram(),
      diagramCaption: "Taban ve yükseklik k kat büyürse, alan k² kat büyür.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Benzerlik oranı k=3 ise, alan da 3 katına çıkar.\"",
        whyWrong:
          "Alan, ikisi de k kat büyüyen taban VE yükseklikten oluşur (taban×yükseklik/2) — bu yüzden alan k değil, k² kat büyür.",
      },
      example: {
        prompt: "Benzerlik oranı k=3 olan iki üçgenden küçüğünün alanı 4 cm² ise büyüğünün alanı kaçtır?",
        solutionLines: ["Alan oranı = k² = 3² = 9", "4 × 9"],
        answer: "Cevap: 36 cm².",
      },
      warning: {
        color: "red",
        text: "Kenarların hangi açıya karşılık geldiği yanlış eşleşirse benzerlik oranı da ters kurulur.",
      },
      miniConclusion: "Benzerlikte kenar k, alan k² oranlıdır. Son olarak üçgenin özel bir doğrusuna bakalım.",
      miniChallenge: {
        question: "Benzerlik oranı k=2 olan üçgenlerde küçüğün alanı 5 ise büyüğünün alanı kaçtır?",
        answer: "20 (5×2²).",
      },
    },
    {
      step: 11,
      title: "Kenarortay ve Ağırlık Merkezi",
      pattern: "rule-first",
      bridge: "Üçgeni öğrendiğimiz son parça: köşelerden çizilen özel bir doğru.",
      rule:
        "Kenarortay, bir köşeyi karşı kenarın TAM ORTASINA birleştiren doğrudur. Üç kenarortay, ağırlık merkezinde köşeden başlayarak 2:1 oranında kesişir.",
      why: [
        "Açıortay açıyı ikiye böler.",
        "Yükseklik dik iner.",
        "Kenarortay ise kenarı tam ortalar — üçü farklı doğrulardır, karıştırılmamalıdır.",
      ],
      diagram: MedianDiagram(),
      diagramCaption: "Ağırlık merkezi (G), kenarortayı köşeden başlayarak 2:1 oranında böler.",
      example: {
        prompt: "Kenarortayın ağırlık merkezinden orta noktaya (M) uzaklığı 4 cm ise köşeye olan uzaklığı kaçtır?",
        solutionLines: ["Köşe:orta nokta oranı = 2:1", "4 × 2"],
        answer: "Cevap: 8 cm.",
      },
      miniConclusion: "Kenarortay kenarı ortalar; açıortay ve yükseklikle karıştırma. Üçgenler konusunu tamamladın!",
      miniChallenge: {
        question: "Kenarortayın köşeden ağırlık merkezine (G) uzaklığı 6 cm ise, G'den orta noktaya uzaklığı kaçtır?",
        answer: "3 cm (2:1 oranı).",
      },
    },
  ],
  finalSummary: [
    "α+β+γ=180° → dış açı = uzak iki iç açının toplamı.",
    "Büyük açı ↔ büyük kenar → üçgen eşitsizliği |b−c|<a<b+c.",
    "Eşkenar = tüm açılar 60° · İkizkenar = taban açıları eşit.",
    "Pisagor a²+b²=c² → 30-60-90 (x,x√3,2x) ve 45-45-90 (x,x,x√2).",
    "Alan = taban×yükseklik/2 → eşkenarda a²√3/4.",
    "Benzerlik: kenar oranı k, alan oranı k². Kenarortay ağırlık merkezinde 2:1.",
  ],
};
