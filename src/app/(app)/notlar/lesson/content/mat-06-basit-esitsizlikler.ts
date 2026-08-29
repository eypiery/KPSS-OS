import {
  InequalityBasicDiagram,
  IntervalNotationDiagram,
  NegativeFlipDiagram,
  ProductRangeDiagram,
  ReciprocalFlipDiagram,
  SideBySideDiagram,
  SquareRangeDiagram,
} from "../diagrams/esitsizlikler-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-06-basit-esitsizlikler.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → misconception(2) → worked-question(3) →
 * discovery(4) → misconception(5) → rule-first(6) → worked-question(7)
 * — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat06BasitEsitsizliklerLesson: LessonContent = {
  hero: {
    title: "Basit Eşitsizlikler",
    oneLiner:
      "Denklem çözme kurallarının tek kritik farkla uygulanması: negatifle çarpma-bölme eşitsizliğin yönünü değiştirir. Geri kalan her şey bu tek istisna etrafında döner.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Eşitsizlik ve Temel Yön Kuralı",
      pattern: "rule-first",
      rule: "Eşitsizliğin iki tarafına aynı sayı eklenir/çıkarılırsa yön DEĞİŞMEZ.",
      why: [
        "Eşitsizlik, iki değer arasındaki sıra ilişkisini gösterir (<, >, ≤, ≥).",
        "Her iki tarafa aynı miktarı eklemek/çıkarmak, aralarındaki farkı değiştirmez.",
        "Fark değişmediği için sıra da (yön) korunur.",
      ],
      diagram: InequalityBasicDiagram(),
      diagramCaption: "x>3 — boş daire ucun dahil olmadığını gösterir.",
      example: {
        prompt: "x > 3 eşitsizliğinin iki tarafına 5 eklenirse ne olur?",
        solutionLines: ["x+5 > 3+5"],
        answer: "x+5 > 8 (yön değişmedi).",
      },
      miniConclusion: "Toplama/çıkarma yönü korur. Peki çarpma ve bölmede durum aynı mı?",
      miniChallenge: {
        question: "x < 7 eşitsizliğinin iki tarafından 2 çıkarılırsa yön değişir mi?",
        answer: "Hayır, değişmez (x−2 < 5).",
      },
    },
    {
      step: 2,
      title: "Çarpma ve Bölmede Yön Değişimi",
      pattern: "misconception",
      bridge: "Toplama-çıkarmada yön korunuyordu — çarpma-bölmede de aynı mı sanıyorsun?",
      rule: "Pozitif sayıyla çarpma/bölme yönü KORUR. NEGATİF sayıyla çarpma/bölme yönü DEĞİŞTİRİR.",
      why: [
        "Pozitif bir sayı büyüklük sırasını bozmaz — her iki taraf aynı yönde ölçeklenir.",
        "Negatif bir sayı çarpıldığında büyük değer küçük, küçük değer büyük olur.",
        "Bu yüzden negatifle çarpımda/bölümde eşitsizlik işareti çevrilmelidir.",
      ],
      diagram: NegativeFlipDiagram(),
      diagramCaption: "x>3 iken −1 ile çarpılınca −x<−3 olur — yön döner.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"x > 3 ise her iki tarafı −1 ile çarparsam −x > −3 olur, çünkü işlemi uyguladım.\"",
        whyWrong: "Negatif sayıyla çarpım/bölümde eşitsizliğin YÖNÜ değişir. Doğrusu −x < −3'tür — işareti çevirmeyi unutmak en klasik hatadır.",
      },
      example: {
        prompt: "x ≥ 4 eşitsizliğinin iki tarafı −2 ile çarpılırsa ne olur?",
        solutionLines: ["Negatifle çarpım → yön döner"],
        answer: "−2x ≤ −8.",
      },
      warning: {
        color: "red",
        text: "İki tarafı x ile çarpmak/bölmek, x'in işareti bilinmiyorsa YAPILMAZ — KPSS bu hatayı özellikle kurgular.",
      },
      miniConclusion: "Pozitifle çarpım/bölüm yönü korur, negatifle değiştirir. Şimdi iki eşitsizliği birleştirmeyi öğrenelim.",
      miniChallenge: {
        question: "x < 5 eşitsizliğinin iki tarafı −1 ile çarpılırsa ne olur?",
        answer: "−x > −5 (yön döner).",
      },
    },
    {
      step: 3,
      title: "Taraf Tarafa Toplama ve Çıkarma",
      pattern: "worked-question",
      bridge: "Tek bir eşitsizlikle işlem yapmayı öğrendik — şimdi iki eşitsizliği birleştirelim.",
      rule: "Aynı yönlü eşitsizlikler taraf tarafa TOPLANABİLİR. Taraf tarafa ÇIKARILAMAZ — çıkarma gerekiyorsa ikinci eşitsizlik −1 ile çarpılıp yönü çevrilir, sonra toplanır.",
      why: [
        "Toplama, her iki tarafın büyüklük sırasını koruyarak birleştirir — bu güvenlidir.",
        "Çıkarma ise gizli bir '−1 ile çarpma' içerir; bu yüzden doğrudan yapılırsa yön hatası oluşur.",
        "Doğru yol: y'nin eşitsizliğini önce −1 ile çarpıp yönünü çevirmek, sonra x'inkiyle toplamak.",
      ],
      diagram: SideBySideDiagram(),
      diagramCaption: "Toplama serbesttir; çıkarma için önce −1 ile çarpıp yön çevrilir.",
      example: {
        prompt: "2 < x < 5 ve 1 < y < 3 ise x − y hangi aralıktadır?",
        solutionLines: ["Önce y'yi çevir: −3 < −y < −1", "Şimdi topla: 2+(−3) < x+(−y) < 5+(−1)"],
        answer: "−1 < x−y < 4.",
      },
      miniConclusion: "Toplama serbest, çıkarma önce çevrilmeli. Şimdi iki eşitsizliği çarparsak ne olacağına bakalım.",
      miniChallenge: {
        question: "1 < x < 4 ve 2 < y < 6 ise x + y hangi aralıktadır?",
        answer: "3 < x+y < 10.",
      },
    },
    {
      step: 4,
      title: "Çarpım Aralığı",
      pattern: "discovery",
      bridge: "x∈(−2,3) ve y∈(1,4) ise x·y hangi aralıkta olur dersin? Dört uç değeri çarpmayı dene.",
      rule: "Çarpım aralığı bulmak için uç değerlerin DÖRT çarpımı da hesaplanır; en küçüğü alt sınır, en büyüğü üst sınır olur.",
      why: [
        "İşaretler karışık olduğunda (negatif×pozitif) hangi çarpımın en küçük/en büyük olacağı önceden belli değildir.",
        "Bu yüzden tüm uç kombinasyonları (−2×1, −2×4, 3×1, 3×4) denenir.",
        "En küçük ve en büyük değerler aralığın sınırlarını verir.",
      ],
      diagram: ProductRangeDiagram(),
      diagramCaption: "Dört uç çarpımından en küçüğü (−8) ve en büyüğü (12) sınır olur.",
      example: {
        prompt: "x∈(−2,3), y∈(1,4) ise x·y hangi aralıktadır?",
        solutionLines: ["Dört çarpım: −2, −8, 3, 12", "En küçük −8, en büyük 12"],
        answer: "x·y ∈ (−8, 12).",
      },
      miniConclusion: "Çarpım aralığında dört uç denenir. Şimdi özel bir çarpım durumuna, kareye bakalım.",
      miniChallenge: {
        question: "x∈(1,2), y∈(3,5) ise x·y'nin en büyük değeri kaçtır?",
        answer: "10 (2×5).",
      },
    },
    {
      step: 5,
      title: "Kare Alma ve 0 Sınırı",
      pattern: "misconception",
      bridge: "Kare almak da bir çeşit çarpımdır (x×x) — ama özel bir tuzak barındırır.",
      rule: "Bir aralık 0'ı içeriyorsa, o aralıktaki sayıların KARESİ için alt sınır 0'DIR (uçların karesi değil).",
      why: [
        "x=0 aralığın içindeyse, x²=0 da mutlaka aralığın içindedir.",
        "0'dan küçük bir kare sayı olamaz, bu yüzden alt sınır her zaman 0'dır.",
        "Üst sınır ise uçların karelerinin BÜYÜĞÜdür.",
      ],
      diagram: SquareRangeDiagram(),
      diagramCaption: "x∈(−2,3) 0'ı içerdiğinden x²∈[0,9) olur — (−2)²=4 alt sınır DEĞİLDİR.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"x∈(−2,3) ise x²∈(4,9) olur, çünkü uçların karesini aldım.\"",
        whyWrong: "Aralık 0'ı içerdiği için x=0 da mümkündür ve x²=0 olur. Alt sınır 4 DEĞİL, 0'dır: x²∈[0,9).",
      },
      example: {
        prompt: "x∈(−1,2) ise x² hangi aralıktadır?",
        solutionLines: ["Aralık 0'ı içeriyor → alt sınır 0", "Uçların kareleri: 1 ve 4, büyüğü 4"],
        answer: "x² ∈ [0, 4).",
      },
      miniConclusion: "0 içeren aralıkta kare alt sınırı her zaman 0'dır. Şimdi aralık gösterimini ve tam sayı saymayı öğrenelim.",
      miniChallenge: {
        question: "x∈(2,5) (0 içermiyor) ise x²'nin alt sınırı kaçtır?",
        answer: "4 (2²) — burada 0 yoktur, alt sınır uçtan gelir.",
      },
    },
    {
      step: 6,
      title: "Aralık Gösterimi ve Tam Sayı Sayma",
      pattern: "rule-first",
      bridge: "Sınırların hangi işaretle (parantez/köşeli) gösterildiğine ve içindeki tam sayıları saymaya bakalım.",
      rule: "(a,b) uçları HARİÇ tutar, [a,b] uçları DAHİL eder. a<x<b aralığında (uçlar tam sayıyken) tam sayı adedi b−a−1'dir.",
      why: [
        "Parantez açık uç, köşeli parantez kapalı (dahil) uç anlamına gelir.",
        "Uçlar hariçse, aradaki tam sayılar yalnızca a+1'den b−1'e kadardır.",
        "Bu tam sayıların sayısı (b−1)−(a+1)+1 = b−a−1'dir.",
      ],
      diagram: IntervalNotationDiagram(),
      diagramCaption: "3<x<10 aralığında 4'ten 9'a kadar 6 tam sayı vardır (10−3−1).",
      badges: ["kpss-sik"],
      example: {
        prompt: "3 < x < 10 eşitsizliğini sağlayan kaç tam sayı vardır?",
        solutionLines: ["b−a−1 = 10−3−1"],
        answer: "6 tam sayı (4,5,6,7,8,9).",
      },
      miniConclusion: "(a,b)=uçlar hariç, [a,b]=uçlar dahil; tam sayı sayısı=b−a−1. Son olarak ters çevirmeye bakalım.",
      miniChallenge: {
        question: "5 ≤ x ≤ 8 aralığında kaç tam sayı vardır (uçlar dahil)?",
        answer: "4 (5,6,7,8).",
      },
    },
    {
      step: 7,
      title: "Ters Çevirmede Yön Dönüşü",
      pattern: "worked-question",
      bridge: "Son olarak, bir eşitsizlikte tersini (1/x) alırsak ne olacağına bakalım.",
      rule: "Pozitif sayılarda: 0 < x < y ise 1/x > 1/y'dir — ters alma yönü DÖNDÜRÜR.",
      why: [
        "x küçüldükçe, 1/x büyür (küçük bir sayının tersi büyüktür).",
        "x, y'den küçükse, 1/x, 1/y'den büyük olmalıdır.",
        "Bu yüzden ters almak, pozitif sayılarda eşitsizliğin yönünü çevirir.",
      ],
      diagram: ReciprocalFlipDiagram(),
      diagramCaption: "0<x<y iken 1/x>1/y — örn. 2<4 iken 1/2>1/4.",
      example: {
        prompt: "0 < x < 5 ise 1/x için ne söylenebilir?",
        solutionLines: ["x küçüldükçe 1/x büyür", "x, 5'ten küçük olduğu için 1/x, 1/5'ten büyüktür"],
        answer: "1/x > 1/5.",
      },
      miniConclusion: "Basit Eşitsizlikler konusunu tamamladın! Artık yön kurallarını, taraf tarafa işlemleri ve aralık sorularını çözebilirsin.",
      miniChallenge: {
        question: "0 < x < 10 ise 1/x, 1/10'dan büyük müdür küçük müdür?",
        answer: "Büyüktür (ters alma yönü döndürür).",
      },
    },
  ],
  finalSummary: [
    "Toplama/çıkarma yönü korur. Pozitifle çarpma/bölme korur; negatifle DEĞİŞTİRİR.",
    "Taraf tarafa toplama serbest; çıkarma yasak (önce −1 ile çevrilir).",
    "Çarpım aralığı: dört uç çarpım denenir, en küçük/en büyük seçilir.",
    "0 içeren aralıkta kare alt sınırı 0'dır (uçların karesi DEĞİL).",
    "(a,b)=uçlar hariç, [a,b]=uçlar dahil. Tam sayı sayısı=b−a−1.",
    "Pozitifte ters alma yön döndürür: 0<x<y → 1/x>1/y.",
  ],
};
