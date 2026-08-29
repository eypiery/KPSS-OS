import {
  CompositeDivisorDiagram,
  ConsecutiveProductDiagram,
  DigitSumRuleDiagram,
  DivisionAlgorithmDiagram,
  ElevenRuleDiagram,
  LastDigitRulesDiagram,
  LastDigitsCompareDiagram,
  RemainderBoundDiagram,
  SixRuleDiagram,
} from "../diagrams/bolme-bolunebilme-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-03-bolme-bolunebilme.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → worked-question(2) → discovery(3) →
 * misconception(4) → rule-first(5) → discovery(6) → worked-question(7) →
 * misconception(8) → rule-first(9) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat03BolmeBolunebilmeLesson: LessonContent = {
  hero: {
    title: "Bölme ve Bölünebilme",
    oneLiner:
      "KPSS'de iki soru ailesiyle karşına çıkar: kalan bulma soruları ve bölünebilme kuralı soruları. İkisi de tek bir eşitlikten ve birkaç kısa kuraldan doğar.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Bölme Algoritması",
      pattern: "rule-first",
      rule: "Bölünen = Bölen × Bölüm + Kalan (A = B×b + k), ve kalan HER ZAMAN bölenden küçüktür: 0 ≤ k < B.",
      why: [
        "Bir sayıyı gruplara ayırdığında tam gruplar bölümü verir.",
        "Artakalan kısım kalan olur.",
        "Kalan bölenden büyük veya eşit olsaydı, bir grup daha çıkarılabilirdi — bu yüzden kalan < bölendir.",
      ],
      diagram: DivisionAlgorithmDiagram(),
      diagramCaption: "3 tam grup (bölüm) + kalan k — A = B×b + k.",
      badges: ["temel-kural"],
      example: {
        prompt: "23 sayısı 5'e bölünürse bölüm ve kalan nedir?",
        solutionLines: ["23 = 5×4 + 3"],
        answer: "Bölüm 4, kalan 3.",
      },
      miniConclusion: "A=B×b+k, kalan<bölen. Bu tek koşul, birçok soruyu tek başına çözer.",
      miniChallenge: {
        question: "0 sayısı 7'ye bölünürse bölüm ve kalan nedir?",
        answer: "Bölüm 0, kalan 0 (0/n=0, n≠0).",
      },
    },
    {
      step: 2,
      title: "Kalanın Sınırı",
      pattern: "worked-question",
      bridge: "Az önce öğrendiğimiz 'kalan < bölen' kuralını doğrudan bir soruya uygulayalım.",
      rule: "Bir sayı B'ye bölündüğünde alınabilecek en büyük kalan, B−1'dir.",
      why: [
        "Kalan asla bölene eşit ya da büyük olamaz.",
        "Bu yüzden en büyük olası kalan, bölenden tam 1 eksiktir.",
        "Bu koşul, 'kalan en çok kaç olabilir' sorularının tek anahtarıdır.",
      ],
      diagram: RemainderBoundDiagram(),
      diagramCaption: "Bölen 7 ise kalan yalnızca 0-6 arası olabilir; 7 asla kalan olamaz.",
      example: {
        prompt: "Bir sayı 9'a bölündüğünde kalan en çok kaç olabilir?",
        solutionLines: ["Kalan < bölen (9)"],
        answer: "En çok 8.",
      },
      miniConclusion: "En büyük kalan = bölen−1. Şimdi belirli sayılara bölünüp bölünmediğini nasıl hızlıca anlarız, bakalım.",
      miniChallenge: {
        question: "Bir sayı 12'ye bölündüğünde kalan en çok kaç olabilir?",
        answer: "11.",
      },
    },
    {
      step: 3,
      title: "2, 5, 10 Kuralı",
      pattern: "discovery",
      bridge: "Bölme algoritmasını bildik — şimdi bir sayıya bakar bakmaz bölünüp bölünmediğini anlamayı öğrenelim.",
      rule: "2 ile bölünme: son rakam çift (0,2,4,6,8). 5 ile: son rakam 0 veya 5. 10 ile: son rakam 0.",
      why: [
        "Bu üç kural yalnızca sayının EN SON rakamına bakar.",
        "Çünkü 10, 100, 1000... hepsi zaten 2'ye ve 5'e tam bölünür.",
        "Yani ondalık basamaklardan gelen katkı otomatik bölünür; yalnızca son basamak belirleyicidir.",
      ],
      diagram: LastDigitRulesDiagram(),
      diagramCaption: "2, 5 ve 10 kuralları yalnızca son rakama bakar.",
      example: {
        prompt: "384 sayısı 2'ye, 5'e, 10'a bölünür mü?",
        solutionLines: ["Son rakam: 4"],
        answer: "Yalnızca 2'ye bölünür (4 çift ama 0/5 değil).",
      },
      miniConclusion: "2→çift son rakam, 5→0/5, 10→0. Şimdi biraz daha fazla basamağa bakmamız gereken kurallara geçelim.",
      miniChallenge: {
        question: "970 sayısı 2'ye, 5'e ve 10'a bölünür mü?",
        answer: "Üçüne de bölünür (son rakam 0).",
      },
    },
    {
      step: 4,
      title: "4 ve 8 Kuralı",
      pattern: "misconception",
      bridge: "Son rakamı gördük — ama bazı kurallar birden fazla basamağa bakmayı gerektirir.",
      rule: "4 ile bölünme: son İKİ basamağın oluşturduğu sayı 4'ün katı olmalı. 8 ile: son ÜÇ basamak 8'in katı olmalı.",
      why: [
        "4=2² olduğundan tek basamak yetmez, son iki basamağa bakılır.",
        "8=2³ olduğundan son üç basamağa bakılır.",
        "Bölen büyüdükçe (2→4→8), bakılması gereken basamak sayısı da artar (1→2→3).",
      ],
      diagram: LastDigitsCompareDiagram(),
      diagramCaption: "516 → son 2 basamak (16) 4'ün katı. 1216 → son 3 basamak (216) 8'in katı.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"14 çift bir sayı olduğu için 4'e de bölünür.\"",
        whyWrong:
          "Çiftlik yalnızca 2'ye bölünmeyi garanti eder. 4'e bölünme için son İKİ basamağın (14) 4'ün katı olması gerekir — 14, 4'ün katı değildir, bu yüzden 14 çift olduğu hâlde 4'e bölünmez.",
      },
      example: {
        prompt: "1348 sayısı 4'e bölünür mü?",
        solutionLines: ["Son iki basamak: 48", "48 = 4×12"],
        answer: "Evet, 4'e bölünür (48, 4'ün katı).",
      },
      miniConclusion: "4→son 2 basamak, 8→son 3 basamak. 'Çift=4'e bölünür' YANLIŞTIR. Şimdi rakam toplamına bakan kurallara geçelim.",
      miniChallenge: {
        question: "234 sayısı 4'e bölünür mü (son iki basamağa bak)?",
        answer: "Hayır — 34, 4'ün katı değildir.",
      },
    },
    {
      step: 5,
      title: "3 ve 9 Kuralı",
      pattern: "rule-first",
      bridge: "Son basamaklara bakan kuralları gördük — şimdi TÜM rakamlara bakan bir kurala geçelim.",
      rule: "3 ile bölünme: rakamları toplamı 3'ün katı olmalı. 9 ile: rakamları toplamı 9'un katı olmalı. Kalan da rakam toplamının kalanına eşittir.",
      why: [
        "Rakamları toplamak, sayının 3'e/9'a göre 'özünü' verir.",
        "453 → 4+5+3=12, 12 3'ün katı (ama 9'un katı değil).",
        "Kalan bulurken de sayının kendisini bölmeye gerek yok — yalnızca rakam toplamının kalanına bakılır.",
      ],
      diagram: DigitSumRuleDiagram(),
      diagramCaption: "453 → 4+5+3=12 → 3'e bölünür, 9'a bölünmez.",
      badges: ["kpss-sik"],
      example: {
        prompt: "729 sayısı 9'a bölünür mü?",
        solutionLines: ["7+2+9 = 18", "18, 9'un katı"],
        answer: "Evet, 729 9'a bölünür.",
      },
      warning: {
        color: "red",
        text: "3'e bölünen her sayı 9'a bölünmez (ör. 12); ama 9'a bölünen her sayı 3'e bölünür.",
      },
      miniConclusion: "3 ve 9 kuralı rakam toplamına bakar. Şimdi 6'ya bölünmeyi bu bilgilerle birleştirelim.",
      miniChallenge: {
        question: "Rakam toplamı 15 olan bir sayı 3'e bölünür mü, 9'a bölünür mü?",
        answer: "Yalnızca 3'e (15, 3'ün katı ama 9'un katı değil).",
      },
    },
    {
      step: 6,
      title: "6 Kuralı",
      pattern: "discovery",
      bridge: "2 ve 3 kurallarını biliyoruz — 6'ya bölünmek için ikisini birleştirebilir miyiz?",
      rule: "6 ile bölünme: sayı HEM 2'ye HEM 3'e bölünmelidir.",
      why: [
        "6 = 2×3 ve 2 ile 3 aralarında asaldır.",
        "Bir sayı hem 2'ye hem 3'e bölünüyorsa, EBOB(2,3)=1 olduğundan 6'ya da bölünür.",
        "Bu, ileride göreceğin 'bileşik bölen' ilkesinin ilk örneğidir.",
      ],
      diagram: SixRuleDiagram(),
      diagramCaption: "2'ye VE 3'e bölünenlerin kesişimi = 6'ya bölünenler.",
      example: {
        prompt: "72 sayısı 6'ya bölünür mü?",
        solutionLines: ["Son rakam 2 → çift (2'ye bölünür)", "7+2=9 → 3'ün katı (3'e bölünür)"],
        answer: "Evet, 72 hem 2'ye hem 3'e bölündüğü için 6'ya da bölünür.",
      },
      miniConclusion: "6'ya bölünme = 2'ye VE 3'e bölünme. Şimdi biraz daha özel bir kurala, 11'e bakalım.",
      miniChallenge: {
        question: "18 sayısı 6'ya bölünür mü?",
        answer: "Evet (çift ve rakam toplamı 9, 3'ün katı).",
      },
    },
    {
      step: 7,
      title: "11 Kuralı",
      pattern: "worked-question",
      bridge: "Şimdi diğerlerinden biraz farklı, işaretli toplam gerektiren bir kurala bakalım.",
      rule: "11 ile bölünme: sağdan başlayarak rakamlara dönüşümlü +,−,+,− işaretleri verilir; işaretli toplam 11'in katıysa sayı 11'e bölünür.",
      why: [
        "İşaretleme SAĞDAN başlar — soldan başlanırsa basamak sayısı çiftken işaretler ters çıkar.",
        "Her rakamın konumuna göre + veya − işareti verilir.",
        "İşaretli toplam 11'in katı (0 dahil) ise sayı 11'e bölünür.",
      ],
      diagram: ElevenRuleDiagram(),
      diagramCaption: "Sağdan başlayarak +,−,+,− işaretleri verilir.",
      example: {
        prompt: "2728 sayısı 11'e bölünür mü?",
        solutionLines: ["Sağdan: 8 −2 +7 −2", "8−2+7−2 = 11"],
        answer: "Evet — işaretli toplam 11 (11'in katı), sayı 11'e bölünür.",
      },
      warning: {
        color: "purple",
        text: "İşaretlemeye daima SAĞDAN başlanır — soldan başlarsan basamak sayısı çift olduğunda işaretler kayar.",
      },
      miniConclusion: "Sağdan +,−,+,− işaretli toplam 11'in katıysa, sayı 11'e bölünür. Şimdi bileşik sayılara bölünmeyi öğrenelim.",
      miniChallenge: {
        question: "121 sayısında sağdan işaretli toplam kaçtır (1−2+1)?",
        answer: "0 — 0 da 11'in katı sayıldığından 121, 11'e bölünür.",
      },
    },
    {
      step: 8,
      title: "Bileşik Bölene Bölünme",
      pattern: "misconception",
      bridge: "6 kuralında 2 ile 3'ü birleştirmiştik — bu fikri her bileşik sayıya uygulayabilir miyiz?",
      rule: "n=a×b ve EBOB(a,b)=1 (a,b aralarında asal) ise: n'e bölünme = a'ya VE b'ye bölünme demektir.",
      why: [
        "12'yi 3×4 olarak ayırırsak, EBOB(3,4)=1'dir — bu geçerli bir ayrıştırmadır.",
        "Ama 12'yi 2×6 olarak ayırırsak, EBOB(2,6)=2'dir — aralarında asal DEĞİLDİR.",
        "Aralarında asal olmayan parçalama, çift sayma riskiyle geçersizdir.",
      ],
      diagram: CompositeDivisorDiagram(),
      diagramCaption: "12=3×4 (geçerli, aralarında asal) vs 12=2×6 (geçersiz, EBOB=2).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"12'ye bölünmeyi kontrol etmek için 2'ye ve 6'ya bölünüyor mu diye bakarım.\"",
        whyWrong:
          "2 ve 6 aralarında asal değildir (EBOB(2,6)=2). Bileşik bölen kontrolünde yalnızca ARALARINDA ASAL çarpanlar kullanılabilir — 12 için doğru parçalama 3×4'tür.",
      },
      example: {
        prompt: "180 sayısı 15'e bölünür mü (15=3×5 ile kontrol et)?",
        solutionLines: ["EBOB(3,5)=1 → geçerli parçalama", "1+8+0=9 → 3'e bölünür", "Son rakam 0 → 5'e bölünür"],
        answer: "Evet, 180 hem 3'e hem 5'e bölündüğü için 15'e de bölünür.",
      },
      miniConclusion: "Bileşik bölen kontrolü yalnız ARALARINDA ASAL çarpanlarla yapılır. Son olarak hazır iki sonuca bakalım.",
      miniChallenge: {
        question: "18=2×9 parçalaması geçerli midir (EBOB(2,9) kaçtır)?",
        answer: "Evet, geçerli — EBOB(2,9)=1 (aralarında asal).",
      },
    },
    {
      step: 9,
      title: "Hazır Sonuçlar",
      pattern: "rule-first",
      bridge: "Son olarak, sınavda zaman kazandıran iki hazır sonucu öğrenelim.",
      rule: "Ardışık iki tam sayının çarpımı daima 2'ye, ardışık üç tam sayının çarpımı daima 6'ya bölünür.",
      why: [
        "Ardışık iki sayıdan biri mutlaka çifttir.",
        "Ardışık üç sayıda hem bir çift hem de 3'ün katı bir sayı mutlaka bulunur.",
        "Bu yüzden ürünleri sırasıyla 2'ye ve 6'ya (2×3) daima bölünür.",
      ],
      diagram: ConsecutiveProductDiagram(),
      diagramCaption: "n×(n+1) daima 2'ye; n×(n+1)×(n+2) daima 6'ya bölünür.",
      example: {
        prompt: "7×8×9 çarpımı 6'ya bölünür mü?",
        solutionLines: ["7,8,9 ardışık üç sayı", "7×8×9 = 504", "504/6 = 84"],
        answer: "Evet, tam bölünür (504=6×84).",
      },
      miniConclusion: "Bölme ve Bölünebilme konusunu tamamladın! Artık her sayıya bakar bakmaz hangi sayılara bölündüğünü çıkarabilirsin.",
      miniChallenge: {
        question: "4×5 (ardışık iki sayı) çarpımı 2'ye bölünür mü?",
        answer: "Evet — ardışık iki sayının çarpımı daima 2'ye bölünür.",
      },
    },
  ],
  finalSummary: [
    "A=B×b+k, kalan<bölen (en büyük kalan = bölen−1).",
    "2→son rakam çift · 5→son rakam 0/5 · 10→son rakam 0.",
    "4→son 2 basamak · 8→son 3 basamak (çift olmak 4'e bölünmeyi garantilemez).",
    "3 ve 9→rakam toplamı; kalan da rakam toplamının kalanıdır.",
    "6→2 VE 3'e bölünme; 11→sağdan +,−,+,− işaretli toplam.",
    "Bileşik bölen kontrolü yalnız ARALARINDA ASAL çarpanlarla yapılır (12=3×4, 2×6 değil).",
    "Ardışık 2 sayının çarpımı 2'ye, ardışık 3 sayının çarpımı 6'ya daima bölünür.",
  ],
};
