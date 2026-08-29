import {
  AdditionExceptionRootDiagram,
  ComparisonRootDiagram,
  ConjugateSignTrapDiagram,
  FractionalExponentDiagram,
  PerfectSquareCompletionDiagram,
  RationalizeDiagram,
  RootDefinitionDiagram,
  RootMultiplicationDiagram,
  RootSimplificationDiagram,
} from "../diagrams/koklu-sayilar-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-09-koklu-sayilar.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → misconception(3) →
 * rule-first(4) → worked-question(5) → rule-first(6) → rule-first(7) →
 * misconception(8) → worked-question(9) — art arda en fazla 2 aynı pattern (6,7).
 */
export const mat09KokluSayilarLesson: LessonContent = {
  hero: {
    title: "Köklü Sayılar",
    oneLiner:
      "Köklü sayılar, üslü sayıların kesirli üs biçimidir. Tanım kısıtından payda rasyonelleştirmeye kadar tek bir kural zinciriyle bağlanır.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Kök Tanımı ve Kısıtlar",
      pattern: "rule-first",
      rule: "√a (a≥0): karesi a olan negatif olmayan sayı. ⁿ√a: n çiftse a≥0 gerekir, n tekse a her reel sayı olabilir.",
      why: [
        "Çift dereceli kökte iki farklı sayının karesi aynı pozitif sonucu verebileceğinden içerik negatif olamaz.",
        "Tek dereceli kökte işaret korunur: negatif bir sayının küpü de negatiftir.",
        "Bu yüzden ³√(−8)=−2 tanımlıdır ama √(−8) reel sistemde tanımsızdır.",
      ],
      diagram: RootDefinitionDiagram(),
      diagramCaption: "√(−8) reelde tanımsız, ama ³√(−8)=−2 (tek dereceli kök negatif alabilir).",
      badges: ["temel-kural"],
      example: {
        prompt: "√(a²) ifadesi neye eşittir?",
        solutionLines: ["Kök her zaman negatif olmayan sonuç verir."],
        answer: "|a| (a değil — a negatifken fark ortaya çıkar).",
      },
      miniConclusion: "Çift kökte içerik ≥0, tek kökte serbest; √(a²)=|a|. Şimdi kökler çarpılıp bölününce ne olduğuna bakalım.",
      miniChallenge: {
        question: "³√(−27) kaçtır?",
        answer: "−3 (tek dereceli kök negatiften alınabilir).",
      },
    },
    {
      step: 2,
      title: "Çarpma ve Bölme Kök Altında Birleşir",
      pattern: "discovery",
      bridge: "√2 ile √8 çarpılırsa tek bir kök hâline gelebilir mi? Önce içleri çarpmayı dene.",
      rule: "√a·√b = √(ab) (a,b≥0). √a/√b = √(a/b) (b>0) — çarpma ve bölmede kökler TEK kök altında birleşir.",
      why: [
        "√2·√8, içeriklerin çarpımı olan √16'ya eşittir.",
        "√16=4 olduğundan sonuç doğrudan tam sayı çıkar.",
        "Aynı mantık bölme için de geçerlidir: √a/√b=√(a/b).",
      ],
      diagram: RootMultiplicationDiagram(),
      diagramCaption: "√2·√8 = √16 = 4 — içler çarpılıp tek kök altına alınır.",
      example: {
        prompt: "√3 · √27 işleminin sonucu nedir?",
        solutionLines: ["İçler çarpılır: √(3·27)=√81"],
        answer: "9.",
      },
      miniConclusion: "Çarpma/bölmede kökler birleşir. Şimdi bu birleşmenin TOPLAMADA neden geçmediğine bakalım.",
      miniChallenge: {
        question: "√5 · √5 kaç eder?",
        answer: "5 (√25).",
      },
    },
    {
      step: 3,
      title: "Toplama ve Çıkarma İstisnası",
      pattern: "misconception",
      bridge: "Çarpmada kökler birleşiyorsa, toplamada da √2+√3=√5 mi olur?",
      rule: "Toplama/çıkarmada yalnız KÖK İÇİ AYNI olan terimler birleşir: 2√3+5√3=7√3. Kök içleri farklıysa (√2+√3 gibi) birleştirilemez.",
      why: [
        "√a+√b, √(a+b)'ye eşit DEĞİLDİR — kök toplamaya dağılmaz.",
        "2√3 ve 5√3 aynı '√3 birimi' cinsinden yazıldığından katsayılar toplanabilir.",
        "√2 ve √3 farklı birimler olduğundan (elma+armut gibi) doğrudan toplanamaz.",
      ],
      diagram: AdditionExceptionRootDiagram(),
      diagramCaption: "2√3+5√3=7√3 (aynı kök içi) ama √2+√3≠√5 (farklı kök içi).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"√2+√3=√5 çünkü kök işlemleri toplamada da birleşir.\"",
        whyWrong: "Kök yalnız çarpma/bölmeye dağılır. Farklı kök içleri birleştirilemez; √2+√3 sadece yaklaşık bir sayısal değerdir, √5 değildir.",
      },
      example: {
        prompt: "6√2 − 4√2 ifadesinin sonucu nedir?",
        solutionLines: ["Kök içleri aynı (√2), katsayılar çıkarılır: 6−4"],
        answer: "2√2.",
      },
      miniConclusion: "Yalnız aynı kök içi toplanır/çıkarılır. Şimdi farklı görünen kök içlerini nasıl eşitleyebileceğimize bakalım.",
      miniChallenge: {
        question: "3√5+2√5 neye eşittir?",
        answer: "5√5.",
      },
    },
    {
      step: 4,
      title: "Kök Dışına Çıkarma ve İçeri Alma",
      pattern: "rule-first",
      bridge: "Bazen kök içleri farklı görünür ama aslında ortak bir tam kare çarpan gizlidir.",
      rule: "Kök dışına çıkarma: içteki tam kare çarpan ayrılıp dışarı alınır (√48=√(16·3)=4√3). İçeri alma: katsayının karesi alınıp içeri sokulur (5√2=√50).",
      why: [
        "48 sayısı 16·3 olarak yazılabilir ve 16 tam karedir (4²).",
        "Tam kare çarpanın kökü (4) dışarı çıkar, geri kalan (3) içeride kalır.",
        "Ters işlemde katsayının karesi alınıp kök içine çarpılır: 5²=25, 25·2=50.",
      ],
      diagram: RootSimplificationDiagram(),
      diagramCaption: "√48=4√3 (tam kare çarpan dışarı); 5√2=√50 (ters yön, katsayının karesi içeri).",
      example: {
        prompt: "√72 sadeleştirilmiş biçimiyle nedir?",
        solutionLines: ["72=36·2 (36 tam kare)", "√36=6 dışarı çıkar"],
        answer: "6√2.",
      },
      miniConclusion: "Tam kare çarpan dışarı çıkar, katsayının karesi içeri girer. Şimdi bu iki tekniği karşılaştırma sorularında kullanalım.",
      miniChallenge: {
        question: "√18 sadeleştirilmiş biçimiyle nedir?",
        answer: "3√2 (18=9·2).",
      },
    },
    {
      step: 5,
      title: "Karşılaştırma",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: 3√2 ile 2√5'ten hangisi büyüktür?",
      rule: "Farklı köklü ifadeleri karşılaştırmak için katsayı kök içine alınır (a√b=√(a²b)), sonra kök içleri karşılaştırılır.",
      why: [
        "Katsayı dışarıda bırakılıp doğrudan kıyaslanamaz; önce herkes kök içine alınmalıdır.",
        "3√2, katsayının karesi (9) içeri çarpılarak √18 olur.",
        "2√5 de aynı şekilde √20 olur; 20>18 olduğundan √20>√18'dir.",
      ],
      diagram: ComparisonRootDiagram(),
      diagramCaption: "3√2=√18, 2√5=√20 → 20>18 olduğundan 2√5 daha büyüktür.",
      badges: ["kpss-sik"],
      example: {
        prompt: "3√2 ile 2√5'ten hangisi büyüktür?",
        solutionLines: ["3√2=√(9·2)=√18", "2√5=√(4·5)=√20"],
        answer: "2√5 (√20>√18).",
      },
      miniConclusion: "Karşılaştırmada herkes kök içine alınır. Şimdi kökle üslü sayılar arasındaki köprüye bakalım.",
      miniChallenge: {
        question: "4√3 kaç kök içine alınmış biçimdedir?",
        answer: "√48 (4²·3=48).",
      },
    },
    {
      step: 6,
      title: "Kesirli Üs Köprüsü",
      pattern: "rule-first",
      bridge: "Kök işlemi aslında üslü sayıların bir başka biçimidir — bu bağlantı iki konuyu birleştirir.",
      rule: "ⁿ√(aᵐ) = a^(m/n) — kök derecesi payda, kök içindeki üs pay olur. √a = a^(1/2).",
      why: [
        "Kökü kesirli üsse çevirmek, MAT-08'deki tüm üs kurallarını kök sorularında da kullanılabilir yapar.",
        "Farklı dereceli iki kökün çarpımı (√a·⁴√a gibi) kök altında doğrudan birleştirilemez.",
        "Ama kesirli üsse çevrilince aynı tabanlı çarpma kuralı uygulanabilir: a^(1/2)·a^(1/4)=a^(3/4).",
      ],
      diagram: FractionalExponentDiagram(),
      diagramCaption: "ⁿ√(aᵐ)=a^(m/n); √a·⁴√a=a^(1/2)·a^(1/4)=a^(3/4)=⁴√(a³).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "⁴√(x³) ifadesi kesirli üsle nasıl yazılır?",
        solutionLines: ["Kök derecesi (4) payda, üs (3) pay olur"],
        answer: "x^(3/4).",
      },
      miniConclusion: "ⁿ√(aᵐ)=a^(m/n), farklı dereceli kökler bu köprüyle birleşir. Şimdi köklü ifadeleri paydadan nasıl atacağımıza bakalım.",
      miniChallenge: {
        question: "√a hangi kesirli üsle yazılır?",
        answer: "a^(1/2).",
      },
    },
    {
      step: 7,
      title: "Payda Rasyonelleştirme",
      pattern: "rule-first",
      bridge: "Paydada kök bırakmak istemediğimizde iki farklı teknik kullanılır: tek terim ve iki terim.",
      rule: "Tek terimli payda: pay ve payda aynı kökle çarpılır (1/√a=√a/a). İki terimli payda: EŞLENİKLE çarpılır — (√a−√b)(√a+√b)=a−b.",
      why: [
        "1/√5'i √5/√5 ile çarpmak paydayı √5·√5=5 yaparak köksüzleştirir.",
        "İki terimli paydada aynı köklü çarpan yeterli değildir; eşlenik (işareti ters terim) gerekir.",
        "(√5−√3)(√5+√3) çarpımı iki kare farkı (5−3=2) olduğundan kök tamamen kaybolur.",
      ],
      diagram: RationalizeDiagram(),
      diagramCaption: "1/√5=√5/5 (tek terim); 1/(√5−√3)=(√5+√3)/2 (eşlenikle).",
      example: {
        prompt: "1/(√7−√5) ifadesinin rasyonelleştirilmiş biçimi nedir?",
        solutionLines: ["Eşlenikle çarp: (√7+√5)/((√7)²−(√5)²)", "Payda: 7−5=2"],
        answer: "(√7+√5)/2.",
      },
      miniConclusion: "Tek terimde aynı kökle, iki terimde eşlenikle çarpılır. Şimdi eşlenik seçerken yapılan klasik hataya bakalım.",
      miniChallenge: {
        question: "1/√3 ifadesinin rasyonelleştirilmiş biçimi nedir?",
        answer: "√3/3.",
      },
    },
    {
      step: 8,
      title: "Eşlenik İşareti Tuzağı",
      pattern: "misconception",
      bridge: "Eşlenik seçerken en sık yapılan hata, işareti değil aynı ifadeyi tekrar çarpmaktır.",
      rule: "Eşlenik, paydadaki TERS işaretle çarpılan terimdir: √a−√b'nin eşleniği √a+√b'dir, kendisi DEĞİLDİR.",
      why: [
        "(√a−√b)(√a+√b) çarpımı iki kare farkına (a−b) dönüşür ve kök yok olur.",
        "(√a−√b)(√a−√b) ise sadece karesini alır, kök yine paydada kalır.",
        "Bu yüzden eşlenik seçiminde işaretin TERS olması zorunludur.",
      ],
      diagram: ConjugateSignTrapDiagram(),
      diagramCaption: "(√5−√3)(√5+√3)=2 (ters işaret, köksüz); aynı işaretle çarpmak paydayı köksüzleştirmez.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Paydayı köksüzleştirmek için aynı terimi (√5−√3) tekrar çarparım.\"",
        whyWrong: "Aynı işaretle çarpmak iki kare toplamına değil, ifadenin karesine götürür ve kök kaybolmaz. Köksüzleştirme yalnızca TERS işaretli eşlenikle olur.",
      },
      example: {
        prompt: "1/(√6+√2) paydasını köksüzleştirmek için hangi terimle çarpılmalıdır?",
        solutionLines: ["Paydanın işareti TERS çevrilir"],
        answer: "√6−√2 ile (eşlenik).",
      },
      miniConclusion: "Eşlenik daima ters işaretlidir. Son olarak bir kök ifadesinin ne zaman tam sayı olduğuna bakalım.",
      miniChallenge: {
        question: "√7+√2'nin eşleniği nedir?",
        answer: "√7−√2 (işaret ters çevrilir).",
      },
    },
    {
      step: 9,
      title: "Tam Kareye Tamamlama",
      pattern: "worked-question",
      bridge: "Son olarak sık sorulan bir KPSS tipini çözelim: √(12k) hangi k için tam sayı olur?",
      rule: "√x'in tam sayı olması için x TAM KARE olmalıdır; eksik olan asal çarpan tamamlanarak en küçük k bulunur.",
      why: [
        "12=2²·3 biçiminde yazılır; 2² zaten tam kare, 3 ise eşleşmemiş asal çarpandır.",
        "3'ü tamamlayacak en küçük sayı yine 3'tür (3·3=9, tam kare).",
        "12·3=36=6² olduğundan √(12·3)=6, tam sayı çıkar.",
      ],
      diagram: PerfectSquareCompletionDiagram(),
      diagramCaption: "12=2²·3, eksik çarpan 3 → 12·3=36=6² → √(12·3)=6.",
      badges: ["kpss-sik"],
      example: {
        prompt: "√(12k) ifadesini tam sayı yapan en küçük pozitif k kaçtır?",
        solutionLines: ["12=2²·3", "Eşleşmemiş asal çarpan 3, kendisiyle tamamlanır"],
        answer: "k=3.",
      },
      miniConclusion: "Köklü Sayılar konusunu tamamladın! Tanım kısıtından çarpma/bölme birleşimine, rasyonelleştirmeden tam kareye tamamlamaya kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "√(18k) ifadesini tam sayı yapan en küçük pozitif k kaçtır?",
        answer: "2 (18=2·3²; eksik çarpan 2, 18·2=36=6²).",
      },
    },
  ],
  finalSummary: [
    "√a (a≥0); çift dereceli kökte içerik ≥0, tek dereceli serbest. √(a²)=|a|.",
    "√a·√b=√(ab), √a/√b=√(a/b) — çarpma/bölmede kökler birleşir.",
    "Toplama/çıkarmada yalnız aynı kök içi birleşir: 2√3+5√3=7√3; √2+√3≠√5.",
    "Kök dışına çıkarma: tam kare çarpan ayrılır (√48=4√3). İçeri alma: katsayının karesi girer.",
    "Karşılaştırmada herkes kök içine alınır: 3√2=√18, 2√5=√20.",
    "ⁿ√(aᵐ)=a^(m/n) — kök, kesirli üsle üslü sayılara bağlanır.",
    "Rasyonelleştirme: tek terimde aynı kökle, iki terimde eşlenikle (ters işaret) çarpılır.",
    "√x tam sayı olması için x tam kare olmalı; eksik asal çarpan tamamlanır (12→k=3).",
  ],
};
